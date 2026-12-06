import type { AnkiCard, RevlogRecord } from './dayReviewEngine';

export type StoryTheme =
  | 'photography'
  | 'science'
  | 'medicine'
  | 'travel'
  | 'technology'
  | 'mystery'
  | 'daily_life'
  | 'history_art'
  | 'business'
  | 'random'
  | 'custom';

export type StoryLength = 'short' | 'medium';
export type StoryLevel = 'A1-A2' | 'B1-B2' | 'C1';
export type StoryStyle = 'story' | 'dialogue';
export type WordScript = 'latin' | 'japanese' | 'cjk' | 'cyrillic' | 'arabic' | 'korean' | 'other';

export interface StorySegment {
  text: string;
  isTargetWord: boolean;
  matchedWord?: string;
}

export interface GlossaryEntry {
  word: string;
  meaningEs: string;
  note?: string;
}

export interface GeneratedStory {
  title: string;
  resolvedTheme: string;
  resolvedThemeLabel: string;
  languageCode: string;
  level?: StoryLevel;
  style?: StoryStyle;
  segments: StorySegment[];
  plainText: string;
  usedWords: string[];
  translation: string;
  glossary: GlossaryEntry[];
}

export interface SavedReadingEntry {
  id: string;
  createdAt: number;
  isFavorite: boolean;
  story: GeneratedStory;
}

export type DiscardReason = 'image_only' | 'audio_only' | 'empty_text';

export interface WordCandidate {
  id: string;
  cardId: number;
  word: string;
  deckName: string;
  contextHint?: string;
  checked: boolean;
  isCustom?: boolean;
  failedToday?: boolean;
  minEaseToday?: number;
  script?: WordScript;
}

export interface DiscardedCardItem {
  cardId: number;
  deckName: string;
  reason: DiscardReason;
  preview: string;
}

export interface ExtractionSummary {
  candidates: WordCandidate[];
  discarded: DiscardedCardItem[];
}

const READING_HISTORY_KEY = 'anki_day_review_reading_history_v1';
const MAX_HISTORY_ITEMS = 20;

const MEDIA_FILENAME_ONLY_REGEX =
  /^[\w.-]+\.(?:jpg|jpeg|png|gif|webp|svg|bmp|mp3|ogg|wav|m4a|aac|flac|opus)$/i;

const GENERIC_PLACEHOLDER_WORDS = new Set([
  'pregunta',
  'respuesta',
  'sin pregunta',
  'sin respuesta',
  'question',
  'answer',
]);

export function detectWordScript(word: string): WordScript {
  if (/[\u3040-\u30FF]/.test(word)) return 'japanese';
  if (/[\uAC00-\uD7AF]/.test(word)) return 'korean';
  if (/[\u4E00-\u9FFF]/.test(word)) return 'cjk';
  if (/[\u0400-\u04FF]/.test(word)) return 'cyrillic';
  if (/[\u0600-\u06FF]/.test(word)) return 'arabic';
  if (/[A-Za-z\u00C0-\u024F]/.test(word)) return 'latin';
  return 'other';
}

/**
 * Limpia HTML, furigana (<rt>), etiquetas [sound:...], [anki:play:...] e imágenes <img>
 * para extraer únicamente el texto legible del término o tarjeta.
 */
export function extractCleanTextFromHtml(rawHtml: string): string {
  if (!rawHtml) return '';

  const cleaned = rawHtml
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<rt\b[^>]*>[\s\S]*?<\/rt>/gi, '')
    .replace(/<rp\b[^>]*>[\s\S]*?<\/rp>/gi, '')
    .replace(/<img\b[^>]*>/gi, ' ')
    .replace(/\[sound:[^\]]*\]/gi, ' ')
    .replace(/\[anki:play:[^\]]*\]/gi, ' ')
    .replace(/\{\{c\d+::(.*?)(?:::[^}]*)?\}\}/g, '$1')
    .replace(/<(?:br|hr|div|p|li)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

  const lines = cleaned
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0);

  for (const line of lines) {
    if (MEDIA_FILENAME_ONLY_REGEX.test(line)) continue;
    if (/\p{L}/u.test(line)) {
      return line.slice(0, 72).trim();
    }
  }

  return '';
}

