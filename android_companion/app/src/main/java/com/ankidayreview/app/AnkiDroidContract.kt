package com.ankidayreview.app

import android.content.Context
import android.content.pm.PackageManager
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.net.Uri
import android.os.Environment
import android.provider.DocumentsContract
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.URLEncoder
import java.util.Calendar
import java.util.zip.ZipInputStream

/**
 * Contrato de datos y lógica de consulta de solo lectura para Android.
 * Soporta dos vías 100% de solo lectura:
 * 1. Conexión directa automática con AnkiDroid vía FlashCardsContract (solo query, 0 escrituras).
 * 2. Apertura de archivos collection.anki2, collection.anki21 y paquetes .colpkg vía SAF (OPEN_READONLY).
 */
object AnkiDroidContract {

    const val ANKIDROID_PERMISSION = "com.ichi2.anki.permission.READ_WRITE_DATABASE"
    const val ANKIDROID_AUTHORITY = "com.ichi2.anki.flashcards"
    const val ANKIDROID_PACKAGE = "com.ichi2.anki"

    data class AnkiDroidStatus(
        val isInstalled: Boolean,
        val hasProvider: Boolean,
        val hasPermission: Boolean
    )

    data class DeckInfo(
        val id: Long,
        val name: String
    )

    data class CardContent(
        val id: Long,
        val questionHtml: String,
        val answerHtml: String,
        val css: String = "",
        val plainQuestionText: String = "",
        val plainAnswerText: String = "",
        val questionAudioFiles: List<String> = emptyList(),
        val answerAudioFiles: List<String> = emptyList(),
        val imageFiles: List<String> = emptyList(),
        val rawNoteFields: String = "",
        val deckName: String = "Colección Anki",
        val isCloze: Boolean = false,
        val clozeOrdinal: Int = 1,
        val failedToday: Boolean = false
    )

    fun getPersistentMediaDir(context: Context): File {
        return File(context.filesDir, "anki_media_cache").apply {
            if (!exists()) mkdirs()
        }
    }

    data class MediaImportResult(
        val importedCount: Int,
        val totalCachedCount: Int,
        val note: String? = null
    )

    private val SUPPORTED_MEDIA_EXTENSIONS = setOf(
        "jpg", "jpeg", "png", "gif", "webp", "svg", "bmp",
        "mp3", "ogg", "wav", "m4a", "aac", "flac", "opus"
    )

    /**
     * Busca un archivo multimedia en la caché persistente y, como respaldo, en la ruta clásica de AnkiDroid si es legible.
     */
    fun resolveMediaFile(mediaDir: File, filename: String): File? {
        val safeName = File(filename.trim().substringBefore("?")).name
        if (safeName.isEmpty()) return null

        val cached = File(mediaDir, safeName)
        if (cached.exists() && cached.isFile && cached.length() > 0L) {
            return cached
        }

        val legacyDirs = listOf(
            File(Environment.getExternalStorageDirectory(), "AnkiDroid/collection.media"),
            File("/storage/emulated/0/AnkiDroid/collection.media")
        )
        for (dir in legacyDirs) {
            try {
                val candidate = File(dir, safeName)
                if (candidate.exists() && candidate.isFile && candidate.canRead()) {
                    return candidate
                }
            } catch (_: Exception) {
            }
        }
        return null
    }

    data class ApiCollectionResult(
        val decks: List<DeckInfo>,
        val cards: List<CardContent>
    )

    data class ExtractedCollection(
        val dbFile: File,
        val mediaDir: File,
        val sourceType: String
    )

    /**
     * Detecta si AnkiDroid está instalado, si su ContentProvider está visible y si el usuario concedió permiso.
     */
    fun detectAnkiDroid(context: Context): AnkiDroidStatus {
        val pm = context.packageManager
        val isInstalled = listOf(ANKIDROID_PACKAGE, "com.ichi2.anki.A").any { pkg ->
            try {
                pm.getPackageInfo(pkg, 0)
                true
            } catch (_: PackageManager.NameNotFoundException) {
                false
            } catch (_: Exception) {
                false
            }
        }

        val hasProvider = try {
            pm.resolveContentProvider(ANKIDROID_AUTHORITY, 0) != null
        } catch (_: Exception) {
            false
        }

        val hasPermission = context.checkSelfPermission(ANKIDROID_PERMISSION) == PackageManager.PERMISSION_GRANTED

        return AnkiDroidStatus(
            isInstalled = isInstalled || hasProvider,
            hasProvider = hasProvider,
            hasPermission = hasPermission
        )
    }

