import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  BookOpenText,
  Briefcase,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coffee,
  Copy,
  Cpu,
  Dices,
  Eye,
  FlaskConical,
  HelpCircle,
  History,
  ImageOff,
  Landmark,
  Loader2,
  PenLine,
  Plane,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Stethoscope,
  Trash2,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { AnkiCard, RevlogRecord } from '../utils/dayReviewEngine';
import {
  buildPracticePrompt,
  computeRecommendedBatchIds,
  deleteReadingFromHistory,
  extractVocabularyFromCards,
  loadReadingHistory,
  saveReadingToHistory,
  toggleFavoriteReading,
  type DiscardedCardItem,
  type GeneratedStory,
  type SavedReadingEntry,
  type StoryLength,
  type StoryLevel,
  type StoryStyle,
  type StoryTheme,
  type WordCandidate,
} from '../utils/vocabularyFilter';

interface ContextualReadingStudioProps {
  studiedCards: AnkiCard[];
  revlogToday?: RevlogRecord[];
  onGoToSimulator: () => void;
}

const THEME_OPTIONS: {
  id: StoryTheme;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'photography', label: 'Fotografía', subtitle: 'Luz y encuadre', icon: Camera },
  { id: 'science', label: 'Ciencia', subtitle: 'Física y hallazgos', icon: FlaskConical },
  { id: 'medicine', label: 'Medicina', subtitle: 'Salud y clínica', icon: Stethoscope },
  { id: 'travel', label: 'Viajes y cultura', subtitle: 'Rutas y lugares', icon: Plane },
  { id: 'technology', label: 'Tecnología e IA', subtitle: 'Futuro digital', icon: Cpu },
  { id: 'mystery', label: 'Misterio', subtitle: 'Ficción breve', icon: Search },
  { id: 'daily_life', label: 'Vida cotidiana', subtitle: 'Escenas reales', icon: Coffee },
  { id: 'history_art', label: 'Historia y arte', subtitle: 'Obras y épocas', icon: Landmark },
  { id: 'business', label: 'Negocios', subtitle: 'Trabajo y metas', icon: Briefcase },
  { id: 'random', label: 'Aleatoria', subtitle: 'Sorpresa creativa', icon: Dices },
  { id: 'custom', label: 'Tema libre', subtitle: 'Elige tu propio tema', icon: PenLine },
];

const LEVEL_OPTIONS: { id: StoryLevel; label: string }[] = [
  { id: 'A1-A2', label: 'Básico A1-A2' },
  { id: 'B1-B2', label: 'Intermedio B1-B2' },
  { id: 'C1', label: 'Avanzado C1' },
];

const STYLE_OPTIONS: { id: StoryStyle; label: string }[] = [
  { id: 'story', label: 'Historia' },
  { id: 'dialogue', label: 'Diálogo' },
];

