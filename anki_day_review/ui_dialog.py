"""
ui_dialog.py
============
Ventana gráfica de repaso adicional para Anki de escritorio.
Compatible con Anki 2.1.50+, Anki 23.x, 24.x y Anki 26.x (PyQt6 y PyQt5).

Características clave:
1. Doble Motor de Renderizado:
   - Motor Primario: QTextBrowser (Nativo de Qt) — 100% inmune a restricciones de
     confinamiento de Ubuntu Snap, aceleración por hardware o fallos de Chromium.
     Renderiza de inmediato texto rico, furigana (ruby), IPA, colores, tablas e
     imágenes locales desde collection.media.
   - Motor Secundario: AnkiWebView (Chromium) — Conmutable con un solo clic.
2. Inspector de Diagnóstico en Tiempo Real:
   - Permite verificar al instante el ID de la tarjeta, longitud del HTML extraído,
     etiquetas de audio detectadas, motor activo y copiar el código fuente exacto.
3. Compatibilidad total con Dark Mode nativo de Anki en Linux.
4. Soporte de audio y pronunciación con aqt.sound.av_player.
5. 100% de Solo Lectura: Cero botones de calificación (Again, Hard, Good, Easy)
   y cero alteraciones a revlog, FSRS o SM-2.
"""

from typing import Optional, List, Any
import html
import re

try:
    from aqt import mw
    from aqt.qt import (
        QDialog, QVBoxLayout, QHBoxLayout, QPushButton, QLabel,
        QFrame, QSizePolicy, QApplication, QKeySequence, QShortcut,
        QTextBrowser, QPlainTextEdit, QMessageBox
    )
    from PyQt6.QtCore import Qt, QUrl
    from PyQt6.QtGui import QColor
    QT_VERSION = 6
    HAS_QT = True
except ImportError:
    try:
        from aqt import mw
        from aqt.qt import (
            QDialog, QVBoxLayout, QHBoxLayout, QPushButton, QLabel,
            QFrame, QSizePolicy, QApplication, QKeySequence, QShortcut,
            QTextBrowser, QPlainTextEdit, QMessageBox
        )
        from PyQt5.QtCore import Qt, QUrl
        from PyQt5.QtGui import QColor
        QT_VERSION = 5
        HAS_QT = True
    except ImportError:
        QT_VERSION = 0
        HAS_QT = False
        # Clases de sustitución sin interfaz gráfica para pruebas automatizadas en CLI
        class QDialog:
            def __init__(self, parent=None): pass
            def exec(self): pass
            def close(self): pass
            def setWindowTitle(self, title): pass
            def resize(self, w, h): pass
            def setMinimumSize(self, w, h): pass
            def showEvent(self, ev): pass
        class QVBoxLayout:
            def __init__(self, *args): pass
            def setContentsMargins(self, *args): pass
            def setSpacing(self, *args): pass
            def addLayout(self, *args): pass
            def addWidget(self, *args, **kwargs): pass
            def addStretch(self): pass
        class QHBoxLayout(QVBoxLayout): pass
        class QPushButton:
            def __init__(self, text="", parent=None): self.clicked = self
            def connect(self, fn): pass
            def setStyleSheet(self, s): pass
            def setToolTip(self, s): pass
            def setEnabled(self, b): pass
            def setText(self, t): pass
        class QLabel:
            def __init__(self, text="", parent=None): pass
            def setStyleSheet(self, s): pass
            def setText(self, s): pass
            def setWordWrap(self, b): pass
            def setAlignment(self, a): pass
        class QTextBrowser:
            def __init__(self, parent=None): pass
            def setStyleSheet(self, s): pass
            def setHtml(self, s): pass
            def setOpenExternalLinks(self, b): pass
            def setSearchPaths(self, paths): pass
            def setVisible(self, b): pass
        class QPlainTextEdit:
            def __init__(self, parent=None): pass
            def setPlainText(self, s): pass
            def setReadOnly(self, b): pass
            def setStyleSheet(self, s): pass
        class QMessageBox:
            @staticmethod
            def information(*args): pass
        class QFrame:
            StyledPanel = 0
            class Shape:
                StyledPanel = 0
            def __init__(self, parent=None): pass
            def setFrameShape(self, s): pass
            def setStyleSheet(self, s): pass
            def setVisible(self, b): pass
        class QKeySequence:
            def __init__(self, k): pass
        class QShortcut:
            def __init__(self, seq, parent, callback): pass
        class QApplication:
            @staticmethod
            def clipboard():
                class DummyClip:
                    def setText(self, s): pass
                return DummyClip()
        class QColor:
            def __init__(self, *args): pass
        class Qt:
            AlignCenter = 0
            class AlignmentFlag:
                AlignCenter = 0
            class Key:
                Key_Space = 32
                Key_Left = 37
                Key_Right = 39
                Key_Escape = 27
            Key_Space = 32
            Key_Left = 37
            Key_Right = 39
            Key_Escape = 27

