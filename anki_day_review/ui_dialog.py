"""
ui_dialog.py
============
Ventana gráfica de repaso adicional para Anki de escritorio.
Compatible con Anki 2.1.50+, Anki 23.x, 24.x y Anki 26.x (PyQt6 y PyQt5).

Características clave:
1. Doble Motor de Renderizado:
   - Motor Primario: QTextBrowser (Nativo de Qt) — 100% inmune a restricciones de
     confinamiento de Ubuntu Snap, aceleración por hardware o fallos de Chromium.
     Renderiza texto rico, furigana (ruby), IPA, colores, tablas e imágenes
     redimensionadas proporcionalmente al tamaño de la ventana.
   - Motor Secundario: AnkiWebView (Chromium) — Conmutable con un solo clic para
     fidelidad CSS3 absoluta (sombras, degradados, bordes redondeados).
2. Reproducción y Repetición de Audio:
   - Convierte los marcadores [anki:play:q:N] / [anki:play:a:N] en botones clicables
     y añade un botón dedicado «🔊 Audio (R)» en la barra inferior.
3. Sin Duplicación de Contenido:
   - Respeta exactamente lo que devuelve card.question() y card.answer() sin volver
     a anteponer la pregunta sobre el reverso.
4. Respeta el Diseño Personalizado y Dark Mode de Anki:
   - Estructura <html class="nightMode"><body class="nightMode"><div id="qa" class="card">
     sin sobrescribir con !important los colores o márgenes de la plantilla del usuario.
5. Inspector de Diagnóstico en Tiempo Real.
6. 100% de Solo Lectura: Cero alteraciones a revlog, FSRS o SM-2.
"""

from typing import Optional, List, Tuple
import html as html_lib
import os
import re
from urllib.parse import unquote

try:
    from aqt import mw
    from aqt.qt import (
        QDialog, QVBoxLayout, QHBoxLayout, QPushButton, QLabel,
        QFrame, QApplication, QKeySequence, QShortcut,
        QTextBrowser, QPlainTextEdit
    )
    from PyQt6.QtCore import Qt, QUrl
    from PyQt6.QtGui import QImageReader, QDesktopServices
    QT_VERSION = 6
    HAS_QT = True
except ImportError:
    try:
        from aqt import mw
        from aqt.qt import (
            QDialog, QVBoxLayout, QHBoxLayout, QPushButton, QLabel,
            QFrame, QApplication, QKeySequence, QShortcut,
            QTextBrowser, QPlainTextEdit
        )
        from PyQt5.QtCore import Qt, QUrl
        from PyQt5.QtGui import QImageReader, QDesktopServices
        QT_VERSION = 5
        HAS_QT = True
    except ImportError:
        QT_VERSION = 0
        HAS_QT = False

        class QDialog:
            def __init__(self, parent=None): pass
            def exec(self): pass
            def close(self): pass
            def setWindowTitle(self, title): pass
            def resize(self, w, h): pass
            def setMinimumSize(self, w, h): pass
            def showEvent(self, ev): pass
            def resizeEvent(self, ev): pass
            def height(self): return 640
            def width(self): return 840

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
            def __init__(self, parent=None): self.anchorClicked = self
            def connect(self, fn): pass
            def setStyleSheet(self, s): pass
            def setHtml(self, s): pass
            def setOpenExternalLinks(self, b): pass
            def setOpenLinks(self, b): pass
            def setSearchPaths(self, paths): pass
            def setVisible(self, b): pass

        class QPlainTextEdit:
            def __init__(self, parent=None): pass
            def setPlainText(self, s): pass
            def setReadOnly(self, b): pass
            def setStyleSheet(self, s): pass

        class QFrame:
            StyledPanel = 0
            class Shape:
                StyledPanel = 0
            def __init__(self, parent=None): pass
            def setFrameShape(self, s): pass
            def setStyleSheet(self, s): pass
            def setVisible(self, b): pass
            def width(self): return 780
            def height(self): return 460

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

        class QUrl:
            @staticmethod
            def fromLocalFile(p):
                class DummyUrl:
                    def toString(self): return f"file://{p}"
                return DummyUrl()

        QImageReader = None
        QDesktopServices = None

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
from .story_reading import ContextualReadingDialog


# ---------------------------------------------------------------------------
# Funciones puras de procesamiento HTML/CSS (testables sin Qt)
# ---------------------------------------------------------------------------

