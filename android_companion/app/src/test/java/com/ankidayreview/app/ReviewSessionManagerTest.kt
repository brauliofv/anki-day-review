package com.ankidayreview.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar

class ReviewSessionManagerTest {

    @Test
    fun emptySessionReportsZeroProgress() {
        val manager = ReviewSessionManager(emptyList())
        assertTrue(manager.isEmpty)
        assertEquals("0 de 0", manager.progressText)
        assertNull(manager.getCurrentCardId())
        assertFalse(manager.hasNext)
        assertFalse(manager.hasPrevious)
    }

    @Test
    fun navigationResetsRevealState() {
        val manager = ReviewSessionManager(listOf(101L, 102L, 103L))
        assertEquals("1 de 3", manager.progressText)
        assertEquals(101L, manager.getCurrentCardId())

        manager.revealAnswer()
        assertTrue(manager.isAnswerRevealed)

        assertTrue(manager.nextCard())
        assertFalse(manager.isAnswerRevealed)
        assertEquals(102L, manager.getCurrentCardId())
        assertEquals("2 de 3", manager.progressText)

        assertTrue(manager.previousCard())
        assertEquals(101L, manager.getCurrentCardId())
    }

    @Test
    fun calculateDayCutoffRespects4amRollover() {
        val cal = Calendar.getInstance().apply {
            set(2026, Calendar.NOVEMBER, 10, 2, 30, 0)
            set(Calendar.MILLISECOND, 0)
        }
        val cutoffBefore4am = AnkiDroidContract.calculateDayCutoffMs(cal.timeInMillis, rolloverHour = 4)

        val expected = Calendar.getInstance().apply {
            set(2026, Calendar.NOVEMBER, 9, 4, 0, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis

        assertEquals(expected, cutoffBefore4am)
    }

    @Test
    fun renderClozeTextHidesAndRevealsCorrectOrdinal() {
        val raw = "La capital es {{c1::Madrid::ciudad}}."
        val front = AnkiDroidContract.renderClozeText(raw, clozeOrdinal = 1, reveal = false)
        assertTrue(front.contains("[ciudad]"))
        assertFalse(front.contains("Madrid"))

        val back = AnkiDroidContract.renderClozeText(raw, clozeOrdinal = 1, reveal = true)
        assertTrue(back.contains("Madrid"))
    }

    @Test
    fun extractSoundFilesParsesAndDeduplicatesAudioTags() {
        val html = "<div>patient [sound:patient_us.mp3]</div> [sound:patient_us.mp3] [sound:example.ogg]"
        val files = AnkiDroidContract.extractSoundFiles(html)
        assertEquals(listOf("patient_us.mp3", "example.ogg"), files)
    }

    @Test
    fun extractImageFilesParsesAndDeduplicatesImageSrcs() {
        val html = """<img src="media/patient.jpg?v=1"> <img src='patient.jpg'> <img class="hero" SRC="word_pic.png" />"""
        val images = AnkiDroidContract.extractImageFiles(html)
        assertEquals(listOf("patient.jpg", "word_pic.png"), images)
    }

    @Test
    fun toPlainSpeechTextStripsMultilineStyleAndAnkiPlayTags() {
        val html = """
            <style>
            .card {
              color: black;
              font-size: 20px;
            }
            </style>
            <div>positive</div>
            [sound:positive.mp3]
            [anki:play:q:0]
        """.trimIndent()
        val speech = AnkiDroidContract.toPlainSpeechText(html)
        assertEquals("positive", speech)
    }

    @Test
    fun replaceSoundTagsWithButtonsGeneratesClickableLinksAndSkipsSilence() {
        val html = """
            <div>patient</div>
            <hr>[sound:04_0073.mp3]<hr>
            [sound:_1sec.mp3]
            [anki:play:q:0]
        """.trimIndent()
        val rendered = AnkiDroidContract.replaceSoundTagsWithButtons(html)
        assertTrue(rendered.contains("href=\"ankiplayfile:04_0073.mp3\""))
        assertFalse(rendered.contains("_1sec.mp3"))
        assertTrue(rendered.contains("href=\"ankiplayidx:q:0\""))
        assertTrue(rendered.contains("<svg"))
    }

    @Test
    fun extractVocabularyDiscardsImageOnlyAndAudioOnlyCards() {
        val cards = listOf(
            AnkiDroidContract.CardContent(
                id = 1L,
                questionHtml = "<ruby>記憶<rt>きおく</rt></ruby>",
                answerHtml = "memory",
                rawNoteFields = "<ruby>記憶<rt>きおく</rt></ruby>\u001Fmemory",
                deckName = "Japanese"
            ),
            AnkiDroidContract.CardContent(
                id = 2L,
                questionHtml = "<img src=\"04_0073.jpg\" /> [sound:04_0073.mp3]",
                answerHtml = "<img src=\"04_0073_ans.jpg\" />",
                imageFiles = listOf("04_0073.jpg"),
                questionAudioFiles = listOf("04_0073.mp3"),
                rawNoteFields = "<img src=\"04_0073.jpg\" />\u001F[sound:04_0073.mp3]",
                deckName = "Visual"
            ),
            AnkiDroidContract.CardContent(
                id = 3L,
                questionHtml = "patient",
                answerHtml = "Meaning",
                rawNoteFields = "patient\u001FMeaning",
                deckName = "English"
            )
        )

        val result = ContextualStoryService.extractVocabularyFromCards(cards)
        assertEquals(listOf("記憶", "patient"), result.candidates.map { it.word })
        assertEquals(1, result.discarded.size)
        assertEquals("Solo imagen", result.discarded.first().reason)
    }

    @Test
    fun recommendedBatchPrioritizesFailedCardsAndMatchesScript() {
        val candidates = listOf(
            ContextualStoryService.WordCandidate(
                id = "c1", cardId = 1L, word = "resilient", deckName = "EN", failedToday = false, script = "latin"
            ),
            ContextualStoryService.WordCandidate(
                id = "c2", cardId = 2L, word = "abandon", deckName = "EN", failedToday = false, script = "latin"
            ),
            ContextualStoryService.WordCandidate(
                id = "c3", cardId = 3L, word = "patient", deckName = "EN", failedToday = true, script = "latin"
            ),
            ContextualStoryService.WordCandidate(
                id = "c4", cardId = 4L, word = "記憶", deckName = "JP", failedToday = false, script = "japanese"
            )
        )

        val recommended = ContextualStoryService.computeRecommendedBatchIds(candidates, maxCount = 2)
        assertTrue(recommended.contains("c3"))
        assertEquals(2, recommended.size)
        assertFalse(recommended.contains("c4"))
    }

    @Test
    fun buildPracticePromptIncludesSelectionsWithoutNetwork() {
        val prompt = ContextualStoryService.buildPracticePrompt(
            words = listOf("shutter", "lens", "shutter"),
            theme = "custom",
            length = "medium",
            level = "C1",
            style = "dialogue",
            customTopic = "Street photography"
        )
        assertTrue(prompt.contains("Diálogo natural"))
        assertTrue(prompt.contains("Media (aproximadamente 160 a 230 palabras)"))
        assertTrue(prompt.contains("C1 (Avanzado"))
        assertTrue(prompt.contains("Tema libre: Street photography"))
        assertTrue(prompt.contains("PALABRAS A INTEGRAR OBLIGATORIAMENTE (2):"))
        assertTrue(prompt.contains("1. shutter"))
        assertTrue(prompt.contains("2. lens"))
    }
}
