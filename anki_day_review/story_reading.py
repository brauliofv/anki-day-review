"""
story_reading.py
================
Módulo de lectura contextual con IA, voz natural del servidor, TTS offline del sistema,
modo huecos (Cloze) e historial local para Anki de escritorio.
Extrae únicamente texto válido de las tarjetas estudiadas hoy (descartando tarjetas
de solo imagen o audio), prioriza palabras falladas en el lote recomendado y es
100% de solo lectura respecto a la colección Anki: nunca modifica revlog, cards ni col.
"""

import html as html_lib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Set, Tuple

from .day_review_logic import calculate_day_cutoff

DEFAULT_BACKEND_URL = "https://ais-pre-lokvzawaj3zsi7vxbuvw3c-197474785049.us-west2.run.app"
DEFAULT_HISTORY_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "reading_history.json")
MAX_HISTORY_ITEMS = 20

MEDIA_FILENAME_ONLY_RE = re.compile(
    r"^[\w.-]+\.(?:jpg|jpeg|png|gif|webp|svg|bmp|mp3|ogg|wav|m4a|aac|flac|opus)$",
    re.IGNORECASE,
)

GENERIC_PLACEHOLDERS = {
    "pregunta",
    "respuesta",
    "sin pregunta",
    "sin respuesta",
    "question",
    "answer",
}

THEME_OPTIONS = [
    ("photography", "Fotografía"),
    ("science", "Ciencia"),
    ("medicine", "Medicina"),
    ("travel", "Viajes y cultura"),
    ("technology", "Tecnología e IA"),
    ("mystery", "Misterio y ficción"),
    ("daily_life", "Vida cotidiana"),
    ("history_art", "Historia y arte"),
    ("business", "Negocios y productividad"),
    ("random", "Propuesta aleatoria"),
    ("custom", "Tema libre personalizado"),
]

LEVEL_OPTIONS = [
    ("A1-A2", "A1-A2 · Básico"),
    ("B1-B2", "B1-B2 · Intermedio"),
    ("C1", "C1 · Avanzado"),
]

STYLE_OPTIONS = [
    ("story", "Historia"),
    ("dialogue", "Diálogo"),
]

LENGTH_OPTIONS = [
    ("short", "Breve"),
    ("medium", "Media"),
]

try:
    from PyQt6.QtCore import Qt, QThread, pyqtSignal
    from aqt.qt import (
        QCheckBox,
        QComboBox,
        QDialog,
        QFrame,
        QHBoxLayout,
        QLabel,
        QLineEdit,
        QPushButton,
        QScrollArea,
        QTextBrowser,
        QVBoxLayout,
        QWidget,
    )
    QT_VER = 6
    HAS_QT = True
except ImportError:
    try:
        from PyQt5.QtCore import Qt, QThread, pyqtSignal
        from aqt.qt import (
            QCheckBox,
            QComboBox,
            QDialog,
            QFrame,
            QHBoxLayout,
            QLineEdit,
            QLabel,
            QPushButton,
            QScrollArea,
            QTextBrowser,
            QVBoxLayout,
            QWidget,
        )
        QT_VER = 5
        HAS_QT = True
    except ImportError:
        QT_VER = 0
        HAS_QT = False

        class QDialog:
            def __init__(self, parent=None): pass
            def setWindowTitle(self, t): pass
            def resize(self, w, h): pass
            def setMinimumSize(self, w, h): pass
            def exec(self): pass
            def close(self): pass

        class QThread:
            def __init__(self, parent=None): pass
            def start(self): pass
            def isRunning(self): return False

        def pyqtSignal(*_args, **_kwargs):
            class DummySignal:
                def connect(self, _fn): pass
                def emit(self, *_a): pass
            return DummySignal()

        class _DummyWidget:
            def __init__(self, *args, **kwargs):
                self.clicked = self
                self.toggled = self
                self.returnPressed = self
                self.currentIndexChanged = self
                self.anchorClicked = self
                self._items: List[Tuple[str, Any]] = []
                self._current_index = 0
            def connect(self, _fn): pass
            def setStyleSheet(self, _s): pass
            def setText(self, _t): pass
            def setHtml(self, _h): pass
            def setVisible(self, _b): pass
            def setEnabled(self, _b): pass
            def setChecked(self, _b): pass
            def isChecked(self): return True
            def text(self): return ""
            def clear(self): pass
            def setPlaceholderText(self, _p): pass
            def setWordWrap(self, _w): pass
            def setWidgetResizable(self, _w): pass
            def setWidget(self, _w): pass
            def setOpenExternalLinks(self, _b): pass
            def setOpenLinks(self, _b): pass
            def setMinimumHeight(self, _h): pass
            def setMaximumHeight(self, _h): pass
            def setToolTip(self, _t): pass
            def addWidget(self, *_a, **_kw): pass
            def addLayout(self, *_a): pass
            def addStretch(self): pass
            def setContentsMargins(self, *_a): pass
            def setSpacing(self, _s): pass
            def addItem(self, label, data=None): self._items.append((label, data))
            def currentData(self):
                if 0 <= self._current_index < len(self._items):
                    return self._items[self._current_index][1]
                return None
            def currentIndex(self): return self._current_index
            def setCurrentIndex(self, idx): self._current_index = idx
            def count(self): return 0
            def takeAt(self, _idx): return None
            def widget(self): return None
            def deleteLater(self): pass

        QCheckBox = _DummyWidget
        QComboBox = _DummyWidget
        QFrame = _DummyWidget
        QHBoxLayout = _DummyWidget
        QLabel = _DummyWidget
        QLineEdit = _DummyWidget
        QPushButton = _DummyWidget
        QScrollArea = _DummyWidget
        QTextBrowser = _DummyWidget
        QVBoxLayout = _DummyWidget
        QWidget = _DummyWidget


def detect_word_script(word: str) -> str:
    """Detecta el sistema de escritura predominante de una palabra para agrupar lotes coherentes."""
    if re.search(r"[\u3040-\u30FF]", word):
        return "japanese"
    if re.search(r"[\uAC00-\uD7AF]", word):
        return "korean"
    if re.search(r"[\u4E00-\u9FFF]", word):
        return "cjk"
    if re.search(r"[\u0400-\u04FF]", word):
        return "cyrillic"
    if re.search(r"[\u0600-\u06FF]", word):
        return "arabic"
    if re.search(r"[A-Za-z\u00C0-\u024F]", word):
        return "latin"
    return "other"


def extract_clean_word_from_html(raw_html: str) -> str:
    """Limpia HTML, <rt>, <img> y marcadores [sound:...] devolviendo texto con letras reales."""
    if not raw_html:
        return ""

    text = re.sub(r"<style\b[^>]*>.*?</style>", " ", raw_html, flags=re.IGNORECASE | re.DOTALL)
    text = re.sub(r"<script\b[^>]*>.*?</script>", " ", text, flags=re.IGNORECASE | re.DOTALL)
    text = re.sub(r"<rt\b[^>]*>.*?</rt>", "", text, flags=re.IGNORECASE | re.DOTALL)
    text = re.sub(r"<rp\b[^>]*>.*?</rp>", "", text, flags=re.IGNORECASE | re.DOTALL)
    text = re.sub(r"<img\b[^>]*>", " ", text, flags=re.IGNORECASE)
    text = re.sub(r"\[sound:[^\]]*\]", " ", text, flags=re.IGNORECASE)
    text = re.sub(r"\[anki:play:[^\]]*\]", " ", text, flags=re.IGNORECASE)
    text = re.sub(r"\{\{c\d+::(.*?)(?:::[^}]*)?\}\}", r"\1", text)
    text = re.sub(r"<(?:br|hr|div|p|li)\b[^>]*>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]*>", " ", text)
    text = html_lib.unescape(text)

    for line in text.split("\n"):
        cleaned = re.sub(r"\s+", " ", line).strip()
        if not cleaned or MEDIA_FILENAME_ONLY_RE.match(cleaned):
            continue
        if any(ch.isalpha() for ch in cleaned):
            return cleaned[:72].strip()

    return ""