export function extractVocabularyFromCards(
  cards: AnkiCard[],
  revlogToday: RevlogRecord[] = []
): ExtractionSummary {
  const candidates: WordCandidate[] = [];
  const discarded: DiscardedCardItem[] = [];
  const seenWords = new Set<string>();

  const minEaseByCid = new Map<number, number>();
  for (const r of revlogToday) {
    const prev = minEaseByCid.get(r.cid);
    if (prev === undefined || r.ease < prev) {
      minEaseByCid.set(r.cid, r.ease);
    }
  }

  for (const card of cards) {
    const rawFront = card.front || '';
    const rawBack = card.back || '';
    const hasImageMarkup =
      Boolean(card.imageUrl) ||
      /<img\b/i.test(rawFront) ||
      /<img\b/i.test(rawBack);
    const hasSoundMarkup =
      Boolean(card.audioLabel) ||
      /\[sound:/i.test(rawFront) ||
      /\[sound:/i.test(rawBack) ||
      /\[anki:play:/i.test(rawFront) ||
      /\[anki:play:/i.test(rawBack);

    const cleanFront = extractCleanTextFromHtml(rawFront);
    const frontNormalized = cleanFront.toLowerCase();
    const isPlaceholderFront = GENERIC_PLACEHOLDER_WORDS.has(frontNormalized);

    if (!cleanFront || isPlaceholderFront || !/\p{L}/u.test(cleanFront)) {
      const reason: DiscardReason = hasImageMarkup
        ? 'image_only'
        : hasSoundMarkup
        ? 'audio_only'
        : 'empty_text';

      const previewSource = rawFront || rawBack || '(vacío)';
      discarded.push({
        cardId: card.id,
        deckName: card.deckName,
        reason,
        preview: previewSource.replace(/\s+/g, ' ').trim().slice(0, 90),
      });
      continue;
    }

    if (seenWords.has(frontNormalized)) {
      continue;
    }
    seenWords.add(frontNormalized);

    const minEase = minEaseByCid.get(card.id);
    const failedToday = minEase !== undefined && minEase <= 2;
    const cleanDef = extractCleanTextFromHtml(card.definition || '');

    candidates.push({
      id: `card-${card.id}`,
      cardId: card.id,
      word: cleanFront,
      deckName: card.deckName,
      contextHint: cleanDef || undefined,
      checked: true,
      failedToday,
      minEaseToday: minEase,
      script: detectWordScript(cleanFront),
    });
  }

  return { candidates, discarded };
}

/**
 * Selecciona un lote recomendado (hasta maxCount) priorizando tarjetas falladas hoy (Again/Hard)
 * y agrupando por el sistema de escritura predominante para mantener coherencia de idioma.
 */
export function computeRecommendedBatchIds(
  candidates: WordCandidate[],
  maxCount: number = 12
): Set<string> {
  if (candidates.length === 0) return new Set();

  const scriptCounts = new Map<WordScript, number>();
  for (const c of candidates) {
    const sc = c.script || detectWordScript(c.word);
    // CJK puro suele acompañar japonés si hay kanas en otras tarjetas
    scriptCounts.set(sc, (scriptCounts.get(sc) || 0) + (c.failedToday ? 2 : 1));
  }

  let dominantScript: WordScript = 'latin';
  let bestWeight = -1;
  for (const [sc, weight] of scriptCounts.entries()) {
    if (weight > bestWeight) {
      bestWeight = weight;
      dominantScript = sc;
    }
  }

  const matchesDominant = (c: WordCandidate) => {
    const sc = c.script || detectWordScript(c.word);
    if (dominantScript === 'japanese') return sc === 'japanese' || sc === 'cjk';
    return sc === dominantScript;
  };

  const compatible = candidates.filter(matchesDominant);
  const pool = compatible.length >= 2 ? compatible : candidates;

  const prioritized = [...pool].sort((a, b) => {
    const aFail = a.failedToday ? 0 : 1;
    const bFail = b.failedToday ? 0 : 1;
    if (aFail !== bFail) return aFail - bFail;
    const aEase = a.minEaseToday ?? 3;
    const bEase = b.minEaseToday ?? 3;
    return aEase - bEase;
  });

  return new Set(prioritized.slice(0, maxCount).map((c) => c.id));
}

export function loadReadingHistory(): SavedReadingEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(READING_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedReadingEntry =>
        Boolean(
          item &&
            typeof item.id === 'string' &&
            typeof item.createdAt === 'number' &&
            item.story &&
            typeof item.story.title === 'string' &&
            Array.isArray(item.story.segments)
        )
    );
  } catch {
    return [];
  }
}

function persistReadingHistory(items: SavedReadingEntry[]): SavedReadingEntry[] {
  const sorted = [...items]
    .sort((a, b) => {
      if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
      return b.createdAt - a.createdAt;
    })
    .slice(0, MAX_HISTORY_ITEMS);

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(READING_HISTORY_KEY, JSON.stringify(sorted));
    } catch {
      // Ignorar si el almacenamiento local está lleno
    }
  }
  return sorted;
}

