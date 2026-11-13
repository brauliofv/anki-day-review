package com.ankidayreview.app

import android.annotation.SuppressLint
import android.database.sqlite.SQLiteDatabase
import android.media.MediaPlayer
import android.net.Uri
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.webkit.WebView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.Locale

class MainActivity : ComponentActivity() {

    private var tts: TextToSpeech? = null
    private var ttsReady: Boolean = false
    private var mediaPlayer: MediaPlayer? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        tts = TextToSpeech(this) { status ->
            ttsReady = (status == TextToSpeech.SUCCESS)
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
                        }
                    )
                }
            }
        }
    }

    private fun playCardAudio(audioFiles: List<String>, mediaDir: File?, fallbackText: String) {
        stopCurrentAudio()
        if (mediaDir != null && audioFiles.isNotEmpty()) {
            val existingFiles = audioFiles.map { File(mediaDir, it) }.filter { it.exists() && it.isFile }
            if (existingFiles.isNotEmpty()) {
                playSequentialFiles(existingFiles, 0)
                return
            }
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
                setOnErrorListener { mp, _, _ ->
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
        } catch (_: Exception) {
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
        if (!ttsReady || text.isBlank()) return
        val hasJapanese = text.any { it in '\u3040'..'\u30FF' || it in '\u4E00'..'\u9FAF' }
        val isAsciiEnglish = text.all { it.code < 128 }
        val locale = when {
            hasJapanese -> Locale.JAPANESE
            isAsciiEnglish -> Locale.US
            else -> Locale.forLanguageTag("es-ES")
        }
        tts?.language = locale
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "anki_day_review_tts")
    }

    override fun onDestroy() {
        stopCurrentAudio()
        tts?.shutdown()
        super.onDestroy()
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AnkiDayReviewApp(onPlayAudio: (List<String>, File?, String) -> Unit) {
    val context = LocalContext.current
    val systemDark = isSystemInDarkTheme()
    val scope = rememberCoroutineScope()

    var sessionManager by remember { mutableStateOf<ReviewSessionManager?>(null) }
    var sessionRevision by remember { mutableIntStateOf(0) }
    var currentCardContent by remember { mutableStateOf<AnkiDroidContract.CardContent?>(null) }
    var isReviewing by remember { mutableStateOf(false) }
    var isLoading by remember { mutableStateOf(false) }
    var activeDb by remember { mutableStateOf<SQLiteDatabase?>(null) }
    var mediaDir by remember { mutableStateOf<File?>(null) }
    var decks by remember { mutableStateOf<List<AnkiDroidContract.DeckInfo>>(emptyList()) }
    var deckNameMap by remember { mutableStateOf<Map<Long, String>>(emptyMap()) }
    var selectedDeckId by remember { mutableStateOf<Long?>(null) }
    var selectedOrder by remember { mutableStateOf("chronological") }
    var availableCount by remember { mutableStateOf<Int?>(null) }
    var sourceSummary by remember { mutableStateOf<String?>(null) }
    var isDarkCardMode by remember { mutableStateOf(systemDark) }
    var deckMenuExpanded by remember { mutableStateOf(false) }

    fun reloadStudiedCards(db: SQLiteDatabase, deckId: Long?, order: String, names: Map<Long, String> = deckNameMap) {
        val cutoffMs = AnkiDroidContract.calculateDayCutoffMs()
        val cardIds = AnkiDroidContract.getStudiedCardsToday(db, cutoffMs, order = order, deckId = deckId)
        availableCount = cardIds.size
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

    val filePickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri != null) {
            scope.launch {
                isLoading = true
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
                    sourceSummary = extracted.sourceType
                    activeDb = db
                    decks = loadedDecks
                    val names = loadedDecks.associate { it.id to it.name }
                    deckNameMap = names
                    selectedDeckId = null

                    reloadStudiedCards(db, null, selectedOrder, names)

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
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(
                        text = "1. Selecciona tu colección de AnkiDroid",
                        fontWeight = FontWeight.SemiBold
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "Admite respaldos .colpkg / .apkg (exportados con compatibilidad heredada) o collection.anki2",
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(modifier = Modifier.height(10.dp))

                    Button(
                        onClick = { filePickerLauncher.launch(arrayOf("*/*")) },
                        enabled = !isLoading
                    ) {
                        if (isLoading) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                strokeWidth = 2.dp,
                                color = MaterialTheme.colorScheme.onPrimary
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("Cargando colección...")
                        } else {
                            Text("Cargar collection.anki2 / .colpkg")
                        }
                    }

                    if (sourceSummary != null) {
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = "Origen: $sourceSummary",
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }

                    if (activeDb != null && decks.isNotEmpty()) {
                        Spacer(modifier = Modifier.height(14.dp))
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
                                        activeDb?.let { reloadStudiedCards(it, null, selectedOrder) }
                                    }
                                )
                                decks.forEach { deck ->
                                    DropdownMenuItem(
                                        text = { Text(deck.name) },
                                        onClick = {
                                            selectedDeckId = deck.id
                                            deckMenuExpanded = false
                                            activeDb?.let { reloadStudiedCards(it, deck.id, selectedOrder) }
                                        }
                                    )
                                }
                            }
                        }
                    }

                    if (activeDb != null) {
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
                                        activeDb?.let { reloadStudiedCards(it, selectedDeckId, key) }
                                    },
                                    label = { Text(label, fontSize = 12.sp) },
                                    modifier = Modifier.weight(1f)
                                )
                            }
                        }
                    }

                    if (availableCount != null) {
                        Spacer(modifier = Modifier.height(16.dp))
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
        } else {
            // Leer sessionRevision asegura recomposición inmediata tras cada transición del SessionManager
            val rev = sessionRevision
            val manager = sessionManager
            val card = currentCardContent
            if (manager != null && card != null && rev >= 0) {
                val isRevealed = manager.isAnswerRevealed
                // Barra superior de progreso + tema + Audio/TTS
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "${manager.progressText} • ${card.deckName}",
                        fontWeight = FontWeight.Bold,
                        fontSize = 13.sp,
                        modifier = Modifier.weight(1f)
                    )
                    TextButton(onClick = { isDarkCardMode = !isDarkCardMode }) {
                        Text(if (isDarkCardMode) "☀️ Claro" else "🌙 Oscuro", fontSize = 12.sp)
                    }
                    TextButton(onClick = {
                        val audioList = if (isRevealed) card.answerAudioFiles else card.questionAudioFiles
                        val txt = if (isRevealed) card.plainAnswerText else card.plainQuestionText
                        onPlayAudio(audioList, mediaDir, txt)
                    }) {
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
                    val baseUrl = mediaDir?.let { "file://${it.absolutePath}/" } ?: "about:blank"

                    AnkiCardWebView(
                        htmlContent = fullHtml,
                        baseUrl = baseUrl,
                        modifier = Modifier.fillMaxSize()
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
                                if (cid != null && activeDb != null) {
                                    currentCardContent = AnkiDroidContract.getCardContent(activeDb!!, cid, deckNameMap)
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
                                    if (cid != null && activeDb != null) {
                                        currentCardContent = AnkiDroidContract.getCardContent(activeDb!!, cid, deckNameMap)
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
    baseUrl: String,
    modifier: Modifier = Modifier
) {
    AndroidView(
        modifier = modifier,
        factory = { ctx ->
            WebView(ctx).apply {
                settings.javaScriptEnabled = false
                settings.allowFileAccess = true
                settings.builtInZoomControls = false
            }
        },
        update = { webView ->
            val cacheKey = "$baseUrl|$htmlContent"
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
    return """
        <!DOCTYPE html>
        <html class="$nightCls">
        <head>
            <meta charset="utf-8" />
            <meta name="viewport" content="width=device-width, initial-scale=1.0" />
            <style>
                body {
                    background-color: $bg;
                    color: $fg;
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                    font-size: 20px;
                    line-height: 1.5;
                    margin: 0;
                    padding: 20px;
                    text-align: center;
                }
                img {
                    max-width: 100% !important;
                    height: auto !important;
                    border-radius: 10px;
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
                $customCss
            </style>
        </head>
        <body class="$nightCls">
            <div id="qa" class="card card1">
                $bodyHtml
            </div>
        </body>
        </html>
    """.trimIndent()
}
