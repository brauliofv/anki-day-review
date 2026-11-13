package com.ankidayreview.app

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.media.MediaPlayer
import android.net.Uri
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileInputStream
import java.net.URLDecoder
import java.util.Locale

class MainActivity : ComponentActivity() {

    private var tts: TextToSpeech? = null
    private var ttsReady: Boolean = false
    private var ttsStatusText: String = "Inicializando motor TTS..."
    private var lastAudioLog: String = "Sin reproducciones aún"
    private var mediaPlayer: MediaPlayer? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        tts = TextToSpeech(this) { status ->
            ttsReady = (status == TextToSpeech.SUCCESS)
            ttsStatusText = if (ttsReady) {
                "TTS listo (SUCCESS)"
            } else {
                "TTS error init (código $status)"
            }
        }

        setContent {
            val darkTheme = isSystemInDarkTheme()
            val colorScheme = if (darkTheme) darkColorScheme() else lightColorScheme()
            MaterialTheme(colorScheme = colorScheme) {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    AnkiDayReviewApp(
                        onPlayAudio = { audioFiles, mediaDir, fallbackText ->
                            playCardAudio(audioFiles, mediaDir, fallbackText)
                        },
                        onPlayInlineAudio = { url, audioFiles, mediaDir, fallbackText ->
                            playInlineAudioUrl(url, audioFiles, mediaDir, fallbackText)
                        },
                        getAudioDiagnostics = {
                            "TTS: $ttsStatusText | Último audio: $lastAudioLog"
                        }
                    )
                }
            }
        }
    }

    private fun playCardAudio(audioFiles: List<String>, mediaDir: File?, fallbackText: String) {
        stopCurrentAudio()
        if (mediaDir != null && audioFiles.isNotEmpty()) {
            val existingFiles = audioFiles.mapNotNull { AnkiDroidContract.resolveMediaFile(mediaDir, it) }
            if (existingFiles.isNotEmpty()) {
                lastAudioLog = "MediaPlayer archivo real: ${existingFiles.joinToString { it.name }}"
                playSequentialFiles(existingFiles, 0)
                return
            } else {
                lastAudioLog = "Archivo(s) no hallado(s) en caché (${audioFiles.joinToString()}); usando TTS"
            }
        }
        speakText(fallbackText)
    }

    private fun playInlineAudioUrl(url: String, audioFiles: List<String>, mediaDir: File, fallbackText: String) {
        stopCurrentAudio()
        val targetName: String? = when {
            url.startsWith("ankiplayfile:", ignoreCase = true) -> {
                val raw = url.substringAfter(":")
                try {
                    URLDecoder.decode(raw, "UTF-8")
                } catch (_: Exception) {
                    raw
                }
            }
            url.startsWith("ankiplayidx:", ignoreCase = true) -> {
                val idx = url.substringAfterLast(":").toIntOrNull() ?: 0
                audioFiles.filterNot {
                    it.startsWith("_1sec", ignoreCase = true) || it.startsWith("_silent", ignoreCase = true)
                }.getOrNull(idx) ?: audioFiles.firstOrNull()
            }
            else -> audioFiles.firstOrNull()
        }

        if (!targetName.isNullOrBlank()) {
            val resolved = AnkiDroidContract.resolveMediaFile(mediaDir, targetName)
            if (resolved != null) {
                lastAudioLog = "MediaPlayer inline: ${resolved.name}"
                playSequentialFiles(listOf(resolved), 0)
                return
            }
            lastAudioLog = "Audio inline '$targetName' no hallado en caché; usando TTS"
            Toast.makeText(
                this,
                "Audio '$targetName' no está en caché. Impórtalo en Inicio → Medios.",
                Toast.LENGTH_SHORT
            ).show()
        }
        speakText(fallbackText)
    }

    private fun playSequentialFiles(files: List<File>, index: Int) {
        if (index >= files.size) return
        try {
            val player = MediaPlayer().apply {
                setDataSource(files[index].absolutePath)
                setOnCompletionListener {
                    it.release()
                    if (mediaPlayer === it) {
                        mediaPlayer = null
                    }
                    playSequentialFiles(files, index + 1)
                }
                setOnErrorListener { mp, what, extra ->
                    lastAudioLog = "Error MediaPlayer (what=$what, extra=$extra)"
                    mp.release()
                    if (mediaPlayer === mp) {
                        mediaPlayer = null
                    }
                    true
                }
                prepare()
                start()
            }
            mediaPlayer = player
        } catch (e: Exception) {
            lastAudioLog = "Excepción MediaPlayer: ${e.message}"
            mediaPlayer?.release()
            mediaPlayer = null
        }
    }

    private fun stopCurrentAudio() {
        try {
            mediaPlayer?.stop()
        } catch (_: Exception) {
        }
        mediaPlayer?.release()
        mediaPlayer = null
        tts?.stop()
    }

    private fun speakText(text: String) {
        if (text.isBlank()) {
            lastAudioLog = "Texto TTS vacío (nada que leer)"
            Toast.makeText(this, "No hay texto legible ni archivo de audio en caché.", Toast.LENGTH_SHORT).show()
            return
        }
        if (!ttsReady) {
            lastAudioLog = "TTS no listo ($ttsStatusText)"
            Toast.makeText(this, "Motor de voz ($ttsStatusText) no disponible.", Toast.LENGTH_SHORT).show()
            return
        }

        val hasJapanese = text.any { it in '\u3040'..'\u30FF' || it in '\u4E00'..'\u9FAF' }
        val hasSpanishAccents = text.any { it in "áéíóúñüÁÉÍÓÚÑÜ¿¡" }
        val asciiLetters = text.count { it in 'a'..'z' || it in 'A'..'Z' }
        val locale = when {
            hasJapanese -> Locale.JAPANESE
            !hasSpanishAccents && asciiLetters >= 2 -> Locale.US
            else -> Locale.forLanguageTag("es-ES")
        }

        var langRes = tts?.setLanguage(locale) ?: TextToSpeech.LANG_NOT_SUPPORTED
        var usedLocale = locale
        if (langRes == TextToSpeech.LANG_MISSING_DATA || langRes == TextToSpeech.LANG_NOT_SUPPORTED) {
            usedLocale = Locale.getDefault()
            langRes = tts?.setLanguage(usedLocale) ?: TextToSpeech.LANG_NOT_SUPPORTED
        }

        val speakRes = tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "anki_day_review_tts")
        lastAudioLog = "TTS locale=${usedLocale.toLanguageTag()} langRes=$langRes speakRes=$speakRes text='${text.take(40)}'"
    }

    override fun onDestroy() {
        stopCurrentAudio()
        tts?.shutdown()
        super.onDestroy()
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AnkiDayReviewApp(
    onPlayAudio: (List<String>, File?, String) -> Unit,
    onPlayInlineAudio: (String, List<String>, File, String) -> Unit,
    getAudioDiagnostics: () -> String
) {
    val context = LocalContext.current
    val systemDark = isSystemInDarkTheme()
    val scope = rememberCoroutineScope()

    var ankiStatus by remember { mutableStateOf(AnkiDroidContract.detectAnkiDroid(context)) }
    var connectionMode by remember { mutableStateOf<String?>(null) } // "api" | "file"
    var apiCardsById by remember { mutableStateOf<Map<Long, AnkiDroidContract.CardContent>>(emptyMap()) }

    var sessionManager by remember { mutableStateOf<ReviewSessionManager?>(null) }
    var sessionRevision by remember { mutableIntStateOf(0) }
    var currentCardContent by remember { mutableStateOf<AnkiDroidContract.CardContent?>(null) }
    var isReviewing by remember { mutableStateOf(false) }
    var isLoading by remember { mutableStateOf(false) }
    var showAuditDialog by remember { mutableStateOf(false) }
    var activeDb by remember { mutableStateOf<SQLiteDatabase?>(null) }
    var mediaDir by remember { mutableStateOf(AnkiDroidContract.getPersistentMediaDir(context)) }
    var cachedMediaCount by remember { mutableIntStateOf(mediaDir.listFiles()?.size ?: 0) }
    var decks by remember { mutableStateOf<List<AnkiDroidContract.DeckInfo>>(emptyList()) }
    var deckNameMap by remember { mutableStateOf<Map<Long, String>>(emptyMap()) }
    var selectedDeckId by remember { mutableStateOf<Long?>(null) }
    var selectedOrder by remember { mutableStateOf("chronological") }
    var availableCount by remember { mutableStateOf<Int?>(null) }
    var sourceSummary by remember { mutableStateOf<String?>(null) }
    var apiErrorMsg by remember { mutableStateOf<String?>(null) }
    var isDarkCardMode by remember { mutableStateOf(systemDark) }
    var deckMenuExpanded by remember { mutableStateOf(false) }

    fun getCardById(cardId: Long): AnkiDroidContract.CardContent? {
        return apiCardsById[cardId] ?: activeDb?.let {
            AnkiDroidContract.getCardContent(it, cardId, deckNameMap)
        }
    }

    fun reloadStudiedCardsFromDb(db: SQLiteDatabase, deckId: Long?, order: String, names: Map<Long, String> = deckNameMap) {
        val cutoffMs = AnkiDroidContract.calculateDayCutoffMs()
        val cardIds = AnkiDroidContract.getStudiedCardsToday(db, cutoffMs, order = order, deckId = deckId)
        availableCount = cardIds.size
        apiCardsById = emptyMap()
        if (cardIds.isNotEmpty()) {
            val mgr = ReviewSessionManager(cardIds)
            sessionManager = mgr
            sessionRevision++
            val firstCid = mgr.getCurrentCardId()
            currentCardContent = if (firstCid != null) {
                AnkiDroidContract.getCardContent(db, firstCid, names)
            } else null
        } else {
            sessionManager = null
            currentCardContent = null
            sessionRevision++
        }
    }

    fun loadFromAnkiDroidApi(deckId: Long?, order: String, quietIfEmpty: Boolean = false) {
        scope.launch {
            isLoading = true
            apiErrorMsg = null
            try {
                val result = withContext(Dispatchers.IO) {
                    AnkiDroidContract.queryTodayCardsFromAnkiDroidApi(
                        context = context,
                        order = order,
                        deckId = deckId
                    )
                }
                activeDb?.close()
                activeDb = null
                mediaDir = AnkiDroidContract.getPersistentMediaDir(context)
                connectionMode = "api"
                sourceSummary = "Conexión directa con AnkiDroid (Solo Lectura)"
                decks = result.decks
                deckNameMap = result.decks.associate { it.id to it.name }
                apiCardsById = result.cards.associateBy { it.id }

                val cardIds = result.cards.map { it.id }
                availableCount = cardIds.size
                if (cardIds.isNotEmpty()) {
                    val mgr = ReviewSessionManager(cardIds)
                    sessionManager = mgr
                    sessionRevision++
                    currentCardContent = result.cards.first()
                } else {
                    sessionManager = null
                    currentCardContent = null
                    sessionRevision++
                    if (!quietIfEmpty) {
                        Toast.makeText(
                            context,
                            "Aún no hay tarjetas estudiadas hoy en AnkiDroid.",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                }
            } catch (e: Exception) {
                apiErrorMsg = e.message
                if (!quietIfEmpty) {
                    Toast.makeText(
                        context,
                        e.message ?: "No se pudo consultar AnkiDroid.",
                        Toast.LENGTH_LONG
                    ).show()
                }
            } finally {
                isLoading = false
            }
        }
    }

    val ankiPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        ankiStatus = AnkiDroidContract.detectAnkiDroid(context)
        if (granted) {
            selectedDeckId = null
            loadFromAnkiDroidApi(null, selectedOrder)
        } else {
            apiErrorMsg = "Permiso no concedido. Puedes concederlo o cargar un respaldo .colpkg abajo."
        }
    }

    // Detección automática al abrir la app
    LaunchedEffect(Unit) {
        val status = AnkiDroidContract.detectAnkiDroid(context)
        ankiStatus = status
        if (status.hasProvider && status.hasPermission) {
            loadFromAnkiDroidApi(null, selectedOrder, quietIfEmpty = true)
        }
    }

    val filePickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri != null) {
            scope.launch {
                isLoading = true
                apiErrorMsg = null
                try {
                    val result = withContext(Dispatchers.IO) {
                        activeDb?.close()
                        val extracted = AnkiDroidContract.extractCollectionFromUri(context, uri)
                        // Apertura estrictamente en SOLO LECTURA (SQLiteDatabase.OPEN_READONLY)
                        val db = SQLiteDatabase.openDatabase(
                            extracted.dbFile.absolutePath,
                            null,
                            SQLiteDatabase.OPEN_READONLY
                        )
                        val loadedDecks = AnkiDroidContract.getDecks(db)
                        Triple(extracted, db, loadedDecks)
                    }
                    val (extracted, db, loadedDecks) = result
                    mediaDir = extracted.mediaDir
                    cachedMediaCount = mediaDir.listFiles()?.size ?: 0
                    sourceSummary = extracted.sourceType
                    connectionMode = "file"
                    activeDb = db
                    decks = loadedDecks
                    val names = loadedDecks.associate { it.id to it.name }
                    deckNameMap = names
                    selectedDeckId = null

                    reloadStudiedCardsFromDb(db, null, selectedOrder, names)

                    if ((availableCount ?: 0) == 0) {
                        Toast.makeText(
                            context,
                            "No se encontraron tarjetas estudiadas hoy en esta colección.",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                } catch (e: Exception) {
                    Toast.makeText(
                        context,
                        "Error al abrir la colección: ${e.message}",
                        Toast.LENGTH_LONG
                    ).show()
                } finally {
                    isLoading = false
                }
            }
        }
    }

    val mediaFolderPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocumentTree()
    ) { treeUri: Uri? ->
        if (treeUri != null) {
            scope.launch {
                isLoading = true
                try {
                    val res = withContext(Dispatchers.IO) {
                        AnkiDroidContract.importMediaFromFolderTree(context, treeUri)
                    }
                    cachedMediaCount = res.totalCachedCount
                    Toast.makeText(
                        context,
                        "Se importaron ${res.importedCount} archivo(s). Total en caché: ${res.totalCachedCount}",
                        Toast.LENGTH_LONG
                    ).show()
                } catch (e: Exception) {
                    Toast.makeText(
                        context,
                        "No se pudo importar la carpeta: ${e.message}",
                        Toast.LENGTH_LONG
                    ).show()
                } finally {
                    isLoading = false
                }
            }
        }
    }

    val mediaPackagePickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { pkgUri: Uri? ->
        if (pkgUri != null) {
            scope.launch {
                isLoading = true
                try {
                    val res = withContext(Dispatchers.IO) {
                        AnkiDroidContract.importMediaFromPackageUri(context, pkgUri)
                    }
                    cachedMediaCount = res.totalCachedCount
                    val msg = res.note ?: "Se importaron ${res.importedCount} medio(s). Caché total: ${res.totalCachedCount}"
                    Toast.makeText(context, msg, Toast.LENGTH_LONG).show()
                } catch (e: Exception) {
                    Toast.makeText(
                        context,
                        "Error al extraer medios: ${e.message}",
                        Toast.LENGTH_LONG
                    ).show()
                } finally {
                    isLoading = false
                }
            }
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            activeDb?.close()
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .padding(16.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        // Encabezado + distintivo de seguridad
        Text(
            text = "Anki Day Review",
            fontSize = 22.sp,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.primary
        )
        Text(
            text = "Repaso adicional seguro (Modo Solo Lectura • 0 cambios FSRS/SM-2)",
            fontSize = 11.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(bottom = 12.dp)
        )

        if (!isReviewing) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                // Tarjeta 1: Conexión automática con AnkiDroid instalado
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f)
                    )
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            text = if (ankiStatus.hasProvider) {
                                "✅ AnkiDroid detectado en este teléfono"
                            } else if (ankiStatus.isInstalled) {
                                "⚠️ AnkiDroid instalado (API no visible)"
                            } else {
                                "ℹ️ AnkiDroid no detectado automáticamente"
                            },
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp
                        )
                        Spacer(modifier = Modifier.height(6.dp))

                        if (ankiStatus.hasProvider) {
                            if (!ankiStatus.hasPermission) {
                                Text(
                                    text = "Concede el permiso de AnkiDroid en 1 toque para cargar automáticamente las tarjetas que estudiaste hoy (solo lectura).",
                                    fontSize = 12.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                Spacer(modifier = Modifier.height(10.dp))
                                Button(
                                    onClick = { ankiPermissionLauncher.launch(AnkiDroidContract.ANKIDROID_PERMISSION) },
                                    enabled = !isLoading,
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text("Conectar con AnkiDroid (Dar permiso)", fontWeight = FontWeight.Bold)
                                }
                            } else {
                                Text(
                                    text = "Permiso concedido. Sincroniza tus tarjetas estudiadas hoy directamente desde AnkiDroid sin exportar archivos.",
                                    fontSize = 12.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                Spacer(modifier = Modifier.height(10.dp))
                                Button(
                                    onClick = { loadFromAnkiDroidApi(selectedDeckId, selectedOrder) },
                                    enabled = !isLoading,
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    if (isLoading && connectionMode != "file") {
                                        CircularProgressIndicator(
                                            modifier = Modifier.size(18.dp),
                                            strokeWidth = 2.dp,
                                            color = MaterialTheme.colorScheme.onPrimary
                                        )
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Text("Sincronizando con AnkiDroid...")
                                    } else {
                                        Text("🔄 Actualizar tarjetas de hoy", fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        } else {
                            Text(
                                text = "Puedes cargar un respaldo .colpkg o collection.anki2 abajo, o verificar en AnkiDroid → Ajustes → Avanzado → Habilitar API de AnkiDroid.",
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Spacer(modifier = Modifier.height(6.dp))
                            TextButton(onClick = {
                                val updated = AnkiDroidContract.detectAnkiDroid(context)
                                ankiStatus = updated
                                if (updated.hasProvider && updated.hasPermission) {
                                    loadFromAnkiDroidApi(selectedDeckId, selectedOrder)
                                }
                            }) {
                                Text("🔄 Volver a detectar AnkiDroid", fontSize = 12.sp)
                            }
                        }

                        if (apiErrorMsg != null) {
                            Spacer(modifier = Modifier.height(8.dp))
                            Text(
                                text = apiErrorMsg!!,
                                fontSize = 11.sp,
                                color = MaterialTheme.colorScheme.error
                            )
                        }
                    }
                }

                // Tarjeta de filtros, conteo e inicio de repaso (si hay conexión activa)
                if (connectionMode != null) {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp)
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            if (sourceSummary != null) {
                                Text(
                                    text = "Origen: $sourceSummary",
                                    fontSize = 11.sp,
                                    color = MaterialTheme.colorScheme.primary
                                )
                            }

                            if (decks.isNotEmpty()) {
                                Spacer(modifier = Modifier.height(10.dp))
                                val currentDeckLabel = selectedDeckId?.let { deckNameMap[it] } ?: "Todos los mazos"
                                ExposedDropdownMenuBox(
                                    expanded = deckMenuExpanded,
                                    onExpandedChange = { deckMenuExpanded = !deckMenuExpanded }
                                ) {
                                    OutlinedTextField(
                                        value = currentDeckLabel,
                                        onValueChange = {},
                                        readOnly = true,
                                        label = { Text("Filtrar por mazo") },
                                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = deckMenuExpanded) },
                                        modifier = Modifier
                                            .menuAnchor()
                                            .fillMaxWidth()
                                    )
                                    ExposedDropdownMenu(
                                        expanded = deckMenuExpanded,
                                        onDismissRequest = { deckMenuExpanded = false }
                                    ) {
                                        DropdownMenuItem(
                                            text = { Text("Todos los mazos") },
                                            onClick = {
                                                selectedDeckId = null
                                                deckMenuExpanded = false
                                                if (connectionMode == "api") {
                                                    loadFromAnkiDroidApi(null, selectedOrder, quietIfEmpty = true)
                                                } else {
                                                    activeDb?.let { reloadStudiedCardsFromDb(it, null, selectedOrder) }
                                                }
                                            }
                                        )
                                        decks.forEach { deck ->
                                            DropdownMenuItem(
                                                text = { Text(deck.name) },
                                                onClick = {
                                                    selectedDeckId = deck.id
                                                    deckMenuExpanded = false
                                                    if (connectionMode == "api") {
                                                        loadFromAnkiDroidApi(deck.id, selectedOrder, quietIfEmpty = true)
                                                    } else {
                                                        activeDb?.let { reloadStudiedCardsFromDb(it, deck.id, selectedOrder) }
                                                    }
                                                }
                                            )
                                        }
                                    }
                                }
                            }

                            Spacer(modifier = Modifier.height(12.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                listOf(
                                    "chronological" to "Orden",
                                    "reverse" to "Inverso",
                                    "random" to "Aleatorio"
                                ).forEach { (key, label) ->
                                    FilterChip(
                                        selected = selectedOrder == key,
                                        onClick = {
                                            selectedOrder = key
                                            if (connectionMode == "api") {
                                                loadFromAnkiDroidApi(selectedDeckId, key, quietIfEmpty = true)
                                            } else {
                                                activeDb?.let { reloadStudiedCardsFromDb(it, selectedDeckId, key) }
                                            }
                                        },
                                        label = { Text(label, fontSize = 12.sp) },
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                            }

                            if (availableCount != null) {
                                Spacer(modifier = Modifier.height(14.dp))
                                Text(
                                    text = "Tarjetas estudiadas hoy: $availableCount",
                                    fontSize = 18.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if ((availableCount ?: 0) > 0) Color(0xFF10B981) else MaterialTheme.colorScheme.error
                                )

                                if ((availableCount ?: 0) > 0) {
                                    Spacer(modifier = Modifier.height(12.dp))
                                    Button(
                                        onClick = { isReviewing = true },
                                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF2563EB)),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Text("Repasar tarjetas de hoy", fontWeight = FontWeight.Bold, color = Color.White)
                                    }
                                }
                            }
                        }
                    }
                }

                // Tarjeta 2: Caché local de imágenes y audios .mp3 + apertura manual opcional
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            text = "Imágenes y audios .mp3 locales",
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 13.sp
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = "Caché actual: $cachedMediaCount archivo(s). Por seguridad de Android, AnkiDroid no comparte imágenes ni MP3 por API; impórtalos una vez para verlos también en modo automático.",
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(modifier = Modifier.height(10.dp))

                        OutlinedButton(
                            onClick = { mediaFolderPickerLauncher.launch(null) },
                            enabled = !isLoading,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("📁 Importar carpeta de medios (collection.media)")
                        }

                        Spacer(modifier = Modifier.height(8.dp))

                        OutlinedButton(
                            onClick = { mediaPackagePickerLauncher.launch(arrayOf("*/*")) },
                            enabled = !isLoading,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("📦 Importar medios de .colpkg / .apkg (heredado)")
                        }

                        Spacer(modifier = Modifier.height(8.dp))

                        TextButton(
                            onClick = { filePickerLauncher.launch(arrayOf("*/*")) },
                            enabled = !isLoading,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Abrir colección manual (collection.anki2 / .colpkg)", fontSize = 12.sp)
                        }
                    }
                }

                // Pie de página con versión y fecha de compilación
                Text(
                    text = "Versión ${BuildConfig.VERSION_NAME} (comp. ${BuildConfig.VERSION_CODE}) • ${BuildConfig.BUILD_DATE}",
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier
                        .align(Alignment.CenterHorizontally)
                        .padding(top = 4.dp, bottom = 8.dp)
                )
            }
        } else {
            // Leer sessionRevision asegura recomposición inmediata tras cada transición del SessionManager
            val rev = sessionRevision
            val manager = sessionManager
            val card = currentCardContent
            if (manager != null && card != null && rev >= 0) {
                val isRevealed = manager.isAnswerRevealed
                // Barra superior de progreso + tema + Auditoría + Audio/TTS
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "${manager.progressText} • ${card.deckName}",
                        fontWeight = FontWeight.Bold,
                        fontSize = 12.sp,
                        maxLines = 2,
                        modifier = Modifier.weight(1f)
                    )
                    TextButton(
                        onClick = { showAuditDialog = true },
                        contentPadding = PaddingValues(horizontal = 6.dp)
                    ) {
                        Text("🔍", fontSize = 13.sp)
                    }
                    TextButton(
                        onClick = { isDarkCardMode = !isDarkCardMode },
                        contentPadding = PaddingValues(horizontal = 6.dp)
                    ) {
                        Text(if (isDarkCardMode) "☀️" else "🌙", fontSize = 13.sp)
                    }
                    TextButton(
                        onClick = {
                            val audioList = if (isRevealed) card.answerAudioFiles else card.questionAudioFiles
                            val txt = if (isRevealed) card.plainAnswerText else card.plainQuestionText
                            onPlayAudio(audioList, mediaDir, txt)
                        },
                        contentPadding = PaddingValues(horizontal = 6.dp)
                    ) {
                        Text("🔊 Audio", fontSize = 12.sp)
                    }
                }

                Spacer(modifier = Modifier.height(8.dp))

                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f),
                    shape = RoundedCornerShape(14.dp),
                    elevation = CardDefaults.cardElevation(defaultElevation = 3.dp)
                ) {
                    val bodyHtml = if (isRevealed) card.answerHtml else card.questionHtml
                    val fullHtml = buildCardHtmlDocument(
                        bodyHtml = bodyHtml,
                        customCss = card.css,
                        darkMode = isDarkCardMode
                    )

                    AnkiCardWebView(
                        htmlContent = fullHtml,
                        mediaDir = mediaDir,
                        onInlineSoundClick = { url ->
                            val audioList = if (isRevealed) card.answerAudioFiles else card.questionAudioFiles
                            val txt = if (isRevealed) card.plainAnswerText else card.plainQuestionText
                            onPlayInlineAudio(url, audioList, mediaDir, txt)
                        },
                        modifier = Modifier.fillMaxSize()
                    )
                }

                if (showAuditDialog) {
                    val cachedFilesCount = mediaDir.listFiles()?.size ?: 0
                    val imgStatus = if (card.imageFiles.isEmpty()) {
                        "Ninguna detectada"
                    } else {
                        card.imageFiles.joinToString("\n") { name ->
                            val ok = AnkiDroidContract.resolveMediaFile(mediaDir, name) != null
                            "  • $name (${if (ok) "encontrada" else "NO encontrada en caché"})"
                        }
                    }
                    val allAudio = (card.questionAudioFiles + card.answerAudioFiles).distinct()
                    val audioStatus = if (allAudio.isEmpty()) {
                        "Ninguno [sound:...] detectado"
                    } else {
                        allAudio.joinToString("\n") { name ->
                            val ok = AnkiDroidContract.resolveMediaFile(mediaDir, name) != null
                            "  • $name (${if (ok) "encontrado" else "NO encontrado en caché"})"
                        }
                    }

                    val reportText = buildString {
                        appendLine("=== AUDITORÍA ANKI DAY REVIEW (ANDROID) ===")
                        appendLine("Versión: ${BuildConfig.VERSION_NAME} (${BuildConfig.BUILD_DATE})")
                        appendLine("Modo: ${connectionMode ?: "desconocido"} | Card ID: ${card.id}")
                        appendLine("Mazo: ${card.deckName} | Cara: ${if (isRevealed) "RESPUESTA" else "PREGUNTA"}")
                        appendLine("CSS del modelo: ${card.css.length} chars")
                        appendLine("Caché multimedia (${mediaDir.absolutePath}): $cachedFilesCount archivo(s)")
                        appendLine()
                        appendLine("--- IMÁGENES ---")
                        appendLine(imgStatus)
                        appendLine()
                        appendLine("--- AUDIOS [sound:...] ---")
                        appendLine(audioStatus)
                        appendLine()
                        appendLine("--- MOTOR AUDIO / TTS ---")
                        appendLine(getAudioDiagnostics())
                        appendLine("Texto TTS pregunta: ${card.plainQuestionText}")
                        appendLine("Texto TTS respuesta: ${card.plainAnswerText}")
                        appendLine()
                        appendLine("--- CAMPOS CRUDOS (note.flds) ---")
                        appendLine(card.rawNoteFields.replace("\u001F", " | ").ifBlank { "(vacío)" })
                        appendLine()
                        appendLine("--- CSS MODELO ---")
                        appendLine(card.css.take(1200).ifBlank { "(vacío)" })
                        appendLine()
                        appendLine("--- HTML PREGUNTA ---")
                        appendLine(card.questionHtml.take(1500))
                        appendLine()
                        appendLine("--- HTML RESPUESTA ---")
                        appendLine(card.answerHtml.take(1500))
                    }

                    AlertDialog(
                        onDismissRequest = { showAuditDialog = false },
                        title = { Text("🔍 Auditoría de Tarjeta", fontSize = 16.sp, fontWeight = FontWeight.Bold) },
                        text = {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(max = 380.dp)
                                    .verticalScroll(rememberScrollState())
                            ) {
                                Text(
                                    text = reportText,
                                    fontSize = 11.sp,
                                    fontFamily = FontFamily.Monospace,
                                    lineHeight = 15.sp
                                )
                            }
                        },
                        confirmButton = {
                            Button(onClick = {
                                val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                clipboard.setPrimaryClip(ClipData.newPlainText("AnkiDayReview Auditoría", reportText))
                                Toast.makeText(context, "Reporte copiado al portapapeles", Toast.LENGTH_SHORT).show()
                            }) {
                                Text("📋 Copiar")
                            }
                        },
                        dismissButton = {
                            TextButton(onClick = { showAuditDialog = false }) {
                                Text("Cerrar")
                            }
                        }
                    )
                }

                Spacer(modifier = Modifier.height(12.dp))

                // Controles de navegación SIN botones de calificación oficial
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedButton(
                        onClick = {
                            if (manager.previousCard()) {
                                val cid = manager.getCurrentCardId()
                                if (cid != null) {
                                    currentCardContent = getCardById(cid)
                                }
                                sessionRevision++
                            }
                        },
                        enabled = manager.hasPrevious
                    ) {
                        Text("◀")
                    }

                    if (!isRevealed) {
                        Button(
                            onClick = {
                                manager.revealAnswer()
                                sessionRevision++
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF2563EB)),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text("Mostrar respuesta", color = Color.White, fontWeight = FontWeight.Bold)
                        }
                    } else {
                        Button(
                            onClick = {
                                if (manager.nextCard()) {
                                    val cid = manager.getCurrentCardId()
                                    if (cid != null) {
                                        currentCardContent = getCardById(cid)
                                    }
                                    sessionRevision++
                                } else {
                                    isReviewing = false
                                }
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF059669)),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text(
                                text = if (manager.hasNext) "Siguiente ▶" else "Terminar",
                                color = Color.White,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }

                    TextButton(onClick = { isReviewing = false }) {
                        Text("Salir")
                    }
                }
            }
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun AnkiCardWebView(
    htmlContent: String,
    mediaDir: File,
    onInlineSoundClick: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val currentSoundHandler by rememberUpdatedState(onInlineSoundClick)
    val currentMediaDir by rememberUpdatedState(mediaDir)
    val baseUrl = "https://anki.local/"

    AndroidView(
        modifier = modifier,
        factory = { ctx ->
            WebView(ctx).apply {
                settings.javaScriptEnabled = false
                settings.allowFileAccess = true
                settings.builtInZoomControls = false
                webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                        val url = request?.url?.toString().orEmpty()
                        if (url.startsWith("ankiplayfile:", ignoreCase = true) ||
                            url.startsWith("ankiplayidx:", ignoreCase = true) ||
                            url.startsWith("playsound:", ignoreCase = true) ||
                            url.startsWith("sound:", ignoreCase = true) ||
                            url.startsWith("ankiplay:", ignoreCase = true) ||
                            url.contains("play", ignoreCase = true)
                        ) {
                            currentSoundHandler(url)
                            return true
                        }
                        return false
                    }

                    override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse? {
                        val uri = request?.url ?: return null
                        val isLocalHost = uri.host == "anki.local" || uri.host == "127.0.0.1" || uri.host == "localhost"
                        val isFileScheme = uri.scheme == "file"
                        if (!isLocalHost && !isFileScheme) return null

                        val rawName = uri.lastPathSegment ?: return null
                        val decodedName = try {
                            URLDecoder.decode(rawName, "UTF-8")
                        } catch (_: Exception) {
                            rawName
                        }
                        val candidate = AnkiDroidContract.resolveMediaFile(currentMediaDir, decodedName) ?: return null

                        val mime = when (candidate.extension.lowercase()) {
                            "jpg", "jpeg" -> "image/jpeg"
                            "png" -> "image/png"
                            "gif" -> "image/gif"
                            "webp" -> "image/webp"
                            "svg" -> "image/svg+xml"
                            "mp3" -> "audio/mpeg"
                            "ogg" -> "audio/ogg"
                            "wav" -> "audio/wav"
                            "m4a" -> "audio/mp4"
                            else -> "application/octet-stream"
                        }
                        return try {
                            WebResourceResponse(mime, null, FileInputStream(candidate))
                        } catch (_: Exception) {
                            null
                        }
                    }
                }
            }
        },
        update = { webView ->
            val cacheKey = "${mediaDir.absolutePath}|$htmlContent"
            if (webView.tag != cacheKey) {
                webView.tag = cacheKey
                webView.loadDataWithBaseURL(baseUrl, htmlContent, "text/html", "UTF-8", null)
            }
        }
    )
}