def extract_styles_and_body(raw_html: str) -> Tuple[str, str]:
    """
    Separa los bloques <style>...</style> incrustados por Anki (en question/answer)
    del cuerpo HTML real para colocarlos limpiamente en <head> sin duplicarlos.
    """
    if not raw_html:
        return "", ""
    styles: List[str] = []

    def _collect(match):
        styles.append(match.group(1))
        return ""

    clean_body = re.sub(
        r"<style\b[^>]*>(.*?)</style>",
        _collect,
        raw_html,
        flags=re.IGNORECASE | re.DOTALL,
    )
    return "\n".join(styles).strip(), clean_body.strip()


def strip_styles_for_snippet(raw_html: str) -> str:
    """Elimina <style> y <script> y etiquetas HTML para obtener una muestra legible."""
    if not raw_html:
        return ""
    no_blocks = re.sub(
        r"<(style|script)\b[^>]*>.*?</\1>",
        " ",
        raw_html,
        flags=re.IGNORECASE | re.DOTALL,
    )
    no_tags = re.sub(r"<[^>]*>", " ", no_blocks)
    return re.sub(r"\s+", " ", no_tags).strip()


def replace_play_tags_for_qt(html_str: str) -> str:
    """
    Convierte marcadores [anki:play:q:0] / [anki:play:a:0] en enlaces interactivos
    compatibles con QTextBrowser (esquema ankiplay://side/idx).
    """
    if not html_str:
        return ""

    def _sub(match):
        side = match.group(1)
        idx = match.group(2)
        return (
            f' <a href="ankiplay://{side}/{idx}" '
            f'style="color: #93c5fd; background-color: #1e3a8a; '
            f'text-decoration: none; font-size: 14px; font-weight: bold;">'
            f'&nbsp;&#9654;&nbsp;Repetir audio&nbsp;</a> '
        )

    return re.sub(r"\[anki:play:([qa]):(\d+)\]", _sub, html_str)


def replace_play_tags_for_web(html_str: str) -> str:
    """
    Convierte marcadores [anki:play:q:0] / [anki:play:a:0] en botones de reproducción
    SVG nativos de Anki para AnkiWebView usando pycmd('day_review_play:side:idx').
    """
    if not html_str:
        return ""

    def _sub(match):
        side = match.group(1)
        idx = match.group(2)
        return (
            f'<button type="button" class="replay-button soundLink" '
            f'onclick="event.preventDefault(); event.stopPropagation(); '
            f'pycmd(\'day_review_play:{side}:{idx}\'); return false;" '
            f'title="Repetir audio" '
            f'style="background:transparent;border:none;padding:2px;'
            f'display:inline-flex;align-items:center;justify-content:center;'
            f'vertical-align:middle;margin:4px;cursor:pointer;">'
            f'<svg class="playImage" viewBox="0 0 64 64" width="34" height="34">'
            f'<circle cx="32" cy="32" r="29" fill="#2563eb" fill-opacity="0.22" '
            f'stroke="#60a5fa" stroke-width="3"/>'
            f'<polygon points="26,20 46,32 26,44" fill="#60a5fa"/>'
            f'</svg></button>'
        )

    return re.sub(r"\[anki:play:([qa]):(\d+)\]", _sub, html_str)


def compute_fitted_dimensions(
    orig_w: int,
    orig_h: int,
    max_w: int,
    max_h: int,
) -> Tuple[int, int]:
    """
    Calcula dimensiones proporcionales para ajustar imágenes al área visible
    sin deformar la relación de aspecto.
    """
    if orig_w <= 0 or orig_h <= 0 or max_w <= 0 or max_h <= 0:
        return orig_w, orig_h
    scale = min(1.0, max_w / float(orig_w), max_h / float(orig_h))
    return max(1, int(round(orig_w * scale))), max(1, int(round(orig_h * scale)))


