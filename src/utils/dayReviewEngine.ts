/**
 * dayReviewEngine.ts
 * ==================
 * Motor de lógica de repaso adicional diario y simulación de base de datos de Anki.
 * 100% de solo lectura sobre el planificador y revlog.
 */

import JSZip from 'jszip';

export interface AnkiCard {
  id: number;
  nid: number;
  deckName: string;
  front: string;
  back: string;
  pronunciation?: string;
  definition?: string;
  example?: string;
  audioText?: string;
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
      deckName: "4000 Essential English Words",
      front: "abandon",
      pronunciation: "/əˈbændən/",
      audioText: "abandon",
      audioLabel: "abandon_us.mp3",
      definition: "To leave a place, thing, or person forever, or to give up control.",
      example: "The captain refused to <strong>abandon</strong> the sinking ship until all passengers were safe.",
      back: "<strong>abandon</strong> <span style='color:#10b981;'>/əˈbændən/</span> (verb)<br><br><strong>Definición:</strong> Abandonar, desamparar, renunciar.<br><br><strong>Ejemplo:</strong> <em>\"The captain refused to abandon the sinking ship until all passengers were safe.\"</em><br><br><span style='font-size:12px; color:#6b7280;'>Sinónimos: leave behind, forsake, desert</span>",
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
      deckName: "Z-INGLES-2023 🎓 🇺🇸",
      front: "resilient",
      pronunciation: "/rɪˈzɪl.jənt/",
      audioText: "resilient",
      audioLabel: "resilient_us.mp3",
      definition: "Able to recover quickly from difficult conditions or adversity.",
      example: "Children are often remarkably <strong>resilient</strong> in the face of change.",
      back: "<strong>resilient</strong> <span style='color:#10b981;'>/rɪˈzɪl.jənt/</span> (adjective)<br><br><strong>Traducción:</strong> Resiliente, resistente, capaz de recuperarse.<br><br><strong>Contexto:</strong> <em>\"Children are often remarkably resilient in the face of change.\"</em>",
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
      deckName: "MINADO Vocabulario",
      front: "<ruby>記憶<rt>きおく</rt></ruby><br><span style='font-size:13px; color:#60a5fa;'>Léxico japonés • N3</span>",
      pronunciation: "kioku / きおく",
      audioText: "きおく",
      audioLabel: "kioku_native.mp3",
      definition: "Recuerdo, memoria, retención.",
      example: "<ruby>彼女<rt>かのじょ</rt></ruby>の<ruby>記憶<rt>きおく</rt></ruby>は<ruby>素晴<rt>すば</rt>らしい (Su memoria es maravillosa).",
      back: "<strong>Lectura:</strong> きおく (kioku)<br><strong>Significado:</strong> Memoria, retención mental.<br><br><strong>Ejemplo de minado:</strong><br><ruby>彼女<rt>かのじょ</rt></ruby>の<ruby>記憶<rt>きおく</rt></ruby>は<ruby>素晴<rt>すば</rt>らしい。<br><em>(Su memoria es extraordinaria.)</em>",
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
      deckName: "ANATOMIA ⚕",
      front: "¿Qué estructura anatómica atraviesa el foramen espinoso del hueso esfenoides?",
      definition: "Agujero de la base del cráneo en el ala mayor del esfenoides.",
      example: "Su lesión en fracturas pterionales produce hematoma epidural.",
      back: "<strong>Respuesta:</strong> La arteria meníngea media y el ramo meníngeo del nervio mandibular (V3).<br><br><span style='color:#ef4444; font-weight:600;'>Importancia clínica:</span> En traumatismos craneales en la región pterion, su rotura causa hematoma epidural de rápida evolución.",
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
      deckName: "Diseño de modas 👗",
      front: "Diferencia de silueta: <strong>Évasé</strong> vs <strong>Peplum</strong>",
      definition: "Cortes de patronaje y caída estructural de prendas.",
      back: "• <strong>Évasé (A-Line):</strong> Se ensancha progresivamente hacia el bajo sin frunces bruscos.<br>• <strong>Peplum:</strong> Volante o sobrefalda corta que nace ceñida a la cintura destacando la cadera.",
      due: 130,
      ivl: 45,
      factor: 2800,
      reps: 12,
      lapses: 0,
      queue: 2,
      type: 2,
    },
    {
      id: 106,
      nid: 6,
      deckName: "4000 Essential English Words",
      front: "patient",
      pronunciation: "/ˈpeɪʃnt/",
      audioText: "patient",
      audioLabel: "04_0073.mp3",
      definition: "Able to wait without becoming annoyed or anxious.",
      example: "I had to be <b>patient</b> and wait until 5 o’clock to leave.",
      back: "<strong>patient</strong> <span style='color:#10b981;'>/ˈpeɪʃnt/</span> (adjective)<br><br><strong>Definición:</strong> Paciente, tolerante.<br><br><strong>Ejemplo:</strong> <em>\"I had to be patient and wait until 5 o’clock to leave.\"</em>",
      due: 112,
      ivl: 10,
      factor: 2500,
      reps: 5,
      lapses: 0,
      queue: 2,
      type: 2,
    },
    {
      id: 107,
      nid: 7,
      deckName: "Visual Recall • Solo Imagen",
      front: '<img src="04_0073.jpg" /> [sound:04_0073.mp3]',
      audioLabel: "04_0073.mp3",
      imageUrl: "04_0073.jpg",
      back: '<img src="04_0073_diagram.jpg" />',
      due: 98,
      ivl: 5,
      factor: 2450,
      reps: 3,
      lapses: 0,
      queue: 2,
      type: 2,
    },
  ];

  // Simulamos que hoy por la mañana se estudiaron tarjetas con texto y una de solo imagen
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
    {
      id: dayStart + 2 * 3600 * 1000 + 900000,
      cid: 106,
      ease: 3,
      ivl: 10,
      lastIvl: 5,
      factor: 2500,
      time: 4300,
      type: 1,
    },
    {
      id: dayStart + 2 * 3600 * 1000 + 960000,
      cid: 107,
      ease: 3,
      ivl: 5,
      lastIvl: 2,
      factor: 2450,
      time: 2900,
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

/**
 * Analizador robusto de archivos exportados por Anki en texto plano (.txt, .tsv).
 * Soporta:
 * 1. Delimitación estricta por tabulación (estándar de Anki)
 * 2. Campos multilínea encerrados en comillas ("...") según RFC 4180
 * 3. Etiquetas HTML con punto y coma (CSS inline, &nbsp;) sin fragmentar tarjetas
 * 4. Metadatos de cabecera de Anki (#separator:tab, #html:true, etc.)
 */
export function parseAnkiTsvRecords(rawText: string): string[][] {
  const records: string[][] = [];
  let currentRecord: string[] = [];
  let currentField = '';
  let inQuotes = false;
  let i = 0;

  // Normalizar saltos de línea
  const text = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Detectar si el archivo usa tabulaciones (\t)
  const hasTabs = text.includes('\t');

  let fieldStartedWithQuote = false;

  while (i < text.length) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (inQuotes) {
      if (char === '"' && nextChar === '"') {
        // Comillas dobles escapadas dentro de un campo entrecomillado
        currentField += '"';
        i += 2;
        continue;
      } else if (char === '"') {
        // Fin del bloque entrecomillado
        inQuotes = false;
        fieldStartedWithQuote = false;
        i++;
        continue;
      } else {
        currentField += char;
        i++;
        continue;
      }
    }

    // Solo se inicia entrecomillado si la comilla está al puro inicio del campo
    if (char === '"' && currentField.length === 0) {
      inQuotes = true;
      fieldStartedWithQuote = true;
      i++;
      continue;
    }

    // Delimitador de campo: tabulación obligatoria si existen tabs en el archivo
    if (char === '\t' || (!hasTabs && char === '|')) {
      currentRecord.push(currentField);
      currentField = '';
      fieldStartedWithQuote = false;
      i++;
      continue;
    }

    // Salto de línea fuera de comillas = fin de registro de tarjeta
    if (char === '\n') {
      currentRecord.push(currentField);
      currentField = '';
      
      // Filtrar cabeceras de comentarios de Anki (#separator:tab, etc.)
      const firstField = currentRecord[0]?.trim() || '';
      if (currentRecord.length > 0 && !firstField.startsWith('#') && currentRecord.some((f) => f.trim().length > 0)) {
        records.push(currentRecord);
      }
      currentRecord = [];
      i++;
      continue;
    }

    currentField += char;
    i++;
  }

  // Último registro si no termina en \n
  if (currentField.length > 0 || currentRecord.length > 0) {
    currentRecord.push(currentField);
    const firstField = currentRecord[0]?.trim() || '';
    if (currentRecord.length > 0 && !firstField.startsWith('#') && currentRecord.some((f) => f.trim().length > 0)) {
      records.push(currentRecord);
    }
  }

  return records;
}