    /**
     * Consulta los mazos y tarjetas estudiadas hoy (rated:1) directamente desde el ContentProvider oficial
     * de AnkiDroid usando únicamente operaciones de lectura (ContentResolver.query).
     */
    fun queryTodayCardsFromAnkiDroidApi(
        context: Context,
        order: String = "chronological",
        deckId: Long? = null
    ): ApiCollectionResult {
        val resolver = context.contentResolver
        val decks = mutableListOf<DeckInfo>()
        val deckNameMap = mutableMapOf<Long, String>()

        try {
            val decksUri = Uri.parse("content://$ANKIDROID_AUTHORITY/decks")
            resolver.query(decksUri, null, null, null, null)?.use { c ->
                val idIdx = c.getColumnIndex("deck_id")
                val nameIdx = c.getColumnIndex("deck_name")
                while (c.moveToNext()) {
                    if (idIdx >= 0 && nameIdx >= 0) {
                        val did = c.getLong(idIdx)
                        val name = c.getString(nameIdx)?.replace("\u001F", "::").orEmpty()
                        if (name.isNotEmpty()) {
                            decks.add(DeckInfo(did, name))
                            deckNameMap[did] = name
                        }
                    }
                }
            }

            val modelCssMap = mutableMapOf<Long, String>()
            try {
                val modelsUri = Uri.parse("content://$ANKIDROID_AUTHORITY/models")
                resolver.query(modelsUri, null, null, null, null)?.use { c ->
                    val idIdx = c.getColumnIndex("_id").let { if (it >= 0) it else c.getColumnIndex("id") }
                    val cssIdx = c.getColumnIndex("css")
                    while (c.moveToNext()) {
                        if (idIdx >= 0 && cssIdx >= 0) {
                            val mid = c.getLong(idIdx)
                            val css = c.getString(cssIdx).orEmpty()
                            if (css.isNotBlank()) {
                                modelCssMap[mid] = css
                            }
                        }
                    }
                }
            } catch (_: Exception) {
            }

            val noteIds = mutableListOf<Long>()
            val noteFieldsMap = mutableMapOf<Long, String>()
            val noteModelMap = mutableMapOf<Long, Long>()
            val notesUri = Uri.parse("content://$ANKIDROID_AUTHORITY/notes")
            resolver.query(notesUri, null, "rated:1", null, null)?.use { c ->
                val idIdx = c.getColumnIndex("_id")
                val fldsIdx = c.getColumnIndex("flds")
                val midIdx = c.getColumnIndex("mid")
                while (c.moveToNext()) {
                    if (idIdx >= 0) {
                        val nid = c.getLong(idIdx)
                        noteIds.add(nid)
                        if (fldsIdx >= 0) {
                            noteFieldsMap[nid] = c.getString(fldsIdx).orEmpty()
                        }
                        if (midIdx >= 0) {
                            noteModelMap[nid] = c.getLong(midIdx)
                        }
                    }
                }
            }

            // Fallback: consultar modelos individuales si algún mid no vino en la consulta general
            for (mid in noteModelMap.values.distinct()) {
                if (mid > 0L && !modelCssMap.containsKey(mid)) {
                    try {
                        val modelUri = Uri.parse("content://$ANKIDROID_AUTHORITY/models/$mid")
                        resolver.query(modelUri, null, null, null, null)?.use { c ->
                            if (c.moveToFirst()) {
                                val cssIdx = c.getColumnIndex("css")
                                if (cssIdx >= 0) {
                                    val css = c.getString(cssIdx).orEmpty()
                                    if (css.isNotBlank()) {
                                        modelCssMap[mid] = css
                                    }
                                }
                            }
                        }
                    } catch (_: Exception) {
                    }
                }
            }

            val loadedCards = mutableListOf<CardContent>()
            for (noteId in noteIds) {
                val rawNoteFields = noteFieldsMap[noteId].orEmpty()
                val noteMid = noteModelMap[noteId] ?: -1L
                val noteCss = modelCssMap[noteMid].orEmpty()
                val noteFieldParts = rawNoteFields.split("\u001F")
                val noteFront = noteFieldParts.getOrNull(0).orEmpty()
                val noteBack = noteFieldParts.drop(1).joinToString(" ")

                val cardsUri = Uri.parse("content://$ANKIDROID_AUTHORITY/notes/$noteId/cards")
                resolver.query(cardsUri, null, null, null, null)?.use { c ->
                    val ordIdx = c.getColumnIndex("card_ord")
                    val deckIdx = c.getColumnIndex("deck_id")
                    val qIdx = c.getColumnIndex("question")
                    val aIdx = c.getColumnIndex("answer")
                    val qSimpleIdx = c.getColumnIndex("question_simple")
                    val aSimpleIdx = c.getColumnIndex("answer_simple")
                    val aPureIdx = c.getColumnIndex("answer_pure")

                    while (c.moveToNext()) {
                        val cardDeckId = if (deckIdx >= 0) c.getLong(deckIdx) else -1L
                        if (deckId != null && cardDeckId != deckId) {
                            continue
                        }
                        val cardOrd = if (ordIdx >= 0) c.getInt(ordIdx) else 0
                        val rawQuestion = if (qIdx >= 0) c.getString(qIdx).orEmpty() else ""
                        val rawAnswer = if (aIdx >= 0) c.getString(aIdx).orEmpty() else ""
                        val qSimple = if (qSimpleIdx >= 0) c.getString(qSimpleIdx).orEmpty() else ""
                        val aSimple = if (aSimpleIdx >= 0) c.getString(aSimpleIdx).orEmpty() else ""
                        val aPure = if (aPureIdx >= 0) c.getString(aPureIdx).orEmpty() else ""

                        val htmlQBase = rawQuestion.ifBlank { qSimple.ifBlank { noteFront.ifBlank { "Pregunta" } } }
                        val htmlABase = rawAnswer.ifBlank { aPure.ifBlank { aSimple.ifBlank { htmlQBase } } }

                        val renderedQ = replaceSoundTagsWithButtons(htmlQBase)
                        val renderedA = replaceSoundTagsWithButtons(htmlABase)

                        val qAudio = extractSoundFiles(rawQuestion)
                            .ifEmpty { extractSoundFiles(noteFront) }
                            .ifEmpty { extractSoundFiles(rawNoteFields) }
                        val aAudio = extractSoundFiles(rawAnswer)
                            .ifEmpty { extractSoundFiles(noteBack) }
                            .ifEmpty { qAudio }
                        val images = extractImageFiles("$rawQuestion $rawAnswer $rawNoteFields")

                        val plainQ = qSimple.ifBlank { toPlainSpeechText(rawQuestion) }
                            .ifBlank { toPlainSpeechText(noteFront) }
                        val plainA = aPure.ifBlank { aSimple }
                            .ifBlank { toPlainSpeechText(rawAnswer) }
                            .ifBlank { toPlainSpeechText(noteBack) }
                            .ifBlank { plainQ }

                        val syntheticId = noteId * 1000L + cardOrd
                        loadedCards.add(
                            CardContent(
                                id = syntheticId,
                                questionHtml = renderedQ,
                                answerHtml = renderedA,
                                css = noteCss,
                                plainQuestionText = plainQ,
                                plainAnswerText = plainA,
                                questionAudioFiles = qAudio,
                                answerAudioFiles = aAudio,
                                imageFiles = images,
                                rawNoteFields = rawNoteFields,
                                deckName = deckNameMap[cardDeckId] ?: "AnkiDroid"
                            )
                        )
                    }
                }
            }

            val orderedCards = when (order) {
                "reverse" -> loadedCards.reversed()
                "random" -> loadedCards.shuffled()
                else -> loadedCards
            }

            return ApiCollectionResult(
                decks = decks.sortedBy { it.name.lowercase() },
                cards = orderedCards
            )
        } catch (se: SecurityException) {
            throw IllegalStateException(
                "AnkiDroid rechazó el acceso. Verifica que diste permiso y que 'Habilitar API de AnkiDroid' esté activo en AnkiDroid → Ajustes → Avanzado.",
                se
            )
        }
    }

