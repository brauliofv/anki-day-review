/**
 * dayReviewEngine.ts
 * ==================
 * Motor de lógica de repaso adicional diario y simulación de base de datos de Anki.
 * 100% de solo lectura sobre el planificador y revlog.
 */

export interface AnkiCard {
  id: number;
  nid: number;
  deckName: string;
  front: string;
  back: string;
  isCloze?: boolean;
  clozeOrdinal?: number;
  imageUrl?: string;
  audioLabel?: string;
  // Campos de programación oficial de Anki
  due: number;
  ivl: number;
  factor: number;
  reps: number;
  lapses: number;
  queue: number; // 0=new, 1=learn, 2=review, -1=suspended
  type: number;  // 0=new, 1=learn, 2=review, 3=relearn
}

export interface RevlogRecord {
  id: number; // Marca de tiempo en ms
  cid: number;
  ease: number; // 1=Again, 2=Hard, 3=Good, 4=Easy
  ivl: number;
  lastIvl: number;
  factor: number;
  time: number;
  type: number; // 0=learn, 1=review, 2=relearn, 3=filtered
}

export interface CollectionIntegrityDigest {
  revlogCount: number;
  cardsCount: number;
  schedulingChecksum: string;
}

/**
 * Calcula la marca de tiempo de inicio del día de estudio actual en milisegundos.
 * Anki aplica el cambio de día a la hora de 'rollover' (por defecto 04:00 AM).
 */
export function calculateDayCutoffMs(nowMs: number, rolloverHour: number = 4): number {
  const d = new Date(nowMs);
  const midnightToday = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
  const rolloverMs = rolloverHour * 3600 * 1000;
  const cutoffToday = midnightToday + rolloverMs;

  if (nowMs < cutoffToday) {
    // Si aún no hemos alcanzado el rollover de hoy, el día comenzó ayer a la hora del rollover
    return cutoffToday - 86400 * 1000;
  } else {
    // Ya alcanzamos el rollover de hoy
    return cutoffToday;
  }
}

/**
 * Consulta de solo lectura que obtiene los identificadores de tarjetas estudiadas hoy.
 * Aplica deduplicación estricta (DISTINCT cid) y respeta el orden especificado.
 */
export function getStudiedCardsToday(
  revlog: RevlogRecord[],
  startDayMs: number,
  order: 'chronological' | 'reverse' | 'random' = 'chronological'
): number[] {
  // 1. Filtrar revisiones ocurridas hoy
  const todayReviews = revlog.filter((r) => r.id >= startDayMs);

  // 2. Extraer CIDs únicos preservando el orden de primera aparición
  const seen = new Set<number>();
  const uniqueCids: number[] = [];

  for (const r of todayReviews) {
    if (!seen.has(r.cid)) {
      seen.add(r.cid);
      uniqueCids.push(r.cid);
    }
  }

  // 3. Aplicar orden
  if (order === 'reverse') {
    return [...uniqueCids].reverse();
  } else if (order === 'random') {
    const shuffled = [...uniqueCids];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }

  return uniqueCids;
}

/**
 * Procesa tarjetas cloze {{c1::oculto::pista}} sin modificar el texto original.
 */
export function renderClozeText(text: string, clozeOrdinal: number = 1, reveal: boolean = false): string {
  const pattern = /\{\{c(\d+)::(.*?)(?:::([^}]*))?\}\}/g;
  return text.replace(pattern, (_, cStr, content, hint) => {
    const cNum = parseInt(cStr, 10);
    if (cNum === clozeOrdinal) {
      if (!reveal) {
        return `<span class="cloze-hint bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 font-bold px-1.5 py-0.5 rounded border border-blue-300 dark:border-blue-700">[${hint || '...'}]</span>`;
      } else {
        return `<span class="cloze-revealed bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 font-bold px-1.5 py-0.5 rounded border border-emerald-300 dark:border-emerald-700 underline decoration-2">${content}</span>`;
      }
    }
    return content;
  });
}

/**
 * Huella digital de integridad para asegurar que ningún campo de programación ha variado.
 */
export function computeIntegrityDigest(cards: AnkiCard[], revlog: RevlogRecord[]): CollectionIntegrityDigest {
  // Concatenamos todos los campos que Anki o el planificador modificarían
  const schedData = cards
    .map((c) => `${c.id}:${c.queue}:${c.due}:${c.ivl}:${c.factor}:${c.reps}:${c.lapses}:${c.type}`)
    .sort()
    .join('|');

  // Simple string hash pseudo-sha
  let hash = 0;
  for (let i = 0; i < schedData.length; i++) {
    hash = (hash << 5) - hash + schedData.charCodeAt(i);
    hash |= 0;
  }

  return {
    revlogCount: revlog.length,
    cardsCount: cards.length,
    schedulingChecksum: `0x${(hash >>> 0).toString(16).toUpperCase()}`,
  };
}

