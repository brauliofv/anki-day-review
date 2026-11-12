"""
__init__.py
===========
Punto de entrada del complemento Anki Day Review para Anki de escritorio.
Añade una acción en el menú Herramientas (Tools) y un atajo de teclado para
iniciar el repaso seguro de las tarjetas estudiadas hoy.
"""

import sys
import os
import time
from typing import Optional, List, Dict, Any

try:
    from aqt import mw
    from aqt.qt import QAction, QShortcut, QKeySequence
    from aqt.utils import showInfo, tooltip
    ANKI_ENVIRONMENT = True
except ImportError:
    ANKI_ENVIRONMENT = False

from .day_review_logic import (
    calculate_day_cutoff,
    get_studied_cards_today,
    compute_collection_checksum
)
from .ui_dialog import DayReviewDialog


def get_config():
    """Lee la configuración del usuario desde config.json."""
    if ANKI_ENVIRONMENT and hasattr(mw, "addonManager"):
        config = mw.addonManager.getConfig(__name__)
        if config:
            return config
    return {
        "rollover_hour": 4,
        "card_order": "chronological",
        "show_deck_name": True,
        "sound_enabled": True
    }


def get_ankis_day_cutoff() -> int:
    """
    Determina con exactitud el inicio del día de estudio actual.
    Prioriza la API nativa de Anki (col.sched.day_cutoff o col.sched.timing_today())
    para respetar al 100% la zona horaria y configuración de inicio del día del usuario.
    Si no está disponible, calcula en base a la hora de rollover configurada.
    """
    config = get_config()
    rollover = config.get("rollover_hour", 4)
    now = time.time()

    if ANKI_ENVIRONMENT and mw.col:
        # En Anki con planificador v3 / Rust backend:
        if hasattr(mw.col.sched, "timing_today"):
            try:
                timing = mw.col.sched.timing_today()
                # timing.next_day_at es el próximo corte de día en segundos
                # El día actual comenzó 86400 segundos (24h) antes
                return int(timing.next_day_at - 86400)
            except Exception:
                pass
        
        # En planificador v2 / clásico:
        if hasattr(mw.col.sched, "day_cutoff"):
            try:
                # day_cutoff es la marca Unix en segundos del próximo cambio de día
                cutoff = mw.col.sched.day_cutoff
                return int(cutoff - 86400)
            except Exception:
                pass

    # Cálculo algorítmico independiente y confiable
    return calculate_day_cutoff(now, rollover_hour=rollover)


def launch_day_review(deck_id: Optional[int] = None):
    """
    Ejecuta el flujo de repaso adicional del día:
    1. Verifica que haya una colección abierta.
    2. Identifica tarjetas estudiadas hoy mediante consulta de solo lectura a revlog.
    3. Si se accede desde un mazo específico, filtra por ese mazo y sus submazos.
    4. Abre la ventana de repaso seguro con el renderizado nativo de Anki.
    """
    if not ANKI_ENVIRONMENT or not mw.col:
        return

    # 1. Obtener inicio del día de estudio
    day_cutoff_ts = get_ankis_day_cutoff()
    config = get_config()
    order = config.get("card_order", "chronological")

    # Si se invoca desde la vista de un mazo, filtrar por ese mazo y submazos
    deck_ids = None
    if deck_id:
        try:
            deck_ids = mw.col.decks.deck_and_child_ids(deck_id)
        except Exception:
            deck_ids = [deck_id]

    card_ids = get_studied_cards_today(mw.col.db, day_cutoff_ts, order=order, deck_ids=deck_ids)

    # Si en este mazo concreto no hay tarjetas hoy pero sí en otros mazos, avisar amablemente
    if not card_ids and deck_ids:
        all_card_ids = get_studied_cards_today(mw.col.db, day_cutoff_ts, order=order)
        if all_card_ids:
            showInfo(
                f"No has estudiado tarjetas en este mazo hoy.\n\n"
                f"Sin embargo, has estudiado {len(all_card_ids)} tarjeta(s) en otros mazos hoy.\n\n"
                "Para repasar todas las tarjetas de hoy de cualquier mazo, usa el menú Herramientas -> Repasar tarjetas de hoy o el atajo Ctrl+Alt+R.",
                title="Anki Day Review"
            )
            return

    if not card_ids:
        showInfo(
            "Todavía no has estudiado tarjetas durante el día de hoy.\n\n"
            "Realiza tu sesión oficial de repaso en Anki primero y luego vuelve aquí "
            "para realizar todos los repasos adicionales que desees sin alterar tu programación.",
            title="Anki Day Review"
        )
        return

    # 4. Abrir la interfaz de repaso seguro
    dialog = DayReviewDialog(mw, mw.col, card_ids, config)
    dialog.exec()