def rewrite_images_for_qt(
    html_str: str,
    media_dir: str,
    max_w: int,
    max_h: int,
) -> Tuple[str, int]:
    """
    Prepara las etiquetas <img> para QTextBrowser (Qt ignora CSS max-width/height:auto):
    1. Resuelve rutas relativas contra collection.media.
    2. Lee las dimensiones reales del archivo con QImageReader y calcula el tamaño ajustado.
    3. Inyecta atributos explícitos width="..." y height="..." dentro de los límites de ventana.
    """
    if not html_str or "<img" not in html_str.lower():
        return html_str, 0

    resized_count = 0

    def _rewrite_img(match):
        nonlocal resized_count
        tag = match.group(0)

        src_match = re.search(r"""\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""", tag, flags=re.IGNORECASE)
        if not src_match:
            return tag

        raw_src = src_match.group(1) or src_match.group(2) or src_match.group(3) or ""
        decoded_src = unquote(html_lib.unescape(raw_src))

        # Determinar ruta local si no es URL remota ni data URI
        local_path = ""
        if decoded_src and not decoded_src.startswith(("http://", "https://", "data:", "file://")):
            if os.path.isabs(decoded_src) and os.path.exists(decoded_src):
                local_path = decoded_src
            elif media_dir:
                candidate = os.path.join(media_dir, decoded_src)
                if os.path.exists(candidate):
                    local_path = candidate
        elif decoded_src.startswith("file://"):
            candidate = decoded_src[7:]
            if os.path.exists(candidate):
                local_path = candidate

        # Leer dimensiones existentes en atributos si los hubiera
        attr_w_match = re.search(r"""\bwidth\s*=\s*["']?(\d+)["']?""", tag, flags=re.IGNORECASE)
        attr_h_match = re.search(r"""\bheight\s*=\s*["']?(\d+)["']?""", tag, flags=re.IGNORECASE)
        orig_w = int(attr_w_match.group(1)) if attr_w_match else 0
        orig_h = int(attr_h_match.group(1)) if attr_h_match else 0

        # Leer dimensiones reales desde disco con QImageReader (rápido, sin decodificar todo)
        if local_path and QImageReader is not None:
            try:
                reader = QImageReader(local_path)
                sz = reader.size()
                if sz.isValid() and sz.width() > 0 and sz.height() > 0:
                    orig_w, orig_h = sz.width(), sz.height()
            except Exception:
                pass

        # Limpiar atributos width/height anteriores y estilos inline rígidos
        cleaned = re.sub(r"""\s+\b(width|height)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)""", "", tag, flags=re.IGNORECASE)
        cleaned = re.sub(r"""\b(width|height|max-width|max-height)\s*:\s*[^;"]+;?""", "", cleaned, flags=re.IGNORECASE)

        # Actualizar src a file:// absoluto si encontramos el archivo en collection.media
        if local_path and QUrl is not None:
            file_url = QUrl.fromLocalFile(local_path).toString()
            cleaned = re.sub(
                r"""\bsrc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)""",
                f'src="{file_url}"',
                cleaned,
                count=1,
                flags=re.IGNORECASE,
            )

        # Inyectar tamaño ajustado al viewport
        if orig_w > 0 and orig_h > 0:
            fit_w, fit_h = compute_fitted_dimensions(orig_w, orig_h, max_w, max_h)
            resized_count += 1
            if cleaned.endswith("/>"):
                return cleaned[:-2] + f' width="{fit_w}" height="{fit_h}" />'
            return cleaned[:-1] + f' width="{fit_w}" height="{fit_h}">'
        else:
            # Si no pudimos determinar las dimensiones, limitar al menos el ancho máximo
            resized_count += 1
            if cleaned.endswith("/>"):
                return cleaned[:-2] + f' width="{min(max_w, 420)}" />'
            return cleaned[:-1] + f' width="{min(max_w, 420)}">'

    new_html = re.sub(r"<img\b[^>]*>", _rewrite_img, html_str, flags=re.IGNORECASE)
    return new_html, resized_count


def is_anki_night_mode() -> bool:
    """Detecta si Anki está ejecutando en Modo Nocturno."""
    try:
        from aqt.theme import theme_manager
        return bool(theme_manager.night_mode)
    except Exception:
        return True


