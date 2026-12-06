package com.ankidayreview.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.FileOutputStream
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

object ContextualStoryService {

    const val DEFAULT_BACKEND_URL = "https://ais-pre-lokvzawaj3zsi7vxbuvw3c-197474785049.us-west2.run.app"
    private const val HISTORY_PREFS = "anki_day_review_prefs"
    private const val HISTORY_KEY = "story_reading_history_v1"
    private const val MAX_HISTORY = 20

    val THEME_OPTIONS: List<Pair<String, String>> = listOf(
        "photography" to "📷 Fotografía",
        "science" to "🔬 Ciencia",
        "medicine" to "🩺 Medicina",
        "travel" to "✈️ Viajes y cultura",
        "technology" to "💻 Tecnología e IA",
        "mystery" to "🕵️ Misterio",
        "daily_life" to "☕ Vida cotidiana",
        "history_art" to "🏛️ Historia y arte",
        "business" to "💼 Negocios",
        "random" to "🎲 Aleatoria",
        "custom" to "✍️ Tema libre"
    )

    val LEVEL_OPTIONS: List<String> = listOf("A1-A2", "B1-B2", "C1")
    val LENGTH_OPTIONS: List<Pair<String, String>> = listOf(
        "short" to "Breve",
        "medium" to "Media"
    )
    val STYLE_OPTIONS: List<Pair<String, String>> = listOf(
        "story" to "Historia",
        "dialogue" to "Diálogo"
    )

    fun buildPracticePrompt(
        words: List<String>,
        theme: String,
        length: String = "short",
        level: String = "B1-B2",
        style: String = "story",
        customTopic: String = ""
    ): String {
        val cleanWords = words.map { it.trim() }.filter { it.isNotEmpty() }.distinct().take(40)
        val themeLabel = when (theme) {
            "custom" -> {
                val topic = customTopic.trim()
                if (topic.isNotEmpty()) "Tema libre: $topic" else "Tema libre elegido por el lector"
            }
            "random" -> "Propuesta creativa aleatoria (elige un escenario original y atractivo)"
            else -> THEME_OPTIONS.firstOrNull { it.first == theme }?.second
                ?.replace(Regex("^[^\\p{L}]+"), "")
                ?.trim()
                ?: "General"
        }
        val formatDesc = if (style == "dialogue") {
            "Diálogo natural entre dos personajes con turnos realistas"
        } else {
            "Historia o relato narrativo cohesionado en párrafos"
        }
        val lengthDesc = if (length == "medium") {
            "Media (aproximadamente 160 a 230 palabras)"
        } else {
            "Breve (aproximadamente 100 a 150 palabras)"
        }
        val levelDesc = when (level) {
            "A1-A2" -> "A1-A2 (Básico / Elemental: oraciones claras y vocabulario cotidiano)"
            "C1" -> "C1 (Avanzado: redacción rica, matices y expresiones naturales)"
            else -> "B1-B2 (Intermedio: prosa fluida, conectores naturales y contexto descriptivo)"
        }
        val wordListBlock = cleanWords.mapIndexed { index, w -> "${index + 1}. $w" }.joinToString("\n")

        return """
Actúa como un profesor experto de idiomas y redactor editorial.
Detecta automáticamente el idioma principal de mi lista de palabras y escribe la lectura exclusivamente en ESE idioma.

CONFIGURACIÓN DE LA PRÁCTICA:
- Formato: $formatDesc
- Extensión: $lengthDesc
- Nivel de dificultad: $levelDesc
- Tema de la lectura: $themeLabel

PALABRAS A INTEGRAR OBLIGATORIAMENTE (${cleanWords.size}):
$wordListBlock

INSTRUCCIONES DE ENTREGA:
1. Escribe un título atractivo en el idioma de las palabras.
2. Redacta el texto completo en ese mismo idioma integrando TODAS las palabras de la lista de forma natural y resáltalas en **negrita** dentro del texto.
3. Añade al final la traducción completa al español.
4. Incluye un mini glosario en español con cada palabra usada, su significado en este contexto y una breve nota útil.
5. Añade 3 preguntas rápidas (o 3 frases con huecos) para comprobar mi comprensión.
        """.trimIndent()
    }

    data class WordCandidate(
        val id: String,
        val cardId: Long,
        val word: String,
        val deckName: String,
        val checked: Boolean = true,
        val isCustom: Boolean = false,
        val failedToday: Boolean = false,
        val script: String = "latin"
    )

    data class DiscardedCard(
        val cardId: Long,
        val deckName: String,
        val reason: String,
        val preview: String
    )

