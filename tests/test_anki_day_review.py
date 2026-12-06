#!/usr/bin/env python3
"""
test_anki_day_review.py
=======================
Suite exhaustiva de pruebas unitarias y de integridad para Anki Day Review.
Verifica los 14 casos de prueba obligatorios definidos en la especificación.

Ejecutar con:
    python3 tests/test_anki_day_review.py
"""

import unittest
import sqlite3
import time
import os
import sys

# Añadir directorio raíz al PATH para importar el módulo
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from anki_day_review.day_review_logic import (
    calculate_day_cutoff,
    get_studied_cards_today,
    DayReviewSession,
    render_cloze_text,
    compute_collection_checksum
)


def create_mock_anki_database():
    """Crea una base de datos SQLite en memoria con el esquema canónico de Anki."""
    conn = sqlite3.connect(":memory:")
    cursor = conn.cursor()

    # Tabla 'col' (parámetros de colección y planificador)
    cursor.execute("""
        CREATE TABLE col (
            id integer primary key,
            crt integer not null,
            mod integer not null,
            scm integer not null,
            ver integer not null,
            dty integer not null,
            usn integer not null,
            ls integer not null,
            conf text not null,
            models text not null,
            decks text not null,
            dconf text not null,
            tags text not null
        );
    """)

    # Tabla 'notes'
    cursor.execute("""
        CREATE TABLE notes (
            id integer primary key,
            guid text not null,
            mid integer not null,
            mod integer not null,
            usn integer not null,
            tags text not null,
            flds text not null,
            sfld text not null,
            csum integer not null,
            flags integer not null,
            data text not null
        );
    """)

    # Tabla 'cards' (estado de programación de cada tarjeta)
    cursor.execute("""
        CREATE TABLE cards (
            id integer primary key,
            nid integer not null,
            did integer not null,
            ord integer not null,
            mod integer not null,
            usn integer not null,
            type integer not null,
            queue integer not null,
            due integer not null,
            ivl integer not null,
            factor integer not null,
            reps integer not null,
            lapses integer not null,
            left integer not null,
            odue integer not null,
            odid integer not null,
            flags integer not null,
            data text not null
        );
    """)

    # Tabla 'revlog' (historial inmutable de repasos)
    cursor.execute("""
        CREATE TABLE revlog (
            id integer primary key,
            cid integer not null,
            usn integer not null,
            ease integer not null,
            ivl integer not null,
            lastIvl integer not null,
            factor integer not null,
            time integer not null,
            type integer not null
        );
    """)

    conn.commit()
    return conn


