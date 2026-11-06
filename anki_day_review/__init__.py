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


def launch_day_review():
    """
    Ejecuta el flujo de repaso adicional del día:
    1. Verifica que haya una colección abierta.
    2. Identifica tarjetas estudiadas hoy mediante consulta de solo lectura a revlog.
    3. Si no hay tarjetas, muestra mensaje amigable.
    4. Abre la ventana de repaso seguro.
    """
    if not ANKI_ENVIRONMENT or not mw.col:
        return

    # 1. Obtener inicio del día de estudio
    day_cutoff_ts = get_ankis_day_cutoff()
    config = get_config()
    order = config.get("card_order", "chronological")

    # 2. Consultar revlog (SOLO LECTURA)
    # revlog.id >= (day_cutoff_ts * 1000)
    card_ids = get_studied_cards_today(mw.col.db, day_cutoff_ts, order=order)

    if not card_ids:
        showInfo(
            "Todavía no has estudiado tarjetas durante el día de hoy.\n\n"
            "Realiza tu sesión oficial de repaso en Anki primero y luego vuelve aquí "
            "para realizar todos los repasos adicionales que desees sin alterar tu programación.",
            title="Anki Day Review"
        )
        return

    # 3. Auditoría de seguridad previa (opcional para depuración o verificación)
    # pre_audit = compute_collection_checksum(mw.col.db)

    # 4. Abrir la interfaz de repaso seguro
    dialog = DayReviewDialog(mw, mw.col, card_ids, config)
    dialog.exec()

    # 5. Notificación sutil al usuario
    tooltip("Sesión de repaso adicional finalizada. Tu programación de Anki permanece intacta.")


def init_addon():
    """Registra la acción en el menú y atajos cuando Anki arranca."""
    if not ANKI_ENVIRONMENT:
        return

    # Acción en el menú 'Herramientas'
    action = QAction("Repasar tarjetas de hoy (Anki Day Review)", mw)
    action.setShortcut(QKeySequence("Ctrl+Alt+R"))
    action.triggered.connect(launch_day_review)
    mw.form.menuTools.addAction(action)


# Inicializar el complemento al cargar
if ANKI_ENVIRONMENT:
    init_addon()
