"""
ui_dialog.py
============
Ventana gráfica de repaso adicional para Anki de escritorio.
Compatible con PyQt6 (Anki 2.1.50+ / Anki 23.x / Anki 24.x) y PyQt5.
Garantiza que NO existan botones de calificación (Again, Hard, Good, Easy)
ni llamadas a los métodos del planificador de Anki.
"""

from typing import Optional, List
import html

try:
    from PyQt6.QtWidgets import (
        QDialog, QVBoxLayout, QHBoxLayout, QPushButton, QLabel,
        QFrame, QSizePolicy, QApplication
    )
    from PyQt6.QtCore import Qt, QUrl
    from PyQt6.QtGui import QShortcut, QFont, QKeySequence
    QT_VERSION = 6
    HAS_QT = True
except ImportError:
    try:
        from PyQt5.QtWidgets import (
            QDialog, QVBoxLayout, QHBoxLayout, QPushButton, QLabel,
            QFrame, QSizePolicy, QApplication
        )
        from PyQt5.QtCore import Qt, QUrl
        from PyQt5.QtGui import QKeySequence, QFont
        QT_VERSION = 5
        HAS_QT = True
    except ImportError:
        QT_VERSION = 0
        HAS_QT = False
        # Headless dummy classes for environments where Qt is not installed (e.g. CLI tests)
        class QDialog:
            def __init__(self, parent=None): pass
            def exec(self): pass
            def close(self): pass
            def setWindowTitle(self, title): pass
            def resize(self, w, h): pass
            def setMinimumSize(self, w, h): pass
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
        class QFrame:
            StyledPanel = 0
            class Shape:
                StyledPanel = 0
            def __init__(self, parent=None): pass
            def setFrameShape(self, s): pass
            def setStyleSheet(self, s): pass
        class QKeySequence:
            def __init__(self, k): pass
        class QShortcut:
            def __init__(self, seq, parent, callback): pass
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

from .day_review_logic import DayReviewSession, render_cloze_text


