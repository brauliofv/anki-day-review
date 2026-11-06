package com.ankidayreview.app

/**
 * Gestor del estado de la sesión de repaso en Android.
 * 100% en memoria, efímero, desacoplado del almacenamiento persistente.
 */
class ReviewSessionManager(val cardIds: List<Long>) {
    var currentIndex: Int = 0
        private set

    var isAnswerRevealed: Boolean = false
        private set

    val totalCards: Int
        get() = cardIds.size

    val isEmpty: Boolean
        get() = cardIds.isEmpty()

    fun getCurrentCardId(): Long? {
        return if (currentIndex in 0 until totalCards) {
            cardIds[currentIndex]
        } else null
    }

    fun revealAnswer() {
        isAnswerRevealed = true
    }

    fun nextCard(): Boolean {
        if (currentIndex < totalCards - 1) {
            currentIndex++
            isAnswerRevealed = false
            return true
        }
        return false
    }

    fun previousCard(): Boolean {
        if (currentIndex > 0) {
            currentIndex--
            isAnswerRevealed = false
            return true
        }
        return false
    }

    val progressText: String
        get() = if (isEmpty) "0 de 0" else "${currentIndex + 1} de $totalCards"

    val hasNext: Boolean
        get() = currentIndex < totalCards - 1

    val hasPrevious: Boolean
        get() = currentIndex > 0
}