function formatDiscardReason(reason: DiscardedCardItem['reason']): string {
  if (reason === 'image_only') return 'Solo imagen';
  if (reason === 'audio_only') return 'Solo audio';
  return 'Sin texto válido';
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const whole = Math.floor(sec);
  const mins = Math.floor(whole / 60);
  const rem = whole % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function formatHistoryDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat('es', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export const ContextualReadingStudio: React.FC<ContextualReadingStudioProps> = ({
  studiedCards,
  revlogToday = [],
  onGoToSimulator,
}) => {
  const extraction = useMemo(
    () => extractVocabularyFromCards(studiedCards, revlogToday),
    [studiedCards, revlogToday]
  );

  const [candidates, setCandidates] = useState<WordCandidate[]>(extraction.candidates);
  const [customWordInput, setCustomWordInput] = useState('');
  const [showDiscarded, setShowDiscarded] = useState(false);

  const [selectedTheme, setSelectedTheme] = useState<StoryTheme>('photography');
  const [customTopic, setCustomTopic] = useState('');
  const [storyLength, setStoryLength] = useState<StoryLength>('short');
  const [storyLevel, setStoryLevel] = useState<StoryLevel>('B1-B2');
  const [storyStyle, setStoryStyle] = useState<StoryStyle>('story');

  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [story, setStory] = useState<GeneratedStory | null>(null);
  const [showTranslation, setShowTranslation] = useState(false);
  const [generatedPrompt, setGeneratedPrompt] = useState<string | null>(null);
  const [promptCopied, setPromptCopied] = useState(false);

  // Stage mode: current reading vs saved offline history
  const [stageTab, setStageTab] = useState<'reader' | 'history'>('reader');
  const [historyEntries, setHistoryEntries] = useState<SavedReadingEntry[]>(() =>
    loadReadingHistory()
  );

  // Interactive highlighted word inspection
  const [inspectedWord, setInspectedWord] = useState<{
    surface: string;
    baseWord: string;
    meaningEs: string;
    note?: string;
  } | null>(null);

  // Cloze (fill-in-the-blanks) mode state
  const [isClozeMode, setIsClozeMode] = useState(false);
  const [activeBlankIdx, setActiveBlankIdx] = useState<number | null>(null);
  const [revealedBlanks, setRevealedBlanks] = useState<Record<number, boolean>>({});
  const [clozeFeedback, setClozeFeedback] = useState<{
    status: 'correct' | 'retry';
    message: string;
  } | null>(null);

  // Connection & offline status check
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [serverHealth, setServerHealth] = useState<'unknown' | 'checking' | 'online' | 'offline'>(
    'unknown'
  );

  // Audio playback state (AI WAV + Device TTS)
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cachedAudioUrlRef = useRef<{ textKey: string; url: string } | null>(null);
  const [audioStatus, setAudioStatus] = useState<
    'idle' | 'loading' | 'playing_ai' | 'playing_tts' | 'error'
  >('idle');
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioProgress, setAudioProgress] = useState({ current: 0, duration: 0 });

  useEffect(() => {
    const handleOnline = () => setIsBrowserOnline(true);
    const handleOffline = () => {
      setIsBrowserOnline(false);
      setServerHealth('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    setCandidates((prev) => {
      const prevCheckedByWord = new Map<string, boolean>();
      const customOnes: WordCandidate[] = [];
      for (const item of prev) {
        prevCheckedByWord.set(item.word.toLowerCase(), item.checked);
        if (item.isCustom) {
          customOnes.push(item);
        }
      }

      const merged = extraction.candidates.map((item) => {
        const existingState = prevCheckedByWord.get(item.word.toLowerCase());
        return existingState === undefined ? item : { ...item, checked: existingState };
      });

      for (const custom of customOnes) {
        if (!merged.some((m) => m.word.toLowerCase() === custom.word.toLowerCase())) {
          merged.push(custom);
        }
      }
      return merged;
    });
  }, [extraction.candidates]);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setAudioStatus('idle');
  };

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (cachedAudioUrlRef.current) {
        URL.revokeObjectURL(cachedAudioUrlRef.current.url);
      }
    };
  }, []);

  const selectedWords = useMemo(
    () => candidates.filter((c) => c.checked).map((c) => c.word),
    [candidates]
  );

  const failedCandidatesCount = useMemo(
    () => candidates.filter((c) => c.failedToday).length,
    [candidates]
  );

  const recommendedIds = useMemo(() => computeRecommendedBatchIds(candidates, 12), [candidates]);

  const toggleCandidate = (id: string) => {
    setCandidates((prev) =>
      prev.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item))
    );
  };

  const applySelectionMode = (mode: 'recommended' | 'failed' | 'all' | 'none') => {
    setCandidates((prev) =>
      prev.map((item) => {
        if (mode === 'all') return { ...item, checked: true };
        if (mode === 'none') return { ...item, checked: false };
        if (mode === 'failed') return { ...item, checked: Boolean(item.failedToday) };
        return { ...item, checked: recommendedIds.has(item.id) };
      })
    );
  };

  const handleAddCustomWord = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customWordInput.replace(/\s+/g, ' ').trim();
    if (!trimmed || !/\p{L}/u.test(trimmed)) return;
    if (candidates.some((c) => c.word.toLowerCase() === trimmed.toLowerCase())) {
      setCandidates((prev) =>
        prev.map((c) =>
          c.word.toLowerCase() === trimmed.toLowerCase() ? { ...c, checked: true } : c
        )
      );
      setCustomWordInput('');
      return;
    }
    setCandidates((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        cardId: -1,
        word: trimmed.slice(0, 72),
        deckName: 'Añadida manualmente',
        checked: true,
        isCustom: true,
      },
    ]);
    setCustomWordInput('');
  };

  const handleCheckConnection = async () => {
    if (!navigator.onLine) {
      setServerHealth('offline');
      return;
    }
    setServerHealth('checking');
    try {
      const resp = await fetch('/api/health', { cache: 'no-store' });
      const json = await resp.json();
      setServerHealth(resp.ok && json?.ok ? 'online' : 'offline');
    } catch {
      setServerHealth('offline');
    }
  };

  const resetReadingInteractiveState = () => {
    setInspectedWord(null);
    setIsClozeMode(false);
    setActiveBlankIdx(null);
    setRevealedBlanks({});
    setClozeFeedback(null);
    setShowTranslation(false);
  };

  const handleGenerateStory = async () => {
    if (selectedWords.length === 0 || isGenerating) return;
    if (selectedTheme === 'custom' && !customTopic.trim()) {
      setGenerateError('Escribe un tema personalizado antes de generar la lectura.');
      return;
    }

    stopAudio();
    setAudioError(null);
    setGenerateError(null);
    setIsGenerating(true);
    setStageTab('reader');
    resetReadingInteractiveState();

    try {
      const response = await fetch('/api/story/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          words: selectedWords,
          theme: selectedTheme,
          customTopic: selectedTheme === 'custom' ? customTopic.trim() : undefined,
          length: storyLength,
          level: storyLevel,
          style: storyStyle,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'No se pudo generar el texto contextual.');
      }

      if (cachedAudioUrlRef.current) {
        URL.revokeObjectURL(cachedAudioUrlRef.current.url);
        cachedAudioUrlRef.current = null;
      }
      setAudioProgress({ current: 0, duration: 0 });

      const generated = data as GeneratedStory;
      setStory(generated);
      setServerHealth('online');

      // Guardar automáticamente en historial local offline
      const { entries } = saveReadingToHistory(generated);
      setHistoryEntries(entries);
    } catch (err) {
      setGenerateError(
        err instanceof Error ? err.message : 'Ocurrió un problema al conectar con el servidor.'
      );
      if (!navigator.onLine) {
        setServerHealth('offline');
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const copyPromptToClipboard = async (text: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setPromptCopied(true);
        setTimeout(() => setPromptCopied(false), 2500);
      }
    } catch {
      // El usuario puede copiar directamente desde el bloque visible si el navegador restringe portapapeles
    }
  };

  const handleGeneratePrompt = async () => {
    if (selectedWords.length === 0) return;
    if (selectedTheme === 'custom' && !customTopic.trim()) {
      setGenerateError('Escribe un tema personalizado antes de generar el prompt.');
      return;
    }

    setGenerateError(null);
    setStageTab('reader');
    const promptText = buildPracticePrompt({
      words: selectedWords,
      theme: selectedTheme,
      length: storyLength,
      level: storyLevel,
      style: storyStyle,
      customTopic,
    });
    setGeneratedPrompt(promptText);
    await copyPromptToClipboard(promptText);
  };

  const handlePlayAiAudio = async () => {
    if (!story?.plainText) return;

    if (audioStatus === 'playing_ai') {
      stopAudio();
      return;
    }
    stopAudio();
    setAudioError(null);

    const playUrl = (url: string) => {
      if (!audioRef.current) {
        audioRef.current = new Audio();
      }
      const audio = audioRef.current;
      audio.src = url;
      audio.onloadedmetadata = () => {
        setAudioProgress({ current: 0, duration: audio.duration || 0 });
      };
      audio.ontimeupdate = () => {
        setAudioProgress({ current: audio.currentTime || 0, duration: audio.duration || 0 });
      };
      audio.onended = () => {
        setAudioStatus('idle');
        setAudioProgress((prev) => ({ ...prev, current: 0 }));
      };
      audio.onerror = () => {
        setAudioStatus('error');
        setAudioError('No se pudo reproducir el audio. Usa "TTS dispositivo" como respaldo offline.');
      };
      audio
        .play()
        .then(() => {
          setAudioStatus('playing_ai');
        })
        .catch(() => {
          setAudioStatus('error');
          setAudioError('El navegador bloqueó la reproducción automática.');
        });
    };

    if (cachedAudioUrlRef.current?.textKey === story.plainText) {
      playUrl(cachedAudioUrlRef.current.url);
      return;
    }

    setAudioStatus('loading');
    try {
      const response = await fetch('/api/story/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: story.plainText,
          languageCode: story.languageCode,
        }),
      });

      if (!response.ok) {
        const errPayload = await response.json().catch(() => null);
        throw new Error(errPayload?.error || 'No se pudo sintetizar la voz natural.');
      }

      const blob = await response.blob();
      if (cachedAudioUrlRef.current) {
        URL.revokeObjectURL(cachedAudioUrlRef.current.url);
      }
      const objectUrl = URL.createObjectURL(blob);
      cachedAudioUrlRef.current = { textKey: story.plainText, url: objectUrl };
      playUrl(objectUrl);
    } catch (err) {
      setAudioStatus('error');
      setAudioError(
        err instanceof Error
          ? `${err.message} Puedes escuchar la lectura con TTS dispositivo sin conexión.`
          : 'Error al generar voz IA. Usa TTS dispositivo como respaldo.'
      );
    }
  };

  const speakWithDeviceTts = (text: string, langCode?: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setAudioError('Tu navegador no soporta TTS local.');
      return;
    }
    stopAudio();
    setAudioError(null);
    const utterance = new SpeechSynthesisUtterance(text);
    if (langCode) {
      utterance.lang = langCode;
    }
    utterance.rate = 0.95;
    utterance.onstart = () => setAudioStatus('playing_tts');
    utterance.onend = () => setAudioStatus('idle');
    utterance.onerror = () => setAudioStatus('idle');
    setAudioStatus('playing_tts');
    window.speechSynthesis.speak(utterance);
  };

  const glossaryLookup = useMemo(() => {
    const map = new Map<string, { meaningEs: string; note?: string }>();
    if (story?.glossary) {
      for (const entry of story.glossary) {
        map.set(entry.word.toLowerCase(), {
          meaningEs: entry.meaningEs,
          note: entry.note,
        });
      }
    }
    return map;
  }, [story]);

  const clozeTargets = useMemo(() => {
    if (!story) return [];
    const list: { segIndex: number; blankNumber: number; surface: string; matchedWord: string }[] = [];
    let counter = 0;
    story.segments.forEach((seg, idx) => {
      if (seg.isTargetWord) {
        counter += 1;
        list.push({
          segIndex: idx,
          blankNumber: counter,
          surface: seg.text,
          matchedWord: seg.matchedWord || seg.text,
        });
      }
    });
    return list;
  }, [story]);

  const clozeBankWords = useMemo(() => {
    if (!story) return [];
    const unique = Array.from(new Set(clozeTargets.map((t) => t.surface)));
    // Orden determinista mezclado por longitud/caracteres para no seguir el orden exacto del texto
    return [...unique].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  }, [story, clozeTargets]);

  const handleToggleClozeMode = () => {
    setIsClozeMode((prev) => {
      const next = !prev;
      if (next && clozeTargets.length > 0) {
        setActiveBlankIdx(clozeTargets[0].segIndex);
        setRevealedBlanks({});
        setClozeFeedback(null);
      } else {
        setActiveBlankIdx(null);
      }
      return next;
    });
  };

  const handleWordBankPick = (pickedSurface: string) => {
    const targetSegIdx =
      activeBlankIdx ?? clozeTargets.find((t) => !revealedBlanks[t.segIndex])?.segIndex ?? null;
    if (targetSegIdx === null || !story) return;

    const targetSeg = story.segments[targetSegIdx];
    if (!targetSeg) return;

    if (pickedSurface.toLowerCase() === targetSeg.text.toLowerCase()) {
      const updated = { ...revealedBlanks, [targetSegIdx]: true };
      setRevealedBlanks(updated);
      setClozeFeedback({
        status: 'correct',
        message: `Correcto: "${targetSeg.text}" encaja en ese hueco.`,
      });
      const nextUnrevealed = clozeTargets.find((t) => !updated[t.segIndex]);
      setActiveBlankIdx(nextUnrevealed ? nextUnrevealed.segIndex : null);
    } else {
      setClozeFeedback({
        status: 'retry',
        message: `"${pickedSurface}" no corresponde al hueco activo. Prueba otra opción o revela el hueco.`,
      });
    }
  };

  const handleOpenSavedStory = (entry: SavedReadingEntry) => {
    stopAudio();
    if (cachedAudioUrlRef.current) {
      URL.revokeObjectURL(cachedAudioUrlRef.current.url);
      cachedAudioUrlRef.current = null;
    }
    setAudioProgress({ current: 0, duration: 0 });
    setAudioError(null);
    setGenerateError(null);
    resetReadingInteractiveState();
    setStory(entry.story);
    setStageTab('reader');
  };

  const handleSaveOrToggleCurrentFavorite = () => {
    if (!story) return;
    const match = historyEntries.find(
      (h) => h.story.title === story.title && h.story.plainText === story.plainText
    );
    if (match) {
      setHistoryEntries(toggleFavoriteReading(match.id));
    } else {
      const { entries, savedEntry } = saveReadingToHistory(story);
      setHistoryEntries(toggleFavoriteReading(savedEntry.id) || entries);
    }
  };

  const currentIsFavorite = useMemo(() => {
    if (!story) return false;
    return historyEntries.some(
      (h) => h.story.title === story.title && h.story.plainText === story.plainText && h.isFavorite
    );
  }, [story, historyEntries]);

  return (
    <div className="space-y-6 animate-panel-enter">
      {/* Encabezado editorial de la sección + estado de conexión */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#949ba8]">
            <span>Lectura contextual</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{studiedCards.length} tarjetas hoy</span>
            <span aria-hidden="true">·</span>
            <span
              className={`inline-flex items-center gap-1 font-medium ${
                !isBrowserOnline || serverHealth === 'offline'
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {!isBrowserOnline || serverHealth === 'offline' ? (
                <>
                  <WifiOff className="h-3.5 w-3.5" />
                  Sin conexión · Historial y TTS local activos
                </>
              ) : serverHealth === 'online' ? (
                <>
                  <Wifi className="h-3.5 w-3.5" />
                  Servidor conectado · Voz IA disponible
                </>
              ) : (
                <>
                  <Wifi className="h-3.5 w-3.5" />
                  Listo para generar · Historial offline guardado
                </>
              )}
            </span>
          </div>

          <h2
            className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-[#f2f4f7]"
            style={{ textWrap: 'balance' }}
          >
            Lectura con tus palabras de hoy
          </h2>
          <p className="text-sm text-slate-600 dark:text-[#949ba8] max-w-2xl">
            Prioriza automáticamente lotes recomendados, descarta tarjetas sin texto y practica con lectura interactiva, huecos cloze, historial offline y doble motor de voz.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleCheckConnection}
            disabled={serverHealth === 'checking'}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-[#d0d5dd] bg-white dark:bg-[#15181f] border border-slate-200 dark:border-white/10 rounded-xl hover:bg-slate-50 dark:hover:bg-[#1c2029] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${serverHealth === 'checking' ? 'animate-spin' : ''}`} />
            {serverHealth === 'checking' ? 'Comprobando...' : 'Comprobar conexión'}
          </button>

          <button
            type="button"
            onClick={onGoToSimulator}
            className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-[#f2f4f7] bg-white dark:bg-[#15181f] border border-slate-200 dark:border-white/10 rounded-xl hover:bg-slate-50 dark:hover:bg-[#1c2029] transition-colors whitespace-nowrap cursor-pointer"
          >
            Volver al simulador
          </button>
        </div>
      </div>

      {/* Disposición en dos zonas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* ZONA 1: Control de lote inteligente, palabras y temática */}
        <aside className="lg:col-span-4 bg-white dark:bg-[#15181f] border border-slate-200 dark:border-white/10 rounded-2xl p-5 flex flex-col justify-between gap-5">
          <div className="space-y-5">
            {/* Bloque de palabras detectadas + Lote recomendado */}
            <div>
              <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-white/8">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-[#f2f4f7]">
                    Vocabulario de sesión
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#949ba8] font-mono tabular-nums mt-0.5">
                    {selectedWords.length} de {candidates.length} seleccionadas
                  </p>
                </div>
              </div>

              {candidates.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applySelectionMode('recommended')}
                    className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#ea6a12] hover:bg-[#d45b0b] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Lote recomendado ({recommendedIds.size})
                  </button>
                  {failedCandidatesCount > 0 && (
                    <button
                      type="button"
                      onClick={() => applySelectionMode('failed')}
                      className="px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-700/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Falladas hoy ({failedCandidatesCount})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => applySelectionMode('all')}
                    className="px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-[#949ba8] hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap"
                  >
                    Todas
                  </button>
                  <button
                    type="button"
                    onClick={() => applySelectionMode('none')}
                    className="px-2 py-1 text-[11px] font-medium text-slate-500 dark:text-[#7c8492] hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap"
                  >
                    Ninguna
                  </button>
                </div>
              )}

              {/* Tarjetas descartadas */}
              {extraction.discarded.length > 0 && (
                <div className="mt-3 border border-slate-200 dark:border-white/10 rounded-xl bg-slate-50/80 dark:bg-[#1b1f28] p-2.5">
                  <button
                    type="button"
                    onClick={() => setShowDiscarded((prev) => !prev)}
                    className="w-full flex items-center justify-between gap-2 text-left text-xs text-slate-700 dark:text-[#d0d5dd] cursor-pointer"
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <ImageOff className="h-3.5 w-3.5 text-[#ea6a12] dark:text-[#fbbf24] shrink-0" />
                      <span className="font-mono tabular-nums">{extraction.discarded.length}</span>{' '}
                      tarjeta(s) sin texto descartada(s)
                    </span>
                    {showDiscarded ? (
                      <ChevronUp className="h-3.5 w-3.5 text-slate-500 dark:text-[#949ba8] shrink-0" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5 text-slate-500 dark:text-[#949ba8] shrink-0" />
                    )}
                  </button>

                  {showDiscarded && (
                    <ul className="mt-2 pt-2 border-t border-slate-200 dark:border-white/10 space-y-1.5 max-h-32 overflow-y-auto">
                      {extraction.discarded.map((d) => (
                        <li key={d.cardId} className="text-[11px] text-slate-600 dark:text-[#949ba8] flex flex-col">
                          <span className="font-medium text-slate-800 dark:text-[#e5e7eb]">
                            {formatDiscardReason(d.reason)} · {d.deckName}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500 dark:text-[#7c8492] truncate">
                            {d.preview}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Lista editable con casillas */}
              <div className="mt-3 max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-white/8 border border-slate-200 dark:border-white/10 rounded-xl bg-white dark:bg-[#11141a]">
                {candidates.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500 dark:text-[#949ba8]">
                    No se detectaron palabras con texto válido hoy. Añade palabras manualmente abajo.
                  </div>
                ) : (
                  candidates.map((item) => (
                    <label
                      key={item.id}
                      className="flex items-start gap-3 px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={() => toggleCandidate(item.id)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-white/20 accent-[#ea6a12] shrink-0 cursor-pointer"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-slate-900 dark:text-[#f2f4f7] truncate">
                            {item.word}
                          </span>
                          {item.failedToday && (
                            <span className="text-[10px] font-semibold text-[#d45b0b] dark:text-[#fbbf24] shrink-0">
                              Refuerzo
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-[#949ba8] truncate">
                          {item.deckName}
                          {item.contextHint ? ` · ${item.contextHint}` : ''}
                        </div>
                      </div>
                    </label>
                  ))
                )}
              </div>

              {/* Entrada rápida manual */}
              <form onSubmit={handleAddCustomWord} className="mt-2.5 flex items-center gap-2">
                <input
                  type="text"
                  value={customWordInput}
                  onChange={(e) => setCustomWordInput(e.target.value)}
                  placeholder="Añadir palabra adicional..."
                  maxLength={72}
                  className="flex-1 min-w-0 px-3 py-2 text-xs bg-white dark:bg-[#1b1f28] border border-slate-200 dark:border-white/10 rounded-xl text-slate-900 dark:text-[#f2f4f7] placeholder:text-slate-400 dark:placeholder:text-[#6f7785] focus:outline-none focus:border-[#ea6a12]"
                />
                <button
                  type="submit"
                  className="px-3 py-2 text-xs font-semibold text-slate-700 dark:text-[#f2f4f7] bg-slate-100 dark:bg-[#222733] hover:bg-slate-200 dark:hover:bg-[#2b3140] rounded-xl flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Añadir
                </button>
              </form>
            </div>

            {/* Nivel, Formato y Extensión */}
            <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-white/8">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-[#d0d5dd]">Formato</span>
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#1b1f28] p-1 rounded-lg text-[11px]">
                  {STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStoryStyle(opt.id)}
                      className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        storyStyle === opt.id
                          ? 'bg-[#ea6a12] text-white font-semibold'
                          : 'text-slate-600 dark:text-[#949ba8] hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-[#d0d5dd]">Extensión</span>
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#1b1f28] p-1 rounded-lg text-[11px]">
                  <button
                    type="button"
                    onClick={() => setStoryLength('short')}
                    className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      storyLength === 'short'
                        ? 'bg-[#ea6a12] text-white font-semibold'
                        : 'text-slate-600 dark:text-[#949ba8] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Breve
                  </button>
                  <button
                    type="button"
                    onClick={() => setStoryLength('medium')}
                    className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      storyLength === 'medium'
                        ? 'bg-[#ea6a12] text-white font-semibold'
                        : 'text-slate-600 dark:text-[#949ba8] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Media
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-[#d0d5dd] mb-1.5">
                  Nivel de dificultad
                </span>
                <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-[#1b1f28] p-1 rounded-xl text-[11px]">
                  {LEVEL_OPTIONS.map((lvl) => (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => setStoryLevel(lvl.id)}
                      className={`py-1.5 px-1.5 rounded-lg font-medium whitespace-nowrap truncate cursor-pointer transition-colors ${
                        storyLevel === lvl.id
                          ? 'bg-[#ea6a12] text-white font-semibold'
                          : 'text-slate-600 dark:text-[#949ba8] hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {lvl.id}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Selector de temáticas (10 predefinidas + tema libre) */}
            <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-white/8">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-[#f2f4f7]">Tema de la lectura</h3>

              <div className="grid grid-cols-2 gap-1.5">
                {THEME_OPTIONS.map((theme) => {
                  const Icon = theme.icon;
                  const active = selectedTheme === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => setSelectedTheme(theme.id)}
                      className={`text-left px-2.5 py-2 rounded-xl border transition-colors flex items-center gap-2 cursor-pointer ${
                        active
                          ? 'bg-[#ea6a12]/10 dark:bg-[#ea6a12]/18 border-[#ea6a12] text-slate-900 dark:text-white'
                          : 'bg-white dark:bg-[#1b1f28] border-slate-200 dark:border-white/8 text-slate-700 dark:text-[#cbd2dc] hover:bg-slate-50 dark:hover:bg-[#232834]'
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${
                          active ? 'text-[#ea6a12] dark:text-[#fb923c]' : 'text-slate-500 dark:text-[#949ba8]'
                        }`}
                      />
                      <span className="text-xs font-medium truncate flex-1">{theme.label}</span>
                      {active && <Check className="h-3 w-3 text-[#ea6a12] dark:text-[#fb923c] shrink-0" />}
                    </button>
                  );
                })}
              </div>

              {selectedTheme === 'custom' && (
                <input
                  type="text"
                  value={customTopic}
                  onChange={(e) => setCustomTopic(e.target.value)}
                  placeholder="Ej. Cocina japonesa, astronomía, entrevistas..."
                  maxLength={80}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-[#1b1f28] border border-[#ea6a12] rounded-xl text-slate-900 dark:text-[#f2f4f7] placeholder:text-slate-400 dark:placeholder:text-[#6f7785] focus:outline-none animate-panel-enter"
                />
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleGenerateStory}
              disabled={selectedWords.length === 0 || isGenerating}
              className={`flex-1 py-2.5 px-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                selectedWords.length > 0 && !isGenerating
                  ? 'bg-[#ea6a12] hover:bg-[#d45b0b] text-white cursor-pointer'
                  : 'bg-slate-100 dark:bg-white/5 text-slate-400 cursor-not-allowed'
              }`}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Redactando...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Generar texto ({selectedWords.length})
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleGeneratePrompt}
              disabled={selectedWords.length === 0}
              title="Generar prompt estructurado offline para copiar y pegar en tu IA favorita"
              className={`shrink-0 py-2.5 px-3.5 rounded-xl text-sm font-semibold border flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                selectedWords.length > 0
                  ? 'bg-white dark:bg-[#1b1f28] border-[#ea6a12]/60 text-[#d45b0b] dark:text-[#fb923c] hover:bg-[#ea6a12]/10 cursor-pointer'
                  : 'bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-400 cursor-not-allowed'
              }`}
            >
              <Copy className="h-4 w-4" />
              Prompt
            </button>
          </div>
        </aside>

        {/* ZONA 2: Escenario editorial + Cloze + Palabra interactiva + Historial Offline */}
        <section className="lg:col-span-8 bg-white dark:bg-[#15181f] border border-slate-200 dark:border-white/10 rounded-2xl p-5 sm:p-8 flex flex-col">
          {/* Subnavegación interna: Lectura actual vs Historial guardado */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-100 dark:border-white/8">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#1b1f28] rounded-xl text-xs">
              <button
                type="button"
                onClick={() => setStageTab('reader')}
                className={`px-3.5 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  stageTab === 'reader'
                    ? 'bg-[#ea6a12] text-white font-semibold'
                    : 'text-slate-600 dark:text-[#949ba8] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <BookOpenText className="h-3.5 w-3.5" />
                Lectura actual
              </button>
              <button
                type="button"
                onClick={() => setStageTab('history')}
                className={`px-3.5 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  stageTab === 'history'
                    ? 'bg-[#ea6a12] text-white font-semibold'
                    : 'text-slate-600 dark:text-[#949ba8] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <History className="h-3.5 w-3.5" />
                Historial offline
                <span className="font-mono tabular-nums text-[11px] opacity-80">
                  ({historyEntries.length})
                </span>
              </button>
            </div>

            {story && stageTab === 'reader' && (
              <button
                type="button"
                onClick={handleSaveOrToggleCurrentFavorite}
                className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  currentIsFavorite
                    ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-600/40 text-amber-900 dark:text-amber-300'
                    : 'bg-white dark:bg-[#1b1f28] border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#d0d5dd] hover:bg-slate-50 dark:hover:bg-[#232834]'
                }`}
              >
                <Bookmark className={`h-3.5 w-3.5 ${currentIsFavorite ? 'fill-amber-500 text-amber-500' : ''}`} />
                {currentIsFavorite ? 'Guardada en favoritas' : 'Marcar favorita'}
              </button>
            )}
          </div>

          {stageTab === 'history' ? (
            <div className="space-y-4 animate-panel-enter">
              <div>
                <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-[#f2f4f7]">
                  Historial guardado en este navegador
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#949ba8] mt-0.5">
                  Las últimas 20 lecturas se conservan localmente para releerlas y escucharlas con TTS incluso sin internet.
                </p>
              </div>

              {historyEntries.length === 0 ? (
                <div className="py-14 text-center text-sm text-slate-500 dark:text-[#949ba8] border border-dashed border-slate-200 dark:border-white/12 rounded-2xl">
                  Todavía no hay lecturas guardadas. Genera tu primer texto y aparecerá aquí automáticamente.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-white/8 border border-slate-200 dark:border-white/10 rounded-2xl overflow-hidden bg-white dark:bg-[#11141a]">
                  {historyEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="p-4 hover:bg-slate-50/70 dark:hover:bg-white/4 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-[#949ba8]">
                          <span className="font-medium text-[#d45b0b] dark:text-[#fbbf24]">
                            {entry.story.resolvedThemeLabel}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{entry.story.languageCode}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatHistoryDate(entry.createdAt)}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-[#f2f4f7] truncate">
                          {entry.story.title}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-[#949ba8] line-clamp-1">
                          {entry.story.plainText}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setHistoryEntries(toggleFavoriteReading(entry.id))}
                          title={entry.isFavorite ? 'Quitar favorita' : 'Marcar favorita'}
                          className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                            entry.isFavorite
                              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-600/40 text-amber-600 dark:text-amber-400'
                              : 'bg-white dark:bg-[#1b1f28] border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#949ba8] hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          <Bookmark className={`h-3.5 w-3.5 ${entry.isFavorite ? 'fill-amber-500' : ''}`} />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenSavedStory(entry)}
                          className="px-3.5 py-2 text-xs font-semibold text-white bg-[#ea6a12] hover:bg-[#d45b0b] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                        >
                          Abrir offline
                        </button>

                        <button
                          type="button"
                          onClick={() => setHistoryEntries(deleteReadingFromHistory(entry.id))}
                          title="Eliminar del historial"
                          className="p-2 rounded-xl border border-slate-200 dark:border-white/10 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-300 dark:hover:border-rose-800/50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              {generateError && (
                <div className="mb-5 p-3.5 rounded-xl border border-rose-200 dark:border-rose-800/50 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-300 flex items-start gap-2.5">
                  <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold">No se pudo generar la lectura</p>
                    <p>{generateError}</p>
                  </div>
                </div>
              )}

              {generatedPrompt && (
                <div className="mb-5 p-4 rounded-2xl border border-[#ea6a12]/40 bg-[#ea6a12]/6 dark:bg-[#1b1f28] space-y-3 animate-panel-enter">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Copy className="h-4 w-4 text-[#ea6a12] dark:text-[#fb923c]" />
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-[#f2f4f7]">
                        Prompt listo para pegar en ChatGPT, Gemini o Claude (sin conexión)
                      </h4>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyPromptToClipboard(generatedPrompt)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#ea6a12] hover:bg-[#d45b0b] rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {promptCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copiar prompt
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setGeneratedPrompt(null)}
                        className="px-2.5 py-1.5 text-xs text-slate-500 dark:text-[#949ba8] hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        Ocultar
                      </button>
                    </div>
                  </div>
                  <pre className="text-xs font-mono leading-relaxed text-slate-700 dark:text-[#d0d5dd] bg-white dark:bg-[#11141a] border border-slate-200 dark:border-white/10 rounded-xl p-3 max-h-56 overflow-y-auto whitespace-pre-wrap select-all">
                    {generatedPrompt}
                  </pre>
                </div>
              )}

              {!story && !isGenerating && !generatedPrompt && (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-16 px-4 max-w-md mx-auto space-y-3">
                  <div className="h-12 w-12 rounded-2xl bg-[#ea6a12]/12 dark:bg-[#ea6a12]/20 text-[#ea6a12] dark:text-[#fb923c] flex items-center justify-center">
                    <BookOpenText className="h-6 w-6" />
                  </div>
                  <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-[#f2f4f7]">
                    Tu lectura aparecerá aquí
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-[#949ba8] leading-relaxed">
                    Elige el lote recomendado, selecciona una de las 11 opciones temáticas, ajusta el nivel ({storyLevel}) y pulsa{' '}
                    <strong className="font-semibold text-slate-900 dark:text-[#f2f4f7]">Generar texto</strong>.
                  </p>
                </div>
              )}

              {isGenerating && (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-16 px-4 space-y-3">
                  <Loader2 className="h-7 w-7 text-[#ea6a12] dark:text-[#fb923c] animate-spin" />
                  <p className="text-sm font-semibold text-slate-900 dark:text-[#f2f4f7]">
                    Construyendo {storyStyle === 'dialogue' ? 'diálogo' : 'relato'} nivel {storyLevel}...
                  </p>
                  <p className="text-xs text-slate-500 dark:text-[#949ba8] max-w-sm">
                    Integrando <span className="font-mono tabular-nums">{selectedWords.length}</span> palabras en{' '}
                    {selectedTheme === 'custom'
                      ? customTopic || 'tema libre'
                      : THEME_OPTIONS.find((t) => t.id === selectedTheme)?.label}
                    .
                  </p>
                </div>
              )}

              {story && !isGenerating && (
                <div className="space-y-6 animate-panel-enter">
                  {/* Metadatos y título */}
                  <div className="space-y-2 border-b border-slate-100 dark:border-white/8 pb-5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#949ba8]">
                      <span className="font-medium text-[#d45b0b] dark:text-[#fbbf24]">
                        {story.resolvedThemeLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{story.languageCode}</span>
                      {story.level && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{story.level}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {story.usedWords.length} palabra(s)
                      </span>
                    </div>

                    <h3
                      className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 dark:text-[#f2f4f7] leading-tight"
                      style={{ textWrap: 'balance' }}
                    >
                      {story.title}
                    </h3>

                    {/* Controles duales de audio + modo huecos cloze */}
                    <div className="pt-2 flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handlePlayAiAudio}
                        disabled={audioStatus === 'loading'}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                          audioStatus === 'playing_ai'
                            ? 'bg-slate-900 dark:bg-white text-white dark:text-[#0d0f12]'
                            : 'bg-[#ea6a12] hover:bg-[#d45b0b] text-white'
                        }`}
                      >
                        {audioStatus === 'loading' ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Cargando voz IA...
                          </>
                        ) : audioStatus === 'playing_ai' ? (
                          <>
                            <Square className="h-3.5 w-3.5 fill-current" />
                            Detener voz IA
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3.5 w-3.5" />
                            Escuchar (Voz IA)
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          audioStatus === 'playing_tts'
                            ? stopAudio()
                            : speakWithDeviceTts(story.plainText, story.languageCode)
                        }
                        className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                          audioStatus === 'playing_tts'
                            ? 'bg-slate-900 dark:bg-white text-white dark:text-[#0d0f12] border-transparent'
                            : 'bg-white dark:bg-[#1b1f28] text-slate-700 dark:text-[#d0d5dd] border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-[#232834]'
                        }`}
                      >
                        {audioStatus === 'playing_tts' ? (
                          <>
                            <Square className="h-3.5 w-3.5 fill-current" />
                            Detener TTS
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3.5 w-3.5 text-slate-500 dark:text-[#949ba8]" />
                            TTS dispositivo (Offline)
                          </>
                        )}
                      </button>

                      {clozeTargets.length > 0 && (
                        <button
                          type="button"
                          onClick={handleToggleClozeMode}
                          className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                            isClozeMode
                              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-400 dark:border-amber-600/50 text-amber-950 dark:text-amber-300'
                              : 'bg-white dark:bg-[#1b1f28] border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#d0d5dd] hover:bg-slate-50 dark:hover:bg-[#232834]'
                          }`}
                        >
                          <HelpCircle className="h-3.5 w-3.5" />
                          {isClozeMode ? 'Salir de modo huecos' : 'Modo huecos (Cloze)'}
                        </button>
                      )}

                      {audioProgress.duration > 0 && (
                        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-[#949ba8]">
                          {formatSeconds(audioProgress.current)} /{' '}
                          {formatSeconds(audioProgress.duration)}
                        </span>
                      )}
                    </div>

                    {audioError && (
                      <p className="text-xs text-rose-700 dark:text-rose-400 pt-1">{audioError}</p>
                    )}
                  </div>

                  {/* Cuerpo del texto: Lectura normal interactiva O Modo huecos */}
                  {!isClozeMode ? (
                    <div className="space-y-4">
                      <p className="text-xs text-slate-500 dark:text-[#949ba8]">
                        Toca cualquier palabra resaltada para consultar su significado y escuchar su pronunciación.
                      </p>

                      <article className="text-[17px] leading-[1.85] text-slate-800 dark:text-[#e5e7eb] max-w-[65ch] whitespace-pre-line">
                        {story.segments.map((seg, idx) =>
                          seg.isTargetWord ? (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                const lookupKey = (seg.matchedWord || seg.text).toLowerCase();
                                const entry =
                                  glossaryLookup.get(lookupKey) ||
                                  glossaryLookup.get(seg.text.toLowerCase());
                                setInspectedWord({
                                  surface: seg.text,
                                  baseWord: seg.matchedWord || seg.text,
                                  meaningEs: entry?.meaningEs || 'Consulta la traducción completa abajo.',
                                  note: entry?.note,
                                });
                              }}
                              className="inline bg-amber-100 hover:bg-amber-200 dark:bg-[#3a2b11] dark:hover:bg-[#4c3715] text-amber-950 dark:text-[#fde68a] font-semibold px-1.5 py-0.5 rounded-xs border-b-2 border-amber-500 transition-colors cursor-pointer"
                            >
                              {seg.text}
                            </button>
                          ) : (
                            <React.Fragment key={idx}>{seg.text}</React.Fragment>
                          )
                        )}
                      </article>

                      {inspectedWord && (
                        <div className="border border-[#ea6a12]/35 bg-[#ea6a12]/8 dark:bg-[#1b1f28] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-panel-enter">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-slate-900 dark:text-[#f2f4f7]">
                                {inspectedWord.surface}
                              </span>
                              {inspectedWord.baseWord.toLowerCase() !==
                                inspectedWord.surface.toLowerCase() && (
                                <span className="text-xs text-slate-500 dark:text-[#949ba8]">
                                  ({inspectedWord.baseWord})
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-700 dark:text-[#d0d5dd]">
                              {inspectedWord.meaningEs}
                            </p>
                            {inspectedWord.note && (
                              <p className="text-[11px] text-slate-500 dark:text-[#949ba8]">
                                {inspectedWord.note}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                speakWithDeviceTts(inspectedWord.surface, story.languageCode)
                              }
                              className="px-3 py-1.5 text-xs font-semibold text-[#d45b0b] dark:text-[#fb923c] bg-white dark:bg-[#15181f] border border-[#ea6a12]/30 rounded-xl hover:bg-amber-50 dark:hover:bg-white/5 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            >
                              <Volume2 className="h-3.5 w-3.5" />
                              Pronunciar
                            </button>
                            <button
                              type="button"
                              onClick={() => setInspectedWord(null)}
                              className="px-2.5 py-1.5 text-xs text-slate-500 dark:text-[#949ba8] hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            >
                              Cerrar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4 animate-panel-enter">
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-[#1b1f28] border border-slate-200 dark:border-white/10 rounded-xl px-3.5 py-2.5 text-xs">
                        <span className="text-slate-700 dark:text-[#d0d5dd] font-medium">
                          Selecciona un hueco y elige la palabra correcta del banco inferior (o toca un hueco para revelarlo).
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const allRev: Record<number, boolean> = {};
                              clozeTargets.forEach((t) => {
                                allRev[t.segIndex] = true;
                              });
                              setRevealedBlanks(allRev);
                              setActiveBlankIdx(null);
                            }}
                            className="text-[#d45b0b] dark:text-[#fb923c] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Revelar todo
                          </button>
                          <span className="text-slate-300 dark:text-white/15">|</span>
                          <button
                            type="button"
                            onClick={() => {
                              setRevealedBlanks({});
                              setActiveBlankIdx(clozeTargets[0]?.segIndex ?? null);
                              setClozeFeedback(null);
                            }}
                            className="text-slate-600 dark:text-[#949ba8] hover:text-slate-900 dark:hover:text-white font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reiniciar
                          </button>
                        </div>
                      </div>

                      <article className="text-[17px] leading-[1.95] text-slate-800 dark:text-[#e5e7eb] max-w-[65ch] whitespace-pre-line">
                        {story.segments.map((seg, idx) => {
                          if (!seg.isTargetWord) {
                            return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
                          }
                          const isRevealed = Boolean(revealedBlanks[idx]);
                          const isActive = activeBlankIdx === idx;
                          const blankMeta = clozeTargets.find((t) => t.segIndex === idx);
                          if (isRevealed) {
                            return (
                              <span
                                key={idx}
                                className="inline-block bg-emerald-100 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-300 font-semibold px-1.5 py-0.5 rounded-xs border-b-2 border-emerald-500"
                              >
                                {seg.text}
                              </span>
                            );
                          }
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                if (isActive) {
                                  setRevealedBlanks((prev) => ({ ...prev, [idx]: true }));
                                  setClozeFeedback(null);
                                } else {
                                  setActiveBlankIdx(idx);
                                }
                              }}
                              title="Toca para activar; toca de nuevo para revelar"
                              className={`inline-flex items-center gap-1 mx-0.5 px-2.5 py-0.5 rounded-lg border text-sm font-mono tabular-nums transition-colors cursor-pointer ${
                                isActive
                                  ? 'bg-[#ea6a12]/15 border-[#ea6a12] text-[#d45b0b] dark:text-[#fb923c] font-semibold'
                                  : 'bg-slate-100 dark:bg-[#1b1f28] border-slate-300 dark:border-white/15 text-slate-600 dark:text-[#949ba8] hover:border-[#ea6a12]/60'
                              }`}
                            >
                              {blankMeta?.blankNumber}. _____
                            </button>
                          );
                        })}
                      </article>

                      {clozeFeedback && (
                        <div
                          className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center gap-2 ${
                            clozeFeedback.status === 'correct'
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-700/40 text-emerald-900 dark:text-emerald-300'
                              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-700/40 text-amber-900 dark:text-amber-300'
                          }`}
                        >
                          {clozeFeedback.status === 'correct' ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                          )}
                          <span>{clozeFeedback.message}</span>
                        </div>
                      )}

                      <div className="pt-2 border-t border-slate-100 dark:border-white/8 space-y-2">
                        <p className="text-xs font-semibold text-slate-700 dark:text-[#d0d5dd]">
                          Banco de palabras ({clozeTargets.filter((t) => revealedBlanks[t.segIndex]).length} /{' '}
                          {clozeTargets.length} completados)
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {clozeBankWords.map((word) => (
                            <button
                              key={word}
                              type="button"
                              onClick={() => handleWordBankPick(word)}
                              className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#1b1f28] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-[#e5e7eb] hover:border-[#ea6a12] hover:text-[#d45b0b] dark:hover:text-[#fb923c] rounded-xl transition-colors cursor-pointer"
                            >
                              {word}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Traducción desplegable al español y glosario interactivo */}
                  <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-4">
                    <button
                      type="button"
                      onClick={() => setShowTranslation((prev) => !prev)}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-[#d0d5dd] bg-slate-100 dark:bg-[#1b1f28] hover:bg-slate-200 dark:hover:bg-[#232834] rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {showTranslation ? (
                        <>
                          <ChevronUp className="h-3.5 w-3.5" />
                          Ocultar traducción al español
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3.5 w-3.5" />
                          Ver traducción al español
                        </>
                      )}
                    </button>

                    {showTranslation && (
                      <div className="bg-slate-50 dark:bg-[#1b1f28] border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-4 animate-panel-enter">
                        <div>
                          <h4 className="text-xs font-semibold text-slate-500 dark:text-[#949ba8] mb-2">
                            Traducción al español
                          </h4>
                          <p className="text-sm leading-relaxed text-slate-700 dark:text-[#e5e7eb] whitespace-pre-line max-w-[65ch]">
                            {story.translation || 'Traducción no disponible.'}
                          </p>
                        </div>

                        {story.glossary.length > 0 && (
                          <div className="pt-3 border-t border-slate-200 dark:border-white/10">
                            <h4 className="text-xs font-semibold text-slate-500 dark:text-[#949ba8] mb-2.5">
                              Vocabulario integrado (toca para escuchar)
                            </h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {story.glossary.map((entry, idx) => (
                                <button
                                  key={`${entry.word}-${idx}`}
                                  type="button"
                                  onClick={() => speakWithDeviceTts(entry.word, story.languageCode)}
                                  className="text-left bg-white dark:bg-[#15181f] border border-slate-200 dark:border-white/10 hover:border-[#ea6a12] rounded-xl px-3.5 py-2.5 text-xs transition-colors cursor-pointer"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-slate-900 dark:text-[#f2f4f7]">
                                      {entry.word}
                                    </span>
                                    <Volume2 className="h-3.5 w-3.5 text-[#ea6a12] dark:text-[#fb923c] shrink-0" />
                                  </div>
                                  <p className="text-slate-600 dark:text-[#cbd2dc] mt-0.5">{entry.meaningEs}</p>
                                  {entry.note && (
                                    <p className="text-[11px] text-slate-500 dark:text-[#949ba8] mt-0.5">
                                      {entry.note}
                                    </p>
                                  )}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
};