class CardRenderData:
    """Contenedor de los datos de renderizado de la tarjeta."""
    def __init__(
        self,
        q_html: str,
        a_html: str,
        css: str = "",
        q_av: list = None,
        a_av: list = None,
        deck_name: str = "",
        model_name: str = "",
    ):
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

        # 1. Métodos directos oficiales de Card en Anki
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
    Muestra las tarjetas estudiadas hoy con soporte de doble motor (Visor Nativo Qt
    y Chromium WebEngine), botones interactivos de repetición de audio y ajuste
    automático de imágenes.
    """
    def __init__(self, parent, col, card_ids: List[int], config: dict = None):
        super().__init__(parent)
        self.col = col
        self.config = config or {}
        self.session = DayReviewSession(card_ids)
        self._current_render_data: Optional[CardRenderData] = None
        self._last_autoplay_key: Optional[Tuple[Optional[int], bool]] = None
        self._last_resized_images_count = 0
        self._webview_load_status = "Pendiente"
        self._last_audio_event = "Ninguno"

        # Motor de renderizado: WebEngine por defecto si está disponible (fidelidad CSS completa),
        # con alternativa instantánea al Visor Nativo Qt para entornos Snap restrictivos.
        default_engine = "web" if HAS_ANKI_WEBVIEW else "native"
        self.active_engine = self.config.get("render_engine", default_engine)
        if self.active_engine == "web" and not HAS_ANKI_WEBVIEW:
            self.active_engine = "native"
        self.show_diagnostics = False

        self.setWindowTitle("Anki Day Review — Repaso Adicional Seguro")
        self.resize(840, 660)
        self.setMinimumSize(560, 440)

        self.main_layout = QVBoxLayout(self)
        self.main_layout.setContentsMargins(16, 16, 16, 16)
        self.main_layout.setSpacing(10)

        self._setup_header()
        self._setup_content_area()
        self._setup_diagnostic_panel()
        self._setup_footer_controls()
        self._setup_shortcuts()
        self._register_bridge_hook()

        self._update_display(allow_autoplay=True)

    def showEvent(self, event):
        """Reajusta el tamaño de imágenes al mostrarse la ventana sin re-disparar audio."""
        super().showEvent(event)
        self._update_display(allow_autoplay=False)

    def resizeEvent(self, event):
        """Reajusta imágenes en el visor nativo si el usuario redimensiona la ventana."""
        super().resizeEvent(event)
        if self.active_engine == "native" and self._current_render_data is not None:
            self._render_current_html_only()

    def _get_media_dir(self) -> str:
        if self.col and hasattr(self.col, "media") and hasattr(self.col.media, "dir"):
            try:
                return self.col.media.dir() or ""
            except Exception:
                pass
        return ""

    def _setup_header(self):
        """Encabezado con distintivo seguro, conmutador de motor de render y contador."""
        header_layout = QHBoxLayout()
        header_layout.setSpacing(8)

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

        engine_label = (
            "🌐 Visor WebEngine (Diseño Exacto)"
            if self.active_engine == "web"
            else "📝 Visor Nativo (Snap Seguro)"
        )
        self.btn_engine_toggle = QPushButton(engine_label)
        self.btn_engine_toggle.setToolTip(
            "Alternar entre WebEngine Chromium (fidelidad CSS3) y Visor Nativo de Qt (estable en Snap)"
        )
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

        self.btn_story_toggle = QPushButton("📖 Lectura IA")
        self.btn_story_toggle.setToolTip("Generar una lectura contextual con las palabras estudiadas hoy")
        self.btn_story_toggle.setStyleSheet("""
            QPushButton {
                background-color: #1e3a8a;
                color: #dbeafe;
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
        self.btn_story_toggle.clicked.connect(self._open_contextual_reading)
        header_layout.addWidget(self.btn_story_toggle)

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
        bg = "#1f2937" if is_anki_night_mode() else "#f8fafc"
        self.content_frame.setStyleSheet(f"""
            QFrame {{
                background-color: {bg};
                border: 1px solid rgba(128, 128, 128, 0.35);
                border-radius: 8px;
            }}
        """)
        frame_layout = QVBoxLayout(self.content_frame)
        frame_layout.setContentsMargins(0, 0, 0, 0)
        frame_layout.setSpacing(0)

        # 1. Visor Nativo de Qt (QTextBrowser)
        self.native_view = QTextBrowser(self.content_frame)
        if hasattr(self.native_view, "setOpenLinks"):
            self.native_view.setOpenLinks(False)
        else:
            self.native_view.setOpenExternalLinks(False)
        if hasattr(self.native_view, "anchorClicked"):
            self.native_view.anchorClicked.connect(self._on_anchor_clicked)

        text_color = "#f3f4f6" if is_anki_night_mode() else "#111827"
        self.native_view.setStyleSheet(f"""
            QTextBrowser {{
                background-color: {bg};
                color: {text_color};
                border: none;
                padding: 8px;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            }}
        """)
        media_path = self._get_media_dir()
        if media_path:
            try:
                self.native_view.setSearchPaths([media_path])
            except Exception:
                pass

        frame_layout.addWidget(self.native_view)

        # 2. Visor WebEngine Chromium (AnkiWebView) si está disponible
        if HAS_ANKI_WEBVIEW:
            self.web_view = AnkiWebView(self.content_frame)
            try:
                if hasattr(self.web_view, "set_bridge_command"):
                    self.web_view.set_bridge_command(self._on_webview_bridge_cmd, self)
                self.web_view.setStyleSheet(f"background-color: {bg};")
                if hasattr(self.web_view, "loadFinished"):
                    self.web_view.loadFinished.connect(self._on_webview_load_finished)
            except Exception:
                pass
            frame_layout.addWidget(self.web_view)

        self._apply_engine_visibility()
        self.main_layout.addWidget(self.content_frame, stretch=1)

    def _on_webview_load_finished(self, ok: bool):
        self._webview_load_status = "OK" if ok else "Error de carga"
        self._refresh_diagnostics_text()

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

        self.diag_info_label = QLabel("")
        self.diag_info_label.setWordWrap(True)
        self.diag_info_label.setStyleSheet("color: #a1a1aa; font-family: monospace; font-size: 11px;")
        diag_layout.addWidget(self.diag_info_label)

        self.diag_frame.setVisible(False)
        self.main_layout.addWidget(self.diag_frame)

    def _setup_footer_controls(self):
        """Controles de navegación, botón de repetir audio, botón central y salir."""
        footer_layout = QHBoxLayout()
        footer_layout.setSpacing(10)

        self.btn_prev = QPushButton("◀ Anterior (←)")
        self.btn_prev.setToolTip("Tarjeta anterior (Tecla Flecha Izquierda)")
        self.btn_prev.clicked.connect(self._on_prev)
        self.btn_prev.setStyleSheet("padding: 8px 14px; font-weight: 600;")
        footer_layout.addWidget(self.btn_prev)

        # Botón dedicado para repetir el audio en cualquier momento
        self.btn_audio = QPushButton("🔊 Audio (R)")
        self.btn_audio.setToolTip("Repetir audio de la tarjeta actual (Tecla R)")
        self.btn_audio.clicked.connect(self._on_replay_audio)
        self.btn_audio.setStyleSheet("""
            QPushButton {
                background-color: #1e3a8a;
                color: #dbeafe;
                font-weight: 600;
                padding: 8px 14px;
                border-radius: 6px;
                border: 1px solid #3b82f6;
            }
            QPushButton:hover {
                background-color: #1d4ed8;
                color: #ffffff;
            }
            QPushButton:disabled {
                background-color: #334155;
                color: #64748b;
                border-color: #475569;
            }
        """)
        footer_layout.addWidget(self.btn_audio)

        footer_layout.addStretch()

        self.btn_reveal = QPushButton("Mostrar respuesta (Espacio)")
        self.btn_reveal.setStyleSheet("""
            QPushButton {
                background-color: #2563eb;
                color: #ffffff;
                font-weight: bold;
                font-size: 14px;
                padding: 10px 26px;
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
        self.btn_next.setStyleSheet("padding: 8px 14px; font-weight: 600;")
        footer_layout.addWidget(self.btn_next)

        self.btn_close = QPushButton("Terminar (Esc)")
        self.btn_close.clicked.connect(self.close)
        self.btn_close.setStyleSheet("padding: 8px 12px; color: #94a3b8;")
        footer_layout.addWidget(self.btn_close)

        self.main_layout.addLayout(footer_layout)

    def _setup_shortcuts(self):
        """Atajos de teclado rápidos."""
        QShortcut(QKeySequence(Qt.Key.Key_Space if QT_VERSION == 6 else Qt.Key_Space), self, self._on_action_center)
        QShortcut(QKeySequence(Qt.Key.Key_Left if QT_VERSION == 6 else Qt.Key_Left), self, self._on_prev)
        QShortcut(QKeySequence(Qt.Key.Key_Right if QT_VERSION == 6 else Qt.Key_Right), self, self._on_next)
        QShortcut(QKeySequence(Qt.Key.Key_Escape if QT_VERSION == 6 else Qt.Key_Escape), self, self.close)
        QShortcut(QKeySequence("R"), self, self._on_replay_audio)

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
                self.btn_engine_toggle.setText("🌐 Visor WebEngine (Diseño Exacto)")
            else:
                self.btn_engine_toggle.setText("📝 Visor Nativo Qt (Único disponible)")
        else:
            self.active_engine = "native"
            self.btn_engine_toggle.setText("📝 Visor Nativo (Snap Seguro)")

        self._apply_engine_visibility()
        self._update_display(allow_autoplay=False)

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
            text_to_copy = (
                self._current_render_data.a_html
                if self.session.is_answer_revealed
                else self._current_render_data.q_html
            )
            QApplication.clipboard().setText(text_to_copy)
            if hasattr(self, "btn_copy_html"):
                self.btn_copy_html.setText("✓ ¡Copiado!")

    def _show_source_dialog(self):
        """Muestra una ventana modal con el código HTML crudo para análisis exhaustivo."""
        if not self._current_render_data:
            return
        diag = QDialog(self)
        diag.setWindowTitle("Código Fuente HTML de la Tarjeta")
        diag.resize(620, 420)
        l = QVBoxLayout(diag)
        text_edit = QPlainTextEdit(diag)
        text_edit.setReadOnly(True)
        html_src = (
            self._current_render_data.a_html
            if self.session.is_answer_revealed
            else self._current_render_data.q_html
        )
        text_edit.setPlainText(html_src)
        text_edit.setStyleSheet("font-family: monospace; font-size: 11px; background: #18181b; color: #f4f4f5;")
        l.addWidget(text_edit)
        btn = QPushButton("Cerrar", diag)
        btn.clicked.connect(diag.close)
        l.addWidget(btn)
        diag.exec()

    def _play_av_tag_by_side_and_index(self, side: str, idx: int):
        """Reproduce una etiqueta de audio concreta ('q' o 'a', índice N)."""
        if not self._current_render_data:
            return
        tags = self._current_render_data.q_av if side == "q" else self._current_render_data.a_av
        if not tags:
            tags = self._current_render_data.q_av or self._current_render_data.a_av
        if tags and 0 <= idx < len(tags):
            try:
                from aqt.sound import av_player
                av_player.play_tags([tags[idx]])
                self._last_audio_event = f"Reproducido {side}:{idx}"
                self._refresh_diagnostics_text()
            except Exception:
                pass

    def _on_anchor_clicked(self, url):
        """Maneja clics en enlaces ankiplay://side/idx y enlaces web externos en QTextBrowser."""
        try:
            scheme = url.scheme()
            if scheme == "ankiplay":
                side = url.host() or "q"
                path_str = url.path().strip("/") or "0"
                idx = int(path_str)
                self._play_av_tag_by_side_and_index(side, idx)
            elif scheme in ("http", "https") and QDesktopServices is not None:
                QDesktopServices.openUrl(url)
        except Exception:
            pass

    def _on_replay_audio(self):
        """Reproduce el audio de la cara actual desde el botón inferior o tecla R."""
        if not self._current_render_data:
            return
        try:
            from aqt.sound import av_player
            if self.session.is_answer_revealed:
                tags = self._current_render_data.a_av or self._current_render_data.q_av
            else:
                tags = self._current_render_data.q_av
            if tags:
                av_player.play_tags(tags)
                self._last_audio_event = f"Botón Audio ({len(tags)} tag/s)"
                self._refresh_diagnostics_text()
        except Exception:
            pass

    def _handle_play_bridge_command(self, message: str) -> bool:
        """Procesa comandos pycmd 'day_review_play:side:idx' o 'play:side:idx'."""
        if not isinstance(message, str):
            return False
        if message.startswith("day_review_play:") or message.startswith("play:"):
            try:
                parts = message.split(":")
                side = parts[1] if len(parts) > 1 else "q"
                idx = int(parts[2]) if len(parts) > 2 else 0
                self._play_av_tag_by_side_and_index(side, idx)
                return True
            except Exception:
                pass
        return False

    def _on_webview_bridge_cmd(self, cmd: str):
        """Callback directo registrado con AnkiWebView.set_bridge_command(..., self)."""
        if self._handle_play_bridge_command(cmd):
            return True
        return False

    def _on_js_message(self, handled, message, context):
        """Respaldo por gui_hooks.webview_did_receive_js_message para clics de audio."""
        if isinstance(message, str) and message.startswith("day_review_play:"):
            if self._handle_play_bridge_command(message):
                return (True, None)
        if context is self or (hasattr(self, "web_view") and context is self.web_view):
            if self._handle_play_bridge_command(message):
                return (True, None)
        return handled

    def _render_current_html_only(self):
        """Re-renderiza el HTML ya extraído (útil al redimensionar la ventana)."""
        if not self._current_render_data:
            return
        render_data = self._current_render_data
        if not self.session.is_answer_revealed:
            body = render_data.q_html or "<div style='color:#f3f4f6;'>Pregunta no disponible</div>"
        else:
            # Usar directamente card.answer() de Anki sin anteponer q_html (evita duplicados)
            body = render_data.a_html or f"{render_data.q_html}<hr id='answer'><p>Respuesta</p>"
        self._set_html(body, render_data.css)

    def _update_display(self, allow_autoplay: bool = True):
        """Carga y renderiza la tarjeta actual sin tocar el planificador."""
        if self.session.is_empty():
            msg = "<div style='text-align:center; padding:40px; color:#94a3b8;'><h3>No hay tarjetas estudiadas hoy</h3><p>Estudia tarjetas en Anki primero y vuelve a repasar.</p></div>"
            self._set_html(msg, "")
            self.btn_reveal.setEnabled(False)
            self.btn_next.setEnabled(False)
            self.btn_prev.setEnabled(False)
            if hasattr(self, "btn_audio"):
                self.btn_audio.setEnabled(False)
            return

        cid = self.session.get_current_card_id()
        card = self.col.get_card(cid) if self.col and hasattr(self.col, "get_card") else None

        self.progress_label.setText(self.session.get_progress_text())
        self.btn_prev.setEnabled(self.session.has_previous())
        self.btn_next.setEnabled(self.session.has_next())

        render_data = extract_card_render_data(card, self.col)
        self._current_render_data = render_data

        sound_enabled = self.config.get("sound_enabled", True)
        current_key = (cid, self.session.is_answer_revealed)
        should_autoplay = allow_autoplay and sound_enabled and (self._last_autoplay_key != current_key)

        if not self.session.is_answer_revealed:
            self.btn_reveal.setText("Mostrar respuesta (Espacio)")
            body = render_data.q_html or "<div style='color:#f3f4f6;'>Pregunta no disponible</div>"
            self._set_html(body, render_data.css)

            active_av = render_data.q_av
            if hasattr(self, "btn_audio"):
                self.btn_audio.setEnabled(bool(active_av))

            if should_autoplay and active_av:
                self._last_autoplay_key = current_key
                try:
                    from aqt.sound import av_player
                    av_player.play_tags(active_av)
                except Exception:
                    pass
        else:
            self.btn_reveal.setText("Siguiente tarjeta (Espacio)")
            # Anki card.answer() ya incluye la plantilla completa del reverso (y {{FrontSide}} si aplica).
            # Nunca anteponer q_html cuando a_html existe, para no duplicar contenido ni <style>.
            body = render_data.a_html or f"{render_data.q_html}<hr id='answer'><p>Respuesta</p>"
            self._set_html(body, render_data.css)

            active_av = render_data.a_av or render_data.q_av
            if hasattr(self, "btn_audio"):
                self.btn_audio.setEnabled(bool(active_av))

            if should_autoplay and render_data.a_av:
                self._last_autoplay_key = current_key
                try:
                    from aqt.sound import av_player
                    av_player.play_tags(render_data.a_av)
                except Exception:
                    pass

        self._refresh_diagnostics_text()

    def _refresh_diagnostics_text(self):
        """Actualiza el texto del panel de diagnóstico con datos limpios y precisos."""
        if not hasattr(self, "diag_info_label") or not self._current_render_data:
            return
        cid = self.session.get_current_card_id()
        render_data = self._current_render_data
        current_body = render_data.a_html if self.session.is_answer_revealed else render_data.q_html
        clean_snippet = strip_styles_for_snippet(current_body)[:120]
        av_list = render_data.a_av if self.session.is_answer_revealed else render_data.q_av
        engine_str = (
            "QTextBrowser (Nativo Qt)"
            if self.active_engine == "native"
            else f"AnkiWebView ({self._webview_load_status})"
        )

        self.diag_info_label.setText(
            f"• Tarjeta ID: {cid} | Mazo: {render_data.deck_name or 'Actual'}\n"
            f"• Cara: {'RESPUESTA' if self.session.is_answer_revealed else 'PREGUNTA'} | "
            f"HTML: {len(current_body)} chars | Imágenes ajustadas: {self._last_resized_images_count}\n"
            f"• Texto visible: \"{clean_snippet}\"\n"
            f"• Audios: {len(av_list)} archivo(s) | Motor: {engine_str}"
        )
        if hasattr(self, "btn_copy_html"):
            self.btn_copy_html.setText("📋 Copiar HTML Crudo")

    def _set_html(self, raw_body_html: str, css: str):
        """
        Prepara y envía el HTML al visor activo (QTextBrowser nativo o AnkiWebView Chromium).
        """
        embedded_css, clean_body = extract_styles_and_body(raw_body_html)
        effective_css = embedded_css if embedded_css else css
        night = is_anki_night_mode()
        night_cls = "nightMode" if night else ""

        # 1. RENDERIZADO EN VISOR NATIVO (QTextBrowser)
        if hasattr(self, "native_view"):
            try:
                frame_w = self.content_frame.width() if hasattr(self, "content_frame") else 780
                dlg_h = self.height() if hasattr(self, "height") else 640
                max_img_w = max(300, frame_w - 80) if frame_w > 120 else 560
                max_img_h = max(200, int(dlg_h * 0.48)) if dlg_h > 200 else 320

                qt_body = replace_play_tags_for_qt(clean_body)
                qt_body, resized_count = rewrite_images_for_qt(
                    qt_body,
                    self._get_media_dir(),
                    max_img_w,
                    max_img_h,
                )
                self._last_resized_images_count = resized_count
                qt_doc = self._wrap_html(qt_body, css=effective_css, night_cls=night_cls)
                self.native_view.setHtml(qt_doc)
            except Exception:
                pass

        # 2. RENDERIZADO EN VISOR WEBENGINE (AnkiWebView)
        if HAS_ANKI_WEBVIEW and hasattr(self, "web_view"):
            web_body = replace_play_tags_for_web(clean_body)
            card_content = f'<div id="qa" class="card card1 {night_cls}">{web_body}</div>'
            head_styles = f"""
            <style>
                html, body {{
                    margin: 0;
                    padding: 12px;
                }}
                img {{
                    max-width: 100% !important;
                    max-height: 62vh !important;
                    width: auto !important;
                    height: auto !important;
                    object-fit: contain;
                }}
                .replay-button {{
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    margin: 6px;
                }}
                {effective_css}
            </style>
            """
            try:
                if hasattr(self.web_view, "stdHtml"):
                    self.web_view.stdHtml(body=card_content, head=head_styles, context=self)
                elif hasattr(self.web_view, "setHtml"):
                    self.web_view.setHtml(self._wrap_html(web_body, css=effective_css, night_cls=night_cls))
            except Exception:
                try:
                    self.web_view.setHtml(self._wrap_html(web_body, css=effective_css, night_cls=night_cls))
                except Exception:
                    pass

    def _wrap_html(self, body_content: str, css: str = "", night_cls: str = "nightMode") -> str:
        """
        Envuelve el contenido con estructura compatible con plantillas personalizadas
        (.nightMode .card) sin sobrescribir con !important los colores del mazo.
        """
        base_url_tag = ""
        try:
            from aqt import mw
            if hasattr(mw, "serverURL"):
                base_url_tag = f'<base href="{mw.serverURL()}">'
        except Exception:
            pass

        default_bg = "#1f2937" if night_cls else "#ffffff"
        default_fg = "#f3f4f6" if night_cls else "#111827"

        return f"""<!DOCTYPE html>
<html class="{night_cls}">
<head>
    <meta charset="utf-8">
    {base_url_tag}
    <style>
        body {{
            background-color: {default_bg};
            color: {default_fg};
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            font-size: 20px;
            line-height: 1.5;
            margin: 0;
            padding: 12px;
            text-align: center;
        }}
        .card {{
            text-align: center;
        }}
        hr#answer {{
            border: none;
            border-top: 1px dashed #6b7280;
            margin: 18px auto;
            width: 85%;
        }}
        ruby rt {{
            font-size: 0.65em;
            color: #60a5fa;
        }}
        {css}
    </style>
</head>
<body class="{night_cls}">
    <div id="qa" class="card card1">
        {body_content}
    </div>
</body>
</html>"""

    def _on_action_center(self):
        if not self.session.is_answer_revealed:
            self.session.reveal_answer()
            self._update_display(allow_autoplay=True)
        else:
            if self.session.has_next():
                self.session.next_card()
                self._update_display(allow_autoplay=True)
            else:
                self.close()

    def _open_contextual_reading(self):
        dlg = ContextualReadingDialog(self, self.col, self.session.card_ids, self.config)
        dlg.exec()

    def _on_next(self):
        if self.session.next_card():
            self._update_display(allow_autoplay=True)

    def _on_prev(self):
        if self.session.previous_card():
            self._update_display(allow_autoplay=True)
