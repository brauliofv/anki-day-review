import "dotenv/config";
import express from "express";
import type { Request, Response, NextFunction } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type StoryTheme =
  | "photography"
  | "science"
  | "medicine"
  | "travel"
  | "technology"
  | "mystery"
  | "daily_life"
  | "history_art"
  | "business"
  | "random"
  | "custom";

type StoryLength = "short" | "medium";
type StoryLevel = "A1-A2" | "B1-B2" | "C1";
type StoryStyle = "story" | "dialogue";

interface StorySegment {
  text: string;
  isTargetWord: boolean;
  matchedWord?: string;
}

interface GlossaryEntry {
  word: string;
  meaningEs: string;
  note?: string;
}

interface GeneratedStoryPayload {
  title: string;
  resolvedTheme: string;
  resolvedThemeLabel: string;
  languageCode: string;
  level: StoryLevel;
  style: StoryStyle;
  segments: StorySegment[];
  plainText: string;
  usedWords: string[];
  translation: string;
  glossary: GlossaryEntry[];
}

const VALID_THEMES = new Set<string>([
  "photography",
  "science",
  "medicine",
  "travel",
  "technology",
  "mystery",
  "daily_life",
  "history_art",
  "business",
  "random",
  "custom",
]);

const VALID_LEVELS = new Set<string>(["A1-A2", "B1-B2", "C1"]);

const THEME_INSTRUCTIONS: Record<StoryTheme, { labelEs: string; promptDesc: string }> = {
  photography: {
    labelEs: "Fotografía",
    promptDesc:
      "Photography & visual arts: light, lenses, darkroom or digital editing, composition, framing, street or documentary photography.",
  },
  science: {
    labelEs: "Ciencia",
    promptDesc:
      "Science & discovery: physics, astronomy, biology, laboratory observation, curiosity, nature, or scientific breakthroughs.",
  },
  medicine: {
    labelEs: "Medicina",
    promptDesc:
      "Medicine & human health: clinical stories, anatomy, patient care, medical research, recovery, or hospital teamwork.",
  },
  travel: {
    labelEs: "Viajes y cultura",
    promptDesc:
      "Travel & culture: journeys, local markets, trains, coastal towns, culinary traditions, museums, and cultural encounters.",
  },
  technology: {
    labelEs: "Tecnología e IA",
    promptDesc:
      "Technology & innovation: software craftsmanship, robotics, everyday digital tools, sustainable engineering, and human-centered AI.",
  },
  mystery: {
    labelEs: "Misterio y ficción",
    promptDesc:
      "Mystery & short fiction: an intriguing clue, a quiet coastal town, a missing notebook, suspenseful atmosphere, and a clever resolution.",
  },
  daily_life: {
    labelEs: "Vida cotidiana",
    promptDesc:
      "Everyday life: realistic moments at a café, neighborhood bakery, workplace, apartment, or weekend gathering with natural expressions.",
  },
  history_art: {
    labelEs: "Historia y arte",
    promptDesc:
      "History & arts: architectural landmarks, classical or modern cinema, painting restoration, archives, music history, or historical turning points.",
  },
  business: {
    labelEs: "Negocios y productividad",
    promptDesc:
      "Work, business & productivity: team collaboration, product launches, interviews, strategy meetings, and practical problem solving.",
  },
  random: {
    labelEs: "Propuesta aleatoria",
    promptDesc:
      "Choose a fresh, surprising, creative real-world theme (such as ocean exploration, mountain expeditions, botanical gardens, radio astronomy, or artisan watchmaking) and state the chosen Spanish topic name in resolvedThemeLabel (for example: 'Propuesta aleatoria: Relojería artesanal').",
  },
  custom: {
    labelEs: "Tema personalizado",
    promptDesc: "Write specifically around the user-requested custom topic.",
  },
};

const LEVEL_GUIDANCE: Record<StoryLevel, string> = {
  "A1-A2":
    "CEFR A1-A2 (Beginner/Elementary): Use short, clear sentences, high-frequency everyday vocabulary, and straightforward grammar while keeping the prose natural.",
  "B1-B2":
    "CEFR B1-B2 (Intermediate/Upper-Intermediate): Use natural, engaging prose with varied sentence structures, idiomatic connectors, and rich descriptive context.",
  C1: "CEFR C1 (Advanced): Use sophisticated phrasing, nuanced vocabulary, subtle tone, and expressive literary or editorial syntax.",
};

