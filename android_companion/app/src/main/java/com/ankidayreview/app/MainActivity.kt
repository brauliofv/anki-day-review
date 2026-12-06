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
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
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

private val AnkiTwilightDarkColorScheme = darkColorScheme(
    primary = Color(0xFFEA6A12),
    onPrimary = Color.White,
    primaryContainer = Color(0xFF231C14),
    onPrimaryContainer = Color(0xFFFDE68A),
    secondary = Color(0xFFFBBF24),
    onSecondary = Color(0xFF1A140B),
    secondaryContainer = Color(0xFF242834),
    onSecondaryContainer = Color(0xFFE6EAF2),
    tertiary = Color(0xFF10B981),
    onTertiary = Color(0xFF06281E),
    background = Color(0xFF0D0F12),
    onBackground = Color(0xFFF2F4F7),
    surface = Color(0xFF15181F),
    onSurface = Color(0xFFF2F4F7),
    surfaceVariant = Color(0xFF1C2029),
    onSurfaceVariant = Color(0xFF949BA8),
    outline = Color(0xFF2A303C)
)

private val AnkiDaylightLightColorScheme = lightColorScheme(
    primary = Color(0xFFEA6A12),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFFFF7ED),
    onPrimaryContainer = Color(0xFF9A3412),
    secondary = Color(0xFFD97706),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFEEF0F4),
    onSecondaryContainer = Color(0xFF1F242D),
    tertiary = Color(0xFF059669),
    onTertiary = Color.White,
    background = Color(0xFFF5F6F8),
    onBackground = Color(0xFF111418),
    surface = Color.White,
    onSurface = Color(0xFF111418),
    surfaceVariant = Color(0xFFEEF0F4),
    onSurfaceVariant = Color(0xFF5C6470),
    outline = Color(0xFFE2E6EC)
)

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
            val prefs = remember { getSharedPreferences("anki_day_review_prefs", Context.MODE_PRIVATE) }
            var isAppDarkTheme by remember {
                mutableStateOf(prefs.getBoolean("app_dark_theme", true))
            }
            val colorScheme = if (isAppDarkTheme) AnkiTwilightDarkColorScheme else AnkiDaylightLightColorScheme
            MaterialTheme(colorScheme = colorScheme) {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    AnkiDayReviewApp(
                        isAppDarkTheme = isAppDarkTheme,
                        onToggleAppTheme = { nextDark ->
                            isAppDarkTheme = nextDark
                            prefs.edit().putBoolean("app_dark_theme", nextDark).apply()
                        },
                        onPlayAudio = { audioFiles, mediaDir, fallbackText ->
                            playCardAudio(audioFiles, mediaDir, fallbackText)
                        },
                        onPlayInlineAudio = { url, audioFiles, mediaDir, fallbackText ->
                            playInlineAudioUrl(url, audioFiles, mediaDir, fallbackText)
                        },
                        onSpeakStory = { text, langCode ->
                            speakText(text, explicitLangCode = langCode)
                        },
                        onPlayAiAudioFile = { wavFile ->
                            playLocalWavFile(wavFile)
                        },
                        onStopAudio = {
                            stopCurrentAudio()
                        },
                        getAudioDiagnostics = {
                            "TTS: $ttsStatusText | Último audio: $lastAudioLog"
                        }
                    )
                }
            }
        }
    }

    private fun playLocalWavFile(wavFile: File) {
        stopCurrentAudio()
        if (wavFile.exists() && wavFile.length() > 0L) {
            lastAudioLog = "Voz IA servidor (${wavFile.name})"
            playSequentialFiles(listOf(wavFile), 0)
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

    private fun speakText(text: String, explicitLangCode: String? = null) {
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

        val locale = if (!explicitLangCode.isNullOrBlank()) {
            Locale.forLanguageTag(explicitLangCode)
        } else {
            val hasJapanese = text.any { it in '\u3040'..'\u30FF' || it in '\u4E00'..'\u9FAF' }
            val hasSpanishAccents = text.any { it in "áéíóúñüÁÉÍÓÚÑÜ¿¡" }
            val asciiLetters = text.count { it in 'a'..'z' || it in 'A'..'Z' }
            when {
                hasJapanese -> Locale.JAPANESE
                !hasSpanishAccents && asciiLetters >= 2 -> Locale.US
                else -> Locale.forLanguageTag("es-ES")
            }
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
    isAppDarkTheme: Boolean,
    onToggleAppTheme: (Boolean) -> Unit,
    onPlayAudio: (List<String>, File?, String) -> Unit,
    onPlayInlineAudio: (String, List<String>, File, String) -> Unit,
    onSpeakStory: (String, String?) -> Unit,
    onPlayAiAudioFile: (File) -> Unit,
    onStopAudio: () -> Unit,
    getAudioDiagnostics: () -> String
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var ankiStatus by remember { mutableStateOf(AnkiDroidContract.detectAnkiDroid(context)) }
    var connectionMode by remember { mutableStateOf<String?>(null) } // "api" | "file"
    var apiCardsById by remember { mutableStateOf<Map<Long, AnkiDroidContract.CardContent>>(emptyMap()) }
    var failedTodayCardIds by remember { mutableStateOf<Set<Long>>(emptySet()) }

    var sessionManager by remember { mutableStateOf<ReviewSessionManager?>(null) }
    var sessionRevision by remember { mutableIntStateOf(0) }
    var currentCardContent by remember { mutableStateOf<AnkiDroidContract.CardContent?>(null) }
    var isReviewing by remember { mutableStateOf(false) }
    var isContextualReading by remember { mutableStateOf(false) }
    var isLoading by remember { mutableStateOf(false) }
    var showAuditDialog by remember { mutableStateOf(false) }
    var activeDb by remember { mutableStateOf<SQLiteDatabase?>(null) }
    var mediaDir by remember { mutableStateOf(AnkiDroidContract.getPersistentMediaDir(context)) }
    var cachedMediaCount by remember { mutableIntStateOf(mediaDir.listFiles()?.size ?: 0) }
    val versionInfoText = remember { context.getString(R.string.app_version_info) }
    var decks by remember { mutableStateOf<List<AnkiDroidContract.DeckInfo>>(emptyList()) }
    var deckNameMap by remember { mutableStateOf<Map<Long, String>>(emptyMap()) }
    var selectedDeckId by remember { mutableStateOf<Long?>(null) }
    var selectedOrder by remember { mutableStateOf("chronological") }
    var availableCount by remember { mutableStateOf<Int?>(null) }
    var sourceSummary by remember { mutableStateOf<String?>(null) }
    var apiErrorMsg by remember { mutableStateOf<String?>(null) }
    var isDarkCardMode by remember { mutableStateOf(isAppDarkTheme) }
    var deckMenuExpanded by remember { mutableStateOf(false) }

    LaunchedEffect(isAppDarkTheme) {
        isDarkCardMode = isAppDarkTheme
    }

    fun getCardById(cardId: Long): AnkiDroidContract.CardContent? {
        return apiCardsById[cardId] ?: activeDb?.let {
            AnkiDroidContract.getCardContent(
                db = it,
                cardId = cardId,
                deckNameMap = deckNameMap,
                failedToday = cardId in failedTodayCardIds
            )
        }
    }

    fun reloadStudiedCardsFromDb(db: SQLiteDatabase, deckId: Long?, order: String, names: Map<Long, String> = deckNameMap) {
        val cutoffMs = AnkiDroidContract.calculateDayCutoffMs()
        val cardIds = AnkiDroidContract.getStudiedCardsToday(db, cutoffMs, order = order, deckId = deckId)
        val failedIds = AnkiDroidContract.getFailedCardIdsToday(db, cutoffMs)
        failedTodayCardIds = failedIds
        availableCount = cardIds.size
        apiCardsById = emptyMap()
        if (cardIds.isNotEmpty()) {
            val mgr = ReviewSessionManager(cardIds)
            sessionManager = mgr
            sessionRevision++
            val firstCid = mgr.getCurrentCardId()
            currentCardContent = if (firstCid != null) {
                AnkiDroidContract.getCardContent(db, firstCid, names, failedToday = firstCid in failedIds)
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
        // Encabezado + selector de tema Twilight / Daylight
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 12.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Anki Day Review",
                    fontSize = 22.sp,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onBackground
                )
                Text(
                    text = "Solo Lectura • 0 cambios FSRS / SM-2",
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.tertiary,
                    fontWeight = FontWeight.Medium
                )
            }
            OutlinedButton(
                onClick = { onToggleAppTheme(!isAppDarkTheme) },
                shape = RoundedCornerShape(12.dp),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
            ) {
                Text(
                    text = if (isAppDarkTheme) "☀️ Claro" else "🌙 Oscuro",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.onSurface
                )
            }
        }

        if (!isReviewing && !isContextualReading) {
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
                    shape = RoundedCornerShape(16.dp),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.surface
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
                                    shape = RoundedCornerShape(12.dp),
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
                                    shape = RoundedCornerShape(12.dp),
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
                        shape = RoundedCornerShape(16.dp),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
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
                                val count = availableCount ?: 0
                                val milestoneBg = if (isAppDarkTheme) Color(0xFF1A1815) else Color(0xFFFFFBF4)
                                val milestoneBorder = if (isAppDarkTheme) Color(0xFFF59E0B).copy(alpha = 0.30f) else Color(0xFFF59E0B).copy(alpha = 0.45f)
                                val trackBg = if (isAppDarkTheme) Color(0xFF28241E) else Color(0xFFE7DFD3)
                                val progressFraction = if (count > 0) (count.toFloat() / maxOf(20, count)).coerceIn(0.15f, 1f) else 0f

                                Card(
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(14.dp),
                                    border = BorderStroke(1.dp, milestoneBorder),
                                    colors = CardDefaults.cardColors(containerColor = milestoneBg)
                                ) {
                                    Column(modifier = Modifier.padding(14.dp)) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Text(
                                                text = "Sesión de hoy",
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = MaterialTheme.colorScheme.secondary
                                            )
                                            Text(
                                                text = if (count > 0) "FSRS Protegido" else "Sin tarjetas hoy",
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = if (count > 0) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.error
                                            )
                                        }
                                        Spacer(modifier = Modifier.height(4.dp))
                                        Text(
                                            text = "$count tarjetas estudiadas hoy",
                                            fontSize = 18.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = MaterialTheme.colorScheme.onSurface
                                        )
                                        Spacer(modifier = Modifier.height(8.dp))
                                        Box(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .height(8.dp)
                                                .clip(RoundedCornerShape(4.dp))
                                                .background(trackBg)
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .fillMaxWidth(progressFraction)
                                                    .fillMaxHeight()
                                                    .clip(RoundedCornerShape(4.dp))
                                                    .background(Color(0xFFEA6A12))
                                            )
                                        }
                                    }
                                }

                                if (count > 0) {
                                    Spacer(modifier = Modifier.height(12.dp))
                                    Button(
                                        onClick = { isReviewing = true },
                                        shape = RoundedCornerShape(12.dp),
                                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFEA6A12)),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Text("Repasar tarjetas de hoy", fontWeight = FontWeight.Bold, color = Color.White)
                                    }
                                    Spacer(modifier = Modifier.height(8.dp))
                                    OutlinedButton(
                                        onClick = { isContextualReading = true },
                                        shape = RoundedCornerShape(12.dp),
                                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Text("📖 Lectura contextual con tus palabras", fontWeight = FontWeight.SemiBold)
                                    }
                                }
                            }
                        }
                    }
                }

                // Acceso directo a Lectura Contextual e Historial Offline desde el inicio
                OutlinedButton(
                    onClick = { isContextualReading = true },
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("📖 Lectura contextual / Historial offline", fontWeight = FontWeight.SemiBold)
                }

                // Tarjeta 2: Caché local de imágenes y audios .mp3 + apertura manual opcional
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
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
                            onClick = { mediaFolderPickerLauncher.launch(null as Uri?) },
                            enabled = !isLoading,
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("📁 Importar carpeta de medios (collection.media)")
                        }

                        Spacer(modifier = Modifier.height(8.dp))

                        OutlinedButton(
                            onClick = { mediaPackagePickerLauncher.launch(arrayOf("*/*")) },
                            enabled = !isLoading,
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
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
                    text = versionInfoText,
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier
                        .align(Alignment.CenterHorizontally)
                        .padding(top = 4.dp, bottom = 8.dp)
                )
            }
        } else if (isContextualReading) {
            val sessionCards = remember(sessionRevision, sessionManager, apiCardsById, activeDb) {
                val ids = sessionManager?.cardIds.orEmpty()
                ids.mapNotNull { getCardById(it) }
            }
            ContextualReadingScreen(
                cards = sessionCards,
                isDarkTheme = isAppDarkTheme,
                onBack = {
                    onStopAudio()
                    isContextualReading = false
                },
                onSpeakText = onSpeakStory,
                onPlayAiAudioFile = onPlayAiAudioFile,
                onStopAudio = onStopAudio
            )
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
                        appendLine(versionInfoText)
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
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFEA6A12)),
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
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF10B981)),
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
    val bg = if (darkMode) "#15181F" else "#FFFFFF"
    val fg = if (darkMode) "#F2F4F7" else "#111418"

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
                    color: #EA6A12;
                    font-weight: bold;
                }
                .cloze-revealed {
                    color: #10B981;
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ColumnScope.ContextualReadingScreen(
    cards: List<AnkiDroidContract.CardContent>,
    isDarkTheme: Boolean,
    onBack: () -> Unit,
    onSpeakText: (String, String?) -> Unit,
    onPlayAiAudioFile: (File) -> Unit,
    onStopAudio: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val prefs = remember { context.getSharedPreferences("anki_day_review_prefs", Context.MODE_PRIVATE) }

    val extraction = remember(cards) {
        ContextualStoryService.extractVocabularyFromCards(cards)
    }

    var candidates by remember(extraction) { mutableStateOf(extraction.candidates) }
    var customWordText by remember { mutableStateOf("") }
    var showDiscarded by remember { mutableStateOf(false) }

    var selectedTheme by remember { mutableStateOf("photography") }
    var customTopic by remember { mutableStateOf("") }
    var selectedLevel by remember { mutableStateOf("B1-B2") }
    var selectedLength by remember { mutableStateOf("short") }
    var selectedStyle by remember { mutableStateOf("story") }

    var showServerSettings by remember { mutableStateOf(false) }
    var serverUrl by remember {
        mutableStateOf(
            prefs.getString("story_backend_url", ContextualStoryService.DEFAULT_BACKEND_URL)
                ?: ContextualStoryService.DEFAULT_BACKEND_URL
        )
    }
    var serverStatusText by remember { mutableStateOf<String?>(null) }

    var screenMode by remember { mutableStateOf("compose") } // "compose" | "history"
    var historyList by remember { mutableStateOf(ContextualStoryService.loadReadingHistory(context)) }

    var isGenerating by remember { mutableStateOf(false) }
    var isLoadingAiAudio by remember { mutableStateOf(false) }
    var generateError by remember { mutableStateOf<String?>(null) }
    var generatedStory by remember { mutableStateOf<ContextualStoryService.GeneratedStory?>(null) }
    var generatedPromptText by remember { mutableStateOf<String?>(null) }
    var showTranslation by remember { mutableStateOf(false) }
    var isClozeMode by remember { mutableStateOf(false) }
    var revealedBlanks by remember { mutableStateOf<Set<Int>>(emptySet()) }

    val selectedWords = remember(candidates) {
        candidates.filter { it.checked }.map { it.word }
    }
    val recommendedIds = remember(candidates) {
        ContextualStoryService.computeRecommendedBatchIds(candidates, 12)
    }
    val failedCount = remember(candidates) {
        candidates.count { it.failedToday }
    }

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        TextButton(onClick = onBack) {
            Text("◀ Volver", fontWeight = FontWeight.SemiBold)
        }
        Text(
            text = "Lectura (${selectedWords.size})",
            fontWeight = FontWeight.Bold,
            fontSize = 14.sp
        )
        TextButton(onClick = { showServerSettings = !showServerSettings }) {
            Text(if (showServerSettings) "Ocultar URL" else "Servidor", fontSize = 12.sp)
        }
    }

    // Pestañas rápidas: Crear lectura / Historial offline
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        FilterChip(
            selected = screenMode == "compose",
            onClick = { screenMode = "compose" },
            label = { Text("Crear y leer", fontSize = 12.sp) },
            modifier = Modifier.weight(1f)
        )
        FilterChip(
            selected = screenMode == "history",
            onClick = {
                historyList = ContextualStoryService.loadReadingHistory(context)
                screenMode = "history"
            },
            label = { Text("Historial offline (${historyList.size})", fontSize = 12.sp) },
            modifier = Modifier.weight(1f)
        )
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .weight(1f)
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        if (showServerSettings) {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp)
            ) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("URL del servicio de lectura", fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                    OutlinedTextField(
                        value = serverUrl,
                        onValueChange = {
                            serverUrl = it
                            prefs.edit().putString("story_backend_url", it).apply()
                        },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                        textStyle = LocalTextStyle.current.copy(fontSize = 12.sp, fontFamily = FontFamily.Monospace)
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        OutlinedButton(
                            onClick = {
                                serverStatusText = "Comprobando..."
                                scope.launch {
                                    val (_, msg) = withContext(Dispatchers.IO) {
                                        ContextualStoryService.checkServerHealthDetailed(serverUrl)
                                    }
                                    serverStatusText = msg
                                }
                            },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                        ) {
                            Text("Comprobar conexión", fontSize = 11.sp)
                        }
                    }
                    if (serverStatusText != null) {
                        Text(
                            text = serverStatusText!!,
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        }

        if (screenMode == "history") {
            if (historyList.isEmpty()) {
                Card(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)) {
                    Text(
                        text = "Aún no tienes lecturas guardadas. Cuando generes una con internet, quedará guardada aquí para leerla y escucharla con TTS sin conexión.",
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(16.dp)
                    )
                }
            } else {
                historyList.forEach { entry ->
                    Card(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                text = "${entry.story.resolvedThemeLabel} • ${entry.story.languageCode} • ${entry.story.level}",
                                fontSize = 11.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Text(
                                text = entry.story.title,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = entry.story.plainText.take(120) + if (entry.story.plainText.length > 120) "..." else "",
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Button(
                                    onClick = {
                                        onStopAudio()
                                        generatedStory = entry.story
                                        showTranslation = false
                                        isClozeMode = false
                                        revealedBlanks = emptySet()
                                        screenMode = "compose"
                                    },
                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                                ) {
                                    Text("Abrir offline", fontSize = 12.sp)
                                }
                                OutlinedButton(
                                    onClick = {
                                        historyList = ContextualStoryService.toggleFavoriteReading(context, entry.id)
                                    },
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                                ) {
                                    Text(if (entry.isFavorite) "★ Favorita" else "☆ Favorita", fontSize = 11.sp)
                                }
                                TextButton(
                                    onClick = {
                                        historyList = ContextualStoryService.deleteReadingFromHistory(context, entry.id)
                                    }
                                ) {
                                    Text("Borrar", fontSize = 11.sp, color = MaterialTheme.colorScheme.error)
                                }
                            }
                        }
                    }
                }
            }
        } else {
            // Tarjeta de palabras extraídas, lote recomendado y filtro automático
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Palabras seleccionadas (${selectedWords.size}/${candidates.size})",
                        fontWeight = FontWeight.Bold,
                        fontSize = 13.sp
                    )

                    if (candidates.isNotEmpty()) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            OutlinedButton(
                                onClick = {
                                    candidates = candidates.map { it.copy(checked = it.id in recommendedIds) }
                                },
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp)
                            ) { Text("Lote (${recommendedIds.size})", fontSize = 11.sp) }

                            if (failedCount > 0) {
                                OutlinedButton(
                                    onClick = {
                                        candidates = candidates.map { it.copy(checked = it.failedToday) }
                                    },
                                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp)
                                ) { Text("Falladas ($failedCount)", fontSize = 11.sp) }
                            }

                            TextButton(
                                onClick = { candidates = candidates.map { it.copy(checked = true) } },
                                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp)
                            ) { Text("Todas", fontSize = 11.sp) }

                            TextButton(
                                onClick = { candidates = candidates.map { it.copy(checked = false) } },
                                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp)
                            ) { Text("Ninguna", fontSize = 11.sp) }
                        }
                    }

                    if (extraction.discarded.isNotEmpty()) {
                        OutlinedButton(
                            onClick = { showDiscarded = !showDiscarded },
                            modifier = Modifier.fillMaxWidth(),
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                        ) {
                            Text(
                                text = "${extraction.discarded.size} tarjeta(s) sin texto descartada(s) " +
                                    if (showDiscarded) "▲" else "▼",
                                fontSize = 11.sp
                            )
                        }
                        if (showDiscarded) {
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                extraction.discarded.forEach { d ->
                                    Text(
                                        text = "• ${d.reason} (${d.deckName}): ${d.preview}",
                                        fontSize = 11.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }
                    }

                    if (candidates.isEmpty()) {
                        Text(
                            text = "No se detectaron tarjetas con texto válido hoy (las tarjetas de solo imagen fueron descartadas). Puedes añadir palabras abajo.",
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    } else {
                        candidates.forEach { item ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Checkbox(
                                    checked = item.checked,
                                    onCheckedChange = { isChecked ->
                                        candidates = candidates.map {
                                            if (it.id == item.id) it.copy(checked = isChecked) else it
                                        }
                                    }
                                )
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = if (item.failedToday) "${item.word}  (Refuerzo)" else item.word,
                                        fontWeight = FontWeight.Medium,
                                        fontSize = 13.sp
                                    )
                                    Text(
                                        item.deckName,
                                        fontSize = 10.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        OutlinedTextField(
                            value = customWordText,
                            onValueChange = { customWordText = it },
                            placeholder = { Text("Añadir palabra...", fontSize = 12.sp) },
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                        Button(
                            onClick = {
                                val trimmed = customWordText.trim().take(72)
                                if (trimmed.any { Character.isLetter(it.code) }) {
                                    if (candidates.none { it.word.equals(trimmed, ignoreCase = true) }) {
                                        candidates = candidates + ContextualStoryService.WordCandidate(
                                            id = "custom-${System.currentTimeMillis()}",
                                            cardId = -1L,
                                            word = trimmed,
                                            deckName = "Añadida manualmente",
                                            checked = true,
                                            isCustom = true,
                                            script = ContextualStoryService.detectWordScript(trimmed)
                                        )
                                    }
                                    customWordText = ""
                                }
                            },
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp)
                        ) {
                            Text("+ Añadir", fontSize = 12.sp)
                        }
                    }
                }
            }

            // Selector de temáticas, nivel y formato
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Nivel, formato y extensión", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        ContextualStoryService.LEVEL_OPTIONS.forEach { lvl ->
                            FilterChip(
                                selected = selectedLevel == lvl,
                                onClick = { selectedLevel = lvl },
                                label = { Text(lvl, fontSize = 11.sp) },
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        ContextualStoryService.STYLE_OPTIONS.forEach { (key, label) ->
                            FilterChip(
                                selected = selectedStyle == key,
                                onClick = { selectedStyle = key },
                                label = { Text(label, fontSize = 12.sp) },
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        ContextualStoryService.LENGTH_OPTIONS.forEach { (key, label) ->
                            FilterChip(
                                selected = selectedLength == key,
                                onClick = { selectedLength = key },
                                label = { Text("Extensión: $label", fontSize = 11.sp, maxLines = 1) },
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }

                    Text("Elige una temática", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    ContextualStoryService.THEME_OPTIONS.chunked(2).forEach { pair ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            pair.forEach { (key, label) ->
                                FilterChip(
                                    selected = selectedTheme == key,
                                    onClick = { selectedTheme = key },
                                    label = { Text(label, fontSize = 11.sp, maxLines = 1) },
                                    modifier = Modifier.weight(1f)
                                )
                            }
                            if (pair.size == 1) {
                                Spacer(modifier = Modifier.weight(1f))
                            }
                        }
                    }

                    if (selectedTheme == "custom") {
                        OutlinedTextField(
                            value = customTopic,
                            onValueChange = { customTopic = it },
                            placeholder = { Text("Ej. Cocina japonesa, astronomía...", fontSize = 12.sp) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                    }

                    Spacer(modifier = Modifier.height(4.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Button(
                            onClick = {
                                if (selectedWords.isNotEmpty() && !isGenerating) {
                                    if (selectedTheme == "custom" && customTopic.isBlank()) {
                                        generateError = "Escribe un tema libre antes de generar."
                                    } else {
                                        onStopAudio()
                                        isGenerating = true
                                        generateError = null
                                        generatedPromptText = null
                                        showTranslation = false
                                        isClozeMode = false
                                        revealedBlanks = emptySet()
                                        scope.launch {
                                            try {
                                                val result = withContext(Dispatchers.IO) {
                                                    ContextualStoryService.generateStory(
                                                        backendBaseUrl = serverUrl,
                                                        words = selectedWords,
                                                        theme = selectedTheme,
                                                        length = selectedLength,
                                                        level = selectedLevel,
                                                        style = selectedStyle,
                                                        customTopic = customTopic
                                                    )
                                                }
                                                generatedStory = result
                                                historyList = ContextualStoryService.saveReadingToHistory(context, result)
                                            } catch (e: Exception) {
                                                generateError = e.message ?: "No se pudo conectar con el servidor."
                                            } finally {
                                                isGenerating = false
                                            }
                                        }
                                    }
                                }
                            },
                            enabled = selectedWords.isNotEmpty() && !isGenerating,
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFEA6A12)),
                            modifier = Modifier.weight(1.35f)
                        ) {
                            if (isGenerating) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(16.dp),
                                    strokeWidth = 2.dp,
                                    color = Color.White
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Generando...", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 12.sp, maxLines = 1)
                            } else {
                                Text(
                                    "Generar texto (${selectedWords.size})",
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 12.sp,
                                    maxLines = 1
                                )
                            }
                        }

                        OutlinedButton(
                            onClick = {
                                if (selectedWords.isNotEmpty()) {
                                    if (selectedTheme == "custom" && customTopic.isBlank()) {
                                        generateError = "Escribe un tema libre antes de generar el prompt."
                                    } else {
                                        generateError = null
                                        val prompt = ContextualStoryService.buildPracticePrompt(
                                            words = selectedWords,
                                            theme = selectedTheme,
                                            length = selectedLength,
                                            level = selectedLevel,
                                            style = selectedStyle,
                                            customTopic = customTopic
                                        )
                                        generatedPromptText = prompt
                                        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                        clipboard.setPrimaryClip(ClipData.newPlainText("AnkiDayReview Prompt", prompt))
                                        Toast.makeText(
                                            context,
                                            "Prompt copiado. Pégalo en tu IA favorita.",
                                            Toast.LENGTH_SHORT
                                        ).show()
                                    }
                                }
                            },
                            enabled = selectedWords.isNotEmpty(),
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 10.dp),
                            modifier = Modifier.weight(0.85f)
                        ) {
                            Text("📋 Prompt", fontWeight = FontWeight.SemiBold, fontSize = 12.sp, maxLines = 1)
                        }
                    }
                }
            }

            if (generateError != null) {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)
                ) {
                    Text(
                        text = generateError!!,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                        fontSize = 12.sp,
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }

            generatedPromptText?.let { promptBody ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "📋 Prompt listo para tu IA",
                                fontWeight = FontWeight.Bold,
                                fontSize = 13.sp,
                                color = MaterialTheme.colorScheme.secondary
                            )
                            TextButton(
                                onClick = { generatedPromptText = null },
                                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp)
                            ) {
                                Text("Ocultar", fontSize = 11.sp)
                            }
                        }
                        Text(
                            text = "Pégalo en ChatGPT, Gemini, Claude u otra IA para practicar sin configurar servidor:",
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text(
                            text = promptBody,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace,
                            lineHeight = 16.sp,
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant)
                                .padding(10.dp)
                        )
                        Button(
                            onClick = {
                                val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                clipboard.setPrimaryClip(ClipData.newPlainText("AnkiDayReview Prompt", promptBody))
                                Toast.makeText(context, "Prompt copiado al portapapeles", Toast.LENGTH_SHORT).show()
                            },
                            shape = RoundedCornerShape(10.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFEA6A12)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("📋 Copiar prompt otra vez", color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                        }
                    }
                }
            }

            generatedStory?.let { story ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(
                            text = "${story.resolvedThemeLabel} • ${story.languageCode} • ${story.level} • ${story.usedWords.size} palabra(s)",
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.secondary,
                            fontWeight = FontWeight.SemiBold
                        )
                        Text(
                            text = story.title,
                            fontSize = 19.sp,
                            fontWeight = FontWeight.Bold
                        )

                        // Controles duales de audio: Voz natural IA + TTS del dispositivo (offline)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Button(
                                onClick = {
                                    if (!isLoadingAiAudio) {
                                        isLoadingAiAudio = true
                                        generateError = null
                                        scope.launch {
                                            try {
                                                val wav = withContext(Dispatchers.IO) {
                                                    ContextualStoryService.downloadStoryTtsAudio(
                                                        context = context,
                                                        backendBaseUrl = serverUrl,
                                                        text = story.plainText,
                                                        languageCode = story.languageCode
                                                    )
                                                }
                                                onPlayAiAudioFile(wav)
                                            } catch (e: Exception) {
                                                generateError = e.message ?: "No se pudo obtener voz IA. Usa TTS del dispositivo."
                                            } finally {
                                                isLoadingAiAudio = false
                                            }
                                        }
                                    }
                                },
                                shape = RoundedCornerShape(10.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFEA6A12)),
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                            ) {
                                Text(
                                    if (isLoadingAiAudio) "Cargando..." else "🔊 Voz IA",
                                    color = Color.White,
                                    fontSize = 12.sp
                                )
                            }
                            OutlinedButton(
                                onClick = { onSpeakText(story.plainText, story.languageCode) },
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                            ) {
                                Text("🗣️ TTS", fontSize = 12.sp)
                            }
                            OutlinedButton(
                                onClick = onStopAudio,
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                            ) {
                                Text("⏹", fontSize = 12.sp)
                            }
                        }

                        // Modo huecos Cloze
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            FilterChip(
                                selected = isClozeMode,
                                onClick = {
                                    isClozeMode = !isClozeMode
                                    revealedBlanks = emptySet()
                                },
                                label = {
                                    Text(
                                        if (isClozeMode) "Salir de huecos Cloze" else "🧩 Modo huecos (Cloze)",
                                        fontSize = 11.sp
                                    )
                                }
                            )
                            if (isClozeMode) {
                                TextButton(onClick = {
                                    revealedBlanks = story.segments.indices.filter { story.segments[it].isTargetWord }.toSet()
                                }) {
                                    Text("Revelar todo", fontSize = 11.sp)
                                }
                            }
                        }

                        val annotatedBody = remember(story, isClozeMode, revealedBlanks, isDarkTheme) {
                            val clozeBg = if (isDarkTheme) Color(0xFF2B2214) else Color(0xFFFFEDD5)
                            val clozeFg = if (isDarkTheme) Color(0xFFFBBF24) else Color(0xFF9A3412)
                            val wordBg = if (isDarkTheme) Color(0xFF3A2B11) else Color(0xFFFEF3C7)
                            val wordFg = if (isDarkTheme) Color(0xFFFDE68A) else Color(0xFF92400E)

                            buildAnnotatedString {
                                story.segments.forEachIndexed { index, seg ->
                                    if (seg.isTargetWord) {
                                        if (isClozeMode && index !in revealedBlanks) {
                                            withStyle(
                                                SpanStyle(
                                                    background = clozeBg,
                                                    color = clozeFg,
                                                    fontWeight = FontWeight.Bold
                                                )
                                            ) {
                                                append(" [_____] ")
                                            }
                                        } else {
                                            withStyle(
                                                SpanStyle(
                                                    background = wordBg,
                                                    color = wordFg,
                                                    fontWeight = FontWeight.Bold
                                                )
                                            ) {
                                                append(seg.text)
                                            }
                                        }
                                    } else {
                                        append(seg.text)
                                    }
                                }
                            }
                        }

                        Text(
                            text = annotatedBody,
                            fontSize = 15.sp,
                            lineHeight = 24.sp
                        )

                        if (isClozeMode) {
                            val hiddenIndices = story.segments.indices.filter {
                                story.segments[it].isTargetWord && it !in revealedBlanks
                            }
                            if (hiddenIndices.isNotEmpty()) {
                                Text(
                                    text = "Toca una palabra para revelar su hueco:",
                                    fontSize = 11.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                hiddenIndices.chunked(2).forEach { pair ->
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        pair.forEach { idx ->
                                            OutlinedButton(
                                                onClick = { revealedBlanks = revealedBlanks + idx },
                                                modifier = Modifier.weight(1f),
                                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp)
                                            ) {
                                                Text(story.segments[idx].text, fontSize = 12.sp, maxLines = 1)
                                            }
                                        }
                                        if (pair.size == 1) Spacer(modifier = Modifier.weight(1f))
                                    }
                                }
                            }
                        }

                        OutlinedButton(
                            onClick = { showTranslation = !showTranslation },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                if (showTranslation) "Ocultar traducción al español ▲" else "Ver traducción al español ▼",
                                fontSize = 12.sp
                            )
                        }

                        if (showTranslation) {
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text("Traducción al español", fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                                Text(
                                    text = story.translation.ifBlank { "No disponible." },
                                    fontSize = 13.sp,
                                    lineHeight = 20.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                if (story.glossary.isNotEmpty()) {
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Text(
                                        "Vocabulario integrado (toca para escuchar):",
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 12.sp
                                    )
                                    story.glossary.forEach { entry ->
                                        OutlinedButton(
                                            onClick = { onSpeakText(entry.word, story.languageCode) },
                                            modifier = Modifier.fillMaxWidth(),
                                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                                        ) {
                                            Text(
                                                text = "🔊 ${entry.word} — ${entry.meaningEs}",
                                                fontSize = 12.sp
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}