fun buildCardHtmlDocument(
    bodyHtml: String,
    customCss: String,
    darkMode: Boolean
): String {
    val nightCls = if (darkMode) "nightMode" else ""
    val bg = if (darkMode) "#1F2937" else "#FFFFFF"
    val fg = if (darkMode) "#F3F4F6" else "#111827"

    // Si el HTML viene completo desde AnkiDroid ContentProvider, extraer sus <style> y <body>
    val styleRegex = Regex("""<style\b[^>]*>(.*?)</style>""", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL))
    val embeddedStyles = styleRegex.findAll(bodyHtml).joinToString("\n") { it.groupValues[1] }
    val bodyMatch = Regex("""<body\b[^>]*>(.*?)</body>""", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)).find(bodyHtml)
    val cleanedBody = (bodyMatch?.groupValues?.get(1) ?: bodyHtml)
        .replace(styleRegex, "")
        .replace(Regex("""</?(?:html|head)\b[^>]*>""", RegexOption.IGNORE_CASE), "")
        .replace(Regex("""<!DOCTYPE[^>]*>""", RegexOption.IGNORE_CASE), "")
        .trim()

    return """
        <!DOCTYPE html>
        <html class="$nightCls">
        <head>
            <meta charset="utf-8" />
            <meta name="viewport" content="width=device-width, initial-scale=1.0" />
            <style>
                html, body {
                    background-color: $bg;
                    color: $fg;
                    margin: 0;
                    padding: 0;
                    min-height: 100%;
                }
                .card {
                    min-height: 100vh;
                    box-sizing: border-box;
                    padding: 20px;
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                    font-size: 20px;
                    line-height: 1.5;
                    text-align: center;
                    background-color: $bg;
                    color: $fg;
                }
                img {
                    max-width: 100% !important;
                    height: auto !important;
                    border-radius: 10px;
                }
                .anki-day-replay-btn {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    margin: 8px 6px;
                    text-decoration: none;
                    vertical-align: middle;
                    -webkit-tap-highlight-color: transparent;
                }
                .anki-day-replay-btn svg {
                    display: block;
                }
                hr#answer {
                    border: none;
                    border-top: 1px dashed #6B7280;
                    margin: 20px auto;
                    width: 85%;
                }
                .cloze-blank {
                    color: #60A5FA;
                    font-weight: bold;
                }
                .cloze-revealed {
                    color: #34D399;
                    font-weight: bold;
                    text-decoration: underline;
                }
                $embeddedStyles
                $customCss
            </style>
        </head>
        <body class="$nightCls">
            <div id="qa" class="card card1">
                $cleanedBody
            </div>
        </body>
        </html>
    """.trimIndent()
}
