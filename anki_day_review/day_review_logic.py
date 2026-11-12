"""
day_review_logic.py
===================
Lógica central y de solo lectura para Anki Day Review.
Garantiza de forma estricta que NINGUNA operación modifique la colección,
las colas de repaso, el historial ni el planificador (FSRS o SM-2).
"""

import time
import math
import hashlib
from typing import List, Dict, Any, Optional, Tuple


def calculate_day_cutoff(now_ts: float, rollover_hour: int = 4) -> int:
    """
    Calcula el inicio del día de estudio actual en segundos Unix.
    En Anki, el día de estudio cambia a la hora configurada como 'rollover'
    (por defecto, 4:00 AM).
    
    Por ejemplo, a las 03:30 AM del 5 de noviembre con rollover=4,
    todavía pertenece al día de estudio que comenzó a las 04:00 AM del 4 de noviembre.
    A las 04:01 AM del 5 de noviembre, comienza el nuevo día de estudio.
    
    Parámetros:
        now_ts: Marca de tiempo Unix actual en segundos.
        rollover_hour: Hora local de cambio de día (0 a 23, por defecto 4).
    
    Retorna:
        timestamp Unix (en segundos) exacto de inicio del día de estudio actual.
    """
    local_time = time.localtime(now_ts)
    # Calculamos la medianoche del día local actual
    midnight_today = time.mktime((
        local_time.tm_year,
        local_time.tm_mon,
        local_time.tm_mday,
        0, 0, 0,
        local_time.tm_wday,
        local_time.tm_yday,
        local_time.tm_isdst
    ))
    
    rollover_seconds = rollover_hour * 3600
    cutoff_today = midnight_today + rollover_seconds
    
    if now_ts < cutoff_today:
        # Aún estamos antes del rollover: el día de estudio empezó ayer a la hora del rollover
        return int(cutoff_today - 86400)
    else:
        # Ya pasamos el rollover: el día de estudio empezó hoy a la hora del rollover
        return int(cutoff_today)


def get_studied_cards_today(
    db_cursor,
    start_day_ts_seconds: int,
    order: str = "chronological",
    deck_ids: Optional[List[int]] = None
) -> List[int]:
    """
    Recupera los identificadores únicos (cid) de las tarjetas estudiadas
    desde el inicio del día de estudio actual, opcionalmente filtradas por mazo.
    
    REGLA DE SEGURIDAD:
    - Esta consulta es 100% de SOLO LECTURA ('SELECT').
    - Si se especifica deck_ids, filtra las tarjetas pertenecientes a esos mazos.
    - Se utiliza DISTINCT para garantizar que cada tarjeta aparezca una sola vez.
    """
    start_day_ms = int(start_day_ts_seconds * 1000)
    
    if deck_ids:
        # Filtrado por mazo y submazos seleccionados
        placeholders = ",".join("?" for _ in deck_ids)
        query = f"""
            SELECT DISTINCT r.cid
            FROM revlog r
            JOIN cards c ON r.cid = c.id
            WHERE r.id >= ? AND c.did IN ({placeholders})
            ORDER BY r.id ASC
        """
        params = [start_day_ms] + [int(did) for did in deck_ids]
    else:
        # Todas las tarjetas estudiadas hoy en toda la colección
        query = """
            SELECT DISTINCT cid
            FROM revlog
            WHERE id >= ?
            ORDER BY id ASC
        """
        params = [start_day_ms]
    
    # En Anki (Rust backend DBProxy), col.db tiene el método .list(sql, *args)
    # que desempaqueta argumentos escalares. Para sqlite3 estándar de pruebas usamos execute(sql, tuple(params))
    if hasattr(db_cursor, "list"):
        card_ids = list(db_cursor.list(query, *params))
    elif hasattr(db_cursor, "execute"):
        db_cursor.execute(query, tuple(params))
        card_ids = [row[0] for row in db_cursor.fetchall()]
    else:
        card_ids = []
    
    if order == "reverse":
        card_ids.reverse()
    elif order == "random":
        import random
        card_ids = list(card_ids)
        random.shuffle(card_ids)
        
    return card_ids