try:
    from aqt.webview import AnkiWebView
    HAS_ANKI_WEBVIEW = True
except ImportError:
    HAS_ANKI_WEBVIEW = False

try:
    from aqt import gui_hooks
    HAS_GUI_HOOKS = True
except ImportError:
    HAS_GUI_HOOKS = False

from .day_review_logic import DayReviewSession, render_cloze_text


class CardRenderData:
    """Contenedor de los datos de renderizado de la tarjeta."""
    def __init__(self, q_html: str, a_html: str, css: str = "", q_av: list = None, a_av: list = None, deck_name: str = "", model_name: str = ""):
        self.q_html = q_html
        self.a_html = a_html
        self.css = css
        self.q_av = q_av or []
        self.a_av = a_av or []
        self.deck_name = deck_name
        self.model_name = model_name


def extract_card_render_data(card, col) -> CardRenderData:
    """
    Extrae el contenido HTML, CSS y referencias de audio/video de la tarjeta
    utilizando los métodos oficiales de Card de Anki.
    """
    q_html = ""
    a_html = ""
    css = ""
    q_av = []
    a_av = []
    deck_name = ""
    model_name = ""

    if card:
        # Extraer nombres descriptivos
        try:
            if col and hasattr(col, "decks"):
                d = col.decks.get(card.did)
                if d:
                    deck_name = d.get("name", "")
        except Exception:
            pass

        try:
            note = card.note() if hasattr(card, "note") else None
            if note and hasattr(note, "model"):
                model_name = note.model().get("name", "")
        except Exception:
            pass

        # 1. Métodos directos y oficiales de Card en Anki (estables en todas las versiones)
        try:
            if hasattr(card, "question"):
                q_html = card.question()
            if hasattr(card, "answer"):
                a_html = card.answer()
            if hasattr(card, "css"):
                css = card.css()
            if hasattr(card, "question_av_tags"):
                q_av = card.question_av_tags()
            if hasattr(card, "answer_av_tags"):
                a_av = card.answer_av_tags()
        except Exception:
            pass

        # 2. Intentar card.render_output si question() estuviera vacío
        if (not q_html or not a_html) and hasattr(card, "render_output"):
            try:
                out = card.render_output(reload=False)
                if out:
                    q_html = getattr(out, "question_text", "") or q_html
                    a_html = getattr(out, "answer_text", "") or a_html
                    css = getattr(out, "css", "") or css
                    q_av = getattr(out, "question_av_tags", []) or q_av
                    a_av = getattr(out, "answer_av_tags", []) or a_av
            except Exception:
                pass

        # 3. Fallback infalible: extraer campos directamente de la nota
        if not q_html and hasattr(card, "note"):
            try:
                note = card.note()
                fields = list(note.values())
                if fields:
                    q_html = f"<div style='font-size:24px; font-weight:bold;'>{fields[0]}</div>"
                    a_html = "<br><hr id=answer><br>".join([f"<div>{f}</div>" for f in fields])
            except Exception:
                pass

    return CardRenderData(q_html, a_html, css, q_av, a_av, deck_name, model_name)