function getApiKey(): string {
  return (process.env.GEMINI_API_KEY || "").trim();
}

// Module-scope Gemini clients (initialized when GEMINI_API_KEY is available).
const initialApiKey = getApiKey();
let sharedAi: GoogleGenAI | null = initialApiKey
  ? new GoogleGenAI({
      apiKey: initialApiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    })
  : null;

let sharedTtsAi: GoogleGenAI | null = initialApiKey
  ? new GoogleGenAI({
      apiKey: initialApiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    })
  : null;

function getAiClients(): { ai: GoogleGenAI; ttsAi: GoogleGenAI } {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error("MISSING_GEMINI_API_KEY");
  }
  if (!sharedAi) {
    sharedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  if (!sharedTtsAi) {
    sharedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return { ai: sharedAi, ttsAi: sharedTtsAi };
}

function sanitizeWordList(rawWords: unknown): string[] {
  if (!Array.isArray(rawWords)) return [];
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const item of rawWords) {
    if (typeof item !== "string") continue;
    const normalized = item
      .replace(/[\u0000-\u001F\u007F]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);

    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(normalized);
    if (cleaned.length >= 40) break;
  }

  return cleaned;
}

function sanitizeCustomTopic(rawTopic: unknown): string {
  if (typeof rawTopic !== "string") return "";
  return rawTopic
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err || "Error desconocido");
  if (raw === "MISSING_GEMINI_API_KEY") {
    return {
      status: 503,
      message:
        "El servicio de IA aún no tiene configurada la clave GEMINI_API_KEY en el servidor (Settings > Secrets).",
    };
  }
  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "Se alcanzó temporalmente el límite de solicitudes de IA. Intenta nuevamente en unos segundos.",
    };
  }
  if (raw.includes("403") || raw.includes("PERMISSION_DENIED") || raw.includes("API_KEY_INVALID")) {
    return {
      status: 502,
      message: "La clave configurada para el servicio de IA no es válida o no tiene permisos.",
    };
  }
  return {
    status: 500,
    message: "No se pudo completar la solicitud de lectura contextual. Intenta nuevamente.",
  };
}