class DayReviewSession:
    """
    Maneja el estado en memoria de una sesión de repaso adicional.
    Este estado es COMPLETAMENTE EFÍMERO y vive exclusivamente en la memoria
    de la aplicación durante la sesión.
    No toca la base de datos de Anki ni persiste calificaciones.
    """
    def __init__(self, card_ids: List[int]):
        # Lista deduplicada y congelada para la sesión
        seen = set()
        deduped = []
        for cid in card_ids:
            if cid not in seen:
                seen.add(cid)
                deduped.append(cid)
        self.card_ids = deduped
        self.current_index = 0
        self.is_answer_revealed = False
        self.total_cards = len(self.card_ids)

    def is_empty(self) -> bool:
        return self.total_cards == 0

    def get_current_card_id(self) -> Optional[int]:
        if 0 <= self.current_index < self.total_cards:
            return self.card_ids[self.current_index]
        return None

    def get_progress_text(self) -> str:
        if self.is_empty():
            return "0 de 0"
        return f"{self.current_index + 1} de {self.total_cards}"

    def reveal_answer(self) -> None:
        self.is_answer_revealed = True

    def next_card(self) -> bool:
        """Avanza a la tarjeta siguiente si existe. Retorna True si avanzó."""
        if self.current_index < self.total_cards - 1:
            self.current_index += 1
            self.is_answer_revealed = False
            return True
        return False

    def previous_card(self) -> bool:
        """Retrocede a la tarjeta anterior si existe. Retorna True si retrocedió."""
        if self.current_index > 0:
            self.current_index -= 1
            self.is_answer_revealed = False
            return True
        return False

    def has_next(self) -> bool:
        return self.current_index < self.total_cards - 1

    def has_previous(self) -> bool:
        return self.current_index > 0


def render_cloze_text(text: str, cloze_ordinal: int, reveal: bool) -> str:
    """
    Procesa campos de tipo cloze {{cN::oculto::pista}}.
    Si reveal es False, reemplaza {{c1::palabra}} por '[...]' o '[pista]'.
    Si reveal es True, muestra la palabra destacada en azul/negrita.
    """
    import re
    pattern = re.compile(r'\{\{c(\d+)::(.*?)(?:::([^}]*))?\}\}')

    def replacer(match):
        c_num = int(match.group(1))
        content = match.group(2)
        hint = match.group(3)
        
        if c_num == cloze_ordinal:
            if not reveal:
                hint_str = f"[{hint}]" if hint else "[...]"
                return f'<span class="cloze-hint" style="color: #2563eb; font-weight: bold; background: rgba(37, 99, 235, 0.1); padding: 1px 4px; border-radius: 3px;">{hint_str}</span>'
            else:
                return f'<span class="cloze-revealed" style="color: #2563eb; font-weight: bold; text-decoration: underline;">{content}</span>'
        else:
            # Otros clozes en la misma tarjeta permanecen visibles
            return content

    return pattern.sub(replacer, text)


def compute_collection_checksum(db_cursor) -> Dict[str, Any]:
    """
    Calcula una huella digital criptográfica de los datos de programación
    e historial de Anki para auditoría de integridad estricta (Prueba 11).
    Cualquier inserción en revlog o alteración de cards cambiará el hash.
    """
    # 1. Total y hash de revlog
    revlog_sql = "SELECT id, cid, usn, ease, ivl, lastIvl, factor, time, type FROM revlog ORDER BY id ASC"
    if hasattr(db_cursor, "all"):
        revlog_rows = db_cursor.all(revlog_sql)
    else:
        db_cursor.execute(revlog_sql)
        revlog_rows = db_cursor.fetchall()
        
    revlog_hasher = hashlib.sha256()
    for row in revlog_rows:
        revlog_hasher.update(str(row).encode('utf-8'))
    
    # 2. Total y hash de cards (campos de programación)
    cards_sql = "SELECT id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left FROM cards ORDER BY id ASC"
    if hasattr(db_cursor, "all"):
        cards_rows = db_cursor.all(cards_sql)
    else:
        db_cursor.execute(cards_sql)
        cards_rows = db_cursor.fetchall()
        
    cards_hasher = hashlib.sha256()
    for row in cards_rows:
        cards_hasher.update(str(row).encode('utf-8'))

    return {
        "revlog_count": len(revlog_rows),
        "revlog_hash": revlog_hasher.hexdigest(),
        "cards_count": len(cards_rows),
        "cards_hash": cards_hasher.hexdigest(),
    }