    data class ExtractionResult(
        val candidates: List<WordCandidate>,
        val discarded: List<DiscardedCard>
    )

    data class StorySegment(
        val text: String,
        val isTargetWord: Boolean,
        val matchedWord: String? = null
    )

    data class GlossaryEntry(
        val word: String,
        val meaningEs: String,
        val note: String? = null
    )

    data class GeneratedStory(
        val title: String,
        val resolvedTheme: String,
        val resolvedThemeLabel: String,
        val languageCode: String,
        val level: String = "B1-B2",
        val style: String = "story",
        val segments: List<StorySegment>,
        val plainText: String,
        val usedWords: List<String>,
        val translation: String,
        val glossary: List<GlossaryEntry>
    )

    data class SavedReadingEntry(
        val id: String,
        val createdAtMs: Long,
        val isFavorite: Boolean,
        val story: GeneratedStory
    )

    private val MEDIA_FILENAME_ONLY_REGEX = Regex(
        """^[\w.-]+\.(?:jpg|jpeg|png|gif|webp|svg|bmp|mp3|ogg|wav|m4a|aac|flac|opus)$""",
        RegexOption.IGNORE_CASE
    )

    private val GENERIC_PLACEHOLDERS = setOf(
        "pregunta", "respuesta", "sin pregunta", "sin respuesta", "question", "answer"
    )

    fun detectWordScript(word: String): String {
        return when {
            word.any { it in '\u3040'..'\u30FF' } -> "japanese"
            word.any { it in '\uAC00'..'\uD7AF' } -> "korean"
            word.any { it in '\u4E00'..'\u9FFF' } -> "cjk"
            word.any { it in '\u0400'..'\u04FF' } -> "cyrillic"
            word.any { it in '\u0600'..'\u06FF' } -> "arabic"
            word.any { it in 'a'..'z' || it in 'A'..'Z' || it in '\u00C0'..'\u024F' } -> "latin"
            else -> "other"
        }
    }

    fun extractCleanWord(rawHtml: String): String {
        if (rawHtml.isBlank()) return ""
        val multilineIgnoreCase = setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)