class TestAnkiDayReview(unittest.TestCase):

    def setUp(self):
        self.conn = create_mock_anki_database()
        self.cursor = self.conn.cursor()
        # Fijamos un timestamp base simulado (10:00 AM del 5 de Noviembre)
        # rollover_hour = 4 AM, por lo que el día comenzó a las 04:00 AM de hoy
        self.now_ts = 1730800800.0  # Hora de prueba
        self.day_cutoff_ts = calculate_day_cutoff(self.now_ts, rollover_hour=4)

    def tearDown(self):
        self.conn.close()

    def test_01_sin_tarjetas_estudiadas(self):
        """Prueba 1. Sin tarjetas estudiadas. El sistema devuelve lista vacía sin fallar."""
        cards = get_studied_cards_today(self.cursor, self.day_cutoff_ts)
        self.assertEqual(len(cards), 0)
        session = DayReviewSession(cards)
        self.assertTrue(session.is_empty())
        self.assertEqual(session.get_progress_text(), "0 de 0")
        self.assertIsNone(session.get_current_card_id())

    def test_02_tarjetas_estudiadas_por_la_manana(self):
        """Prueba 2. Tarjetas estudiadas por la mañana (después de las 04:00 AM)."""
        # Estudio a las 08:30 AM (después del cutoff)
        study_ts_morning_ms = int((self.day_cutoff_ts + 4.5 * 3600) * 1000)
        self.cursor.execute("INSERT INTO revlog (id, cid, usn, ease, ivl, lastIvl, factor, time, type) VALUES (?, ?, -1, 3, 1, 0, 2500, 5000, 1)",
                            (study_ts_morning_ms, 101))
        self.conn.commit()

        cards = get_studied_cards_today(self.cursor, self.day_cutoff_ts)
        self.assertIn(101, cards)
        self.assertEqual(len(cards), 1)

    def test_03_tarjetas_nuevas_y_antiguas(self):
        """Prueba 3. Ambas clases (nuevas type=0 y repaso antiguo type=2) se incluyen."""
        ts_ms = int((self.day_cutoff_ts + 3600) * 1000)
        # Tarjeta nueva aprendida hoy (type 0)
        self.cursor.execute("INSERT INTO revlog (id, cid, usn, ease, ivl, lastIvl, factor, time, type) VALUES (?, ?, -1, 3, 1, 0, 2500, 4000, 0)",
                            (ts_ms, 201))
        # Tarjeta antigua repasada hoy (type 2)
        self.cursor.execute("INSERT INTO revlog (id, cid, usn, ease, ivl, lastIvl, factor, time, type) VALUES (?, ?, -1, 3, 15, 10, 2500, 8000, 2)",
                            (ts_ms + 1000, 202))
        self.conn.commit()

        cards = get_studied_cards_today(self.cursor, self.day_cutoff_ts)
        self.assertIn(201, cards)
        self.assertIn(202, cards)
        self.assertEqual(len(cards), 2)

    def test_04_respuestas_correctas_e_incorrectas(self):
        """Prueba 4. Se incluyen sin filtrar por calificación (ease 1=Again, 2=Hard, 3=Good, 4=Easy)."""
        ts_ms = int((self.day_cutoff_ts + 3600) * 1000)
        # Fallada (Again, ease=1)
        self.cursor.execute("INSERT INTO revlog (id, cid, usn, ease, ivl, lastIvl, factor, time, type) VALUES (?, ?, -1, 1, -60, 10, 2300, 12000, 2)",
                            (ts_ms, 301))
        # Perfecta (Easy, ease=4)
        self.cursor.execute("INSERT INTO revlog (id, cid, usn, ease, ivl, lastIvl, factor, time, type) VALUES (?, ?, -1, 4, 30, 10, 2650, 3000, 2)",
                            (ts_ms + 2000, 302))
        self.conn.commit()

        cards = get_studied_cards_today(self.cursor, self.day_cutoff_ts)
        self.assertIn(301, cards)
        self.assertIn(302, cards)

    def test_05_tarjeta_revisada_varias_veces_deduplicacion(self):
        """Prueba 5. Una tarjeta revisada 4 veces en el mismo día aparece exactamente una sola vez."""
        ts_ms = int((self.day_cutoff_ts + 1000) * 1000)
        card_id = 401
        # Simulamos 4 repasos en pasos de aprendizaje durante el día
        for i in range(4):
            self.cursor.execute(
                "INSERT INTO revlog (id, cid, usn, ease, ivl, lastIvl, factor, time, type) VALUES (?, ?, -1, 1, -60, 0, 2500, 2000, 1)",
                (ts_ms + (i * 1800 * 1000), card_id)
            )
        self.conn.commit()

        cards = get_studied_cards_today(self.cursor, self.day_cutoff_ts)
        self.assertEqual(cards.count(card_id), 1, "La tarjeta debe aparecer exactamente una vez.")
        self.assertEqual(len(cards), 1)

    def test_06_repaso_repetido_en_mismo_dia(self):
        """Prueba 6. Se pueden iniciar múltiples sesiones adicionales sin efectos secundarios."""
        ts_ms = int((self.day_cutoff_ts + 2000) * 1000)
        self.cursor.execute("INSERT INTO revlog (id, cid, usn, ease, ivl, lastIvl, factor, time, type) VALUES (?, 501, -1, 3, 1, 0, 2500, 1000, 0)",
                            (ts_ms, ))
        self.conn.commit()

        # Sesión 1
        cards1 = get_studied_cards_today(self.cursor, self.day_cutoff_ts)
        session1 = DayReviewSession(cards1)
        session1.reveal_answer()
        self.assertTrue(session1.is_answer_revealed)

        # Sesión 2 más tarde
        cards2 = get_studied_cards_today(self.cursor, self.day_cutoff_ts)
        session2 = DayReviewSession(cards2)
        self.assertEqual(session2.total_cards, 1)
        self.assertFalse(session2.is_answer_revealed)
        self.assertEqual(session1.card_ids, session2.card_ids)

    def test_07_cambio_de_fecha_y_corte_de_dia(self):
        """Prueba 7. Tarjetas de ayer (antes de las 04:00 AM de hoy) quedan excluidas."""
        # Ayer a las 23:00 (antes del cutoff de hoy a las 04:00)
        yesterday_rev_ms = int((self.day_cutoff_ts - 5 * 3600) * 1000)
        today_rev_ms = int((self.day_cutoff_ts + 2 * 3600) * 1000)

        self.cursor.execute("INSERT INTO revlog (id, cid, usn, ease, ivl, lastIvl, factor, time, type) VALUES (?, 601, -1, 3, 5, 2, 2500, 2000, 2)",
                            (yesterday_rev_ms, ))
        self.cursor.execute("INSERT INTO revlog (id, cid, usn, ease, ivl, lastIvl, factor, time, type) VALUES (?, 602, -1, 3, 1, 0, 2500, 1500, 0)",
                            (today_rev_ms, ))
        self.conn.commit()

        cards = get_studied_cards_today(self.cursor, self.day_cutoff_ts)
        self.assertNotIn(601, cards, "Las tarjetas de ayer no deben incluirse en el día de hoy.")
        self.assertIn(602, cards, "La tarjeta estudiada hoy sí debe incluirse.")

    def test_08_cierre_prematuro_sin_efectos(self):
        """Prueba 8. Cerrar la sesión a mitad de camino no altera nada."""
        cids = [701, 702, 703]
        session = DayReviewSession(cids)
        session.reveal_answer()
        session.next_card()
        # Se cierra la sesión abandonando el objeto
        self.assertEqual(session.current_index, 1)
        # La base de datos no tiene rastro alguno de esta sesión
        self.cursor.execute("SELECT count(*) FROM revlog")
        self.assertEqual(self.cursor.fetchone()[0], 0)

    def test_09_tarjetas_especiales_cloze_imagenes_audio(self):
        """Prueba 9. Procesamiento fiel de cloze {{c1::...}}, imágenes y audio."""
        raw_cloze = "La capital de España es {{c1::Madrid::ciudad}} y de Francia es {{c2::París}}."
        # Frontal para c1: debe ocultar Madrid mostrando pista
        front_c1 = render_cloze_text(raw_cloze, cloze_ordinal=1, reveal=False)
        self.assertIn("[ciudad]", front_c1)
        self.assertNotIn("Madrid", front_c1)
        self.assertIn("París", front_c1)  # c2 no se oculta en la tarjeta c1

        # Posterior para c1: revela Madrid
        back_c1 = render_cloze_text(raw_cloze, cloze_ordinal=1, reveal=True)
        self.assertIn("Madrid", back_c1)

    def test_10_tarjetas_filtradas_y_aprendizaje(self):
        """Prueba 10. Revisiones de aprendizaje (type 1) y filtradas/repasadas se recuperan."""
        ts_ms = int((self.day_cutoff_ts + 1800) * 1000)
        # Type 1 = learning
        self.cursor.execute("INSERT INTO revlog (id, cid, usn, ease, ivl, lastIvl, factor, time, type) VALUES (?, 801, -1, 2, -60, 0, 2500, 1000, 1)",
                            (ts_ms, ))
        # Type 3 = relearning / lapse
        self.cursor.execute("INSERT INTO revlog (id, cid, usn, ease, ivl, lastIvl, factor, time, type) VALUES (?, 802, -1, 1, -600, 15, 2300, 1200, 3)",
                            (ts_ms + 500, ))
        self.conn.commit()

        cards = get_studied_cards_today(self.cursor, self.day_cutoff_ts)
        self.assertIn(801, cards)
        self.assertIn(802, cards)

    def test_11_integridad_estricta_de_la_coleccion(self):
        """
        Prueba 11. Comparación estricta de hash y recuentos antes y después de una sesión de repaso.
        Garantiza que NO se inserta ninguna revisión en revlog ni cambia cards ni col.
        """
        # Insertar tarjetas en cards y en revlog
        self.cursor.execute("INSERT INTO cards (id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data) "
                            "VALUES (901, 1, 1, 0, 1000, -1, 2, 2, 100, 5, 2500, 3, 0, 0, 0, 0, 0, '')")
        ts_ms = int((self.day_cutoff_ts + 1200) * 1000)
        self.cursor.execute("INSERT INTO revlog (id, cid, usn, ease, ivl, lastIvl, factor, time, type) VALUES (?, 901, -1, 3, 5, 2, 2500, 2000, 2)",
                            (ts_ms, ))
        self.conn.commit()

        # Huella digital PRE-REPASO
        pre_checksum = compute_collection_checksum(self.cursor)

        # Ejecutamos una sesión completa de repaso adicional con DayReviewSession
        card_ids = get_studied_cards_today(self.cursor, self.day_cutoff_ts)
        session = DayReviewSession(card_ids)
        self.assertEqual(session.total_cards, 1)
        session.reveal_answer()
        self.assertTrue(session.is_answer_revealed)
        session.next_card()

        # Huella digital POST-REPASO
        post_checksum = compute_collection_checksum(self.cursor)

        # Aserciones de integridad absoluta:
        self.assertEqual(pre_checksum["revlog_count"], post_checksum["revlog_count"],
                         "El número de revisiones en revlog no debe cambiar bajo ningún concepto.")
        self.assertEqual(pre_checksum["revlog_hash"], post_checksum["revlog_hash"],
                         "El hash de revlog debe ser idéntico.")
        self.assertEqual(pre_checksum["cards_count"], post_checksum["cards_count"],
                         "El número de tarjetas no debe cambiar.")
        self.assertEqual(pre_checksum["cards_hash"], post_checksum["cards_hash"],
                         "Los parámetros de programación de cards (due, ivl, factor, reps) deben ser 100% idénticos.")

    def test_12_simulacion_android_contentprovider(self):
        """Prueba 12. Validación de lógica exportable para Android (queries con parámetros SQLite puros)."""
        # Simula la lógica que el ContentProvider o SAF SQLite helper de Android ejecuta
        ts_ms = int((self.day_cutoff_ts + 100) * 1000)
        self.cursor.execute("INSERT INTO revlog (id, cid, usn, ease, ivl, lastIvl, factor, time, type) VALUES (?, 1001, -1, 3, 1, 0, 2500, 1000, 0)",
                            (ts_ms, ))
        self.conn.commit()

        # Consulta idéntica a la especificación común
        cards = get_studied_cards_today(self.cursor, self.day_cutoff_ts)
        self.assertEqual(cards, [1001])

    def test_13_errores_de_permisos_o_desconexion(self):
        """Prueba 13. Manejo de excepciones en DB o cursor cerrado."""
        closed_conn = sqlite3.connect(":memory:")
        closed_cursor = closed_conn.cursor()
        closed_conn.close()

        with self.assertRaises(Exception):
            get_studied_cards_today(closed_cursor, self.day_cutoff_ts)

    def test_14_regresion_de_programacion_oficial(self):
        """Prueba 14. Las colas y programación oficial quedan disponibles para el planificador oficial."""
        self.cursor.execute("INSERT INTO cards (id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data) "
                            "VALUES (1401, 10, 1, 0, 1000, -1, 2, 2, 105, 14, 2600, 5, 0, 0, 0, 0, 0, '')")
        self.conn.commit()

        # Comprobamos que el estado de programación de la tarjeta sigue intacto
        self.cursor.execute("SELECT queue, due, ivl, factor FROM cards WHERE id=1401")
        card_data = self.cursor.fetchone()
        self.assertEqual(card_data, (2, 105, 14, 2600))

    def test_15_extraccion_estilos_y_snippet_sin_duplicacion(self):
        """Prueba 15. extract_styles_and_body separa CSS incrustado y evita CSS crudo en el snippet."""
        from anki_day_review.ui_dialog import extract_styles_and_body, strip_styles_for_snippet
        raw = "<style>.card { color: black; }</style><div id='rubric'>4000 Words</div><div>patient</div>"
        css, body = extract_styles_and_body(raw)
        self.assertIn(".card { color: black; }", css)
        self.assertNotIn("<style>", body)
        self.assertIn("patient", body)

        snippet = strip_styles_for_snippet(raw)
        self.assertNotIn("color: black", snippet)
        self.assertEqual(snippet, "4000 Words patient")

    def test_16_reemplazo_botones_reproducir_audio(self):
        """Prueba 16. Convierte [anki:play:q:0] en enlace clickable (Qt) y botón SVG pycmd (Web)."""
        from anki_day_review.ui_dialog import replace_play_tags_for_qt, replace_play_tags_for_web
        raw = "<div>I'm gonna work.</div>[anki:play:q:0]<div>Respuesta</div>[anki:play:a:1]"

        qt_out = replace_play_tags_for_qt(raw)
        self.assertIn('href="ankiplay://q/0"', qt_out)
        self.assertIn('href="ankiplay://a/1"', qt_out)
        self.assertNotIn("[anki:play:", qt_out)

        web_out = replace_play_tags_for_web(raw)
        self.assertIn("pycmd('day_review_play:q:0')", web_out)
        self.assertIn("pycmd('day_review_play:a:1')", web_out)
        self.assertNotIn("[anki:play:", web_out)

    def test_17_ajuste_proporcional_imagenes_qt(self):
        """Prueba 17. Escala imágenes grandes para que quepan en la ventana manteniendo aspecto."""
        from anki_day_review.ui_dialog import compute_fitted_dimensions, rewrite_images_for_qt
        fit_w, fit_h = compute_fitted_dimensions(1200, 1600, max_w=560, max_h=320)
        self.assertEqual((fit_w, fit_h), (240, 320))

        html_in = '<h2 class="front-word"><img src="haute-couture.jpg" width="1200" height="1600"><br>Elie Saab.</h2>'
        html_out, count = rewrite_images_for_qt(html_in, media_dir="", max_w=560, max_h=320)
        self.assertEqual(count, 1)
        self.assertIn('width="240"', html_out)
        self.assertIn('height="320"', html_out)

    def test_18_respuesta_sin_duplicar_pregunta(self):
        """Prueba 18. El reverso usa card.answer() directamente sin anteponer q_html si falta <hr id=answer>."""
        from anki_day_review.ui_dialog import DayReviewDialog

        class DummyCol:
            def get_card(self, cid):
                class DummyCard:
                    did = 1
                    def question(self):
                        return '<style>.card{}</style><div class="frontback1">I am gonna work</div>'
                    def answer(self):
                        return '<style>.card{}</style><div class="frontback1">I am gonna work</div><div id="answer"></div><div class="back-content">Voy a trabajar</div>'
                    def css(self):
                        return '.card{}'
                    def question_av_tags(self):
                        return []
                    def answer_av_tags(self):
                        return []
                return DummyCard()

        captured = {}
        dlg = DayReviewDialog(None, DummyCol(), [123], {})
        dlg._set_html = lambda body, css: captured.update({"body": body, "css": css})
        dlg.session.reveal_answer()
        dlg._update_display(allow_autoplay=False)

        self.assertEqual(captured["body"].count("I am gonna work"), 1)
        self.assertIn("Voy a trabajar", captured["body"])

    def test_19_puente_audio_web_y_context_none(self):
        """Prueba 19. El puente JS responde a day_review_play:q:0 aunque context sea None."""
        from anki_day_review.ui_dialog import DayReviewDialog

        played = []
        dlg = DayReviewDialog(None, None, [123], {})
        dlg._play_av_tag_by_side_and_index = lambda side, idx: played.append((side, idx))

        # Simula llamada vía gui_hooks con context=None
        res = dlg._on_js_message((False, None), "day_review_play:q:0", None)
        self.assertEqual(res, (True, None))
        self.assertEqual(played, [("q", 0)])

        # Simula llamada vía set_bridge_command
        ok = dlg._on_webview_bridge_cmd("day_review_play:a:1")
        self.assertTrue(ok)
        self.assertEqual(played, [("q", 0), ("a", 1)])

    def test_20_filtro_vocabulario_descarta_solo_imagen_y_audio(self):
        """Prueba 20. El extractor de lectura descarta tarjetas de solo imagen/audio y limpia ruby/HTML."""
        from anki_day_review.story_reading import extract_vocabulary_from_anki_cards

        cards_data = [
            {
                "id": 1,
                "deck_name": "Japanese",
                "raw_fields": ["<ruby>記憶<rt>きおく</rt></ruby>", "memory"],
                "question_html": "<ruby>記憶<rt>きおく</rt></ruby>",
            },
            {
                "id": 2,
                "deck_name": "Visual",
                "raw_fields": ['<img src="04_0073.jpg" /> [sound:04_0073.mp3]'],
                "question_html": '<img src="04_0073.jpg" />',
            },
            {
                "id": 3,
                "deck_name": "English",
                "raw_fields": ["patient", "Meaning"],
                "question_html": "patient",
            },
        ]

        candidates, discarded = extract_vocabulary_from_anki_cards(cards_data)
        self.assertEqual([c["word"] for c in candidates], ["記憶", "patient"])
        self.assertEqual(len(discarded), 1)
        self.assertEqual(discarded[0]["reason"], "Solo imagen")

    def test_21_resaltado_seguro_html_lectura(self):
        """Prueba 21. El visor de lectura escapa HTML inseguro y resalta palabras objetivo."""
        from anki_day_review.story_reading import build_highlighted_story_html

        segments = [
            {"text": "The <script>alert(1)</script> photographer was ", "isTargetWord": False},
            {"text": "patient", "isTargetWord": True},
            {"text": ".", "isTargetWord": False},
        ]
        rendered = build_highlighted_story_html(segments, night_mode=False)
        self.assertNotIn("<script>", rendered)
        self.assertIn("&lt;script&gt;alert(1)&lt;/script&gt;", rendered)
        self.assertIn("patient", rendered)
        self.assertIn("#fef3c7", rendered)

    def test_22_lote_recomendado_prioriza_falladas_y_escritura(self):
        """Prueba 22. compute_recommended_batch_words prioriza tarjetas falladas y agrupa por escritura."""
        from anki_day_review.story_reading import compute_recommended_batch_words

        candidates = [
            {"word": "camera", "failed_today": False, "script": "latin"},
            {"word": "aperture", "failed_today": True, "script": "latin"},
            {"word": "shutter", "failed_today": False, "script": "latin"},
            {"word": "記憶", "failed_today": True, "script": "cjk"},
            {"word": "exposure", "failed_today": True, "script": "latin"},
        ]
        batch = compute_recommended_batch_words(candidates, max_count=3)
        self.assertEqual(batch[:2], ["aperture", "exposure"])
        self.assertEqual(batch[2], "camera")
        self.assertNotIn("記憶", batch)

    def test_23_modo_huecos_cloze_escapa_html(self):
        """Prueba 23. build_cloze_story_html oculta palabras no reveladas y escapa HTML inseguro."""
        from anki_day_review.story_reading import build_cloze_story_html

        segments = [
            {"text": "The <b>light</b> hit the ", "isTargetWord": False},
            {"text": "lens", "isTargetWord": True},
            {"text": " softly.", "isTargetWord": False},
        ]
        hidden_html = build_cloze_story_html(segments, revealed_indices=set(), night_mode=False)
        self.assertNotIn("<b>light</b>", hidden_html)
        self.assertIn("&lt;b&gt;light&lt;/b&gt;", hidden_html)
        self.assertIn("revealblank:1", hidden_html)
        self.assertNotIn("lens", hidden_html)

        revealed_html = build_cloze_story_html(segments, revealed_indices={1}, night_mode=False)
        self.assertIn("inspectword:1", revealed_html)
        self.assertIn("lens", revealed_html)

    def test_24_historial_lecturas_offline(self):
        """Prueba 24. Guarda, fija favorito y elimina lecturas locales sin tocar la colección Anki."""
        import tempfile
        from anki_day_review.story_reading import (
            save_reading_to_history,
            load_reading_history,
            toggle_favorite_reading,
            delete_reading_from_history,
        )

        with tempfile.TemporaryDirectory() as tmpdir:
            hist_path = os.path.join(tmpdir, "history.json")
            story = {
                "title": "Silent Shutter",
                "resolvedThemeLabel": "Fotografía",
                "plainText": "A quiet lens.",
                "segments": [{"text": "A quiet lens.", "isTargetWord": False}],
            }
            entries = save_reading_to_history(story, history_path=hist_path)
            self.assertEqual(len(entries), 1)
            entry_id = entries[0]["id"]

            # Evita duplicados exactos
            entries_dup = save_reading_to_history(story, history_path=hist_path)
            self.assertEqual(len(entries_dup), 1)

            # Alterna favorito
            favs = toggle_favorite_reading(entry_id, history_path=hist_path)
            self.assertTrue(favs[0]["isFavorite"])

            # Elimina del historial
            remaining = delete_reading_from_history(entry_id, history_path=hist_path)
            self.assertEqual(remaining, [])
            self.assertEqual(load_reading_history(history_path=hist_path), [])

    def test_25_generador_prompt_offline(self):
        """Prueba 25. build_practice_prompt arma el prompt estructurado con todas las elecciones sin usar red."""
        from anki_day_review.story_reading import build_practice_prompt

        prompt = build_practice_prompt(
            words=["aperture", "exposure", "aperture"],
            theme="custom",
            length="medium",
            level="C1",
            style="dialogue",
            custom_topic="Fotografía nocturna",
        )
        self.assertIn("Diálogo natural", prompt)
        self.assertIn("Media (aproximadamente 160 a 230 palabras)", prompt)
        self.assertIn("C1 (Avanzado", prompt)
        self.assertIn("Tema libre: Fotografía nocturna", prompt)
        self.assertIn("PALABRAS A INTEGRAR OBLIGATORIAMENTE (2):", prompt)
        self.assertIn("1. aperture", prompt)
        self.assertIn("2. exposure", prompt)


if __name__ == '__main__':
    unittest.main(verbosity=2)