class DayReviewDialog(QDialog):
    """
    Diálogo modal de repaso seguro para Anki de escritorio.
    Muestra las tarjetas estudiadas hoy con la fidelidad visual de Anki,
    permitiendo autoevaluación sin modificar el historial oficial ni FSRS.
    """
    def __init__(self, parent, col, card_ids: List[int], config: dict = None):
        super().__init__(parent)
        self.col = col
        self.config = config or {}
        self.session = DayReviewSession(card_ids)
        self._current_render_data: Optional[CardRenderData] = None

        # Motor de renderizado: "native" (QTextBrowser) por defecto para máxima fiabilidad en Ubuntu Snap
        self.active_engine = self.config.get("render_engine", "native")
        self.show_diagnostics = False

        self.setWindowTitle("Anki Day Review — Repaso Adicional Seguro")
        self.resize(840, 640)
        self.setMinimumSize(560, 440)

        # Diseño principal
        self.main_layout = QVBoxLayout(self)
        self.main_layout.setContentsMargins(16, 16, 16, 16)
        self.main_layout.setSpacing(10)

        self._setup_header()
        self._setup_content_area()
        self._setup_diagnostic_panel()
        self._setup_footer_controls()
        self._setup_shortcuts()
        self._register_bridge_hook()

        # Cargar la primera tarjeta
        self._update_display()

    def showEvent(self, event):
        """Asegura que el widget gráfico renderice una vez que el diálogo es visible en X11/Wayland."""
        super().showEvent(event)
        # Una llamada diferida o inmediata al estar visible garantiza que Chromium y Qt pinten la superficie
        self._update_display()

    def _setup_header(self):
        """Encabezado con distintivo seguro, conmutador de motor de render y contador."""
        header_layout = QHBoxLayout()
        header_layout.setSpacing(8)

        # Distintivo de seguridad
        self.badge_label = QLabel("🛡️ MODO REPASO SEGURO (0 CAMBIOS A FSRS/SM-2)")
        self.badge_label.setStyleSheet("""
            QLabel {
                background-color: #064e3b;
                color: #6ee7b7;
                font-size: 11px;
                font-weight: 700;
                padding: 5px 10px;
                border-radius: 6px;
                border: 1px solid #059669;
            }
        """)
        header_layout.addWidget(self.badge_label)

        header_layout.addStretch()

        # Conmutador de motor de renderizado (Nativo Qt vs WebEngine Chromium)
        self.btn_engine_toggle = QPushButton("📝 Visor Nativo (Snap Seguro)")
        self.btn_engine_toggle.setToolTip("Alternar entre el Visor Nativo de Qt (inmune a fallos de Snap) y Chromium WebEngine")
        self.btn_engine_toggle.setStyleSheet("""
            QPushButton {
                background-color: #1e293b;
                color: #93c5fd;
                border: 1px solid #3b82f6;
                padding: 4px 10px;
                border-radius: 6px;
                font-size: 11px;
                font-weight: 600;
            }
            QPushButton:hover {
                background-color: #2563eb;
                color: #ffffff;
            }
        """)
        self.btn_engine_toggle.clicked.connect(self._toggle_render_engine)
        header_layout.addWidget(self.btn_engine_toggle)

        # Botón para activar/ocultar el panel de diagnóstico en vivo
        self.btn_diag_toggle = QPushButton("🔍 Diagnóstico")
        self.btn_diag_toggle.setToolTip("Mostrar/Ocultar el panel de inspección de datos crudos de la tarjeta")
        self.btn_diag_toggle.setStyleSheet("""
            QPushButton {
                background-color: #334155;
                color: #cbd5e1;
                border: 1px solid #475569;
                padding: 4px 8px;
                border-radius: 6px;
                font-size: 11px;
            }
            QPushButton:hover {
                background-color: #475569;
                color: #ffffff;
            }
        """)
        self.btn_diag_toggle.clicked.connect(self._toggle_diagnostics)
        header_layout.addWidget(self.btn_diag_toggle)

        # Contador de tarjetas
        self.progress_label = QLabel(self.session.get_progress_text())
        self.progress_label.setStyleSheet("""
            QLabel {
                font-size: 13px;
                font-weight: bold;
                color: #94a3b8;
                padding: 4px 8px;
            }
        """)
        header_layout.addWidget(self.progress_label)

        self.main_layout.addLayout(header_layout)

    def _setup_content_area(self):
        """Marco contenedor con soporte para Visor Nativo QTextBrowser y AnkiWebView."""
        self.content_frame = QFrame(self)
        self.content_frame.setFrameShape(QFrame.Shape.StyledPanel if QT_VERSION == 6 else QFrame.StyledPanel)
        self.content_frame.setStyleSheet("""
            QFrame {
                background-color: #2f2f2f;
                border: 1px solid rgba(128, 128, 128, 0.35);
                border-radius: 8px;
            }
        """)
        frame_layout = QVBoxLayout(self.content_frame)
        frame_layout.setContentsMargins(0, 0, 0, 0)
        frame_layout.setSpacing(0)

        # 1. Visor Nativo de Qt (QTextBrowser) — Robusto, ultra-rápido, sin dependencias de GPU ni fallos de Snap
        self.native_view = QTextBrowser(self.content_frame)
        self.native_view.setOpenExternalLinks(True)
        self.native_view.setStyleSheet("""
            QTextBrowser {
                background-color: #2f2f2f;
                color: #f3f4f6;
                border: none;
                padding: 24px;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
                font-size: 20px;
                line-height: 1.6;
            }
        """)
        # Configurar búsqueda de medios para imágenes locales en Anki
        if self.col and hasattr(self.col, "media") and hasattr(self.col.media, "dir"):
            try:
                media_path = self.col.media.dir()
                self.native_view.setSearchPaths([media_path])
            except Exception:
                pass

        frame_layout.addWidget(self.native_view)

        # 2. Visor WebEngine Chromium (AnkiWebView) si está disponible
        if HAS_ANKI_WEBVIEW:
            self.web_view = AnkiWebView(self.content_frame)
            try:
                self.web_view.setStyleSheet("background-color: #2f2f2f;")
            except Exception:
                pass
            frame_layout.addWidget(self.web_view)

        # Configurar visibilidad según el motor activo
        self._apply_engine_visibility()

        self.main_layout.addWidget(self.content_frame, stretch=1)

    def _setup_diagnostic_panel(self):
        """Panel de diagnóstico e inspección en vivo para verificar qué datos entrega Anki."""
        self.diag_frame = QFrame(self)
        self.diag_frame.setFrameShape(QFrame.Shape.StyledPanel if QT_VERSION == 6 else QFrame.StyledPanel)
        self.diag_frame.setStyleSheet("""
            QFrame {
                background-color: #18181b;
                border: 1px solid #3b82f6;
                border-radius: 6px;
                padding: 6px;
            }
        """)
        diag_layout = QVBoxLayout(self.diag_frame)
        diag_layout.setContentsMargins(8, 8, 8, 8)
        diag_layout.setSpacing(6)

        diag_header = QHBoxLayout()
        self.diag_title_label = QLabel("🔍 DIAGNÓSTICO EN VIVO (Inspección de tarjeta y entorno Snap)")
        self.diag_title_label.setStyleSheet("color: #60a5fa; font-weight: bold; font-size: 11px;")
        diag_header.addWidget(self.diag_title_label)
        diag_header.addStretch()

        self.btn_copy_html = QPushButton("📋 Copiar HTML Crudo")
        self.btn_copy_html.setStyleSheet("font-size: 10px; padding: 2px 8px; background: #27272a; color: #e4e4e7;")
        self.btn_copy_html.clicked.connect(self._copy_raw_html)
        diag_header.addWidget(self.btn_copy_html)

        self.btn_view_source = QPushButton("👁️ Ver Código Fuente")
        self.btn_view_source.setStyleSheet("font-size: 10px; padding: 2px 8px; background: #27272a; color: #e4e4e7;")
        self.btn_view_source.clicked.connect(self._show_source_dialog)
        diag_header.addWidget(self.btn_view_source)

        diag_layout.addLayout(diag_header)

        # Texto informativo de estado
        self.diag_info_label = QLabel("")
        self.diag_info_label.setWordWrap(True)
        self.diag_info_label.setStyleSheet("color: #a1a1aa; font-family: monospace; font-size: 11px;")
        diag_layout.addWidget(self.diag_info_label)

        self.diag_frame.setVisible(False)
        self.main_layout.addWidget(self.diag_frame)

    def _setup_footer_controls(self):
        """Controles de navegación: Anterior, Botón Central, Siguiente y Salir."""
        footer_layout = QHBoxLayout()
        footer_layout.setSpacing(12)

        self.btn_prev = QPushButton("◀ Anterior (←)")
        self.btn_prev.setToolTip("Tarjeta anterior (Tecla Flecha Izquierda)")
        self.btn_prev.clicked.connect(self._on_prev)
        self.btn_prev.setStyleSheet("padding: 8px 16px; font-weight: 600;")
        footer_layout.addWidget(self.btn_prev)

        footer_layout.addStretch()

        # Botón central principal
        self.btn_reveal = QPushButton("Mostrar respuesta (Espacio)")
        self.btn_reveal.setStyleSheet("""
            QPushButton {
                background-color: #2563eb;
                color: #ffffff;
                font-weight: bold;
                font-size: 14px;
                padding: 10px 28px;
                border-radius: 8px;
                border: none;
            }
            QPushButton:hover {
                background-color: #1d4ed8;
            }
            QPushButton:disabled {
                background-color: #475569;
                color: #94a3b8;
            }
        """)
        self.btn_reveal.clicked.connect(self._on_action_center)
        footer_layout.addWidget(self.btn_reveal)

        footer_layout.addStretch()

        self.btn_next = QPushButton("Siguiente (→) ▶")
        self.btn_next.setToolTip("Siguiente tarjeta (Tecla Flecha Derecha)")
        self.btn_next.clicked.connect(self._on_next)
        self.btn_next.setStyleSheet("padding: 8px 16px; font-weight: 600;")
        footer_layout.addWidget(self.btn_next)

        self.btn_close = QPushButton("Terminar (Esc)")
        self.btn_close.clicked.connect(self.close)
        self.btn_close.setStyleSheet("padding: 8px 14px; color: #94a3b8;")
        footer_layout.addWidget(self.btn_close)

        self.main_layout.addLayout(footer_layout)

    def _setup_shortcuts(self):
        """Atajos de teclado rápidos."""
        QShortcut(QKeySequence(Qt.Key.Key_Space if QT_VERSION == 6 else Qt.Key_Space), self, self._on_action_center)
        QShortcut(QKeySequence(Qt.Key.Key_Left if QT_VERSION == 6 else Qt.Key_Left), self, self._on_prev)
        QShortcut(QKeySequence(Qt.Key.Key_Right if QT_VERSION == 6 else Qt.Key_Right), self, self._on_next)
        QShortcut(QKeySequence(Qt.Key.Key_Escape if QT_VERSION == 6 else Qt.Key_Escape), self, self.close)

    def _register_bridge_hook(self):
        """Registra el receptor de mensajes JS para reproducción de audio."""
        if HAS_GUI_HOOKS:
            try:
                gui_hooks.webview_did_receive_js_message.append(self._on_js_message)
            except Exception:
                pass

    def closeEvent(self, event):
        """Limpia los hooks al cerrar la ventana."""
        if HAS_GUI_HOOKS:
            try:
                gui_hooks.webview_did_receive_js_message.remove(self._on_js_message)
            except Exception:
                pass
        super().closeEvent(event)

    def _toggle_render_engine(self):
        """Alterna entre el Visor Nativo de Qt y AnkiWebView (Chromium)."""
        if self.active_engine == "native":
            if HAS_ANKI_WEBVIEW and hasattr(self, "web_view"):
                self.active_engine = "web"
                self.btn_engine_toggle.setText("🌐 Visor WebEngine (Chromium)")
            else:
                self.btn_engine_toggle.setText("📝 Visor Nativo Qt (Único disponible)")
        else:
            self.active_engine = "native"
            self.btn_engine_toggle.setText("📝 Visor Nativo (Snap Seguro)")

        self._apply_engine_visibility()
        self._update_display()

    def _apply_engine_visibility(self):
        """Ajusta la visibilidad física de los dos visores."""
        if hasattr(self, "native_view"):
            self.native_view.setVisible(self.active_engine == "native")
        if HAS_ANKI_WEBVIEW and hasattr(self, "web_view"):
            self.web_view.setVisible(self.active_engine == "web")

    def _toggle_diagnostics(self):
        """Muestra u oculta el panel de diagnóstico."""
        self.show_diagnostics = not self.show_diagnostics
        self.diag_frame.setVisible(self.show_diagnostics)

    def _copy_raw_html(self):
        """Copia el HTML crudo actual al portapapeles de Qt."""
        if self._current_render_data:
            text_to_copy = self._current_render_data.a_html if self.session.is_answer_revealed else self._current_render_data.q_html
            QApplication.clipboard().setText(text_to_copy)
            if hasattr(self, "btn_copy_html"):
                self.btn_copy_html.setText("✓ ¡Copiado!")

    def _show_source_dialog(self):
        """Muestra una ventana modal con el código HTML crudo para análisis exhaustivo."""
        if not self._current_render_data:
            return
        diag = QDialog(self)
        diag.setWindowTitle("Código Fuente HTML de la Tarjeta")
        diag.resize(600, 400)
        l = QVBoxLayout(diag)
        text_edit = QPlainTextEdit(diag)
        text_edit.setReadOnly(True)
        html_src = self._current_render_data.a_html if self.session.is_answer_revealed else self._current_render_data.q_html
        text_edit.setPlainText(html_src)
        text_edit.setStyleSheet("font-family: monospace; font-size: 11px; background: #18181b; color: #f4f4f5;")
        l.addWidget(text_edit)
        btn = QPushButton("Cerrar", diag)
        btn.clicked.connect(diag.close)
        l.addWidget(btn)
        diag.exec()

    def _on_js_message(self, handled, message, context):
        """Maneja clics de audio nativos de Anki pycmd('play:q:0') o pycmd('play:a:0')."""
        if context is self or (hasattr(self, 'web_view') and context is self.web_view):
            if message.startswith("play:"):
                try:
                    parts = message.split(":")
                    side = parts[1]  # 'q' o 'a'
                    idx = int(parts[2]) if len(parts) > 2 else 0
                    if self._current_render_data:
                        tags = self._current_render_data.q_av if side == 'q' else self._current_render_data.a_av
                        if tags and idx < len(tags):
                            from aqt.sound import av_player
                            av_player.play_tags([tags[idx]])
                            return (True, None)
                except Exception:
                    pass
        return handled

    def _update_display(self):
        """Carga y renderiza la tarjeta actual sin tocar el planificador."""
        if self.session.is_empty():
            msg = "<div style='text-align:center; padding:40px; color:#94a3b8;'><h3>No hay tarjetas estudiadas hoy</h3><p>Estudia tarjetas en Anki primero y vuelve a repasar.</p></div>"
            self._set_html(msg, "")
            self.btn_reveal.setEnabled(False)
            self.btn_next.setEnabled(False)
            self.btn_prev.setEnabled(False)
            return

        cid = self.session.get_current_card_id()
        card = self.col.get_card(cid) if self.col and hasattr(self.col, "get_card") else None

        self.progress_label.setText(self.session.get_progress_text())
        self.btn_prev.setEnabled(self.session.has_previous())
        self.btn_next.setEnabled(self.session.has_next())

        # Extraer datos visuales y de sonido nativos
        render_data = extract_card_render_data(card, self.col)
        self._current_render_data = render_data

        sound_enabled = self.config.get("sound_enabled", True)

        if not self.session.is_answer_revealed:
            self.btn_reveal.setText("Mostrar respuesta (Espacio)")
            body = render_data.q_html or "<div style='color:#f3f4f6;'>Pregunta no disponible</div>"
            self._set_html(body, render_data.css)

            # Reproducir audio de la pregunta automáticamente si está configurado
            if sound_enabled and render_data.q_av:
                try:
                    from aqt.sound import av_player
                    av_player.play_tags(render_data.q_av)
                except Exception:
                    pass
        else:
            self.btn_reveal.setText("Siguiente tarjeta (Espacio)")
            body = render_data.a_html
            if not body:
                body = f"{render_data.q_html}<hr id='answer'><p>Respuesta</p>"
            elif "<hr id=answer>" not in body and "<hr id=\"answer\">" not in body:
                body = f"{render_data.q_html}<hr id='answer'>{body}"

            self._set_html(body, render_data.css)

            # Reproducir audio de la respuesta
            if sound_enabled and render_data.a_av:
                try:
                    from aqt.sound import av_player
                    av_player.play_tags(render_data.a_av)
                except Exception:
                    pass

        # Actualizar panel de diagnóstico en vivo
        if hasattr(self, "diag_info_label") and render_data:
            current_body = render_data.a_html if self.session.is_answer_revealed else render_data.q_html
            clean_snippet = re.sub(r'<[^>]*>', ' ', current_body).strip()[:100]
            av_list = render_data.a_av if self.session.is_answer_revealed else render_data.q_av
            engine_str = "QTextBrowser (Nativo Qt — Estable en Snap)" if self.active_engine == "native" else "AnkiWebView (Chromium)"

            self.diag_info_label.setText(
                f"• Tarjeta ID: {cid} | Mazo: {render_data.deck_name or 'Actual'}\n"
                f"• Cara: {'RESPUESTA' if self.session.is_answer_revealed else 'PREGUNTA'} | Longitud HTML: {len(current_body)} chars\n"
                f"• Muestra de texto: \"{clean_snippet}...\"\n"
                f"• Audios detectados: {len(av_list)} archivo(s) | Motor activo: {engine_str}"
            )
            if hasattr(self, "btn_copy_html"):
                self.btn_copy_html.setText("📋 Copiar HTML Crudo")

    def _set_html(self, body_html: str, css: str):
        """
        Envía el HTML al visor activo (QTextBrowser nativo o AnkiWebView Chromium).
        """
        wrapped_html = self._wrap_html(body_html, css=css)

        # 1. RENDERIZADO CON MOTOR NATIVO (QTextBrowser)
        if hasattr(self, "native_view"):
            try:
                self.native_view.setHtml(wrapped_html)
            except Exception:
                pass

        # 2. RENDERIZADO CON MOTOR WEB (AnkiWebView)
        if HAS_ANKI_WEBVIEW and hasattr(self, 'web_view'):
            card_content = f'<div class="card card1">{body_html}</div>'
            head_styles = f"<style>{css}</style>"
            try:
                # En Anki 24/26, stdHtml no recibe default_css
                if hasattr(self.web_view, "stdHtml"):
                    self.web_view.stdHtml(body=card_content, head=head_styles, context=self)
                elif hasattr(self.web_view, "setHtml"):
                    self.web_view.setHtml(wrapped_html)
            except Exception:
                try:
                    self.web_view.setHtml(wrapped_html)
                except Exception:
                    pass

    def _wrap_html(self, body_content: str, css: str = "") -> str:
        """Envuelve el contenido con estilos tipográficos de alto contraste para Dark Mode y base URL."""
        base_url_tag = ""
        try:
            from aqt import mw
            if hasattr(mw, "serverURL"):
                base_url_tag = f'<base href="{mw.serverURL()}">'
        except Exception:
            pass

        return f"""<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    {base_url_tag}
    <style>
        html, body, .card {{
            background-color: #2f2f2f !important;
            color: #f3f4f6 !important;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            font-size: 22px;
            line-height: 1.6;
            margin: 0;
            padding: 24px;
            text-align: center;
            word-wrap: break-word;
            box-sizing: border-box;
        }}
        .nightMode, .nightMode body, .nightMode .card {{
            background-color: #2f2f2f !important;
            color: #f3f4f6 !important;
        }}
        hr#answer {{
            border: none;
            border-top: 2px dashed #6b7280;
            margin: 24px auto;
            width: 80%;
        }}
        img {{
            max-width: 90%;
            height: auto;
            border-radius: 6px;
            margin: 8px auto;
            display: block;
        }}
        ruby rt {{
            font-size: 0.65em;
            color: #60a5fa;
        }}
        .ipa {{
            color: #34d399;
            font-family: "Lucida Sans Unicode", "DejaVu Sans", monospace;
        }}
        {css}
    </style>
</head>
<body class="card card1 nightMode">
    <div class="card-content">
        {body_content}
    </div>
</body>
</html>"""

    def _on_action_center(self):
        if not self.session.is_answer_revealed:
            self.session.reveal_answer()
            self._update_display()
        else:
            if self.session.has_next():
                self.session.next_card()
                self._update_display()
            else:
                self.close()

    def _on_next(self):
        if self.session.next_card():
            self._update_display()

    def _on_prev(self):
        if self.session.previous_card():
            self._update_display()