/**
 * Importador de mazos ligeros (admite texto tabulado de Anki .txt, TSV o JSON)
 * para que el usuario pueda probar sus propios mazos en el simulador sin fragmentación.
 */
export function importLightweightDeck(rawInput: string, deckName: string = "Mazo Personalizado"): AnkiCard[] {
  const trimmed = rawInput.trim();
  if (!trimmed) return [];

  // 1. Intentar parsear como JSON si viene en ese formato
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((item, idx) => ({
          id: item.id || Date.now() + idx,
          nid: item.nid || idx + 1,
          deckName: item.deckName || deckName,
          front: item.front || item.pregunta || item.word || "Sin pregunta",
          back: item.back || item.respuesta || item.meaning || "Sin respuesta",
          pronunciation: item.pronunciation || item.ipa || "",
          definition: item.definition || "",
          example: item.example || "",
          audioText: item.audioText || item.front || "",
          due: 100,
          ivl: 1,
          factor: 2500,
          reps: 1,
          lapses: 0,
          queue: 2,
          type: 2,
        }));
      }
    } catch {
      // Continuar con parser de texto
    }
  }

  // 2. Parsear mediante el analizador robusto de TSV de Anki
  const records = parseAnkiTsvRecords(trimmed);
  const cards: AnkiCard[] = [];

  records.forEach((fields, idx) => {
    if (fields.length === 0) return;

    let front = fields[0]?.trim() || `Tarjeta ${idx + 1}`;
    let back = fields[1]?.trim() || "";
    let pronunciation = fields[2]?.trim() || "";
    let example = fields[3]?.trim() || "";

    // Si solo hay un campo y contiene un separador manual, extraer
    if (fields.length === 1 && !back) {
      if (front.includes(" - ")) {
        const parts = front.split(" - ");
        front = parts[0].trim();
        back = parts.slice(1).join(" - ").trim();
      } else {
        back = "Respuesta";
      }
    }

    // Extraer audio si existe [sound:...] sin romper el texto
    const soundMatch = front.match(/\[sound:(.*?)\]/) || back.match(/\[sound:(.*?)\]/);
    const audioLabel = soundMatch ? soundMatch[1] : undefined;

    // Limpiar etiquetas de sonido del HTML visible si se desea
    const cleanFront = front.replace(/\[sound:.*?\]/g, '').trim();
    const cleanBack = back.replace(/\[sound:.*?\]/g, '').trim();

    // Texto limpio para síntesis de voz (sin HTML)
    const audioText = cleanFront.replace(/<[^>]*>/g, '').trim();

    cards.push({
      id: Date.now() + idx,
      nid: idx + 1,
      deckName,
      front: cleanFront,
      back: cleanBack,
      pronunciation,
      example,
      audioLabel,
      audioText,
      due: 100,
      ivl: 1,
      factor: 2500,
      reps: 1,
      lapses: 0,
      queue: 2,
      type: 2,
    });
  });

  return cards;
}