    /**
     * Calcula la marca de tiempo de inicio del día de estudio en milisegundos.
     */
    fun calculateDayCutoffMs(nowMs: Long = System.currentTimeMillis(), rolloverHour: Int = 4): Long {
        val calendar = Calendar.getInstance().apply {
            timeInMillis = nowMs
            set(Calendar.HOUR_OF_DAY, rolloverHour)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }

        val cutoffToday = calendar.timeInMillis
        return if (nowMs < cutoffToday) {
            cutoffToday - (24 * 60 * 60 * 1000L)
        } else {
            cutoffToday
        }
    }

    /**
     * Extrae de forma segura un archivo seleccionado mediante SAF (ya sea SQLite directo
     * collection.anki2/anki21 o un respaldo .colpkg/.apkg en ZIP) a una caché privada
     * para abrirlo en modo estrictamente de solo lectura.
     */
    fun extractCollectionFromUri(context: Context, uri: Uri): ExtractedCollection {
        val workDir = File(context.cacheDir, "anki_collection_readonly")
        if (workDir.exists()) {
            workDir.deleteRecursively()
        }
        workDir.mkdirs()

        val mediaDir = getPersistentMediaDir(context)

        val rawCopy = File(workDir, "selected_input.bin")
        context.contentResolver.openInputStream(uri)?.use { input ->
            FileOutputStream(rawCopy).use { output ->
                input.copyTo(output)
            }
        } ?: throw IllegalStateException("No se pudo leer el archivo seleccionado.")

        // Detectar cabecera ZIP ('PK\x03\x04') para respaldos .colpkg / .apkg
        val header = ByteArray(4)
        val bytesRead = FileInputStream(rawCopy).use { fis -> fis.read(header) }
        val isZip = bytesRead >= 2 && header[0] == 0x50.toByte() && header[1] == 0x4B.toByte()

        if (!isZip) {
            return ExtractedCollection(rawCopy, mediaDir, "SQLite directo (collection.anki2)")
        }

        var dbAnki21: File? = null
        var dbAnki2: File? = null
        var hasV3Zstd = false
        val mediaJsonFile = File(workDir, "media_map.json")
        val numberedMediaDir = File(workDir, "numbered_media")
        numberedMediaDir.mkdirs()

        ZipInputStream(FileInputStream(rawCopy)).use { zis ->
            var entry = zis.nextEntry
            while (entry != null) {
                val entryName = entry.name
                if (!entry.isDirectory) {
                    when {
                        entryName == "collection.anki21b" -> {
                            hasV3Zstd = true
                        }
                        entryName == "collection.anki21" -> {
                            val out = File(workDir, "collection.anki21")
                            FileOutputStream(out).use { zis.copyTo(it) }
                            dbAnki21 = out
                        }
                        entryName == "collection.anki2" -> {
                            val out = File(workDir, "collection.anki2")
                            FileOutputStream(out).use { zis.copyTo(it) }
                            dbAnki2 = out
                        }
                        entryName == "media" -> {
                            FileOutputStream(mediaJsonFile).use { zis.copyTo(it) }
                        }
                        entryName.isNotEmpty() && entryName.all { it.isDigit() } -> {
                            val out = File(numberedMediaDir, entryName)
                            FileOutputStream(out).use { zis.copyTo(it) }
                        }
                    }
                }
                zis.closeEntry()
                entry = zis.nextEntry
            }
        }

        // Mapear archivos multimedia numerados a su nombre real usando el JSON 'media'
        if (mediaJsonFile.exists()) {
            try {
                val jsonText = mediaJsonFile.readText()
                if (jsonText.trim().startsWith("{")) {
                    val map = JSONObject(jsonText)
                    val keys = map.keys()
                    while (keys.hasNext()) {
                        val idx = keys.next()
                        val rawName = map.optString(idx, "")
                        val safeName = File(rawName).name
                        val numbered = File(numberedMediaDir, idx)
                        if (safeName.isNotEmpty() && numbered.exists()) {
                            val target = File(mediaDir, safeName)
                            numbered.copyTo(target, overwrite = true)
                            numbered.delete()
                        }
                    }
                }
            } catch (_: Exception) {
                // Ignorar si el mapa de medios tiene formato binario v3
            }
        }
        numberedMediaDir.deleteRecursively()

        val selectedDb = dbAnki21 ?: dbAnki2
        if (selectedDb != null) {
            return ExtractedCollection(selectedDb, mediaDir, "Paquete .colpkg / .apkg")
        }

        if (hasV3Zstd) {
            throw IllegalStateException(
                "El respaldo .colpkg usa compresión binaria v3 (collection.anki21b). " +
                    "En AnkiDroid selecciona el archivo 'collection.anki2' o exporta como copia heredada (.colpkg)."
            )
        }

        throw IllegalStateException("No se encontró collection.anki2 dentro del archivo seleccionado.")
    }