        val cleaned = rawHtml
            .replace(Regex("""<style\b[^>]*>.*?</style>""", multilineIgnoreCase), " ")
            .replace(Regex("""<script\b[^>]*>.*?</script>""", multilineIgnoreCase), " ")
            .replace(Regex("""<rt\b[^>]*>.*?</rt>""", multilineIgnoreCase), "")
            .replace(Regex("""<rp\b[^>]*>.*?</rp>""", multilineIgnoreCase), "")
            .replace(Regex("""<img\b[^>]*>""", RegexOption.IGNORE_CASE), " ")
            .replace(Regex("""\[sound:[^\]]*]""", RegexOption.IGNORE_CASE), " ")
            .replace(Regex("""\[anki:play:[^\]]*]""", RegexOption.IGNORE_CASE), " ")
            .replace(Regex("""\{\{c\d+::(.*?)(?:::[^}]*)?\}\}""")) { it.groupValues[1] }
            .replace(Regex("""<(?:br|hr|div|p|li)\b[^>]*>""", RegexOption.IGNORE_CASE), "\n")
            .replace(Regex("""<[^>]*>"""), " ")
            .replace("&nbsp;", " ")
            .replace("&amp;", "&")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\"")
            .replace("&#39;", "'")

        val lines = cleaned.split('\n')
            .map { it.replace(Regex("""\s+"""), " ").trim() }
            .filter { it.isNotEmpty() }

        for (line in lines) {
            if (MEDIA_FILENAME_ONLY_REGEX.matches(line)) continue
            if (line.any { Character.isLetter(it.code) }) {
                return line.take(72).trim()
            }
        }
        return ""
    }

    fun extractVocabularyFromCards(cards: List<AnkiDroidContract.CardContent>): ExtractionResult {
        val candidates = mutableListOf<WordCandidate>()
        val discarded = mutableListOf<DiscardedCard>()
        val seenWords = mutableSetOf<String>()

        for (card in cards) {
            val firstRawField = card.rawNoteFields
                .split("\u001F")
                .firstOrNull()
                ?.trim()
                .orEmpty()

            val primaryCandidate = extractCleanWord(firstRawField)
                .ifBlank { extractCleanWord(card.questionHtml) }
                .ifBlank {
                    val plain = card.plainQuestionText.trim()
                    if (plain.any { Character.isLetter(it.code) } && !MEDIA_FILENAME_ONLY_REGEX.matches(plain)) {
                        plain.take(72).trim()
                    } else ""
                }

            val normalized = primaryCandidate.lowercase()
            val isPlaceholder = normalized in GENERIC_PLACEHOLDERS

            if (primaryCandidate.isBlank() || isPlaceholder || !primaryCandidate.any { Character.isLetter(it.code) }) {
                val hasImg = card.imageFiles.isNotEmpty() ||
                    firstRawField.contains("<img", ignoreCase = true) ||
                    card.questionHtml.contains("<img", ignoreCase = true)
                val hasAudio = card.questionAudioFiles.isNotEmpty() ||
                    card.answerAudioFiles.isNotEmpty() ||
                    firstRawField.contains("[sound:", ignoreCase = true)

                val reason = when {
                    hasImg -> "Solo imagen"
                    hasAudio -> "Solo audio"
                    else -> "Sin texto válido"
                }
                val preview = (firstRawField.ifBlank { card.questionHtml })
                    .replace(Regex("""\s+"""), " ")
                    .trim()
                    .take(90)

                discarded.add(
                    DiscardedCard(
                        cardId = card.id,
                        deckName = card.deckName,
                        reason = reason,
                        preview = preview.ifBlank { "(vacío)" }
                    )
                )
                continue
            }

            if (seenWords.add(normalized)) {
                candidates.add(
                    WordCandidate(
                        id = "card-${card.id}",
                        cardId = card.id,
                        word = primaryCandidate,
                        deckName = card.deckName,
                        checked = true,
                        failedToday = card.failedToday,
                        script = detectWordScript(primaryCandidate)
                    )
                )
            }
        }

        return ExtractionResult(candidates = candidates, discarded = discarded)
    }

    fun computeRecommendedBatchIds(candidates: List<WordCandidate>, maxCount: Int = 12): Set<String> {
        if (candidates.isEmpty()) return emptySet()

        val scriptWeights = mutableMapOf<String, Int>()
        for (c in candidates) {
            val weight = if (c.failedToday) 2 else 1
            scriptWeights[c.script] = (scriptWeights[c.script] ?: 0) + weight
        }
        val dominantScript = scriptWeights.maxByOrNull { it.value }?.key ?: "latin"

        val compatible = candidates.filter {
            if (dominantScript == "japanese") it.script == "japanese" || it.script == "cjk"
            else it.script == dominantScript
        }
        val pool = if (compatible.size >= 2) compatible else candidates

        return pool
            .sortedBy { if (it.failedToday) 0 else 1 }
            .take(maxCount)
            .map { it.id }
            .toSet()
    }

    fun normalizeBackendUrl(rawUrl: String): String {
        val trimmed = rawUrl.trim().trimEnd('/')
        if (trimmed.startsWith("https://", ignoreCase = true) || trimmed.startsWith("http://", ignoreCase = true)) {
            return trimmed
        }
        return DEFAULT_BACKEND_URL
    }

    private fun describeHttpError(
        code: Int,
        bodyText: String,
        baseUrl: String,
        fallbackPrefix: String
    ): String {
        val jsonErr = try {
            JSONObject(bodyText).optString("error", "")
        } catch (_: Exception) {
            ""
        }
        if (jsonErr.isNotBlank()) return jsonErr

        if (code == 404) {
            return if (baseUrl.contains("ais-pre-")) {
                "HTTP 404: Esta URL compartida aún no está publicada. Despliega en Cloud Run o usa la IP de tu servidor local."
            } else {
                "HTTP 404: No se encontró /api/story en esta URL. Verifica la dirección o usa tu servidor local."
            }
        }
        if (baseUrl.contains("ais-dev-") || bodyText.contains("<html", ignoreCase = true)) {
            return "La URL devolvió una página HTML de acceso. Usa una URL pública de Cloud Run o tu servidor local."
        }
        return "$fallbackPrefix (HTTP $code)"
    }

    fun checkServerHealthDetailed(backendBaseUrl: String): Pair<Boolean, String> {
        val cleanBase = normalizeBackendUrl(backendBaseUrl)
        val endpoint = URL("$cleanBase/api/health")
        val conn = (endpoint.openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 8_000
            readTimeout = 8_000
        }
        return try {
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else (conn.errorStream ?: conn.inputStream)
            val body = BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { it.readText() }
            if (code !in 200..299) {
                return false to describeHttpError(code, body, cleanBase, "Sin conexión")
            }
            val json = try {
                JSONObject(body)
            } catch (_: Exception) {
                return false to "La URL devolvió HTML en lugar de la API JSON. Usa una URL pública de Cloud Run o tu servidor local."
            }
            val ok = json.optBoolean("ok", false)
            val hasKey = json.optBoolean("hasGeminiKey", false)
            if (ok && hasKey) {
                true to "Conectado (IA y Voz disponibles)"
            } else if (ok) {
                false to "Servidor accesible, pero falta GEMINI_API_KEY."
            } else {
                false to "Respuesta inesperada del servidor."
            }
        } catch (e: Exception) {
            false to "Sin conexión (${e.message ?: "revisa tu red"})"
        } finally {
            conn.disconnect()
        }
    }

    fun checkServerHealth(backendBaseUrl: String): Boolean {
        return checkServerHealthDetailed(backendBaseUrl).first
    }

    fun generateStory(
        backendBaseUrl: String,
        words: List<String>,
        theme: String,
        length: String = "short",
        level: String = "B1-B2",
        style: String = "story",
        customTopic: String = ""
    ): GeneratedStory {
        val cleanBase = normalizeBackendUrl(backendBaseUrl)
        val endpoint = URL("$cleanBase/api/story/generate")

        val payload = JSONObject().apply {
            put("words", JSONArray(words))
            put("theme", theme)
            put("length", length)
            put("level", level)
            put("style", style)
            if (theme == "custom" && customTopic.isNotBlank()) {
                put("customTopic", customTopic.trim().take(80))
            }
        }

        val conn = (endpoint.openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 20_000
            readTimeout = 45_000
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=UTF-8")
            setRequestProperty("Accept", "application/json")
        }

        try {
            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                writer.write(payload.toString())
                writer.flush()
            }

            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else (conn.errorStream ?: conn.inputStream)
            val bodyText = BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { it.readText() }

            if (code !in 200..299) {
                throw IllegalStateException(
                    describeHttpError(code, bodyText, cleanBase, "Error del servidor")
                )
            }
            if (bodyText.trimStart().startsWith("<")) {
                throw IllegalStateException(
                    "La URL devolvió HTML en lugar de JSON. Usa una URL pública de Cloud Run o tu servidor local."
                )
            }

            return parseStoryJson(bodyText)
        } finally {
            conn.disconnect()
        }
    }

    fun downloadStoryTtsAudio(
        context: Context,
        backendBaseUrl: String,
        text: String,
        languageCode: String
    ): File {
        val cleanBase = normalizeBackendUrl(backendBaseUrl)
        val endpoint = URL("$cleanBase/api/story/tts")

        val payload = JSONObject().apply {
            put("text", text.take(4000))
            put("languageCode", languageCode)
        }

        val conn = (endpoint.openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 20_000
            readTimeout = 45_000
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=UTF-8")
        }

        try {
            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                writer.write(payload.toString())
                writer.flush()
            }
            val code = conn.responseCode
            if (code !in 200..299) {
                val errText = BufferedReader(
                    InputStreamReader(conn.errorStream ?: conn.inputStream, Charsets.UTF_8)
                ).use { it.readText() }
                throw IllegalStateException(
                    describeHttpError(code, errText, cleanBase, "Error de audio IA")
                )
            }

            val outFile = File(context.cacheDir, "story_ai_voice.wav")
            conn.inputStream.use { input ->
                FileOutputStream(outFile).use { output ->
                    input.copyTo(output)
                }
            }
            return outFile
        } finally {
            conn.disconnect()
        }
    }

    fun parseStoryJson(jsonStr: String): GeneratedStory {
        return parseStoryJsonObject(JSONObject(jsonStr))
    }

    private fun parseStoryJsonObject(obj: JSONObject): GeneratedStory {
        val segArray = obj.optJSONArray("segments") ?: JSONArray()
        val segments = mutableListOf<StorySegment>()
        for (i in 0 until segArray.length()) {
            val item = segArray.optJSONObject(i) ?: continue
            val text = item.optString("text", "")
            if (text.isNotEmpty()) {
                segments.add(
                    StorySegment(
                        text = text,
                        isTargetWord = item.optBoolean("isTargetWord", false),
                        matchedWord = item.optString("matchedWord", "").takeIf { it.isNotBlank() }
                    )
                )
            }
        }

        val usedArray = obj.optJSONArray("usedWords") ?: JSONArray()
        val usedWords = mutableListOf<String>()
        for (i in 0 until usedArray.length()) {
            val w = usedArray.optString(i, "").trim()
            if (w.isNotEmpty()) usedWords.add(w)
        }

        val glossaryArray = obj.optJSONArray("glossary") ?: JSONArray()
        val glossary = mutableListOf<GlossaryEntry>()
        for (i in 0 until glossaryArray.length()) {
            val g = glossaryArray.optJSONObject(i) ?: continue
            val word = g.optString("word", "").trim()
            val meaningEs = g.optString("meaningEs", "").trim()
            if (word.isNotEmpty() && meaningEs.isNotEmpty()) {
                glossary.add(
                    GlossaryEntry(
                        word = word,
                        meaningEs = meaningEs,
                        note = g.optString("note", "").takeIf { it.isNotBlank() }
                    )
                )
            }
        }

        val plain = obj.optString("plainText", "").ifBlank {
            segments.joinToString("") { it.text }.trim()
        }

        return GeneratedStory(
            title = obj.optString("title", "Lectura contextual"),
            resolvedTheme = obj.optString("resolvedTheme", "random"),
            resolvedThemeLabel = obj.optString("resolvedThemeLabel", "Lectura"),
            languageCode = obj.optString("languageCode", "en-US"),
            level = obj.optString("level", "B1-B2"),
            style = obj.optString("style", "story"),
            segments = segments,
            plainText = plain,
            usedWords = usedWords,
            translation = obj.optString("translation", ""),
            glossary = glossary
        )
    }

    private fun storyToJson(story: GeneratedStory): JSONObject {
        val segArr = JSONArray()
        story.segments.forEach { seg ->
            segArr.put(
                JSONObject().apply {
                    put("text", seg.text)
                    put("isTargetWord", seg.isTargetWord)
                    if (!seg.matchedWord.isNullOrBlank()) put("matchedWord", seg.matchedWord)
                }
            )
        }
        val glArr = JSONArray()
        story.glossary.forEach { g ->
            glArr.put(
                JSONObject().apply {
                    put("word", g.word)
                    put("meaningEs", g.meaningEs)
                    if (!g.note.isNullOrBlank()) put("note", g.note)
                }
            )
        }
        return JSONObject().apply {
            put("title", story.title)
            put("resolvedTheme", story.resolvedTheme)
            put("resolvedThemeLabel", story.resolvedThemeLabel)
            put("languageCode", story.languageCode)
            put("level", story.level)
            put("style", story.style)
            put("segments", segArr)
            put("plainText", story.plainText)
            put("usedWords", JSONArray(story.usedWords))
            put("translation", story.translation)
            put("glossary", glArr)
        }
    }

    fun loadReadingHistory(context: Context): List<SavedReadingEntry> {
        val prefs = context.getSharedPreferences(HISTORY_PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString(HISTORY_KEY, null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            val list = mutableListOf<SavedReadingEntry>()
            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                val id = item.optString("id", "").trim()
                if (id.isEmpty()) continue
                val storyObj = item.optJSONObject("story") ?: continue
                list.add(
                    SavedReadingEntry(
                        id = id,
                        createdAtMs = item.optLong("createdAtMs", 0L),
                        isFavorite = item.optBoolean("isFavorite", false),
                        story = parseStoryJsonObject(storyObj)
                    )
                )
            }
            list
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun persistReadingHistory(context: Context, items: List<SavedReadingEntry>): List<SavedReadingEntry> {
        val sorted = items
            .sortedWith(compareByDescending<SavedReadingEntry> { it.isFavorite }.thenByDescending { it.createdAtMs })
            .take(MAX_HISTORY)
        val arr = JSONArray()
        sorted.forEach { entry ->
            arr.put(
                JSONObject().apply {
                    put("id", entry.id)
                    put("createdAtMs", entry.createdAtMs)
                    put("isFavorite", entry.isFavorite)
                    put("story", storyToJson(entry.story))
                }
            )
        }
        context.getSharedPreferences(HISTORY_PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(HISTORY_KEY, arr.toString())
            .apply()
        return sorted
    }

    fun saveReadingToHistory(context: Context, story: GeneratedStory): List<SavedReadingEntry> {
        val existing = loadReadingHistory(context)
        if (existing.any { it.story.title == story.title && it.story.plainText == story.plainText }) {
            return existing
        }
        val entry = SavedReadingEntry(
            id = "story-${System.currentTimeMillis()}",
            createdAtMs = System.currentTimeMillis(),
            isFavorite = false,
            story = story
        )
        return persistReadingHistory(context, listOf(entry) + existing)
    }

    fun toggleFavoriteReading(context: Context, id: String): List<SavedReadingEntry> {
        val updated = loadReadingHistory(context).map {
            if (it.id == id) it.copy(isFavorite = !it.isFavorite) else it
        }
        return persistReadingHistory(context, updated)
    }

    fun deleteReadingFromHistory(context: Context, id: String): List<SavedReadingEntry> {
        val updated = loadReadingHistory(context).filterNot { it.id == id }
        return persistReadingHistory(context, updated)
    }
}