/**
 * Mazo de prueba predeterminado con casos ricos: Cloze, imágenes, términos médicos y kanji.
 */
export function getSampleDeck(): { cards: AnkiCard[]; revlog: RevlogRecord[] } {
  const now = Date.now();
  const dayStart = calculateDayCutoffMs(now, 4);

  const cards: AnkiCard[] = [
    {
      id: 101,
      nid: 1,
      deckName: "Farmacología y Medicina",
      front: "El mecanismo de acción del {{c1::omeprazol::fármaco}} consiste en la inhibición irreversible de la bomba {{c2::H+/K+-ATPasa}} en las células parietales gástricas.",
      back: "Efecto: Disminuye la secreción de ácido clorhídrico en el estómago. Indicado en úlcera péptica y reflujo gastroesofágico (ERGE).",
      isCloze: true,
      clozeOrdinal: 1,
      due: 120,
      ivl: 14,
      factor: 2500,
      reps: 6,
      lapses: 0,
      queue: 2,
      type: 2,
    },
    {
      id: 102,
      nid: 2,
      deckName: "Neurología & Anatomía",
      front: "¿Cuál es el principal neurotransmisor inhibidor del sistema nervioso central en el encéfalo?",
      back: "GABA (Ácido gamma-aminobutírico). En la médula espinal el principal inhibidor es la glicina.",
      due: 105,
      ivl: 21,
      factor: 2600,
      reps: 8,
      lapses: 0,
      queue: 2,
      type: 2,
    },
    {
      id: 103,
      nid: 3,
      deckName: "Kanji y Léxico Japonés",
      front: "Kanji: 記憶<br><span style='font-size:14px; color:#6b7280;'>¿Lectura on'yomi y significado?</span>",
      back: "Lectura: <strong>きおく (kioku)</strong><br>Significado: Memoria, recuerdo.<br>Ejemplo: 記憶に残る (permanecer en la memoria).",
      audioLabel: "kioku_pronunciation.mp3",
      due: 95,
      ivl: 7,
      factor: 2350,
      reps: 4,
      lapses: 1,
      queue: 2,
      type: 2,
    },
    {
      id: 104,
      nid: 4,
      deckName: "Derecho & Filosofía",
      front: "¿En qué consiste el principio de {{c1::legalidad::principio}} en el derecho penal?",
      back: "<em>Nullum crimen, nulla poena sine praevia lege</em>: nadie puede ser condenado ni sancionado por acciones u omisiones que en el momento de producirse no constituyan delito según la legislación vigente.",
      isCloze: true,
      clozeOrdinal: 1,
      due: 110,
      ivl: 30,
      factor: 2700,
      reps: 10,
      lapses: 0,
      queue: 2,
      type: 2,
    },
    {
      id: 105,
      nid: 5,
      deckName: "Biología Celular",
      front: "Estructura de la mitocondria y fosforilación oxidativa",
      back: "Los complejos de la cadena respiratoria se localizan en la membrana mitocondrial interna, generando el gradiente electroquímico de protones en el espacio intermembrana.",
      due: 130,
      ivl: 45,
      factor: 2800,
      reps: 12,
      lapses: 0,
      queue: 2,
      type: 2,
    },
  ];

  // Simulamos que hoy por la mañana se estudiaron las tarjetas 101, 102 y 103
  const revlog: RevlogRecord[] = [
    {
      id: dayStart + 2 * 3600 * 1000 + 15000, // 06:00 AM
      cid: 101,
      ease: 3, // Good
      ivl: 14,
      lastIvl: 7,
      factor: 2500,
      time: 6200,
      type: 1,
    },
    {
      id: dayStart + 2 * 3600 * 1000 + 45000,
      cid: 102,
      ease: 4, // Easy
      ivl: 21,
      lastIvl: 10,
      factor: 2600,
      time: 4100,
      type: 1,
    },
    {
      id: dayStart + 2 * 3600 * 1000 + 80000,
      cid: 103,
      ease: 1, // Again (fallada por la mañana)
      ivl: -60,
      lastIvl: 7,
      factor: 2350,
      time: 11000,
      type: 1,
    },
    {
      // Misma tarjeta 103 repetida 10 minutos después en paso de aprendizaje
      id: dayStart + 2 * 3600 * 1000 + 680000,
      cid: 103,
      ease: 3, // Good
      ivl: 1,
      lastIvl: -60,
      factor: 2350,
      time: 3500,
      type: 1,
    },
    // Tarjeta estudiada AYER (antes del día actual) para verificar filtro
    {
      id: dayStart - 4 * 3600 * 1000, // 4 horas antes del corte de hoy
      cid: 104,
      ease: 3,
      ivl: 30,
      lastIvl: 15,
      factor: 2700,
      time: 5000,
      type: 1,
    },
  ];

  return { cards, revlog };
}