    /**
     * Importa archivos de imagen/audio desde una carpeta seleccionada por el usuario (OpenDocumentTree)
     * hacia la caché persistente sin abandonar el modo API de AnkiDroid.
     */
    fun importMediaFromFolderTree(context: Context, treeUri: Uri): MediaImportResult {
        val resolver = context.contentResolver
        val mediaDir = getPersistentMediaDir(context)
        val rootDocId = DocumentsContract.getTreeDocumentId(treeUri)
        if (rootDocId.isNullOrBlank()) {
            return MediaImportResult(importedCount = 0, totalCachedCount = mediaDir.listFiles()?.size ?: 0)
        }
        val queue = mutableListOf<Pair<String, Int>>()
        val visited = mutableSetOf<String>()
        queue.add(rootDocId to 0)
        var imported = 0

        val projection = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE
        )

        while (queue.isNotEmpty()) {
            val (docId, depth) = queue.removeAt(0)
            if (!visited.add(docId) || depth > 4) continue

            val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, docId)
            resolver.query(childrenUri, projection, null, null, null)?.use { c ->
                val idIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
                val nameIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
                val mimeIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)

                while (c.moveToNext()) {
                    val childId = if (idIdx >= 0) c.getString(idIdx).orEmpty() else ""
                    val childName = if (nameIdx >= 0) c.getString(nameIdx).orEmpty() else ""
                    val childMime = if (mimeIdx >= 0) c.getString(mimeIdx).orEmpty() else ""
                    if (childId.isEmpty() || childName.isEmpty()) continue

                    if (childMime == DocumentsContract.Document.MIME_TYPE_DIR) {
                        queue.add(childId to (depth + 1))
                    } else {
                        val safeName = File(childName).name
                        val ext = safeName.substringAfterLast('.', "").lowercase()
                        if (ext in SUPPORTED_MEDIA_EXTENSIONS || childMime.startsWith("image/") || childMime.startsWith("audio/")) {
                            try {
                                val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, childId)
                                val target = File(mediaDir, safeName)
                                resolver.openInputStream(docUri)?.use { input ->
                                    FileOutputStream(target).use { output ->
                                        input.copyTo(output)
                                    }
                                }
                                if (target.exists() && target.length() > 0L) {
                                    imported++
                                }
                            } catch (_: Exception) {
                            }
                        }
                    }
                }
            }
        }

        val total = mediaDir.listFiles()?.size ?: 0
        return MediaImportResult(importedCount = imported, totalCachedCount = total)
    }

    /**
     * Extrae únicamente los archivos multimedia de un paquete .colpkg / .apkg hacia anki_media_cache
     * manteniendo intacta la sesión automática vía API.
     */
    fun importMediaFromPackageUri(context: Context, uri: Uri): MediaImportResult {
        val mediaDir = getPersistentMediaDir(context)
        val tempDir = File(context.cacheDir, "anki_media_import_tmp")
        if (tempDir.exists()) tempDir.deleteRecursively()
        tempDir.mkdirs()

        val rawZip = File(tempDir, "pkg.zip")
        context.contentResolver.openInputStream(uri)?.use { input ->
            FileOutputStream(rawZip).use { output ->
                input.copyTo(output)
            }
        } ?: throw IllegalStateException("No se pudo abrir el archivo seleccionado.")

        val mediaJsonFile = File(tempDir, "media_map.json")
        val numberedDir = File(tempDir, "numbered")
        numberedDir.mkdirs()
        var hasV3Zstd = false

        try {
            ZipInputStream(FileInputStream(rawZip)).use { zis ->
                var entry = zis.nextEntry
                while (entry != null) {
                    val name = entry.name
                    if (!entry.isDirectory) {
                        when {
                            name == "collection.anki21b" -> hasV3Zstd = true
                            name == "media" -> FileOutputStream(mediaJsonFile).use { zis.copyTo(it) }
                            name.isNotEmpty() && name.all { it.isDigit() } -> {
                                FileOutputStream(File(numberedDir, name)).use { zis.copyTo(it) }
                            }
                        }
                    }
                    zis.closeEntry()
                    entry = zis.nextEntry
                }
            }

            var imported = 0
            var note: String? = null
            if (mediaJsonFile.exists()) {
                val jsonText = mediaJsonFile.readText().trim()
                if (jsonText.startsWith("{")) {
                    val map = JSONObject(jsonText)
                    val keys = map.keys()
                    while (keys.hasNext()) {
                        val idx = keys.next()
                        val safeName = File(map.optString(idx, "")).name
                        val src = File(numberedDir, idx)
                        if (safeName.isNotEmpty() && src.exists()) {
                            src.copyTo(File(mediaDir, safeName), overwrite = true)
                            imported++
                        }
                    }
                } else if (hasV3Zstd) {
                    note = "El paquete usa compresión v3 (zstd). Exporta marcando 'Soporte para versiones anteriores de Anki' o importa la carpeta collection.media."
                }
            } else if (hasV3Zstd) {
                note = "El paquete usa formato v3 sin mapa JSON legible. Exporta en modo compatible anterior o importa la carpeta de medios."
            }

            val total = mediaDir.listFiles()?.size ?: 0
            return MediaImportResult(importedCount = imported, totalCachedCount = total, note = note)
        } finally {
            tempDir.deleteRecursively()
        }
    }

    /**
     * Lista los mazos disponibles en la colección (compatible con esquema clásico y moderno).
     */
    fun getDecks(db: SQLiteDatabase): List<DeckInfo> {
        val result = mutableListOf<DeckInfo>()
        // 1. Esquema moderno (tabla decks separada)
        try {
            db.rawQuery("SELECT id, name FROM decks ORDER BY name ASC", null).use { c ->
                val idIdx = c.getColumnIndex("id")
                val nameIdx = c.getColumnIndex("name")
                while (c.moveToNext()) {
                    val name = c.getString(nameIdx).replace("\u001F", "::")
                    result.add(DeckInfo(c.getLong(idIdx), name))
                }
            }
            if (result.isNotEmpty()) return result
        } catch (_: Exception) {
            // Intentar esquema clásico JSON en tabla col
        }

        // 2. Esquema clásico (JSON en col.decks)
        try {
            db.rawQuery("SELECT decks FROM col LIMIT 1", null).use { c ->
                if (c.moveToFirst()) {
                    val json = JSONObject(c.getString(0))
                    val keys = json.keys()
                    while (keys.hasNext()) {
                        val key = keys.next()
                        val obj = json.optJSONObject(key)
                        val name = obj?.optString("name", "") ?: ""
                        val did = key.toLongOrNull()
                        if (did != null && name.isNotEmpty()) {
                            result.add(DeckInfo(did, name))
                        }
                    }
                }
            }
        } catch (_: Exception) {
        }

        return result.sortedBy { it.name.lowercase() }
    }

    /**
     * Recupera los IDs únicos de tarjetas estudiadas hoy desde revlog en modo solo lectura.
     */
    fun getStudiedCardsToday(
        db: SQLiteDatabase,
        startDayMs: Long,
        order: String = "chronological",
        deckId: Long? = null
    ): List<Long> {
        val cardIds = mutableListOf<Long>()
        val direction = if (order == "reverse") "DESC" else "ASC"

        val cursor: Cursor = if (deckId != null) {
            val query = """
                SELECT r.cid
                FROM revlog r
                JOIN cards c ON r.cid = c.id
                WHERE r.id >= ? AND c.did = ?
                GROUP BY r.cid
                ORDER BY MIN(r.id) $direction
            """.trimIndent()
            db.rawQuery(query, arrayOf(startDayMs.toString(), deckId.toString()))
        } else {
            val query = """
                SELECT cid
                FROM revlog
                WHERE id >= ?
                GROUP BY cid
                ORDER BY MIN(id) $direction
            """.trimIndent()
            db.rawQuery(query, arrayOf(startDayMs.toString()))
        }

        cursor.use {
            while (it.moveToNext()) {
                cardIds.add(it.getLong(0))
            }
        }

        return if (order == "random") cardIds.shuffled() else cardIds
    }

    /**
     * Recupera los IDs de tarjetas que tuvieron calificación Again (1) o Hard (2) hoy (solo lectura).
     */
    fun getFailedCardIdsToday(db: SQLiteDatabase, startDayMs: Long): Set<Long> {
        val result = mutableSetOf<Long>()
        try {
            db.rawQuery(
                "SELECT DISTINCT cid FROM revlog WHERE id >= ? AND ease IN (1, 2)",
                arrayOf(startDayMs.toString())
            ).use { c ->
                while (c.moveToNext()) {
                    result.add(c.getLong(0))
                }
            }
        } catch (_: Exception) {
        }
        return result
    }

    /**
     * Extrae los nombres de archivo de etiquetas [sound:archivo.mp3].
     */
    fun extractSoundFiles(text: String): List<String> {
        val regex = Regex("""\[sound:([^\]]+)]""")
        return regex.findAll(text)
            .map { File(it.groupValues[1].trim()).name }
            .filter { it.isNotEmpty() }
            .distinct()
            .toList()
    }

    /**
     * Extrae nombres de imágenes de etiquetas <img src="...">.
     */
    fun extractImageFiles(html: String): List<String> {
        val regex = Regex("""<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']""", RegexOption.IGNORE_CASE)
        return regex.findAll(html)
            .map { File(it.groupValues[1].trim().substringBefore("?")).name }
            .filter { it.isNotEmpty() }
            .distinct()
            .toList()
    }

    /**
     * Convierte etiquetas [sound:archivo.mp3] y [anki:play:q:0] en botones SVG clicables
     * dentro del WebView (omitiendo pistas de silencio como _1sec.mp3).
     */
    fun replaceSoundTagsWithButtons(html: String): String {
        val soundRegex = Regex("""\[sound:([^\]]+)]""")
        val withSoundBtns = soundRegex.replace(html) { match ->
            val rawTarget = match.groupValues[1].trim()
            val safeName = File(rawTarget).name
            if (safeName.isEmpty() ||
                safeName.startsWith("_1sec", ignoreCase = true) ||
                safeName.startsWith("_silent", ignoreCase = true)
            ) {
                ""
            } else {
                val encoded = try {
                    URLEncoder.encode(safeName, "UTF-8")
                } catch (_: Exception) {
                    safeName
                }
                val title = safeName.replace("\"", "&quot;")
                buildReplayButtonHtml(href = "ankiplayfile:$encoded", title = "Reproducir $title")
            }
        }

        val ankiPlayRegex = Regex("""\[anki:play:([qa]):(\d+)]""", RegexOption.IGNORE_CASE)
        return ankiPlayRegex.replace(withSoundBtns) { match ->
            val side = match.groupValues[1].lowercase()
            val idx = match.groupValues[2]
            buildReplayButtonHtml(href = "ankiplayidx:$side:$idx", title = "Reproducir audio")
        }
    }

    private fun buildReplayButtonHtml(href: String, title: String): String {
        return """<a class="anki-day-replay-btn replay-button soundLink" href="$href" title="$title"><svg viewBox="0 0 64 64" width="38" height="38" aria-hidden="true"><circle cx="32" cy="32" r="29" fill="#374151" stroke="#60A5FA" stroke-width="3"/><polygon points="25,19 25,45 47,32" fill="#FFFFFF"/></svg></a>"""
    }

    /**
     * Procesa texto con sintaxis Cloze {{c1::oculto::pista}}.
     */
    fun renderClozeText(text: String, clozeOrdinal: Int = 1, reveal: Boolean = false): String {
        val regex = Regex("""\{\{c(\d+)::(.*?)(?:::([^}]*))?\}\}""")
        return regex.replace(text) { match ->
            val cNum = match.groupValues[1].toIntOrNull() ?: 1
            val hidden = match.groupValues[2]
            val hint = match.groupValues[3]
            if (cNum == clozeOrdinal) {
                if (!reveal) {
                    val label = if (hint.isNotBlank()) hint else "..."
                    "<span class=\"cloze-blank\">[$label]</span>"
                } else {
                    "<span class=\"cloze-revealed\">$hidden</span>"
                }
            } else {
                hidden
            }
        }
    }

    /**
     * Limpia etiquetas [sound:...] y HTML para lectura en voz alta (TTS).
     */
    fun toPlainSpeechText(html: String): String {
        val multilineIgnoreCase = setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)
        return html
            .replace(Regex("""\[sound:.*?]"""), " ")
            .replace(Regex("""\[anki:play:[^\]]*]"""), " ")
            .replace(Regex("""<style\b[^>]*>.*?</style>""", multilineIgnoreCase), " ")
            .replace(Regex("""<script\b[^>]*>.*?</script>""", multilineIgnoreCase), " ")
            .replace(Regex("""<[^>]*>"""), " ")
            .replace("&nbsp;", " ")
            .replace("&amp;", "&")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace(Regex("""\s+"""), " ")
            .trim()
    }

    /**
     * Recupera el contenido de la tarjeta uniendo cards y notes en modo solo lectura.
     */
    fun getCardContent(
        db: SQLiteDatabase,
        cardId: Long,
        deckNameMap: Map<Long, String> = emptyMap(),
        failedToday: Boolean = false
    ): CardContent? {
        val query = """
            SELECT c.id, c.did, c.ord, n.flds, n.mid
            FROM cards c
            JOIN notes n ON c.nid = n.id
            WHERE c.id = ?
        """.trimIndent()

        var content: CardContent? = null
        db.rawQuery(query, arrayOf(cardId.toString())).use { c ->
            if (c.moveToFirst()) {
                val did = c.getLong(c.getColumnIndexOrThrow("did"))
                val ord = c.getInt(c.getColumnIndexOrThrow("ord"))
                val mid = c.getLong(c.getColumnIndexOrThrow("mid"))
                val flds = c.getString(c.getColumnIndexOrThrow("flds"))
                val fields = flds.split("\u001F")

                val rawFront = fields.getOrNull(0)?.trim().orEmpty().ifEmpty { "Pregunta" }
                val rawRest = if (fields.size > 1) {
                    fields.drop(1).filter { it.isNotBlank() }.joinToString("<br><br>")
                } else {
                    ""
                }

                val isCloze = rawFront.contains(Regex("""\{\{c\d+::"""))
                val clozeOrd = ord + 1

                val frontRendered = if (isCloze) {
                    renderClozeText(rawFront, clozeOrd, reveal = false)
                } else {
                    rawFront
                }

                val backRendered = if (isCloze) {
                    val revealed = renderClozeText(rawFront, clozeOrd, reveal = true)
                    if (rawRest.isNotBlank()) "$revealed<hr id='answer'>$rawRest" else revealed
                } else {
                    if (rawRest.isNotBlank()) "$frontRendered<hr id='answer'>$rawRest" else frontRendered
                }

                val cleanFront = replaceSoundTagsWithButtons(frontRendered)
                val cleanBack = replaceSoundTagsWithButtons(backRendered)
                val css = getModelCss(db, mid)
                val deckName = deckNameMap[did] ?: "Colección Anki"

                val qAudio = extractSoundFiles(rawFront)
                val aAudio = extractSoundFiles(if (rawRest.isNotBlank()) rawRest else rawFront)
                val images = extractImageFiles("$rawFront $rawRest")

                content = CardContent(
                    id = cardId,
                    questionHtml = cleanFront,
                    answerHtml = cleanBack,
                    css = css,
                    plainQuestionText = toPlainSpeechText(rawFront),
                    plainAnswerText = toPlainSpeechText(if (rawRest.isNotBlank()) rawRest else rawFront),
                    questionAudioFiles = qAudio,
                    answerAudioFiles = aAudio,
                    imageFiles = images,
                    rawNoteFields = flds,
                    deckName = deckName,
                    isCloze = isCloze,
                    clozeOrdinal = clozeOrd,
                    failedToday = failedToday
                )
            }
        }
        return content
    }

    private fun getModelCss(db: SQLiteDatabase, modelId: Long): String {
        try {
            db.rawQuery("SELECT models FROM col LIMIT 1", null).use { c ->
                if (c.moveToFirst()) {
                    val modelsJson = JSONObject(c.getString(0))
                    val modelObj = modelsJson.optJSONObject(modelId.toString())
                    if (modelObj != null) {
                        return modelObj.optString("css", "")
                    }
                }
            }
        } catch (_: Exception) {
        }
        return ""
    }
}