def init_addon():
    """Registra la acción en el menú, el atajo global y el botón visible al acceder a un mazo."""
    if not ANKI_ENVIRONMENT:
        return

    # 1. Acción en el menú 'Herramientas'
    action = QAction("Repasar tarjetas de hoy (Anki Day Review)", mw)
    action.setShortcut(QKeySequence("Ctrl+Alt+R"))
    try:
        from PyQt6.QtCore import Qt
        action.setShortcutContext(Qt.ShortcutContext.ApplicationShortcut)
    except Exception:
        try:
            from PyQt5.QtCore import Qt
            action.setShortcutContext(Qt.ApplicationShortcut)
        except Exception:
            pass

    action.triggered.connect(lambda: launch_day_review())
    mw.form.menuTools.addAction(action)
    mw.addAction(action)  # Atajo global desde cualquier ventana de Anki

    # 2. Inyectar botón visible SOLAMENTE cuando se accede a un mazo (Overview)
    try:
        from aqt import gui_hooks

        button_html = """
        <div style="text-align: center; margin: 20px auto; clear: both;" id="anki-day-review-container">
            <button style="background-color: #2563eb; color: #ffffff; border: none; padding: 10px 24px; 
                           font-size: 14px; font-weight: bold; border-radius: 8px; cursor: pointer;
                           box-shadow: 0 2px 4px rgba(0,0,0,0.2); transition: background-color 0.2s;"
                    onmouseover="this.style.backgroundColor='#1d4ed8'"
                    onmouseout="this.style.backgroundColor='#2563eb'"
                    onclick="pycmd('anki_day_review_launch');">
                🔄 Repasar tarjetas de hoy (Anki Day Review)
            </button>
        </div>
        """

        # Hook primario oficial de Anki para la pantalla de entrada del mazo (Overview)
        if hasattr(gui_hooks, "overview_will_render_content"):
            def on_overview_will_render_content(overview, content):
                if hasattr(content, "body") and "anki_day_review_launch" not in content.body:
                    content.body += button_html
            gui_hooks.overview_will_render_content.append(on_overview_will_render_content)

        # Hook secundario para compatibilidad de webview
        if hasattr(gui_hooks, "webview_will_set_content"):
            def on_webview_will_set_content(web_content, context):
                ctx_name = getattr(context, "__class__", None).__name__ if context else ""
                if (ctx_name == "Overview" or "Overview" in str(context)) and "anki_day_review_launch" not in web_content.body:
                    web_content.body += button_html
            gui_hooks.webview_will_set_content.append(on_webview_will_set_content)

        def on_js_message(handled, message, context):
            if message == "anki_day_review_launch":
                selected_did = getattr(mw.col.decks, "selected", lambda: None)() if mw.col else None
                launch_day_review(deck_id=selected_did)
                return (True, None)
            return handled

        gui_hooks.webview_did_receive_js_message.append(on_js_message)
    except Exception:
        pass


# Inicializar el complemento al cargar
if ANKI_ENVIRONMENT:
    init_addon()