export function saveReadingToHistory(story: GeneratedStory): {
  entries: SavedReadingEntry[];
  savedEntry: SavedReadingEntry;
} {
  const existing = loadReadingHistory();
  const duplicate = existing.find(
    (entry) =>
      entry.story.title === story.title &&
      entry.story.plainText === story.plainText
  );
  if (duplicate) {
    return { entries: existing, savedEntry: duplicate };
  }

  const savedEntry: SavedReadingEntry = {
    id: `reading-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
    isFavorite: false,
    story,
  };
  const entries = persistReadingHistory([savedEntry, ...existing]);
  return { entries, savedEntry };
}

export function toggleFavoriteReading(id: string): SavedReadingEntry[] {
  const existing = loadReadingHistory();
  const updated = existing.map((item) =>
    item.id === id ? { ...item, isFavorite: !item.isFavorite } : item
  );
  return persistReadingHistory(updated);
}

export function deleteReadingFromHistory(id: string): SavedReadingEntry[] {
  const existing = loadReadingHistory();
  return persistReadingHistory(existing.filter((item) => item.id !== id));
}

const PROMPT_THEME_LABELS: Record<Exclude<StoryTheme, 'random' | 'custom'>, string> = {
  photography: 'Fotografía',
  science: 'Ciencia',
  medicine: 'Medicina',
  travel: 'Viajes y cultura',
  technology: 'Tecnología e IA',
  mystery: 'Misterio y ficción',
  daily_life: 'Vida cotidiana',
  history_art: 'Historia y arte',
  business: 'Negocios y productividad',
};

export interface PracticePromptOptions {
  words: string[];
  theme: StoryTheme;
  length?: StoryLength;
  level?: StoryLevel;
  style?: StoryStyle;
  customTopic?: string;
}

/**
 * Construye de forma determinista y 100% offline un prompt listo para copiar y pegar
 * en cualquier interfaz de IA externa sin requerir servidor ni clave API.
 */
export function buildPracticePrompt({
  words,
  theme,
  length = 'short',
  level = 'B1-B2',
  style = 'story',
  customTopic = '',
}: PracticePromptOptions): string {
  const cleanWords: string[] = [];
  const seen = new Set<string>();
  for (const raw of words) {
    const w = raw.replace(/\s+/g, ' ').trim();
    if (w && !seen.has(w.toLowerCase())) {
      seen.add(w.toLowerCase());
      cleanWords.push(w);
    }
    if (cleanWords.length >= 40) break;
  }

  let themeLabel = 'General';
  if (theme === 'custom') {
    const topic = customTopic.replace(/\s+/g, ' ').trim().slice(0, 80);
    themeLabel = topic ? `Tema libre: ${topic}` : 'Tema libre elegido por el lector';
  } else if (theme === 'random') {
    themeLabel = 'Propuesta creativa aleatoria (elige un escenario original y atractivo)';
  } else {
    themeLabel = PROMPT_THEME_LABELS[theme] || 'General';
  }

  const formatDesc =
    style === 'dialogue'
      ? 'Diálogo natural entre dos personajes con turnos realistas'
      : 'Historia o relato narrativo cohesionado en párrafos';

  const lengthDesc =
    length === 'medium'
      ? 'Media (aproximadamente 160 a 230 palabras)'
      : 'Breve (aproximadamente 100 a 150 palabras)';

  const levelDesc =
    level === 'A1-A2'
      ? 'A1-A2 (Básico / Elemental: oraciones claras y vocabulario cotidiano)'
      : level === 'C1'
      ? 'C1 (Avanzado: redacción rica, matices y expresiones naturales)'
      : 'B1-B2 (Intermedio: prosa fluida, conectores naturales y contexto descriptivo)';

  const wordsBlock = cleanWords.map((w, idx) => `${idx + 1}. ${w}`).join('\n');

  return [
    'Actúa como un profesor experto de idiomas y redactor editorial.',
    'Detecta automáticamente el idioma principal de mi lista de palabras y escribe la lectura exclusivamente en ESE idioma.',
    '',
    'CONFIGURACIÓN DE LA PRÁCTICA:',
    `- Formato: ${formatDesc}`,
    `- Extensión: ${lengthDesc}`,
    `- Nivel de dificultad: ${levelDesc}`,
    `- Tema de la lectura: ${themeLabel}`,
    '',
    `PALABRAS A INTEGRAR OBLIGATORIAMENTE (${cleanWords.length}):`,
    wordsBlock,
    '',
    'INSTRUCCIONES DE ENTREGA:',
    '1. Escribe un título atractivo en el idioma de las palabras.',
    '2. Redacta el texto completo en ese mismo idioma integrando TODAS las palabras de la lista de forma natural y resáltalas en **negrita** dentro del texto.',
    '3. Añade al final la traducción completa al español.',
    '4. Incluye un mini glosario en español con cada palabra usada, su significado en este contexto y una breve nota útil.',
    '5. Añade 3 preguntas rápidas (o 3 frases con huecos) para comprobar mi comprensión.',
  ].join('\n');
}
