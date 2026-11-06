package com.ankidayreview.app

import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import java.util.Calendar

/**
 * Contrato de datos y lógica de consulta de solo lectura para Android.
 * Replica fielmente las reglas de Anki:
 * - Rollover hour (por defecto 04:00 AM)
 * - revlog.id >= inicio_del_dia_ms
 * - SELECT DISTINCT cid
 * - Cero escrituras
 */
object AnkiDroidContract {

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
            cutoffToday - (24 * 60 * 60 * 1000L) // Ayer a las 4 AM
        } else {
            cutoffToday // Hoy a las 4 AM
        }
    }

    /**
     * Recupera los IDs de las tarjetas estudiadas hoy desde una base de datos SQLite en modo solo lectura.
     */
    fun getStudiedCardsToday(db: SQLiteDatabase, startDayMs: Long): List<Long> {
        val cardIds = mutableListOf<Long>()
        val query = """
            SELECT DISTINCT cid 
            FROM revlog 
            WHERE id >= ? 
            ORDER BY id ASC
        """.trimIndent()

        val cursor: Cursor = db.rawQuery(query, arrayOf(startDayMs.toString()))
        cursor.use {
            val cidColIndex = it.getColumnIndex("cid")
            while (it.moveToNext()) {
                cardIds.add(it.getLong(cidColIndex))
            }
        }
        return cardIds
    }

    data class CardContent(
        val id: Long,
        val question: String,
        val answer: String,
        val deckName: String = "Colección Anki"
    )

    /**
     * Recupera el contenido de la tarjeta uniendo cards y notes en modo solo lectura.
     */
    fun getCardContent(db: SQLiteDatabase, cardId: Long): CardContent? {
        val query = """
            SELECT c.id, n.flds, n.mid, c.ord
            FROM cards c
            JOIN notes n ON c.nid = n.id
            WHERE c.id = ?
        """.trimIndent()

        var content: CardContent? = null
        val cursor: Cursor = db.rawQuery(query, arrayOf(cardId.toString()))
        cursor.use {
            if (it.moveToFirst()) {
                val flds = it.getString(it.getColumnIndexOrThrow("flds"))
                // Los campos de Anki se separan mediante el delimitador 0x1f
                val fields = flds.split("\u001F")
                val question = if (fields.isNotEmpty()) fields[0] else "Pregunta"
                val answer = if (fields.size > 1) fields[1] else "(Sin respuesta adicional)"
                content = CardContent(cardId, question, answer)
            }
        }
        return content
    }
}