function normalizeStoryResponse(
  parsed: Partial<GeneratedStoryPayload>,
  requestedTheme: StoryTheme,
  requestedWords: string[],
  level: StoryLevel,
  style: StoryStyle,
  customTopic: string
): GeneratedStoryPayload {
  const fallbackThemeLabel =
    requestedTheme === "custom" && customTopic
      ? `Tema libre: ${customTopic}`
      : THEME_INSTRUCTIONS[requestedTheme].labelEs;
  const rawSegments = Array.isArray(parsed.segments) ? parsed.segments : [];

  const segments: StorySegment[] = rawSegments
    .filter((seg) => seg && typeof seg.text === "string" && seg.text.length > 0)
    .map((seg) => ({
      text: String(seg.text),
      isTargetWord: Boolean(seg.isTargetWord),
      matchedWord:
        typeof seg.matchedWord === "string" && seg.matchedWord.trim().length > 0
          ? seg.matchedWord.trim()
          : undefined,
    }));

  const plainText = segments.map((s) => s.text).join("").trim();
  const usedFromSegments = Array.from(
    new Set(
      segments
        .filter((s) => s.isTargetWord)
        .map((s) => (s.matchedWord || s.text).trim())
        .filter(Boolean)
    )
  );

  const usedWords =
    Array.isArray(parsed.usedWords) && parsed.usedWords.length > 0
      ? parsed.usedWords.filter((w): w is string => typeof w === "string" && w.trim().length > 0)
      : usedFromSegments.length > 0
      ? usedFromSegments
      : requestedWords;

  const glossary: GlossaryEntry[] = Array.isArray(parsed.glossary)
    ? parsed.glossary
        .filter((g) => g && typeof g.word === "string" && typeof g.meaningEs === "string")
        .map((g) => ({
          word: g.word.trim(),
          meaningEs: g.meaningEs.trim(),
          note: typeof g.note === "string" && g.note.trim() ? g.note.trim() : undefined,
        }))
    : [];

  return {
    title:
      typeof parsed.title === "string" && parsed.title.trim()
        ? parsed.title.trim()
        : "Lectura contextual",
    resolvedTheme:
      typeof parsed.resolvedTheme === "string" && parsed.resolvedTheme.trim()
        ? parsed.resolvedTheme.trim()
        : requestedTheme,
    resolvedThemeLabel:
      typeof parsed.resolvedThemeLabel === "string" && parsed.resolvedThemeLabel.trim()
        ? parsed.resolvedThemeLabel.trim()
        : fallbackThemeLabel,
    languageCode:
      typeof parsed.languageCode === "string" && parsed.languageCode.trim()
        ? parsed.languageCode.trim()
        : "en-US",
    level,
    style,
    segments,
    plainText,
    usedWords,
    translation:
      typeof parsed.translation === "string" && parsed.translation.trim()
        ? parsed.translation.trim()
        : "",
    glossary,
  };
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: "256kb" }));

  // Allow native Android APK and desktop Python add-on clients to consume the public story endpoints.
  app.use("/api/story", (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (_req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get("/api/health", (_req: Request, res: Response) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.json({ ok: true, hasGeminiKey: Boolean(getApiKey()), version: "2.0" });
  });

  app.post("/api/story/generate", async (req: Request, res: Response) => {
    const body = req.body as {
      words?: unknown;
      theme?: unknown;
      length?: unknown;
      level?: unknown;
      style?: unknown;
      customTopic?: unknown;
    } | undefined;

    const words = sanitizeWordList(body?.words);
    if (words.length === 0) {
      res.status(400).json({
        error: "Debes seleccionar al menos una palabra con texto válido para generar la lectura.",
      });
      return;
    }

    const rawTheme = typeof body?.theme === "string" ? body.theme.trim().toLowerCase() : "random";
    if (!VALID_THEMES.has(rawTheme)) {
      res.status(400).json({
        error: "Temática inválida. Elige una de las temáticas disponibles o un tema personalizado.",
      });
      return;
    }
    const customTopic = sanitizeCustomTopic(body?.customTopic);
    if (rawTheme === "custom" && !customTopic) {
      res.status(400).json({
        error: "Escribe el tema personalizado antes de generar la lectura.",
      });
      return;
    }

    const theme = rawTheme as StoryTheme;
    const length: StoryLength = body?.length === "medium" ? "medium" : "short";
    const rawLevel = typeof body?.level === "string" ? body.level.trim().toUpperCase() : "B1-B2";
    const level: StoryLevel = VALID_LEVELS.has(rawLevel) ? (rawLevel as StoryLevel) : "B1-B2";
    const style: StoryStyle = body?.style === "dialogue" ? "dialogue" : "story";

    const themeSpec = THEME_INSTRUCTIONS[theme];
    const effectiveThemePrompt =
      theme === "custom"
        ? `User custom topic: "${customTopic}". Build an authentic, vivid reading centered specifically on this topic and set resolvedThemeLabel to "Tema libre: ${customTopic}".`
        : themeSpec.promptDesc;

    try {
      const { ai } = getAiClients();

      const wordCountRange = length === "medium" ? "160 to 230 words" : "100 to 155 words";
      const styleInstruction =
        style === "dialogue"
          ? "FORMAT RULE: Write as a natural two-person dialogue (e.g., 'Elena: ...\\nMarco: ...') with realistic conversational turns separated by single line breaks (`\\n`)."
          : "FORMAT RULE: Write as cohesive narrative or editorial prose split into 2 cohesive paragraphs separated by `\\n\\n`.";

      const systemInstruction = [
        "You are an expert language teacher and editorial writer crafting vivid contextual reading passages for flashcard learners.",
        "CRITICAL LANGUAGE RULE: Detect the primary language of the provided target vocabulary words and write the entire reading passage (`title` and `segments`) exclusively in THAT language (for example, English if the words are English, Japanese if Japanese, French if French, Spanish if Spanish).",
        "Always write `translation`, `resolvedThemeLabel`, and `glossary[].meaningEs` in natural Spanish.",
        LEVEL_GUIDANCE[level],
        styleInstruction,
        "CRITICAL SEGMENTATION RULE: Return the reading passage inside `segments` as ordered chunks whose exact concatenation (`segments.map(s => s.text).join('')`) forms clean, natural text with proper spaces, punctuation, and paragraph/line breaks.",
        "Whenever one of the provided target vocabulary words (or an inflected/conjugated form of it) appears in the passage, place THAT exact word/phrase in its own segment with `isTargetWord: true` and `matchedWord` equal to the exact input word from the list. Keep surrounding spaces and punctuation in adjacent `isTargetWord: false` segments.",
        "Weave ALL provided target words naturally into the text whenever possible while preserving natural tone and flow.",
        `Target reading length: ${wordCountRange}.`,
      ].join(" ");

      const prompt = [
        `Theme category (${theme}): ${effectiveThemePrompt}`,
        `Target proficiency level: ${level}`,
        `Format style: ${style}`,
        `Target vocabulary words (${words.length}): ${words.map((w, i) => `${i + 1}. ${w}`).join(", ")}`,
        "Generate the structured contextual reading passage JSON.",
      ].join("\n\n");

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {
                type: Type.STRING,
                description: "Editorial title of the reading in the original language of the target words.",
              },
              resolvedTheme: {
                type: Type.STRING,
                description: "Slug of the resolved topic.",
              },
              resolvedThemeLabel: {
                type: Type.STRING,
                description: "Human-readable Spanish label of the theme.",
              },
              languageCode: {
                type: Type.STRING,
                description: "BCP-47 language tag of the generated reading text, e.g. 'en-US', 'ja-JP', 'fr-FR', 'es-ES'.",
              },
              segments: {
                type: Type.ARRAY,
                description: "Ordered prose segments whose direct concatenation is the complete reading text.",
                items: {
                  type: Type.OBJECT,
                  properties: {
                    text: {
                      type: Type.STRING,
                      description: "Exact text fragment including whitespace or punctuation when isTargetWord is false.",
                    },
                    isTargetWord: {
                      type: Type.BOOLEAN,
                      description: "True only when this segment is one of the target vocabulary words.",
                    },
                    matchedWord: {
                      type: Type.STRING,
                      description: "Exact word from the user's input list when isTargetWord is true; empty string otherwise.",
                    },
                  },
                  required: ["text", "isTargetWord"],
                },
              },
              usedWords: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "List of target words from the input list that appear in the passage.",
              },
              translation: {
                type: Type.STRING,
                description: "Complete, natural Spanish translation of the reading text preserving paragraphs.",
              },
              glossary: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    word: { type: Type.STRING },
                    meaningEs: { type: Type.STRING },
                    note: { type: Type.STRING },
                  },
                  required: ["word", "meaningEs"],
                },
              },
            },
            required: [
              "title",
              "resolvedTheme",
              "resolvedThemeLabel",
              "languageCode",
              "segments",
              "usedWords",
              "translation",
              "glossary",
            ],
          },
        },
      });

      const rawText = (response.text ?? "").trim();
      if (!rawText) {
        res.status(502).json({ error: "La respuesta del modelo estuvo vacía. Intenta nuevamente." });
        return;
      }

      const parsed = JSON.parse(rawText) as Partial<GeneratedStoryPayload>;
      const story = normalizeStoryResponse(parsed, theme, words, level, style, customTopic);
      if (story.segments.length === 0 || !story.plainText) {
        res.status(502).json({ error: "No se pudo estructurar el texto generado. Intenta nuevamente." });
        return;
      }

      res.json(story);
    } catch (err) {
      console.error("Error generating contextual story:", err);
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post("/api/story/tts", async (req: Request, res: Response) => {
    const body = req.body as { text?: unknown; languageCode?: unknown } | undefined;
    const rawText = typeof body?.text === "string" ? body.text.replace(/\s+/g, " ").trim() : "";

    if (!rawText) {
      res.status(400).json({ error: "Falta el texto para generar el audio." });
      return;
    }
    if (rawText.length > 4000) {
      res.status(400).json({ error: "El texto supera la longitud máxima permitida para audio." });
      return;
    }

    const langHint =
      typeof body?.languageCode === "string" && body.languageCode.trim()
        ? body.languageCode.trim()
        : "";

    try {
      const { ttsAi } = getAiClients();

      const response = await ttsAi.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: rawText,
                speechMetadata: {
                  style: langHint
                    ? `Warm, natural, clear narrator reading aloud in ${langHint} with helpful pacing for language learners`
                    : "Warm, natural, clear narrator reading aloud with helpful pacing for language learners",
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: "Kore" },
            },
          },
        },
      });

      const inlineData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      const base64Audio = inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: "No se recibió audio desde el servicio de voz." });
        return;
      }

      const wavBuffer = Buffer.from(base64Audio, "base64");
      res.setHeader("Content-Type", inlineData?.mimeType || "audio/wav");
      res.setHeader("Content-Length", String(wavBuffer.length));
      res.send(wavBuffer);
    } catch (err) {
      console.error("Error generating TTS audio:", err);
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(port, "0.0.0.0", () => {
    console.log(`Anki Day Review server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error("Fatal error starting server:", err);
  process.exit(1);
});