def extract_vocabulary_from_anki_cards(
    cards_data: List[Dict[str, Any]],
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """
    Separa tarjetas con vocabulario válido de tarjetas de solo imagen / sin texto.
    Cada elemento de cards_data debe tener: id, deck_name, raw_fields, question_html,
    y opcionalmente failed_today.
    """
    candidates: List[Dict[str, Any]] = []
    discarded: List[Dict[str, Any]] = []
    seen_words = set()

    for card in cards_data:
        cid = card.get("id", 0)
        deck_name = card.get("deck_name") or "Anki"
        raw_fields = card.get("raw_fields")
        first_field = ""
        if isinstance(raw_fields, list) and raw_fields:
            first_field = str(raw_fields[0] or "")
        elif isinstance(raw_fields, str) and raw_fields:
            first_field = raw_fields.split("\x1f")[0]

        q_html = str(card.get("question_html") or "")
        word = extract_clean_word_from_html(first_field) or extract_clean_word_from_html(q_html)
        norm = word.lower()

        if not word or norm in GENERIC_PLACEHOLDERS or not any(ch.isalpha() for ch in word):
            combined = f"{first_field} {q_html}"
            has_img = "<img" in combined.lower()
            has_audio = "[sound:" in combined.lower() or "[anki:play:" in combined.lower()
            reason = "Solo imagen" if has_img else ("Solo audio" if has_audio else "Sin texto válido")
            preview = re.sub(r"\s+", " ", first_field or q_html).strip()[:90] or "(vacío)"
            discarded.append(
                {
                    "card_id": cid,
                    "deck_name": deck_name,
                    "reason": reason,
                    "preview": preview,
                }
            )
            continue

        if norm in seen_words:
            continue
        seen_words.add(norm)

        candidates.append(
            {
                "card_id": cid,
                "word": word,
                "deck_name": deck_name,
                "checked": True,
                "failed_today": bool(card.get("failed_today", False)),
                "script": detect_word_script(word),
            }
        )

    return candidates, discarded


def compute_recommended_batch_words(
    candidates: List[Dict[str, Any]],
    max_count: int = 12,
) -> List[str]:
    """
    Selecciona un lote recomendado (hasta max_count palabras) priorizando tarjetas
    falladas hoy (Again/Hard) y agrupando por el sistema de escritura dominante.
    """
    if not candidates or max_count <= 0:
        return []

    script_weights: Dict[str, int] = {}
    for cand in candidates:
        sc = str(cand.get("script") or detect_word_script(str(cand.get("word") or "")))
        weight = 2 if cand.get("failed_today") else 1
        script_weights[sc] = script_weights.get(sc, 0) + weight

    dominant_script = "latin"
    best_weight = -1
    for sc, weight in script_weights.items():
        if weight > best_weight:
            best_weight = weight
            dominant_script = sc

    def matches_dominant(cand: Dict[str, Any]) -> bool:
        sc = str(cand.get("script") or detect_word_script(str(cand.get("word") or "")))
        if dominant_script == "japanese":
            return sc in ("japanese", "cjk")
        return sc == dominant_script

    compatible = [c for c in candidates if matches_dominant(c)]
    pool = compatible if len(compatible) >= 2 else list(candidates)
    prioritized = sorted(pool, key=lambda c: 0 if c.get("failed_today") else 1)
    return [str(c["word"]) for c in prioritized[:max_count] if c.get("word")]


def get_failed_card_ids_today(col) -> Set[int]:
    """Consulta de solo lectura para detectar tarjetas calificadas como Again/Hard hoy."""
    if not col:
        return set()
    db = getattr(col, "db", None)
    if db is None:
        return set()

    rollover = 4
    conf = getattr(col, "conf", None)
    if isinstance(conf, dict):
        try:
            rollover = int(conf.get("rollover", 4))
        except Exception:
            rollover = 4

    start_day_ms = int(calculate_day_cutoff(time.time(), rollover_hour=rollover) * 1000)
    query = "SELECT DISTINCT cid FROM revlog WHERE id >= ? AND ease IN (1, 2)"
    try:
        if hasattr(db, "list"):
            return {int(cid) for cid in db.list(query, start_day_ms)}
        if hasattr(db, "execute"):
            db.execute(query, (start_day_ms,))
            return {int(row[0]) for row in db.fetchall()}
    except Exception:
        return set()
    return set()


def load_session_cards_readonly(col, card_ids: List[int]) -> List[Dict[str, Any]]:
    """Lee únicamente en memoria los campos básicos de las tarjetas ya estudiadas hoy."""
    results: List[Dict[str, Any]] = []
    if not col or not hasattr(col, "get_card"):
        return results

    failed_ids = get_failed_card_ids_today(col)

    for cid in card_ids:
        try:
            card = col.get_card(cid)
            deck_name = "Anki"
            if hasattr(col, "decks"):
                d = col.decks.get(card.did)
                if d:
                    deck_name = d.get("name", "Anki")

            raw_fields: List[str] = []
            try:
                note = card.note()
                if note is not None and hasattr(note, "fields"):
                    raw_fields = list(note.fields)
            except Exception:
                pass

            q_html = ""
            try:
                q_html = card.question() if hasattr(card, "question") else ""
            except Exception:
                pass

            results.append(
                {
                    "id": cid,
                    "deck_name": deck_name,
                    "raw_fields": raw_fields,
                    "question_html": q_html,
                    "failed_today": cid in failed_ids,
                }
            )
        except Exception:
            continue

    return results


def build_highlighted_story_html(segments: List[Dict[str, Any]], night_mode: bool = True) -> str:
    """Construye HTML escapado de forma segura resaltando cada palabra objetivo como enlace interactivo."""
    text_color = "#f1f5f9" if night_mode else "#0f172a"
    mark_bg = "#78350f" if night_mode else "#fef3c7"
    mark_fg = "#fde68a" if night_mode else "#92400e"

    parts: List[str] = []
    for idx, seg in enumerate(segments):
        raw_text = str(seg.get("text") or "")
        if not raw_text:
            continue
        escaped = html_lib.escape(raw_text).replace("\n", "<br>")
        if seg.get("isTargetWord"):
            parts.append(
                f'<a href="inspectword:{idx}" style="text-decoration:none; background-color:{mark_bg}; '
                f'color:{mark_fg}; font-weight:700; padding:1px 4px; border-radius:3px;">{escaped}</a>'
            )
        else:
            parts.append(escaped)

    body = "".join(parts)
    return (
        f'<div style="color:{text_color}; font-size:16px; line-height:1.75; '
        f'font-family:-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif;">{body}</div>'
    )


def build_cloze_story_html(
    segments: List[Dict[str, Any]],
    revealed_indices: Optional[Set[int]] = None,
    night_mode: bool = True,
) -> str:
    """Construye HTML seguro en modo huecos (Cloze) donde cada palabra objetivo se oculta hasta pulsar."""
    revealed = revealed_indices or set()
    text_color = "#f1f5f9" if night_mode else "#0f172a"
    rev_bg = "#064e3b" if night_mode else "#d1fae5"
    rev_fg = "#a7f3d0" if night_mode else "#065f46"
    blank_bg = "#1e3a8a" if night_mode else "#eff6ff"
    blank_fg = "#93c5fd" if night_mode else "#1d4ed8"

    parts: List[str] = []
    for idx, seg in enumerate(segments):
        raw_text = str(seg.get("text") or "")
        if not raw_text:
            continue
        escaped = html_lib.escape(raw_text).replace("\n", "<br>")
        if seg.get("isTargetWord"):
            if idx in revealed:
                parts.append(
                    f'<a href="inspectword:{idx}" style="text-decoration:none; background-color:{rev_bg}; '
                    f'color:{rev_fg}; font-weight:700; padding:1px 5px; border-radius:3px;">{escaped}</a>'
                )
            else:
                parts.append(
                    f'<a href="revealblank:{idx}" style="text-decoration:none; background-color:{blank_bg}; '
                    f'color:{blank_fg}; font-weight:700; padding:1px 7px; border-radius:4px;">[ ______ ]</a>'
                )
        else:
            parts.append(escaped)

    body = "".join(parts)
    return (
        f'<div style="color:{text_color}; font-size:16px; line-height:1.85; '
        f'font-family:-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif;">{body}</div>'
    )


def copy_text_to_clipboard(text: str) -> bool:
    """Copia texto al portapapeles del sistema operativo si Qt está activo."""
    if not text:
        return False
    try:
        from aqt.qt import QApplication
        app = QApplication.instance()
        if app is not None and app.clipboard() is not None:
            app.clipboard().setText(text)
            return True
    except Exception:
        pass
    try:
        if QT_VER == 6:
            from PyQt6.QtWidgets import QApplication
        elif QT_VER == 5:
            from PyQt5.QtWidgets import QApplication
        else:
            return False
        app = QApplication.instance()
        if app is not None and app.clipboard() is not None:
            app.clipboard().setText(text)
            return True
    except Exception:
        return False
    return False


def build_practice_prompt(
    words: List[str],
    theme: str,
    length: str = "short",
    level: str = "B1-B2",
    style: str = "story",
    custom_topic: str = "",
) -> str:
    """Genera un prompt estructurado 100% offline para copiar y pegar en cualquier IA externa."""
    clean_words: List[str] = []
    seen: Set[str] = set()
    for raw in words:
        w = re.sub(r"\s+", " ", str(raw or "")).strip()
        if w and w.lower() not in seen:
            seen.add(w.lower())
            clean_words.append(w)
        if len(clean_words) >= 40:
            break

    if theme == "custom":
        clean_custom = re.sub(r"\s+", " ", (custom_topic or "").strip())[:80]
        theme_label = f"Tema libre: {clean_custom}" if clean_custom else "Tema libre elegido por el lector"
    elif theme == "random":
        theme_label = "Propuesta creativa aleatoria (elige un escenario original y atractivo)"
    else:
        theme_label = dict(THEME_OPTIONS).get(theme, "General")

    format_desc = (
        "Diálogo natural entre dos personajes con turnos realistas"
        if style == "dialogue"
        else "Historia o relato narrativo cohesionado en párrafos"
    )
    length_desc = (
        "Media (aproximadamente 160 a 230 palabras)"
        if length == "medium"
        else "Breve (aproximadamente 100 a 150 palabras)"
    )
    if level == "A1-A2":
        level_desc = "A1-A2 (Básico / Elemental: oraciones claras y vocabulario cotidiano)"
    elif level == "C1":
        level_desc = "C1 (Avanzado: redacción rica, matices y expresiones naturales)"
    else:
        level_desc = "B1-B2 (Intermedio: prosa fluida, conectores naturales y contexto descriptivo)"

    words_block = "\n".join(f"{idx}. {w}" for idx, w in enumerate(clean_words, start=1))

    return (
        "Actúa como un profesor experto de idiomas y redactor editorial.\n"
        "Detecta automáticamente el idioma principal de mi lista de palabras y escribe la lectura exclusivamente en ESE idioma.\n\n"
        "CONFIGURACIÓN DE LA PRÁCTICA:\n"
        f"- Formato: {format_desc}\n"
        f"- Extensión: {length_desc}\n"
        f"- Nivel de dificultad: {level_desc}\n"
        f"- Tema de la lectura: {theme_label}\n\n"
        f"PALABRAS A INTEGRAR OBLIGATORIAMENTE ({len(clean_words)}):\n"
        f"{words_block}\n\n"
        "INSTRUCCIONES DE ENTREGA:\n"
        "1. Escribe un título atractivo en el idioma de las palabras.\n"
        "2. Redacta el texto completo en ese mismo idioma integrando TODAS las palabras de la lista de forma natural y resáltalas en **negrita** dentro del texto.\n"
        "3. Añade al final la traducción completa al español.\n"
        "4. Incluye un mini glosario en español con cada palabra usada, su significado en este contexto y una breve nota útil.\n"
        "5. Añade 3 preguntas rápidas (o 3 frases con huecos) para comprobar mi comprensión."
    )


def normalize_backend_url(raw_url: str) -> str:
    cleaned = (raw_url or "").strip().rstrip("/")
    if cleaned.startswith(("https://", "http://")):
        return cleaned
    return DEFAULT_BACKEND_URL


def _describe_http_error(code: int, body_text: str, raw_url: str, fallback_prefix: str) -> str:
    try:
        parsed = json.loads(body_text)
        if isinstance(parsed, dict) and parsed.get("error"):
            return str(parsed["error"])
    except Exception:
        pass

    is_ais_pre = "ais-pre-" in raw_url
    is_ais_dev = "ais-dev-" in raw_url
    if code == 404:
        if is_ais_pre:
            return (
                "HTTP 404: Esta URL de vista compartida aún no está publicada. "
                "Despliega el servidor en Cloud Run o usa http://127.0.0.1:3000 en local."
            )
        return (
            "HTTP 404: No se encontró el servicio /api/story en esta URL. "
            "Verifica la dirección o usa http://127.0.0.1:3000 en local."
        )
    if is_ais_dev or "<html" in body_text.lower():
        return (
            "La URL requiere sesión de navegador (HTML/login). "
            "Usa una URL pública de Cloud Run o http://127.0.0.1:3000."
        )
    return f"{fallback_prefix} (HTTP {code})"


def check_backend_health(backend_url: str) -> Dict[str, Any]:
    """Verifica conectividad con el servidor de lectura e IA (/api/health)."""
    base_url = normalize_backend_url(backend_url)
    req = urllib.request.Request(
        f"{base_url}/api/health",
        method="GET",
        headers={"Accept": "application/json", "User-Agent": "AnkiDayReview-Desktop/2.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            try:
                parsed = json.loads(raw)
            except Exception:
                raise RuntimeError(
                    "La URL devolvió HTML en lugar de la API JSON (posible redirección de login). "
                    "Usa una URL pública de Cloud Run o http://127.0.0.1:3000."
                )
            if not isinstance(parsed, dict):
                raise RuntimeError("Respuesta de salud inesperada.")
            return parsed
    except urllib.error.HTTPError as exc:
        err_body = ""
        try:
            err_body = exc.read().decode("utf-8", errors="replace")
        except Exception:
            pass
        raise RuntimeError(_describe_http_error(exc.code, err_body, base_url, "Sin conexión"))
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Sin conexión con el servidor ({exc.reason}).")


def request_contextual_story(
    backend_url: str,
    words: List[str],
    theme: str,
    length: str = "short",
    level: str = "B1-B2",
    style: str = "story",
    custom_topic: str = "",
) -> Dict[str, Any]:
    """Envía palabras confirmadas al backend seguro para redactar la lectura contextual."""
    base_url = normalize_backend_url(backend_url)
    endpoint = f"{base_url}/api/story/generate"
    clean_custom = re.sub(r"\s+", " ", (custom_topic or "").strip())[:80]
    payload = json.dumps(
        {
            "words": words,
            "theme": theme,
            "length": length,
            "level": level,
            "style": style,
            "customTopic": clean_custom,
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        endpoint,
        data=payload,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "AnkiDayReview-Desktop/2.0",
        },
    )

    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            try:
                data = json.loads(raw)
            except Exception:
                raise RuntimeError(
                    "La URL devolvió HTML en vez de la respuesta JSON del servidor. "
                    "Usa una URL pública de Cloud Run o http://127.0.0.1:3000."
                )
            if not isinstance(data, dict) or not data.get("segments"):
                raise RuntimeError("La respuesta del servidor no incluyó el texto estructurado.")
            return data
    except urllib.error.HTTPError as exc:
        err_body = ""
        try:
            err_body = exc.read().decode("utf-8", errors="replace")
        except Exception:
            pass
        raise RuntimeError(_describe_http_error(exc.code, err_body, base_url, "Error del servidor"))
    except urllib.error.URLError as exc:
        raise RuntimeError(f"No se pudo conectar con el servidor de lectura ({exc.reason}).")


def request_story_tts_wav(
    backend_url: str,
    text: str,
    language_code: str = "en-US",
) -> bytes:
    """Solicita audio WAV con voz natural IA desde el backend (/api/story/tts)."""
    base_url = normalize_backend_url(backend_url)
    endpoint = f"{base_url}/api/story/tts"
    clean_text = re.sub(r"\s+", " ", (text or "").strip())[:3900]
    if not clean_text:
        raise RuntimeError("No hay texto para narrar.")

    payload = json.dumps(
        {"text": clean_text, "languageCode": language_code or "en-US"}
    ).encode("utf-8")

    req = urllib.request.Request(
        endpoint,
        data=payload,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Accept": "audio/wav, application/json",
            "User-Agent": "AnkiDayReview-Desktop/2.0",
        },
    )

    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            audio_bytes = resp.read()
            if not audio_bytes:
                raise RuntimeError("El servidor devolvió un archivo de audio vacío.")
            return audio_bytes
    except urllib.error.HTTPError as exc:
        err_body = ""
        try:
            err_body = exc.read().decode("utf-8", errors="replace")
        except Exception:
            pass
        raise RuntimeError(_describe_http_error(exc.code, err_body, base_url, "Error de voz IA"))
    except urllib.error.URLError as exc:
        raise RuntimeError(f"No se pudo descargar la voz IA ({exc.reason}).")


def _persist_reading_history(items: List[Dict[str, Any]], history_path: Optional[str] = None) -> List[Dict[str, Any]]:
    path = history_path or DEFAULT_HISTORY_PATH
    sorted_items = sorted(
        items,
        key=lambda x: (0 if x.get("isFavorite") else 1, -int(x.get("createdAt") or 0)),
    )[:MAX_HISTORY_ITEMS]
    try:
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(sorted_items, fh, ensure_ascii=False, indent=2)
    except Exception:
        pass
    return sorted_items


def load_reading_history(history_path: Optional[str] = None) -> List[Dict[str, Any]]:
    """Carga el historial local de lecturas guardadas (máximo 20 elementos)."""
    path = history_path or DEFAULT_HISTORY_PATH
    if not os.path.exists(path):
        return []
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if not isinstance(data, list):
            return []
        valid: List[Dict[str, Any]] = []
        for item in data:
            if (
                isinstance(item, dict)
                and isinstance(item.get("id"), str)
                and isinstance(item.get("story"), dict)
                and isinstance(item["story"].get("segments"), list)
            ):
                valid.append(item)
        return valid
    except Exception:
        return []


def save_reading_to_history(
    story: Dict[str, Any],
    history_path: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Guarda una lectura generada en el historial local evitando duplicados exactos."""
    existing = load_reading_history(history_path)
    title = str(story.get("title") or "")
    plain_text = str(story.get("plainText") or "")
    for item in existing:
        st = item.get("story") or {}
        if st.get("title") == title and st.get("plainText") == plain_text:
            return existing

    entry = {
        "id": f"reading-{int(time.time() * 1000)}-{len(existing)}",
        "createdAt": int(time.time() * 1000),
        "isFavorite": False,
        "story": story,
    }
    return _persist_reading_history([entry] + existing, history_path)


def toggle_favorite_reading(
    entry_id: str,
    history_path: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Alterna el marcador de favorito de una lectura guardada localmente."""
    existing = load_reading_history(history_path)
    updated = []
    for item in existing:
        if item.get("id") == entry_id:
            copy_item = dict(item)
            copy_item["isFavorite"] = not bool(item.get("isFavorite"))
            updated.append(copy_item)
        else:
            updated.append(item)
    return _persist_reading_history(updated, history_path)


def delete_reading_from_history(
    entry_id: str,
    history_path: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Elimina una lectura del historial local offline."""
    existing = load_reading_history(history_path)
    filtered = [item for item in existing if item.get("id") != entry_id]
    return _persist_reading_history(filtered, history_path)


class DesktopTtsController:
    """Reproductor dual: voz natural IA (WAV temporal) y TTS nativo de Anki / sistema operativo."""

    def __init__(self):
        self._proc: Optional[subprocess.Popen] = None
        self._temp_wav_path: Optional[str] = None

    def _cleanup_temp_wav(self) -> None:
        if self._temp_wav_path and os.path.exists(self._temp_wav_path):
            try:
                os.remove(self._temp_wav_path)
            except Exception:
                pass
        self._temp_wav_path = None

    def stop(self) -> None:
        if self._proc is not None:
            try:
                self._proc.terminate()
            except Exception:
                pass
            self._proc = None
        self._cleanup_temp_wav()
        try:
            from aqt.sound import av_player
            if hasattr(av_player, "stop_and_clear_queue"):
                av_player.stop_and_clear_queue()
            elif hasattr(av_player, "clear_queue_and_maybe_interrupt"):
                av_player.clear_queue_and_maybe_interrupt()
        except Exception:
            pass

    def play_wav_bytes(self, wav_bytes: bytes) -> bool:
        """Reproduce bytes WAV generados por el servidor usando un archivo temporal fuera de Anki."""
        self.stop()
        if not wav_bytes:
            return False

        try:
            fd, temp_path = tempfile.mkstemp(prefix="anki_day_story_", suffix=".wav")
            with os.fdopen(fd, "wb") as fh:
                fh.write(wav_bytes)
            self._temp_wav_path = temp_path
        except Exception:
            return False

        try:
            if sys.platform == "darwin" and shutil.which("afplay"):
                self._proc = subprocess.Popen(["afplay", temp_path])
                return True
            if sys.platform.startswith("linux"):
                if shutil.which("paplay"):
                    self._proc = subprocess.Popen(["paplay", temp_path])
                    return True
                if shutil.which("aplay"):
                    self._proc = subprocess.Popen(["aplay", "-q", temp_path])
                    return True
                if shutil.which("pw-play"):
                    self._proc = subprocess.Popen(["pw-play", temp_path])
                    return True
                if shutil.which("ffplay"):
                    self._proc = subprocess.Popen(
                        ["ffplay", "-nodisp", "-autoexit", "-loglevel", "quiet", temp_path]
                    )
                    return True
            if sys.platform == "win32" and shutil.which("powershell"):
                safe_path = temp_path.replace("'", "''")
                ps_cmd = f"(New-Object System.Media.SoundPlayer '{safe_path}').PlaySync()"
                self._proc = subprocess.Popen(["powershell", "-NoProfile", "-Command", ps_cmd])
                return True
        except Exception:
            pass

        self._cleanup_temp_wav()
        return False

    def speak(self, text: str, language_code: str = "en-US") -> bool:
        self.stop()
        clean = (text or "").strip()
        if not clean:
            return False

        # 1. Reproducción mediante TTSTag nativo de Anki si está disponible
        try:
            from anki.sound import TTSTag
            from aqt.sound import av_player
            av_player.play_tags([TTSTag(field_text=clean, voice=language_code or "en-US")])
            return True
        except Exception:
            pass

        # 2. Respaldo directo mediante TTS nativo del sistema operativo
        lang_short = (language_code or "en").split("-")[0].lower()
        try:
            if sys.platform == "darwin" and shutil.which("say"):
                self._proc = subprocess.Popen(["say", clean])
                return True
            if sys.platform.startswith("linux"):
                if shutil.which("spd-say"):
                    self._proc = subprocess.Popen(["spd-say", "-l", lang_short, clean])
                    return True
                if shutil.which("espeak-ng"):
                    self._proc = subprocess.Popen(["espeak-ng", "-v", lang_short, clean])
                    return True
                if shutil.which("espeak"):
                    self._proc = subprocess.Popen(["espeak", "-v", lang_short, clean])
                    return True
            if sys.platform == "win32" and shutil.which("powershell"):
                safe_text = clean.replace("'", "''")
                ps_cmd = (
                    "Add-Type -AssemblyName System.Speech; "
                    "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
                    f"$s.Speak('{safe_text}')"
                )
                self._proc = subprocess.Popen(["powershell", "-NoProfile", "-Command", ps_cmd])
                return True
        except Exception:
            pass

        return False


class _StoryWorker(QThread):
    finished_story = pyqtSignal(dict)
    failed_story = pyqtSignal(str)

    def __init__(
        self,
        backend_url: str,
        words: List[str],
        theme: str,
        length: str = "short",
        level: str = "B1-B2",
        style: str = "story",
        custom_topic: str = "",
    ):
        super().__init__()
        self.backend_url = backend_url
        self.words = words
        self.theme = theme
        self.length = length
        self.level = level
        self.style = style
        self.custom_topic = custom_topic

    def run(self):
        try:
            data = request_contextual_story(
                self.backend_url,
                self.words,
                self.theme,
                length=self.length,
                level=self.level,
                style=self.style,
                custom_topic=self.custom_topic,
            )
            self.finished_story.emit(data)
        except Exception as exc:
            self.failed_story.emit(str(exc))


class _AudioWorker(QThread):
    finished_audio = pyqtSignal(bytes)
    failed_audio = pyqtSignal(str)

    def __init__(self, backend_url: str, text: str, language_code: str):
        super().__init__()
        self.backend_url = backend_url
        self.text = text
        self.language_code = language_code

    def run(self):
        try:
            wav = request_story_tts_wav(self.backend_url, self.text, self.language_code)
            self.finished_audio.emit(wav)
        except Exception as exc:
            self.failed_audio.emit(str(exc))


class _HealthWorker(QThread):
    finished_health = pyqtSignal(dict)
    failed_health = pyqtSignal(str)

    def __init__(self, backend_url: str):
        super().__init__()
        self.backend_url = backend_url

    def run(self):
        try:
            res = check_backend_health(self.backend_url)
            self.finished_health.emit(res)
        except Exception as exc:
            self.failed_health.emit(str(exc))


class ContextualReadingDialog(QDialog):
    """Ventana modal para generar lecturas contextuales, practicar Cloze y consultar historial."""

    def __init__(self, parent, col, card_ids: List[int], config: Optional[dict] = None):
        super().__init__(parent)
        self.col = col
        self.config = config or {}
        self.card_ids = card_ids
        self.tts = DesktopTtsController()
        self._worker: Optional[_StoryWorker] = None
        self._audio_worker: Optional[_AudioWorker] = None
        self._health_worker: Optional[_HealthWorker] = None
        self._current_story: Optional[Dict[str, Any]] = None
        self._show_translation = False
        self._show_discarded = False
        self._cloze_mode = False
        self._revealed_indices: Set[int] = set()
        self._inspected_word_text = ""
        self._checkbox_entries: List[Tuple[Any, str, bool]] = []
        self._history_entries = load_reading_history()
        self._view_mode = "compose"

        self.setWindowTitle("Anki Day Review — Lectura Contextual con IA")
        self.resize(940, 720)
        self.setMinimumSize(700, 520)

        cards_data = load_session_cards_readonly(col, card_ids)
        self.candidates, self.discarded = extract_vocabulary_from_anki_cards(cards_data)
        self._night_mode = self._detect_night_mode()

        self._build_ui()

    def _detect_night_mode(self) -> bool:
        try:
            from aqt.theme import theme_manager
            return bool(theme_manager.night_mode)
        except Exception:
            return True

    def closeEvent(self, event):
        self.tts.stop()
        super().closeEvent(event)

    def _build_ui(self):
        bg = "#0d0f12" if self._night_mode else "#f5f6f8"
        surface = "#15181f" if self._night_mode else "#ffffff"
        border = "#2a303c" if self._night_mode else "#e2e6ec"
        fg = "#f2f4f7" if self._night_mode else "#111418"
        muted = "#949ba8" if self._night_mode else "#5c6470"

        self._colors = {"bg": bg, "surface": surface, "border": border, "fg": fg, "muted": muted}
        self.setStyleSheet(f"QDialog {{ background-color: {bg}; color: {fg}; }}")

        root = QVBoxLayout(self)
        root.setContentsMargins(16, 16, 16, 16)
        root.setSpacing(10)

        # Cabecera + pestañas Crear lectura / Historial offline + prueba de servidor
        header = QHBoxLayout()
        title_lbl = QLabel("📖 Estudio de Lectura Contextual")
        title_lbl.setStyleSheet(f"font-size: 16px; font-weight: 700; color: {fg};")
        header.addWidget(title_lbl)

        self.btn_tab_compose = QPushButton("Crear lectura")
        self.btn_tab_compose.clicked.connect(lambda: self._switch_view("compose"))
        header.addWidget(self.btn_tab_compose)

        self.btn_tab_history = QPushButton(f"Historial offline ({len(self._history_entries)})")
        self.btn_tab_history.clicked.connect(lambda: self._switch_view("history"))
        header.addWidget(self.btn_tab_history)

        header.addStretch()

        self.lbl_counts = QLabel(
            f"{len(self.candidates)} válida(s) · {len(self.discarded)} descartada(s)"
        )
        self.lbl_counts.setStyleSheet(f"font-size: 12px; color: {muted};")
        header.addWidget(self.lbl_counts)
        root.addLayout(header)

        # Vista principal (dos columnas)
        self.compose_container = QWidget(self)
        body = QHBoxLayout(self.compose_container)
        body.setContentsMargins(0, 0, 0, 0)
        body.setSpacing(12)

        # Columna izquierda: lote recomendado + temas + nivel/estilo + servidor
        left_panel = QFrame(self)
        left_panel.setStyleSheet(
            f"QFrame {{ background-color: {surface}; border: 1px solid {border}; border-radius: 8px; }}"
        )
        left_layout = QVBoxLayout(left_panel)
        left_layout.setContentsMargins(12, 12, 12, 12)
        left_layout.setSpacing(8)

        words_hdr = QHBoxLayout()
        lbl_words = QLabel("Vocabulario de hoy")
        lbl_words.setStyleSheet(f"font-size: 13px; font-weight: 700; color: {fg}; border: none;")
        words_hdr.addWidget(lbl_words)
        words_hdr.addStretch()
        left_layout.addLayout(words_hdr)

        batch_row = QHBoxLayout()
        btn_rec = QPushButton("✨ Recomendado")
        btn_rec.setToolTip("Elige hasta 12 palabras priorizando las falladas hoy en el idioma principal")
        btn_rec.clicked.connect(self._select_recommended_batch)
        btn_failed = QPushButton("Falladas")
        btn_failed.clicked.connect(self._select_failed_only)
        btn_all = QPushButton("Todas")
        btn_all.clicked.connect(lambda: self._set_all_checked(True))
        btn_none = QPushButton("Ninguna")
        btn_none.clicked.connect(lambda: self._set_all_checked(False))
        for b in (btn_rec, btn_failed, btn_all, btn_none):
            b.setStyleSheet("font-size: 11px; padding: 3px 7px;")
            batch_row.addWidget(b)
        left_layout.addLayout(batch_row)

        if self.discarded:
            self.btn_discarded = QPushButton(
                f"🖼️ {len(self.discarded)} tarjeta(s) de solo imagen/audio descartada(s) ▼"
            )
            self.btn_discarded.setStyleSheet("font-size: 11px; padding: 4px 8px; text-align: left;")
            self.btn_discarded.clicked.connect(self._toggle_discarded)
            left_layout.addWidget(self.btn_discarded)

            self.lbl_discarded_list = QLabel(
                "\n".join(
                    f"• {d['reason']} ({d['deck_name']}): {d['preview']}" for d in self.discarded
                )
            )
            self.lbl_discarded_list.setWordWrap(True)
            self.lbl_discarded_list.setStyleSheet(f"font-size: 11px; color: {muted}; border: none;")
            self.lbl_discarded_list.setVisible(False)
            left_layout.addWidget(self.lbl_discarded_list)

        scroll = QScrollArea(self)
        scroll.setWidgetResizable(True)
        scroll.setMinimumHeight(140)
        scroll_content = QWidget()
        self.words_list_layout = QVBoxLayout(scroll_content)
        self.words_list_layout.setContentsMargins(4, 4, 4, 4)
        self.words_list_layout.setSpacing(4)

        for item in self.candidates:
            self._add_word_checkbox(
                item["word"],
                item["deck_name"],
                checked=True,
                failed_today=bool(item.get("failed_today")),
            )

        self.words_list_layout.addStretch()
        scroll.setWidget(scroll_content)
        left_layout.addWidget(scroll, stretch=1)

        add_row = QHBoxLayout()
        self.input_custom_word = QLineEdit()
        self.input_custom_word.setPlaceholderText("Añadir palabra adicional...")
        self.input_custom_word.returnPressed.connect(self._on_add_custom_word)
        add_row.addWidget(self.input_custom_word)
        btn_add = QPushButton("+ Añadir")
        btn_add.clicked.connect(self._on_add_custom_word)
        add_row.addWidget(btn_add)
        left_layout.addLayout(add_row)

        # Selector de temática (11 opciones)
        lbl_theme = QLabel("Temática")
        lbl_theme.setStyleSheet(f"font-size: 12px; font-weight: 700; color: {fg}; border: none;")
        left_layout.addWidget(lbl_theme)

        self.combo_theme = QComboBox()
        for t_key, t_label in THEME_OPTIONS:
            self.combo_theme.addItem(t_label, t_key)
        self.combo_theme.currentIndexChanged.connect(self._on_theme_changed)
        left_layout.addWidget(self.combo_theme)

        self.input_custom_topic = QLineEdit()
        self.input_custom_topic.setPlaceholderText("Escribe tu tema libre (ej. arquitectura gótica)...")
        self.input_custom_topic.setVisible(False)
        left_layout.addWidget(self.input_custom_topic)

        # Nivel, formato y extensión
        opts_row = QHBoxLayout()
        self.combo_level = QComboBox()
        for l_key, l_label in LEVEL_OPTIONS:
            self.combo_level.addItem(l_label, l_key)
        self.combo_level.setCurrentIndex(1)  # B1-B2
        opts_row.addWidget(self.combo_level)

        self.combo_style = QComboBox()
        for s_key, s_label in STYLE_OPTIONS:
            self.combo_style.addItem(s_label, s_key)
        opts_row.addWidget(self.combo_style)

        self.combo_length = QComboBox()
        for len_key, len_label in LENGTH_OPTIONS:
            self.combo_length.addItem(len_label, len_key)
        opts_row.addWidget(self.combo_length)
        left_layout.addLayout(opts_row)

        # URL servidor + acceso rápido local + prueba conexión
        url_hdr = QHBoxLayout()
        lbl_url = QLabel("Servidor de lectura")
        lbl_url.setStyleSheet(f"font-size: 11px; color: {muted}; border: none;")
        url_hdr.addWidget(lbl_url)
        url_hdr.addStretch()
        self.btn_use_local = QPushButton("Usar local")
        self.btn_use_local.setToolTip("Cambiar a http://127.0.0.1:3000 si ejecutas el servidor en tu PC")
        self.btn_use_local.setStyleSheet("font-size: 11px; padding: 2px 7px;")
        self.btn_use_local.clicked.connect(self._on_use_local_server)
        url_hdr.addWidget(self.btn_use_local)
        self.btn_check_conn = QPushButton("Comprobar conexión")
        self.btn_check_conn.setStyleSheet("font-size: 11px; padding: 2px 7px;")
        self.btn_check_conn.clicked.connect(self._on_check_connection)
        url_hdr.addWidget(self.btn_check_conn)
        left_layout.addLayout(url_hdr)

        self.input_server_url = QLineEdit()
        self.input_server_url.setText(self.config.get("story_backend_url", DEFAULT_BACKEND_URL))
        self.input_server_url.setStyleSheet("font-size: 11px; font-family: monospace;")
        left_layout.addWidget(self.input_server_url)

        self.lbl_conn_status = QLabel("")
        self.lbl_conn_status.setWordWrap(True)
        self.lbl_conn_status.setStyleSheet(f"font-size: 11px; color: {muted}; border: none;")
        self.lbl_conn_status.setVisible(False)
        left_layout.addWidget(self.lbl_conn_status)

        actions_row = QHBoxLayout()
        self.btn_generate = QPushButton("Generar lectura")
        self.btn_generate.setStyleSheet(
            "QPushButton { background-color: #ea6a12; color: #ffffff; font-weight: 700; "
            "padding: 9px 14px; border-radius: 6px; border: none; }"
            "QPushButton:disabled { background-color: #475569; color: #cbd5e1; }"
        )
        self.btn_generate.clicked.connect(self._on_generate)
        actions_row.addWidget(self.btn_generate, stretch=3)

        self.btn_copy_prompt = QPushButton("📋 Prompt")
        self.btn_copy_prompt.setToolTip(
            "Genera un prompt estructurado sin conexión y lo copia para pegarlo en ChatGPT, Gemini o Claude"
        )
        self.btn_copy_prompt.setStyleSheet(
            f"QPushButton {{ background-color: {surface}; color: {fg}; font-weight: 700; "
            f"padding: 9px 12px; border-radius: 6px; border: 1px solid #ea6a12; }}"
            f"QPushButton:hover {{ background-color: {bg}; }}"
        )
        self.btn_copy_prompt.clicked.connect(self._on_copy_prompt)
        actions_row.addWidget(self.btn_copy_prompt, stretch=2)
        left_layout.addLayout(actions_row)

        body.addWidget(left_panel, stretch=4)

        # Columna derecha: visor interactivo + audio dual + huecos + traducción
        right_panel = QFrame(self)
        right_panel.setStyleSheet(
            f"QFrame {{ background-color: {surface}; border: 1px solid {border}; border-radius: 8px; }}"
        )
        right_layout = QVBoxLayout(right_panel)
        right_layout.setContentsMargins(16, 16, 16, 16)
        right_layout.setSpacing(10)

        self.lbl_story_meta = QLabel("Selecciona palabras y un tema para comenzar.")
        self.lbl_story_meta.setWordWrap(True)
        self.lbl_story_meta.setStyleSheet(f"font-size: 12px; color: {muted}; border: none;")
        right_layout.addWidget(self.lbl_story_meta)

        self.lbl_story_title = QLabel("")
        self.lbl_story_title.setWordWrap(True)
        self.lbl_story_title.setStyleSheet(f"font-size: 19px; font-weight: 700; color: {fg}; border: none;")
        right_layout.addWidget(self.lbl_story_title)

        audio_row = QHBoxLayout()
        self.btn_speak_ai = QPushButton("🔊 Voz IA (Servidor)")
        self.btn_speak_ai.setEnabled(False)
        self.btn_speak_ai.setStyleSheet(
            "QPushButton { background-color: #ea6a12; color: #ffffff; font-weight: 600; "
            "padding: 6px 12px; border-radius: 6px; border: none; }"
            "QPushButton:disabled { background-color: #475569; color: #94a3b8; }"
        )
        self.btn_speak_ai.clicked.connect(self._on_speak_ai)
        audio_row.addWidget(self.btn_speak_ai)

        self.btn_speak_tts = QPushButton("🗣️ TTS Sistema")
        self.btn_speak_tts.setEnabled(False)
        self.btn_speak_tts.clicked.connect(self._on_speak_tts)
        audio_row.addWidget(self.btn_speak_tts)

        self.btn_stop_tts = QPushButton("⏹ Detener")
        self.btn_stop_tts.setEnabled(False)
        self.btn_stop_tts.clicked.connect(self.tts.stop)
        audio_row.addWidget(self.btn_stop_tts)

        audio_row.addStretch()

        self.btn_toggle_cloze = QPushButton("🧩 Modo huecos")
        self.btn_toggle_cloze.setEnabled(False)
        self.btn_toggle_cloze.clicked.connect(self._toggle_cloze_mode)
        audio_row.addWidget(self.btn_toggle_cloze)

        self.btn_reveal_all = QPushButton("👁 Revelar todo")
        self.btn_reveal_all.setVisible(False)
        self.btn_reveal_all.clicked.connect(self._reveal_all_cloze)
        audio_row.addWidget(self.btn_reveal_all)

        right_layout.addLayout(audio_row)

        self.story_browser = QTextBrowser(self)
        self.story_browser.setOpenExternalLinks(False)
        self.story_browser.setOpenLinks(False)
        self.story_browser.anchorClicked.connect(self._on_story_anchor_clicked)
        self.story_browser.setStyleSheet(
            f"QTextBrowser {{ background-color: {bg}; border: 1px solid {border}; "
            f"border-radius: 6px; padding: 12px; }}"
        )
        self.story_browser.setHtml(
            f'<p style="color:{muted}; font-size:14px;">Aquí aparecerá el relato en su idioma original. '
            'Haz clic sobre cualquier palabra resaltada para ver su traducción y pronunciación, o activa el Modo huecos.</p>'
        )
        right_layout.addWidget(self.story_browser, stretch=1)

        # Barra de inspección al pulsar una palabra resaltada
        self.inspector_frame = QFrame(self)
        self.inspector_frame.setVisible(False)
        self.inspector_frame.setStyleSheet(
            f"QFrame {{ background-color: {bg}; border: 1px solid {border}; border-radius: 6px; }}"
        )
        insp_layout = QHBoxLayout(self.inspector_frame)
        insp_layout.setContentsMargins(10, 6, 10, 6)
        self.lbl_inspected = QLabel("")
        self.lbl_inspected.setWordWrap(True)
        self.lbl_inspected.setStyleSheet(f"font-size: 12px; color: {fg}; border: none;")
        insp_layout.addWidget(self.lbl_inspected, stretch=1)
        self.btn_pronounce_word = QPushButton("🔊 Pronunciar")
        self.btn_pronounce_word.setStyleSheet("font-size: 11px; padding: 4px 8px;")
        self.btn_pronounce_word.clicked.connect(self._on_pronounce_inspected)
        insp_layout.addWidget(self.btn_pronounce_word)
        right_layout.addWidget(self.inspector_frame)

        self.btn_toggle_translation = QPushButton("Ver traducción al español ▼")
        self.btn_toggle_translation.setEnabled(False)
        self.btn_toggle_translation.clicked.connect(self._toggle_translation)
        right_layout.addWidget(self.btn_toggle_translation)

        self.translation_browser = QTextBrowser(self)
        self.translation_browser.setVisible(False)
        self.translation_browser.setMaximumHeight(165)
        self.translation_browser.setStyleSheet(
            f"QTextBrowser {{ background-color: {bg}; color: {fg}; border: 1px solid {border}; "
            f"border-radius: 6px; padding: 10px; font-size: 13px; }}"
        )
        right_layout.addWidget(self.translation_browser)

        body.addWidget(right_panel, stretch=6)
        root.addWidget(self.compose_container, stretch=1)

        # Vista de Historial Offline
        self.history_container = QFrame(self)
        self.history_container.setVisible(False)
        self.history_container.setStyleSheet(
            f"QFrame {{ background-color: {surface}; border: 1px solid {border}; border-radius: 8px; }}"
        )
        hist_root = QVBoxLayout(self.history_container)
        hist_root.setContentsMargins(14, 14, 14, 14)
        hist_root.setSpacing(8)
        hist_intro = QLabel("Lecturas guardadas localmente para releer sin conexión:")
        hist_intro.setStyleSheet(f"font-size: 13px; color: {muted}; border: none;")
        hist_root.addWidget(hist_intro)

        self.history_scroll = QScrollArea(self)
        self.history_scroll.setWidgetResizable(True)
        self.history_list_widget = QWidget()
        self.history_list_layout = QVBoxLayout(self.history_list_widget)
        self.history_list_layout.setContentsMargins(4, 4, 4, 4)
        self.history_list_layout.setSpacing(8)
        self.history_scroll.setWidget(self.history_list_widget)
        hist_root.addWidget(self.history_scroll, stretch=1)

        root.addWidget(self.history_container, stretch=1)
        self._refresh_tab_styles()
        self._refresh_history_list()

    def _refresh_tab_styles(self):
        c = self._colors
        active_css = "background-color: #ea6a12; color: #ffffff; font-weight: 700; padding: 5px 12px; border-radius: 6px; border: none;"
        idle_css = f"background-color: {c['surface']}; color: {c['fg']}; border: 1px solid {c['border']}; padding: 5px 12px; border-radius: 6px;"
        self.btn_tab_compose.setStyleSheet(active_css if self._view_mode == "compose" else idle_css)
        self.btn_tab_history.setStyleSheet(active_css if self._view_mode == "history" else idle_css)
        self.btn_tab_history.setText(f"Historial offline ({len(self._history_entries)})")

    def _switch_view(self, mode: str):
        self._view_mode = mode
        self.compose_container.setVisible(mode == "compose")
        self.history_container.setVisible(mode == "history")
        self._refresh_tab_styles()
        if mode == "history":
            self._refresh_history_list()

    def _add_word_checkbox(self, word: str, deck_name: str, checked: bool = True, failed_today: bool = False):
        prefix = "[Refuerzo] " if failed_today else ""
        cb = QCheckBox(f"{prefix}{word}  ({deck_name})")
        cb.setChecked(checked)
        cb.setStyleSheet("font-size: 12px; border: none;")
        self.words_list_layout.addWidget(cb)
        self._checkbox_entries.append((cb, word, failed_today))

    def _set_all_checked(self, checked: bool):
        for cb, _word, _failed in self._checkbox_entries:
            cb.setChecked(checked)

    def _select_failed_only(self):
        has_failed = any(failed for _cb, _w, failed in self._checkbox_entries)
        for cb, _word, failed in self._checkbox_entries:
            cb.setChecked(failed if has_failed else True)

    def _select_recommended_batch(self):
        rec_words = set(compute_recommended_batch_words(self.candidates, max_count=12))
        if not rec_words:
            return
        for cb, word, _failed in self._checkbox_entries:
            cb.setChecked(word in rec_words)

    def _toggle_discarded(self):
        self._show_discarded = not self._show_discarded
        self.lbl_discarded_list.setVisible(self._show_discarded)

    def _on_theme_changed(self):
        selected_theme = self.combo_theme.currentData() or "photography"
        self.input_custom_topic.setVisible(selected_theme == "custom")

    def _on_add_custom_word(self):
        word = self.input_custom_word.text().strip()[:72]
        if not word or not any(ch.isalpha() for ch in word):
            return
        for cb, existing, _failed in self._checkbox_entries:
            if existing.lower() == word.lower():
                cb.setChecked(True)
                self.input_custom_word.clear()
                return
        self._add_word_checkbox(word, "Añadida manualmente", checked=True, failed_today=False)
        self.input_custom_word.clear()

    def _get_selected_words(self) -> List[str]:
        return [word for cb, word, _failed in self._checkbox_entries if cb.isChecked()]

    def _save_backend_url_to_config(self, raw_url: str):
        clean_url = normalize_backend_url(raw_url)
        self.config["story_backend_url"] = clean_url
        try:
            from aqt import mw
            if mw and hasattr(mw, "addonManager"):
                addon_name = __name__.split(".")[0]
                mw.addonManager.writeConfig(addon_name, self.config)
        except Exception:
            pass

    def _on_use_local_server(self):
        local_url = "http://127.0.0.1:3000"
        self.input_server_url.setText(local_url)
        self._save_backend_url_to_config(local_url)
        self._on_check_connection()

    def _on_check_connection(self):
        self._save_backend_url_to_config(self.input_server_url.text())
        self.btn_check_conn.setEnabled(False)
        self.lbl_conn_status.setVisible(True)
        self.lbl_conn_status.setText("Comprobando conexión con el servidor...")
        self._health_worker = _HealthWorker(self.input_server_url.text())
        self._health_worker.finished_health.connect(self._on_health_ok)
        self._health_worker.failed_health.connect(self._on_health_err)
        self._health_worker.start()

    def _on_health_ok(self, info: Dict[str, Any]):
        self.btn_check_conn.setEnabled(True)
        has_key = bool(info.get("hasGeminiKey"))
        msg = (
            "Servidor conectado y servicio de IA listo."
            if has_key
            else "Servidor accesible, pero falta GEMINI_API_KEY en el servidor."
        )
        self.lbl_conn_status.setText(msg)

    def _on_health_err(self, err: str):
        self.btn_check_conn.setEnabled(True)
        self.lbl_conn_status.setText(f"Sin conexión: {err}")

    def _on_generate(self):
        self._save_backend_url_to_config(self.input_server_url.text())
        words = self._get_selected_words()
        if not words:
            self.lbl_story_meta.setText("Selecciona al menos una palabra válida para generar el texto.")
            return

        theme = str(self.combo_theme.currentData() or "photography")
        custom_topic = self.input_custom_topic.text().strip()
        if theme == "custom" and not custom_topic:
            self.lbl_story_meta.setText("Escribe tu tema libre personalizado antes de generar.")
            return

        level = str(self.combo_level.currentData() or "B1-B2")
        style = str(self.combo_style.currentData() or "story")
        length = str(self.combo_length.currentData() or "short")

        self.tts.stop()
        self.btn_generate.setEnabled(False)
        self.btn_generate.setText("Generando lectura...")
        self.lbl_story_meta.setText(f"Conectando para generar lectura con {len(words)} palabra(s)...")

        self._worker = _StoryWorker(
            self.input_server_url.text(),
            words,
            theme,
            length=length,
            level=level,
            style=style,
            custom_topic=custom_topic,
        )
        self._worker.finished_story.connect(self._on_story_ready)
        self._worker.failed_story.connect(self._on_story_error)
        self._worker.start()

    def _on_copy_prompt(self):
        words = self._get_selected_words()
        if not words:
            self.lbl_story_meta.setText("Selecciona al menos una palabra válida para generar el prompt.")
            return

        theme = str(self.combo_theme.currentData() or "photography")
        custom_topic = self.input_custom_topic.text().strip()
        if theme == "custom" and not custom_topic:
            self.lbl_story_meta.setText("Escribe tu tema libre personalizado antes de generar el prompt.")
            return

        level = str(self.combo_level.currentData() or "B1-B2")
        style = str(self.combo_style.currentData() or "story")
        length = str(self.combo_length.currentData() or "short")

        prompt_text = build_practice_prompt(
            words=words,
            theme=theme,
            length=length,
            level=level,
            style=style,
            custom_topic=custom_topic,
        )
        copied = copy_text_to_clipboard(prompt_text)

        self.tts.stop()
        self._current_story = None
        self._cloze_mode = False
        self._revealed_indices = set()
        self.inspector_frame.setVisible(False)
        self.btn_reveal_all.setVisible(False)
        self.btn_speak_ai.setEnabled(False)
        self.btn_speak_tts.setEnabled(False)
        self.btn_stop_tts.setEnabled(False)
        self.btn_toggle_cloze.setEnabled(False)
        self.btn_toggle_translation.setEnabled(False)
        self.translation_browser.setVisible(False)

        c = self._colors
        self.lbl_story_meta.setText(
            "✅ Prompt copiado al portapapeles. Pégalo en tu IA favorita (ChatGPT, Gemini, Claude) para practicar."
            if copied
            else "📋 Prompt generado sin conexión. Selecciona el texto abajo y cópialo en tu IA favorita."
        )
        self.lbl_story_title.setText("Prompt estructurado listo para practicar")
        escaped_prompt = html_lib.escape(prompt_text)
        self.story_browser.setHtml(
            f'<pre style="white-space: pre-wrap; color: {c["fg"]}; font-family: monospace; '
            f'font-size: 13px; line-height: 1.55;">{escaped_prompt}</pre>'
        )

    def _on_story_ready(self, story: Dict[str, Any]):
        self.btn_generate.setEnabled(True)
        self.btn_generate.setText("Generar lectura")
        self._history_entries = save_reading_to_history(story)
        self._refresh_tab_styles()
        self._display_story(story)

    def _display_story(self, story: Dict[str, Any]):
        self._current_story = story
        self._cloze_mode = False
        self._revealed_indices = set()
        self.inspector_frame.setVisible(False)
        self.btn_reveal_all.setVisible(False)

        used_count = len(story.get("usedWords") or [])
        theme_label = story.get("resolvedThemeLabel") or "Lectura"
        lang_code = story.get("languageCode") or "en-US"
        level_label = story.get("level") or "B1-B2"
        self.lbl_story_meta.setText(f"{theme_label} · {level_label} · {lang_code} · {used_count} palabra(s)")
        self.lbl_story_title.setText(str(story.get("title") or "Lectura contextual"))

        self._render_story_html()

        self.btn_speak_ai.setEnabled(True)
        self.btn_speak_tts.setEnabled(True)
        self.btn_stop_tts.setEnabled(True)
        self.btn_toggle_cloze.setEnabled(True)
        self.btn_toggle_cloze.setText("🧩 Modo huecos")
        self.btn_toggle_translation.setEnabled(True)
        self._show_translation = False
        self.btn_toggle_translation.setText("Ver traducción al español ▼")
        self.translation_browser.setVisible(False)

        translation_text = html_lib.escape(str(story.get("translation") or "")).replace("\n", "<br>")
        glossary = story.get("glossary") or []
        glossary_html = ""
        if glossary:
            items = "".join(
                f"<li><b>{html_lib.escape(str(g.get('word', '')))}</b>: "
                f"{html_lib.escape(str(g.get('meaningEs', '')))}</li>"
                for g in glossary
            )
            glossary_html = f"<hr><b>Vocabulario integrado:</b><ul>{items}</ul>"
        self.translation_browser.setHtml(f"<p>{translation_text}</p>{glossary_html}")

    def _render_story_html(self):
        if not self._current_story:
            return
        segments = self._current_story.get("segments") or []
        if self._cloze_mode:
            html_out = build_cloze_story_html(segments, self._revealed_indices, night_mode=self._night_mode)
        else:
            html_out = build_highlighted_story_html(segments, night_mode=self._night_mode)
        self.story_browser.setHtml(html_out)

    def _on_story_anchor_clicked(self, url):
        if not self._current_story:
            return
        url_str = url.toString() if hasattr(url, "toString") else str(url)
        segments = self._current_story.get("segments") or []

        if url_str.startswith("revealblank:"):
            try:
                idx = int(url_str.split(":", 1)[1])
                self._revealed_indices.add(idx)
                self._render_story_html()
                self._inspect_segment(idx)
            except Exception:
                pass
        elif url_str.startswith("inspectword:"):
            try:
                idx = int(url_str.split(":", 1)[1])
                self._inspect_segment(idx)
            except Exception:
                pass

    def _inspect_segment(self, idx: int):
        if not self._current_story:
            return
        segments = self._current_story.get("segments") or []
        if idx < 0 or idx >= len(segments):
            return
        seg = segments[idx]
        word_text = str(seg.get("matchedWord") or seg.get("text") or "").strip()
        if not word_text:
            return

        glossary = self._current_story.get("glossary") or []
        meaning = ""
        note = ""
        for g in glossary:
            if str(g.get("word") or "").strip().lower() == word_text.lower():
                meaning = str(g.get("meaningEs") or "")
                note = str(g.get("note") or "")
                break

        self._inspected_word_text = word_text
        summary = f"<b>{html_lib.escape(word_text)}</b>"
        if meaning:
            summary += f" — {html_lib.escape(meaning)}"
        if note:
            summary += f" ({html_lib.escape(note)})"
        self.lbl_inspected.setText(summary)
        self.inspector_frame.setVisible(True)

    def _on_pronounce_inspected(self):
        if not self._inspected_word_text or not self._current_story:
            return
        lang_code = str(self._current_story.get("languageCode") or "en-US")
        self.tts.speak(self._inspected_word_text, language_code=lang_code)

    def _toggle_cloze_mode(self):
        if not self._current_story:
            return
        self._cloze_mode = not self._cloze_mode
        self._revealed_indices = set()
        self.btn_toggle_cloze.setText("📖 Ver texto completo" if self._cloze_mode else "🧩 Modo huecos")
        self.btn_reveal_all.setVisible(self._cloze_mode)
        self._render_story_html()

    def _reveal_all_cloze(self):
        if not self._current_story:
            return
        segments = self._current_story.get("segments") or []
        self._revealed_indices = {i for i, s in enumerate(segments) if s.get("isTargetWord")}
        self._render_story_html()

    def _on_story_error(self, error_msg: str):
        self.btn_generate.setEnabled(True)
        self.btn_generate.setText("Generar lectura")
        self.lbl_story_meta.setText(f"Error: {error_msg}")

    def _on_speak_ai(self):
        if not self._current_story:
            return
        plain_text = str(self._current_story.get("plainText") or "")
        lang_code = str(self._current_story.get("languageCode") or "en-US")
        self.btn_speak_ai.setEnabled(False)
        self.btn_speak_ai.setText("⏳ Cargando voz IA...")

        self._audio_worker = _AudioWorker(self.input_server_url.text(), plain_text, lang_code)
        self._audio_worker.finished_audio.connect(self._on_ai_audio_ready)
        self._audio_worker.failed_audio.connect(self._on_ai_audio_error)
        self._audio_worker.start()

    def _on_ai_audio_ready(self, wav_bytes: bytes):
        self.btn_speak_ai.setEnabled(True)
        self.btn_speak_ai.setText("🔊 Voz IA (Servidor)")
        played = self.tts.play_wav_bytes(wav_bytes)
        if not played:
            self.lbl_story_meta.setText("No se encontró reproductor WAV local; usando TTS del sistema...")
            self._on_speak_tts()

    def _on_ai_audio_error(self, err: str):
        self.btn_speak_ai.setEnabled(True)
        self.btn_speak_ai.setText("🔊 Voz IA (Servidor)")
        self.lbl_story_meta.setText(f"Voz IA no disponible ({err}). Puedes usar TTS Sistema offline.")

    def _on_speak_tts(self):
        if not self._current_story:
            return
        plain_text = str(self._current_story.get("plainText") or "")
        lang_code = str(self._current_story.get("languageCode") or "en-US")
        self.tts.speak(plain_text, language_code=lang_code)

    def _toggle_translation(self):
        self._show_translation = not self._show_translation
        self.translation_browser.setVisible(self._show_translation)
        self.btn_toggle_translation.setText(
            "Ocultar traducción al español ▲" if self._show_translation else "Ver traducción al español ▼"
        )

    def _refresh_history_list(self):
        layout = self.history_list_layout
        while layout.count():
            child = layout.takeAt(0)
            if child and child.widget():
                child.widget().deleteLater()

        c = self._colors
        if not self._history_entries:
            empty_lbl = QLabel("Aún no tienes lecturas guardadas. Cada lectura generada se guarda aquí automáticamente.")
            empty_lbl.setWordWrap(True)
            empty_lbl.setStyleSheet(f"font-size: 13px; color: {c['muted']}; border: none; padding: 12px;")
            layout.addWidget(empty_lbl)
            layout.addStretch()
            return

        for entry in self._history_entries:
            story = entry.get("story") or {}
            entry_id = str(entry.get("id") or "")
            is_fav = bool(entry.get("isFavorite"))

            card = QFrame(self)
            card.setStyleSheet(
                f"QFrame {{ background-color: {c['bg']}; border: 1px solid {c['border']}; border-radius: 6px; }}"
            )
            row = QHBoxLayout(card)
            row.setContentsMargins(10, 8, 10, 8)

            info_col = QVBoxLayout()
            lbl_t = QLabel(f"{'★ ' if is_fav else ''}{story.get('title', 'Lectura')}")
            lbl_t.setStyleSheet(f"font-size: 13px; font-weight: 700; color: {c['fg']}; border: none;")
            lbl_m = QLabel(
                f"{story.get('resolvedThemeLabel', '')} · {story.get('level', 'B1-B2')} · "
                f"{len(story.get('usedWords') or [])} palabra(s)"
            )
            lbl_m.setStyleSheet(f"font-size: 11px; color: {c['muted']}; border: none;")
            info_col.addWidget(lbl_t)
            info_col.addWidget(lbl_m)
            row.addLayout(info_col, stretch=1)

            btn_fav = QPushButton("★" if is_fav else "☆")
            btn_fav.setToolTip("Fijar como favorita")
            btn_fav.clicked.connect(lambda _c=False, eid=entry_id: self._on_toggle_fav(eid))
            row.addWidget(btn_fav)

            btn_open = QPushButton("Abrir")
            btn_open.clicked.connect(lambda _c=False, st=story: self._on_open_history_story(st))
            row.addWidget(btn_open)

            btn_del = QPushButton("Eliminar")
            btn_del.clicked.connect(lambda _c=False, eid=entry_id: self._on_delete_history(eid))
            row.addWidget(btn_del)

            layout.addWidget(card)

        layout.addStretch()

    def _on_toggle_fav(self, entry_id: str):
        self._history_entries = toggle_favorite_reading(entry_id)
        self._refresh_tab_styles()
        self._refresh_history_list()

    def _on_delete_history(self, entry_id: str):
        self._history_entries = delete_reading_from_history(entry_id)
        self._refresh_tab_styles()
        self._refresh_history_list()

    def _on_open_history_story(self, story: Dict[str, Any]):
        self._switch_view("compose")
        self._display_story(story)
