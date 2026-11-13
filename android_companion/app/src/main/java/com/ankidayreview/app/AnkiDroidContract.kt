package com.ankidayreview.app

import android.content.Context
import android.content.pm.PackageManager
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.net.Uri
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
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
        val clozeOrdinal: Int = 1
    )

    fun getPersistentMediaDir(context: Context): File {
        return File(context.filesDir, "anki_media_cache").apply {
            if (!exists()) mkdirs()
        }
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

            val noteIds = mutableListOf<Long>()
            val noteFieldsMap = mutableMapOf<Long, String>()
            val notesUri = Uri.parse("content://$ANKIDROID_AUTHORITY/notes")
            resolver.query(notesUri, null, "rated:1", null, null)?.use { c ->
                val idIdx = c.getColumnIndex("_id")
                val fldsIdx = c.getColumnIndex("flds")
                while (c.moveToNext()) {
                    if (idIdx >= 0) {
                        val nid = c.getLong(idIdx)
                        noteIds.add(nid)
                        if (fldsIdx >= 0) {
                            noteFieldsMap[nid] = c.getString(fldsIdx).orEmpty()
                        }
                    }
                }
            }

            val loadedCards = mutableListOf<CardContent>()
            for (noteId in noteIds) {
                val rawNoteFields = noteFieldsMap[noteId].orEmpty()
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

                        val cleanQ = rawQuestion.ifBlank { qSimple.ifBlank { noteFront.ifBlank { "Pregunta" } } }
                            .replace(Regex("""\[sound:.*?]"""), "")
                        val cleanA = rawAnswer.ifBlank { aPure.ifBlank { aSimple.ifBlank { cleanQ } } }
                            .replace(Regex("""\[sound:.*?]"""), "")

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
                                questionHtml = cleanQ,
                                answerHtml = cleanA,
                                css = "",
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
    fun getCardContent(db: SQLiteDatabase, cardId: Long, deckNameMap: Map<Long, String> = emptyMap()): CardContent? {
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

                val cleanFront = frontRendered.replace(Regex("""\[sound:.*?]"""), "")
                val cleanBack = backRendered.replace(Regex("""\[sound:.*?]"""), "")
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
                    clozeOrdinal = clozeOrd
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