class DayReviewDialog(QDialog):
    """
    Diálogo modal de repaso seguro para Anki de escritorio.
    Muestra la cara frontal, permite revelar la posterior y navegar entre tarjetas
    sin generar revisiones en revlog ni modificar colas.
    """
    def __init__(self, parent, col, card_ids: List[int], config: dict = None):
        super().__init__(parent)
        self.col = col
        self.config = config or {}
        self.session = DayReviewSession(card_ids)

        self.setWindowTitle("Anki Day Review — Repaso Adicional Seguro")
        self.resize(750, 600)
        self.setMinimumSize(500, 400)

        # Diseño principal
        self.main_layout = QVBoxLayout(self)
        self.main_layout.setContentsMargins(16, 16, 16, 16)
        self.main_layout.setSpacing(12)

        self._setup_header()
        self._setup_content_area()
        self._setup_footer_controls()
        self._setup_shortcuts()

        # Cargar la primera tarjeta
        self._update_display()

    def _setup_header(self):
        """Encabezado con aviso de modo seguro y contador de progreso."""
        header_layout = QHBoxLayout()

        # Distintivo de seguridad
        self.badge_label = QLabel("🛡️ MODO REPASO ADICIONAL (SEGURO — 0 CAMBIOS A FSRS/SM-2)")
        self.badge_label.setStyleSheet("""
            background-color: #ecfdf5;
            color: #065f46;
            font-size: 11px;
            font-weight: 600;
            padding: 4px 8px;
            border-radius: 4px;
            border: 1px solid #a7f3d0;
        """)
        header_layout.addWidget(self.badge_label)

        header_layout.addStretch()

        # Contador de tarjetas
        self.progress_label = QLabel(self.session.get_progress_text())
        self.progress_label.setStyleSheet("""
            font-size: 13px;
            font-weight: bold;
            color: #374151;
            padding: 4px 8px;
        """)
        header_layout.addWidget(self.progress_label)

        self.main_layout.addLayout(header_layout)

    def _setup_content_area(self):
        """Área donde se muestra la pregunta y respuesta de la tarjeta."""
        self.content_frame = QFrame(self)
        self.content_frame.setFrameShape(QFrame.Shape.StyledPanel if QT_VERSION == 6 else QFrame.StyledPanel)
        self.content_frame.setStyleSheet("""
            QFrame {
                background-color: #ffffff;
                border: 1px solid #e5e7eb;
                border-radius: 8px;
            }
        """)
        frame_layout = QVBoxLayout(self.content_frame)
        frame_layout.setContentsMargins(20, 20, 20, 20)

        if HAS_ANKI_WEBVIEW:
            self.web_view = AnkiWebView(self.content_frame)
            frame_layout.addWidget(self.web_view)
        else:
            # Fallback para pruebas o entornos sin webview
            self.fallback_label = QLabel(self.content_frame)
            self.fallback_label.setWordWrap(True)
            self.fallback_label.setAlignment(Qt.AlignmentFlag.AlignCenter if QT_VERSION == 6 else Qt.AlignCenter)
            frame_layout.addWidget(self.fallback_label)

        self.main_layout.addWidget(self.content_frame, stretch=1)

    def _setup_footer_controls(self):
        """Controles inferiores: Anterior, Mostrar respuesta, Siguiente y Salir."""
        footer_layout = QHBoxLayout()
        footer_layout.setSpacing(10)

        self.btn_prev = QPushButton("◀ Anterior (←)")
        self.btn_prev.setToolTip("Volver a la tarjeta anterior (Tecla Flecha Izquierda)")
        self.btn_prev.clicked.connect(self._on_prev)
        self.btn_prev.setStyleSheet("padding: 8px 16px; font-weight: 500;")
        footer_layout.addWidget(self.btn_prev)

        footer_layout.addStretch()

        # Botón central: Mostrar respuesta / Siguiente
        self.btn_reveal = QPushButton("Mostrar respuesta (Espacio)")
        self.btn_reveal.setStyleSheet("""
            QPushButton {
                background-color: #2563eb;
                color: white;
                font-weight: bold;
                font-size: 14px;
                padding: 10px 24px;
                border-radius: 6px;
            }
            QPushButton:hover {
                background-color: #1d4ed8;
            }
        """)
        self.btn_reveal.clicked.connect(self._on_action_center)
        footer_layout.addWidget(self.btn_reveal)

        footer_layout.addStretch()

        self.btn_next = QPushButton("Siguiente (→) ▶")
        self.btn_next.setToolTip("Avanzar a la siguiente tarjeta (Tecla Flecha Derecha)")
        self.btn_next.clicked.connect(self._on_next)
        self.btn_next.setStyleSheet("padding: 8px 16px; font-weight: 500;")
        footer_layout.addWidget(self.btn_next)

        self.btn_close = QPushButton("Terminar (Esc)")
        self.btn_close.clicked.connect(self.close)
        self.btn_close.setStyleSheet("padding: 8px 14px; color: #6b7280;")
        footer_layout.addWidget(self.btn_close)

        self.main_layout.addLayout(footer_layout)

    def _setup_shortcuts(self):
        """Atajos de teclado cómodos e intuitivos para repasar rápido."""
        # Barra espaciadora: revela o avanza
        QShortcut(QKeySequence(Qt.Key.Key_Space if QT_VERSION == 6 else Qt.Key_Space), self, self._on_action_center)
        # Flecha izquierda: anterior
        QShortcut(QKeySequence(Qt.Key.Key_Left if QT_VERSION == 6 else Qt.Key_Left), self, self._on_prev)
        # Flecha derecha: siguiente
        QShortcut(QKeySequence(Qt.Key.Key_Right if QT_VERSION == 6 else Qt.Key_Right), self, self._on_next)
        # Escape: salir sin tocar nada
        QShortcut(QKeySequence(Qt.Key.Key_Escape if QT_VERSION == 6 else Qt.Key_Escape), self, self.close)

    def _update_display(self):
        """Renderiza la tarjeta actual sin interactuar con el planificador."""
        if self.session.is_empty():
            msg = "<div style='text-align:center; padding:40px;'><h3>No hay tarjetas estudiadas hoy</h3><p>Estudia tarjetas normalmente en Anki y vuelve aquí.</p></div>"
            self._set_html(msg)
            self.btn_reveal.setEnabled(False)
            self.btn_next.setEnabled(False)
            self.btn_prev.setEnabled(False)
            return

        cid = self.session.get_current_card_id()
        card = self.col.get_card(cid) if hasattr(self.col, "get_card") else None

        self.progress_label.setText(self.session.get_progress_text())
        self.btn_prev.setEnabled(self.session.has_previous())
        self.btn_next.setEnabled(self.session.has_next())

        if not self.session.is_answer_revealed:
            self.btn_reveal.setText("Mostrar respuesta (Espacio)")
            # Obtenemos la cara frontal (pregunta)
            front_html = self._get_front_html(card)
            full_html = self._wrap_html(front_html, is_answer=False)
            self._set_html(full_html)
        else:
            self.btn_reveal.setText("Siguiente tarjeta (Espacio)")
            # Obtenemos la cara posterior (respuesta)
            back_html = self._get_back_html(card)
            full_html = self._wrap_html(back_html, is_answer=True)
            self._set_html(full_html)

    def _get_front_html(self, card) -> str:
        if card and hasattr(card, "question"):
            try:
                return card.question()
            except Exception:
                pass
        return "<h4>Pregunta de la tarjeta</h4><p>Contenido frontal</p>"

    def _get_back_html(self, card) -> str:
        if card and hasattr(card, "answer"):
            try:
                return card.answer()
            except Exception:
                pass
        return "<h4>Respuesta</h4><p>Contenido posterior revelado</p>"

    def _wrap_html(self, body_content: str, is_answer: bool) -> str:
        """Envuelve el contenido con estilos tipográficos modernos y limpios."""
        return f"""
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="utf-8">
            <style>
                body {{
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
                    font-size: 20px;
                    line-height: 1.5;
                    color: #111827;
                    background-color: #ffffff;
                    margin: 0;
                    padding: 24px;
                    display: flex;
                    flex-direction: column;
                    justify-content: center;
                    align-items: center;
                    min-height: 80vh;
                    text-align: center;
                }}
                hr#answer {{
                    border: none;
                    border-top: 2px dashed #93c5fd;
                    margin: 24px auto;
                    width: 80%;
                }}
                .card {{
                    max-width: 650px;
                    width: 100%;
                }}
                img {{
                    max-width: 90%;
                    height: auto;
                    border-radius: 6px;
                }}
            </style>
        </head>
        <body>
            <div class="card">
                {body_content}
            </div>
        </body>
        </html>
        """

    def _set_html(self, content: str):
        if HAS_ANKI_WEBVIEW and hasattr(self, 'web_view'):
            self.web_view.setHtml(content)
        elif hasattr(self, 'fallback_label'):
            self.fallback_label.setText(content)

    def _on_action_center(self):
        if not self.session.is_answer_revealed:
            self.session.reveal_answer()
            self._update_display()
        else:
            if self.session.has_next():
                self.session.next_card()
                self._update_display()
            else:
                # Fin de la sesión
                self.close()

    def _on_next(self):
        if self.session.next_card():
            self._update_display()

    def _on_prev(self):
        if self.session.previous_card():
            self._update_display()