export interface DeckParseResult {
  cards: AnkiCard[];
  deckName: string;
  count: number;
  format: string;
  isV3Package?: boolean;
  userNotice?: string;
}

/**
 * Procesa archivos .apkg (paquete Anki ZIP) o .txt/.tsv para cargarlos en el simulador.
 * Detecta paquetes modernos con compresión zstd (v3 de Anki 24/26) y orienta al usuario.
 */
export async function parseApkgOrTextDeck(
  file: File,
  fallbackDeckName: string = "Mazo Importado"
): Promise<DeckParseResult> {
  const fileName = file.name.toLowerCase();

  // 1. Archivo .apkg (ZIP de Anki con SQLite interno)
  if (fileName.endsWith('.apkg') || fileName.endsWith('.zip')) {
    try {
      const zip = await JSZip.loadAsync(file);
      const deckName = file.name.replace(/\.[^/.]+$/, "");

      // Verificar si contiene collection.anki21b (formato v3 zstd de Anki 24.x y 26.x)
      const isZstdV3 = Boolean(zip.file("collection.anki21b"));

      // Extraer base de datos collection.anki21 o collection.anki2
      const ankiDbFile = zip.file("collection.anki21") || zip.file("collection.anki2");
      if (ankiDbFile) {
        const buffer = await ankiDbFile.async("uint8array");
        const text = new TextDecoder("utf-8", { fatal: false }).decode(buffer);

        // Comprobar si el archivo sólo contiene el mensaje de compatibilidad de Anki
        const isCompatibilityStub =
          text.includes("This file requires a newer version of Anki") ||
          text.includes("requiere una versión más reciente") ||
          isZstdV3;

        if (isCompatibilityStub) {
          return {
            cards: [],
            deckName,
            count: 0,
            format: '.apkg (Formato moderno Anki 26 v3)',
            isV3Package: true,
            userNotice:
              'Este archivo .apkg fue exportado con la compresión binaria v3 (zstandard) de Anki 26.x. ' +
              'Para visualizar tus tarjetas con 100% de fidelidad en este simulador web, ve a Anki de escritorio: ' +
              'Archivo → Exportar → Formato: "Notas en texto plano (.txt)", y sube ese archivo .txt aquí.'
          };
        }

        // Si es un paquete tradicional con delimitador 0x1f
        const rawChunks = text.split("\x1f");
        const cards: AnkiCard[] = [];

        for (let i = 0; i < rawChunks.length - 1; i += 2) {
          let front = rawChunks[i]?.trim();
          let back = rawChunks[i + 1]?.trim();

          // Limpiar cabeceras binarias
          front = front.replace(/^[\x00-\x1f\x7f-\x9f]+/, '').slice(-500);
          back = back.replace(/[\x00-\x1f\x7f-\x9f]+$/, '').slice(0, 800);

          if (
            front.length > 1 &&
            back.length > 1 &&
            !front.includes("sqlite_stat") &&
            !front.includes("CREATE TABLE") &&
            !front.includes("requires a newer version")
          ) {
            const soundMatch = front.match(/\[sound:(.*?)\]/) || back.match(/\[sound:(.*?)\]/);
            cards.push({
              id: Date.now() + cards.length,
              nid: cards.length + 1,
              deckName,
              front: front.replace(/\[sound:.*?\]/g, ''),
              back: back.replace(/\[sound:.*?\]/g, ''),
              audioLabel: soundMatch ? soundMatch[1] : undefined,
              audioText: front.replace(/<[^>]*>/g, '').trim(),
              due: 100,
              ivl: 1,
              factor: 2500,
              reps: 1,
              lapses: 0,
              queue: 2,
              type: 2,
            });
            if (cards.length >= 100) break;
          }
        }

        if (cards.length > 0) {
          return { cards, deckName, count: cards.length, format: '.apkg (Paquete Clásico Anki)' };
        }
      }

      if (isZstdV3) {
        return {
          cards: [],
          deckName,
          count: 0,
          format: '.apkg (Anki v3 zstd)',
          isV3Package: true,
          userNotice:
            'Tu .apkg utiliza compresión zstd moderna de Anki 26.x. ' +
            'Por favor exporta en Anki como "Notas en texto plano (.txt)" para probarlo de inmediato en el simulador.'
        };
      }
    } catch (e) {
      console.warn("Fallo lectura .apkg como zip, intentando como texto plano", e);
    }
  }

  // 2. Archivo de texto plano (.txt, .tsv, .csv)
  const text = await file.text();
  const deckName = file.name.replace(/\.[^/.]+$/, "") || fallbackDeckName;
  const cards = importLightweightDeck(text, deckName);
  return {
    cards,
    deckName,
    count: cards.length,
    format: fileName.endsWith('.apkg') ? '.apkg' : '.txt / .tsv (Notas de Anki)'
  };
}
