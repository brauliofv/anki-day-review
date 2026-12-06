import React, { useState, useEffect, useMemo } from 'react';
import {
  AnkiCard,
  RevlogRecord,
  calculateDayCutoffMs,
  getStudiedCardsToday,
  renderClozeText,
  importLightweightDeck,
  parseApkgOrTextDeck,
} from '../utils/dayReviewEngine';
import type { ThemeMode } from '../App';
import heroTwilightImg from '../assets/images/hero_twilight_study_1796590763145.jpg';
import heroDaylightImg from '../assets/images/hero_daylight_study_1796590763682.jpg';
import {
  Play,
  CheckCircle,
  Volume2,
  Clock,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  X,
  AlertCircle,
  Lock,
  Check,
  Moon,
  Sun,
  UploadCloud,
  BookOpen,
  ThumbsUp,
  Meh,
  FileText,
  Info,
  Award,
} from 'lucide-react';

interface ReviewSimulatorProps {
  cards: AnkiCard[];
  revlog: RevlogRecord[];
  onCardsChange: (cards: AnkiCard[]) => void;
  onRevlogChange: (revlog: RevlogRecord[]) => void;
  rolloverHour: number;
  onRolloverHourChange: (hour: number) => void;
  onAuditSessionTriggered: () => void;
  onOpenContextualReading?: () => void;
  appTheme?: ThemeMode;
}

export const ReviewSimulator: React.FC<ReviewSimulatorProps> = ({
  cards,
  revlog,
  onCardsChange,
  onRevlogChange,
  rolloverHour,
  onRolloverHourChange,
  onAuditSessionTriggered,
  onOpenContextualReading,
  appTheme = 'dark',
}) => {
  const [currentTimeMs] = useState<number>(() => Date.now());
  const [isDayReviewOpen, setIsDayReviewOpen] = useState(false);
  const [reviewOrder, setReviewOrder] = useState<'chronological' | 'reverse' | 'random'>('chronological');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  // Estado del repaso adicional (efímero en memoria)
  const [sessionIndex, setSessionIndex] = useState(0);
  const [isAnswerRevealed, setIsAnswerRevealed] = useState(false);
  const [audioPlayed, setAudioPlayed] = useState(false);

  // Modo visual de Anki en el diálogo (sincronizado con appTheme y conmutable aparte)
  const [isDarkMode, setIsDarkMode] = useState(appTheme === 'dark');

  useEffect(() => {
    setIsDarkMode(appTheme === 'dark');
  }, [appTheme]);

  // Autoevaluación mental puramente formativa (cero cambios a Anki)
  const [mentalFeedback, setMentalFeedback] = useState<Record<number, 'good' | 'hard'>>({});

  // Modal para Cargar Mazo Ligero (.apkg, .txt, .tsv)
  const [isDeckModalOpen, setIsDeckModalOpen] = useState(false);
  const [importMode, setImportMode] = useState<'upload' | 'paste' | 'preset'>('upload');
  const [isProcessingFile, setIsProcessingFile] = useState(false);
  const [uploadedFileInfo, setUploadedFileInfo] = useState<{ name: string; count: number; format: string } | null>(null);
  const [uploadedNotice, setUploadedNotice] = useState<string | null>(null);
  const [parsedCardsFromUpload, setParsedCardsFromUpload] = useState<AnkiCard[] | null>(null);

  const [customDeckName, setCustomDeckName] = useState('Mi Mazo de Idiomas');
  const [customDeckText, setCustomDeckText] = useState(
    'ubiquitous\tPresent, appearing, or found everywhere.\t/juːˈbɪk.wɪ.təs/\tSmartphones have become ubiquitous in daily life.\nserendipity\tThe occurrence of events by chance in a happy or beneficial way.\t/ˌser.ənˈdɪp.ə.ti/\tFinding that rare book in a small shop was pure serendipity.\nelated\tEcstatically happy.\t/iˈleɪ.tɪd/\tShe was elated upon hearing the graduation results.'
  );

  // Modo simulación de estudio en Anki oficial
  const [selectedOfficialCardId, setSelectedOfficialCardId] = useState<number>(cards[0]?.id || 101);
  const [officialStudyMessage, setOfficialStudyMessage] = useState<string | null>(null);

  const dayCutoffMs = useMemo(() => {
    return calculateDayCutoffMs(currentTimeMs, rolloverHour);
  }, [currentTimeMs, rolloverHour]);

  const studiedCardIds = useMemo(() => {
    return getStudiedCardsToday(revlog, dayCutoffMs, reviewOrder);
  }, [revlog, dayCutoffMs, reviewOrder]);

  const studiedCards = useMemo(() => {
    const cardMap = new Map(cards.map((c) => [c.id, c]));
    return studiedCardIds.map((id) => cardMap.get(id)).filter(Boolean) as AnkiCard[];
  }, [studiedCardIds, cards]);

  const currentReviewCard = studiedCards[sessionIndex] || null;
  const deckCoveragePct = cards.length > 0 ? Math.min(100, Math.round((studiedCardIds.length / cards.length) * 100)) : 0;

  useEffect(() => {
    if (!isDayReviewOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        handleMainAction();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setIsDayReviewOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDayReviewOpen, isAnswerRevealed, sessionIndex, studiedCards.length]);

  const speakText = (text: string) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      setAudioPlayed(true);
      return;
    }
    window.speechSynthesis.cancel();
    const clean = text.replace(/<[^>]*>/g, '').trim();
    if (!clean) return;

    const utterance = new SpeechSynthesisUtterance(clean);
    if (/[\u3000-\u303f\u3040-\u309f\u30a0-\u30ff\uff00-\uff9f\u4e00-\u9faf]/.test(clean)) {
      utterance.lang = 'ja-JP';
    } else if (/^[a-zA-Z0-9\s,.'"-/]+$/.test(clean)) {
      utterance.lang = 'en-US';
    } else {
      utterance.lang = 'es-ES';
    }
    utterance.rate = 0.95;
    window.speechSynthesis.speak(utterance);
    setAudioPlayed(true);
  };

  const handleStartReview = () => {
    if (studiedCardIds.length === 0) return;
    setSessionIndex(0);
    setIsAnswerRevealed(false);
    setAudioPlayed(false);
    setIsDayReviewOpen(true);
    onAuditSessionTriggered();
  };

  const handleMainAction = () => {
    if (!isAnswerRevealed) {
      setIsAnswerRevealed(true);
      if (currentReviewCard?.audioText || currentReviewCard?.pronunciation) {
        speakText(currentReviewCard.audioText || currentReviewCard.front);
      }
    } else {
      if (sessionIndex < studiedCards.length - 1) {
        setSessionIndex((prev) => prev + 1);
        setIsAnswerRevealed(false);
        setAudioPlayed(false);
      } else {
        setIsDayReviewOpen(false);
      }
    }
  };

  const handleNext = () => {
    if (sessionIndex < studiedCards.length - 1) {
      setSessionIndex((prev) => prev + 1);
      setIsAnswerRevealed(false);
      setAudioPlayed(false);
    }
  };

  const handlePrev = () => {
    if (sessionIndex > 0) {
      setSessionIndex((prev) => prev - 1);
      setIsAnswerRevealed(false);
      setAudioPlayed(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessingFile(true);
    setUploadedNotice(null);
    try {
      const result = await parseApkgOrTextDeck(file, customDeckName);
      setUploadedFileInfo({
        name: file.name,
        count: result.count,
        format: result.format,
      });
      setUploadedNotice(result.userNotice || null);
      setParsedCardsFromUpload(result.cards);
      setCustomDeckName(result.deckName);
    } catch (err) {
      console.error('Error al procesar archivo:', err);
    } finally {
      setIsProcessingFile(false);
    }
  };

  const applyUploadedCards = () => {
    if (!parsedCardsFromUpload || parsedCardsFromUpload.length === 0) return;

    const newCards = [...parsedCardsFromUpload, ...cards];
    onCardsChange(newCards);

    const now = currentTimeMs;
    const newRevlogEntries: RevlogRecord[] = parsedCardsFromUpload.map((c, i) => ({
      id: now - (parsedCardsFromUpload.length - i) * 60000,
      cid: c.id,
      ease: 3,
      ivl: 1,
      lastIvl: 1,
      factor: 2500,
      time: 4000,
      type: 1,
    }));

    onRevlogChange([...newRevlogEntries, ...revlog]);
    setIsDeckModalOpen(false);
    setOfficialStudyMessage(
      `Se cargaron ${parsedCardsFromUpload.length} tarjetas de "${customDeckName}" (${uploadedFileInfo?.format}).`
    );
    setTimeout(() => setOfficialStudyMessage(null), 5000);
  };

  const handleImportCustomDeck = () => {
    const imported = importLightweightDeck(customDeckText, customDeckName);
    if (imported.length === 0) return;

    const newCards = [...imported, ...cards];
    onCardsChange(newCards);

    const now = currentTimeMs;
    const newRevlogEntries: RevlogRecord[] = imported.map((c, i) => ({
      id: now - (imported.length - i) * 60000,
      cid: c.id,
      ease: 3,
      ivl: 1,
      lastIvl: 1,
      factor: 2500,
      time: 4000,
      type: 1,
    }));

    onRevlogChange([...newRevlogEntries, ...revlog]);
    setIsDeckModalOpen(false);
    setOfficialStudyMessage(`Se cargaron ${imported.length} tarjetas de "${customDeckName}" para hoy.`);
    setTimeout(() => setOfficialStudyMessage(null), 5000);
  };

  const handleSimulateOfficialReview = (ease: number) => {
    const card = cards.find((c) => c.id === selectedOfficialCardId);
    if (!card) return;

    const easeLabels = { 1: 'Again (Repetir)', 2: 'Hard (Difícil)', 3: 'Good (Bien)', 4: 'Easy (Fácil)' };
    const now = currentTimeMs;

    const newRevlogEntry: RevlogRecord = {
      id: now,
      cid: card.id,
      ease,
      ivl: ease === 1 ? -60 : card.ivl * (ease === 4 ? 2 : 1.5),
      lastIvl: card.ivl,
      factor: card.factor + (ease === 4 ? 150 : ease === 1 ? -200 : 0),
      time: Math.floor(Math.random() * 4000) + 3000,
      type: card.type,
    };

    const updatedCards = cards.map((c) => {
      if (c.id === card.id) {
        return {
          ...c,
          reps: c.reps + 1,
          lapses: ease === 1 ? c.lapses + 1 : c.lapses,
          ivl: newRevlogEntry.ivl,
          factor: newRevlogEntry.factor,
          due: c.due + (ease === 1 ? 1 : Math.round(newRevlogEntry.ivl)),
          queue: 2,
        };
      }
      return c;
    });

    onRevlogChange([newRevlogEntry, ...revlog]);
    onCardsChange(updatedCards);

    setOfficialStudyMessage(
      `Registrada en Anki con "${easeLabels[ease as keyof typeof easeLabels]}" y disponible para repaso adicional.`
    );
    setTimeout(() => setOfficialStudyMessage(null), 4000);
  };

  const formattedCutoff = useMemo(() => {
    const d = new Date(dayCutoffMs);
    return `${d.toLocaleDateString()} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }, [dayCutoffMs]);

  const activeHeroSrc = appTheme === 'dark' ? heroTwilightImg : heroDaylightImg;

  return (
    <div className="space-y-6 animate-panel-enter">
      {/* Cabecera atmosférica inspirada en la referencia (versión oscura y versión clara) */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200 dark:border-white/10 bg-[#eef2f6] dark:bg-[#12161f]">
        {!heroImgFailed ? (
          <img
            src={activeHeroSrc}
            alt="Estudio de repaso diario"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-amber-100 via-slate-100 to-slate-200 dark:from-[#1b2232] dark:via-[#12161f] dark:to-[#0d0f12]"
          />
        )}

        {/* Scrim de contraste medido (>= 4.5:1) */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-white/95 via-white/85 to-white/60 dark:from-[#0d0f12]/92 dark:via-[#0d0f12]/80 dark:to-[#0d0f12]/55"
        />

        <div className="relative z-10 p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-[#cbd2dc]">
              <span className="font-medium text-[#d45b0b] dark:text-[#fbbf24]">
                Modo solo lectura
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">Corte {String(rolloverHour).padStart(2, '0')}:00</span>
              <span aria-hidden="true">·</span>
              <span>0 cambios a FSRS/SM-2</span>
            </div>

            <h1
              className="font-display text-2xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-[#f8fafc] leading-tight max-w-xl"
              style={{ textWrap: 'balance' }}
            >
              Repasa tus tarjetas de hoy sin alterar Anki
            </h1>

            <p className="text-sm text-slate-700 dark:text-[#cbd2dc] max-w-xl leading-relaxed">
              Recupera automáticamente lo estudiado después del corte diario de Anki, repasa sin afectar tus intervalos y transforma tus palabras en lecturas guiadas.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleStartReview}
                disabled={studiedCardIds.length === 0}
                className={`px-5 py-2.5 rounded-xl font-semibold text-sm flex items-center gap-2 transition-all whitespace-nowrap ${
                  studiedCardIds.length > 0
                    ? 'bg-[#ea6a12] hover:bg-[#d45b0b] text-white cursor-pointer shadow-sm'
                    : 'bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-slate-500 cursor-not-allowed'
                }`}
              >
                <Play className="h-4 w-4 fill-current" />
                Repasar hoy ({studiedCardIds.length})
              </button>

              {onOpenContextualReading && (
                <button
                  type="button"
                  onClick={onOpenContextualReading}
                  disabled={studiedCardIds.length === 0}
                  className={`px-4 py-2.5 rounded-xl font-semibold text-xs flex items-center gap-2 transition-all whitespace-nowrap ${
                    studiedCardIds.length > 0
                      ? 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-gradient-to-r dark:from-[#e6faf5] dark:to-white dark:text-[#0d0f12] dark:hover:opacity-95 cursor-pointer'
                      : 'bg-slate-200 dark:bg-white/10 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Generar lectura
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsDeckModalOpen(true)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/20 text-slate-800 dark:text-[#f2f4f7] bg-white/80 dark:bg-[#171b23]/80 hover:bg-white dark:hover:bg-[#1f2430] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <UploadCloud className="h-3.5 w-3.5 text-[#ea6a12] dark:text-[#fb923c]" />
                Cargar mazo (.apkg / .txt)
              </button>
            </div>
          </div>

          {/* Tarjeta de progreso de sesión (inspirada en la tarjeta de hitos Gold de la referencia) */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-amber-300/60 dark:border-[#f59e0b]/25 bg-[#fffdf8]/95 dark:bg-[#1a1815]/92 backdrop-blur-md p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800 dark:text-[#fbbf24]">
                  <Award className="h-4 w-4" />
                  Conjunto diario activo
                </span>
                <span className="text-slate-500 dark:text-[#949ba8] font-mono tabular-nums">
                  Rollover {String(rolloverHour).padStart(2, '0')}:00
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <span className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white font-mono tabular-nums">
                    {studiedCardIds.length}
                  </span>
                  <span className="ml-1.5 text-xs text-slate-600 dark:text-[#949ba8]">
                    tarjetas listas hoy
                  </span>
                </div>
                <span className="text-xs text-slate-600 dark:text-[#cbd2dc] font-mono tabular-nums">
                  {cards.length} en el mazo
                </span>
              </div>

              <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#ea6a12] to-[#fbbf24] transition-all duration-300"
                  style={{ width: `${deckCoveragePct}%` }}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs">
                <div className="rounded-xl border border-slate-200/80 dark:border-white/8 bg-white/80 dark:bg-[#22252e]/85 px-3 py-2">
                  <span className="block text-[11px] text-slate-500 dark:text-[#949ba8]">Estado</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Óptimo · Protegido
                  </span>
                </div>
                <div className="rounded-xl border border-slate-200/80 dark:border-white/8 bg-white/80 dark:bg-[#22252e]/85 px-3 py-2">
                  <span className="block text-[11px] text-slate-500 dark:text-[#949ba8]">Orden</span>
                  <span className="font-semibold text-slate-900 dark:text-[#f2f4f7]">
                    {reviewOrder === 'chronological'
                      ? 'Cronológico'
                      : reviewOrder === 'reverse'
                      ? 'Inverso'
                      : 'Aleatorio'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Parámetros del corte diario */}
      <div className="bg-white dark:bg-[#15181f] rounded-2xl border border-slate-200 dark:border-white/10 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-white/8">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#ea6a12] dark:text-[#fb923c]" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#f2f4f7]">
              Configuración de corte diario y orden de sesión
            </h2>
          </div>
          <span className="text-xs text-slate-500 dark:text-[#949ba8]">
            Inicio del día actual: <strong className="font-mono tabular-nums text-slate-800 dark:text-[#f2f4f7]">{formattedCutoff}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 text-xs">
          <div className="bg-slate-50 dark:bg-[#1b1f28] rounded-xl p-3.5 border border-slate-200/80 dark:border-white/8">
            <div className="flex justify-between items-center mb-1.5">
              <span className="font-semibold text-slate-700 dark:text-[#d0d5dd]">Hora de Rollover</span>
              <span className="font-mono tabular-nums font-bold text-[#d45b0b] dark:text-[#fb923c]">
                {String(rolloverHour).padStart(2, '0')}:00
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="23"
              value={rolloverHour}
              onChange={(e) => onRolloverHourChange(parseInt(e.target.value, 10))}
              className="w-full accent-[#ea6a12] cursor-pointer"
            />
            <p className="text-[11px] text-slate-500 dark:text-[#949ba8] mt-1">
              Equivalente a Preferencias de Anki: próximo día a las {rolloverHour}:00.
            </p>
          </div>

          <div className="bg-slate-50 dark:bg-[#1b1f28] rounded-xl p-3.5 border border-slate-200/80 dark:border-white/8">
            <span className="font-semibold text-slate-700 dark:text-[#d0d5dd] block mb-1.5">
              Marca temporal de corte
            </span>
            <div className="font-mono tabular-nums text-slate-900 dark:text-[#f2f4f7] bg-white dark:bg-[#12151b] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold">
              {formattedCutoff}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-[#949ba8] mt-1">
              Incluye revisiones desde esta hora en adelante.
            </p>
          </div>

          <div className="bg-slate-50 dark:bg-[#1b1f28] rounded-xl p-3.5 border border-slate-200/80 dark:border-white/8">
            <span className="font-semibold text-slate-700 dark:text-[#d0d5dd] block mb-1.5">
              Orden de repaso
            </span>
            <div className="flex gap-1 p-1 bg-slate-200/70 dark:bg-[#12151b] rounded-lg">
              {(['chronological', 'reverse', 'random'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setReviewOrder(mode)}
                  className={`flex-1 py-1.5 px-2 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    reviewOrder === mode
                      ? 'bg-[#ea6a12] text-white font-semibold'
                      : 'text-slate-600 dark:text-[#949ba8] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {mode === 'chronological' ? 'Cronológico' : mode === 'reverse' ? 'Inverso' : 'Aleatorio'}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-[#949ba8] mt-1">
              Tarjetas únicas hoy: <strong className="font-mono tabular-nums text-slate-800 dark:text-[#f2f4f7]">{studiedCardIds.length}</strong>
            </p>
          </div>
        </div>
      </div>

      {/* Dos zonas: Simulador oficial de Anki vs Conjunto seguro */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Columna Izquierda: Simular sesión oficial */}
        <div className="bg-white dark:bg-[#15181f] rounded-2xl border border-slate-200 dark:border-white/10 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/8">
              <div>
                <span className="text-xs text-slate-500 dark:text-[#949ba8]">
                  Sesión oficial · Escribe en revlog
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-[#f2f4f7] mt-0.5">
                  1. Simular estudio normal en Anki
                </h3>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-[#949ba8] mt-3 leading-relaxed">
              Califica una tarjeta aquí para simular su estudio en Anki oficial e incorporarla al conjunto disponible de hoy.
            </p>

            <div className="mt-4 space-y-3">
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#d0d5dd]">
                Seleccionar tarjeta:
              </label>
              <select
                value={selectedOfficialCardId}
                onChange={(e) => setSelectedOfficialCardId(parseInt(e.target.value, 10))}
                className="w-full text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1b1f28] p-2.5 font-medium text-slate-900 dark:text-[#f2f4f7] focus:outline-none focus:border-[#ea6a12]"
              >
                {cards.map((c) => {
                  const isStudied = studiedCardIds.includes(c.id);
                  const stripped = c.front.replace(/<[^>]*>?/gm, '').replace(/\[sound:[^\]]*\]/gi, '').trim();
                  return (
                    <option key={c.id} value={c.id}>
                      [{c.deckName}] {(stripped || '[Solo imagen]').slice(0, 45)}...{' '}
                      {isStudied ? '✓ (Estudiada hoy)' : '· (Pendiente)'}
                    </option>
                  );
                })}
              </select>

              {(() => {
                const card = cards.find((c) => c.id === selectedOfficialCardId);
                if (!card) return null;
                return (
                  <div className="bg-slate-50 dark:bg-[#1b1f28] rounded-xl p-3.5 border border-slate-200/80 dark:border-white/8 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-[#d45b0b] dark:text-[#fb923c]">{card.deckName}</span>
                      {card.pronunciation && (
                        <span className="font-mono text-emerald-700 dark:text-emerald-400">
                          {card.pronunciation}
                        </span>
                      )}
                    </div>
                    <div
                      className="font-medium text-slate-900 dark:text-[#f2f4f7]"
                      dangerouslySetInnerHTML={{ __html: renderClozeText(card.front, card.clozeOrdinal || 1, false) }}
                    />
                    {card.definition && (
                      <div className="text-[11px] text-slate-500 dark:text-[#949ba8] italic">
                        {card.definition}
                      </div>
                    )}
                    <div className="text-slate-500 dark:text-[#949ba8] text-[11px] flex flex-wrap gap-3 border-t border-slate-200/80 dark:border-white/8 pt-2 font-mono tabular-nums">
                      <span>Intervalo: <strong className="text-slate-800 dark:text-[#f2f4f7]">{card.ivl}d</strong></span>
                      <span>Facilidad: <strong className="text-slate-800 dark:text-[#f2f4f7]">{(card.factor / 10).toFixed(0)}%</strong></span>
                      <span>Reps: <strong className="text-slate-800 dark:text-[#f2f4f7]">{card.reps}</strong></span>
                    </div>
                  </div>
                );
              })()}

              <div>
                <span className="text-[11px] font-semibold text-slate-700 dark:text-[#d0d5dd] block mb-1.5">
                  Emitir calificación oficial:
                </span>
                <div className="grid grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSimulateOfficialReview(1)}
                    className="py-2 px-1 text-xs font-semibold rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/50 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors cursor-pointer"
                  >
                    Again (1)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSimulateOfficialReview(2)}
                    className="py-2 px-1 text-xs font-semibold rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors cursor-pointer"
                  >
                    Hard (2)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSimulateOfficialReview(3)}
                    className="py-2 px-1 text-xs font-semibold rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer"
                  >
                    Good (3)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSimulateOfficialReview(4)}
                    className="py-2 px-1 text-xs font-semibold rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800/50 hover:bg-sky-100 dark:hover:bg-sky-900/50 transition-colors cursor-pointer"
                  >
                    Easy (4)
                  </button>
                </div>
              </div>

              {officialStudyMessage && (
                <div className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800/50 text-xs flex items-center gap-2">
                  <CheckCircle className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  {officialStudyMessage}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Columna Derecha: Tarjetas disponibles para repaso adicional */}
        <div className="bg-white dark:bg-[#15181f] rounded-2xl border border-slate-200 dark:border-white/10 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/8">
              <div>
                <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1">
                  <Lock className="h-3 w-3" /> Solo lectura · 0 cambios a FSRS/SM-2
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-[#f2f4f7] mt-0.5">
                  2. Conjunto diario de repaso
                </h3>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-[#949ba8] mt-3 leading-relaxed">
              Tarjetas únicas estudiadas desde las {String(rolloverHour).padStart(2, '0')}:00 de hoy, listas para repaso extra o lectura contextual.
            </p>

            <div className="mt-4 space-y-2">
              {studiedCards.length === 0 ? (
                <div className="text-center py-8 bg-slate-50 dark:bg-[#1b1f28] rounded-xl border border-dashed border-slate-300 dark:border-white/15">
                  <AlertCircle className="h-6 w-6 text-slate-400 mx-auto mb-2" />
                  <p className="text-xs font-semibold text-slate-700 dark:text-[#d0d5dd]">
                    Todavía no se han estudiado tarjetas hoy
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-[#949ba8] mt-1 max-w-sm mx-auto">
                    Usa el panel izquierdo o carga un mazo (.apkg / .txt) arriba.
                  </p>
                </div>
              ) : (
                <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                  {studiedCards.map((card, idx) => (
                    <div
                      key={card.id}
                      className="p-3 rounded-xl border border-slate-200/80 dark:border-white/8 bg-slate-50 dark:bg-[#1b1f28] hover:border-[#ea6a12]/40 transition-colors flex items-center justify-between text-xs gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="h-6 w-6 rounded-lg bg-[#ea6a12]/12 dark:bg-[#ea6a12]/20 text-[#d45b0b] dark:text-[#fb923c] font-mono tabular-nums font-bold flex items-center justify-center text-[11px] shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <span
                            className="font-semibold text-slate-900 dark:text-[#f2f4f7] block truncate"
                            dangerouslySetInnerHTML={{
                              __html:
                                renderClozeText(card.front, card.clozeOrdinal || 1, false).replace(/<img\b[^>]*>/gi, '[Imagen] ') ||
                                '[Solo imagen]',
                            }}
                          />
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-[#949ba8]">
                            <span className="truncate">{card.deckName}</span>
                            {card.pronunciation && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-emerald-700 dark:text-emerald-400 font-mono truncate">
                                  {card.pronunciation}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                        Lista
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-white/8 mt-4 flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={handleStartReview}
              disabled={studiedCardIds.length === 0}
              className={`flex-1 py-2.5 px-3.5 rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                studiedCardIds.length > 0
                  ? 'bg-[#ea6a12] hover:bg-[#d45b0b] text-white cursor-pointer'
                  : 'bg-slate-100 dark:bg-white/5 text-slate-400 cursor-not-allowed'
              }`}
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Iniciar repaso ({studiedCardIds.length})
            </button>
            {onOpenContextualReading && (
              <button
                type="button"
                onClick={onOpenContextualReading}
                disabled={studiedCardIds.length === 0}
                className={`py-2.5 px-4 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 border transition-colors whitespace-nowrap ${
                  studiedCardIds.length > 0
                    ? 'bg-white dark:bg-[#1b1f28] border-slate-300 dark:border-white/15 text-slate-800 dark:text-[#f2f4f7] hover:bg-slate-50 dark:hover:bg-[#232834] cursor-pointer'
                    : 'bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/8 text-slate-400 cursor-not-allowed'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5 text-[#ea6a12] dark:text-[#fb923c]" />
                Generar lectura
              </button>
            )}
          </div>
        </div>
      </div>

      {/* DIÁLOGO MODAL DE REPASO */}
      {isDayReviewOpen && currentReviewCard && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            className={`rounded-3xl shadow-2xl border max-w-2xl w-full overflow-hidden flex flex-col max-h-[92vh] animate-panel-enter ${
              isDarkMode
                ? 'bg-[#15181f] border-white/10 text-[#f2f4f7]'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div
              className={`px-6 py-4 border-b flex items-center justify-between gap-3 ${
                isDarkMode ? 'bg-[#11141a] border-white/10' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                  <Lock className="h-3 w-3" />
                  Modo seguro · 0 cambios
                </span>
                <span aria-hidden="true" className="opacity-40">·</span>
                <span className="font-medium opacity-80">{currentReviewCard.deckName}</span>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsDarkMode(!isDarkMode)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 transition-colors cursor-pointer ${
                    isDarkMode
                      ? 'bg-[#1c2029] border-white/10 text-[#fbbf24] hover:bg-[#242936]'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                  title={isDarkMode ? 'Cambiar a fondo claro' : 'Cambiar a fondo oscuro'}
                >
                  {isDarkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5 text-[#ea6a12]" />}
                  <span className="text-[11px] font-medium hidden sm:inline">
                    {isDarkMode ? 'Oscuro' : 'Claro'}
                  </span>
                </button>

                <span className="text-xs font-mono tabular-nums font-semibold opacity-80">
                  {sessionIndex + 1} / {studiedCards.length}
                </span>

                <button
                  type="button"
                  onClick={() => setIsDayReviewOpen(false)}
                  className="opacity-65 hover:opacity-100 p-1 rounded-md transition-opacity cursor-pointer"
                  title="Cerrar sesión (Esc)"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div
              className={`p-8 overflow-y-auto flex-1 flex flex-col justify-center items-center text-center min-h-[340px] ${
                isDarkMode ? 'bg-[#15181f]' : 'bg-white'
              }`}
            >
              <div className="max-w-lg w-full space-y-3">
                <span className="text-xs font-medium opacity-55 block">Pregunta</span>

                <div
                  className="text-2xl md:text-3xl font-semibold leading-relaxed tracking-tight"
                  dangerouslySetInnerHTML={{
                    __html: renderClozeText(
                      currentReviewCard.front,
                      currentReviewCard.clozeOrdinal || 1,
                      isAnswerRevealed
                    ),
                  }}
                />

                {currentReviewCard.pronunciation && (
                  <div className="flex items-center justify-center gap-2.5 pt-1">
                    <span className="font-mono text-sm font-medium text-emerald-700 dark:text-emerald-400">
                      {currentReviewCard.pronunciation}
                    </span>
                    <button
                      type="button"
                      onClick={() => speakText(currentReviewCard.audioText || currentReviewCard.front)}
                      className="p-2 rounded-lg bg-[#ea6a12]/15 text-[#ea6a12] dark:text-[#fb923c] hover:bg-[#ea6a12]/25 transition-colors cursor-pointer"
                      title="Escuchar pronunciación"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {currentReviewCard.audioLabel && !currentReviewCard.pronunciation && (
                  <div className="mt-2 flex items-center justify-center">
                    <button
                      type="button"
                      onClick={() => speakText(currentReviewCard.audioText || currentReviewCard.front)}
                      className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#ea6a12] text-white hover:bg-[#d45b0b] flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      {audioPlayed ? 'Reproducido' : `Reproducir: ${currentReviewCard.audioLabel}`}
                    </button>
                  </div>
                )}
              </div>

              {isAnswerRevealed && (
                <div
                  className={`max-w-lg w-full mt-6 pt-6 border-t border-dashed animate-panel-enter ${
                    isDarkMode ? 'border-white/15' : 'border-slate-200'
                  }`}
                >
                  <span className="text-xs font-semibold text-[#ea6a12] dark:text-[#fb923c] block mb-2">
                    Respuesta
                  </span>

                  <div
                    className="text-lg md:text-xl font-normal leading-relaxed text-left max-w-md mx-auto"
                    dangerouslySetInnerHTML={{ __html: currentReviewCard.back }}
                  />

                  {currentReviewCard.example && (
                    <div
                      className={`mt-4 p-3.5 rounded-xl text-left text-xs ${
                        isDarkMode
                          ? 'bg-[#1c2029] border border-white/10 text-[#d0d5dd]'
                          : 'bg-slate-50 border border-slate-200 text-slate-700'
                      }`}
                    >
                      <span className="font-semibold block mb-1 text-[#d45b0b] dark:text-[#fbbf24]">
                        Ejemplo en contexto
                      </span>
                      <div dangerouslySetInnerHTML={{ __html: currentReviewCard.example }} />
                    </div>
                  )}

                  <div className="mt-5 flex items-center justify-center gap-3">
                    <span className="text-xs opacity-60">Autoevaluación:</span>
                    <button
                      type="button"
                      onClick={() => setMentalFeedback({ ...mentalFeedback, [currentReviewCard.id]: 'good' })}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        mentalFeedback[currentReviewCard.id] === 'good'
                          ? 'bg-emerald-600 text-white'
                          : isDarkMode
                          ? 'bg-[#1c2029] text-emerald-300 hover:bg-[#242a35]'
                          : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      <ThumbsUp className="h-3 w-3" /> Recordada
                    </button>
                    <button
                      type="button"
                      onClick={() => setMentalFeedback({ ...mentalFeedback, [currentReviewCard.id]: 'hard' })}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        mentalFeedback[currentReviewCard.id] === 'hard'
                          ? 'bg-[#ea6a12] text-white'
                          : isDarkMode
                          ? 'bg-[#1c2029] text-amber-300 hover:bg-[#242a35]'
                          : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                      }`}
                    >
                      <Meh className="h-3 w-3" /> Me costó
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div
              className={`px-6 py-4 border-t flex items-center justify-between gap-3 ${
                isDarkMode ? 'bg-[#11141a] border-white/10' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <button
                type="button"
                onClick={handlePrev}
                disabled={sessionIndex === 0}
                className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                  sessionIndex > 0
                    ? isDarkMode
                      ? 'border-white/15 text-[#d0d5dd] hover:bg-white/5 cursor-pointer'
                      : 'border-slate-300 text-slate-700 hover:bg-white cursor-pointer'
                    : 'opacity-40 cursor-not-allowed border-transparent'
                }`}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Anterior
              </button>

              <button
                type="button"
                onClick={handleMainAction}
                className="px-6 py-2.5 rounded-xl font-semibold text-xs bg-[#ea6a12] hover:bg-[#d45b0b] text-white flex items-center gap-2 transition-colors cursor-pointer"
              >
                {!isAnswerRevealed ? (
                  <>Mostrar respuesta (Espacio)</>
                ) : sessionIndex < studiedCards.length - 1 ? (
                  <>
                    Siguiente tarjeta
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    Finalizar sesión
                    <CheckCircle className="h-3.5 w-3.5" />
                  </>
                )}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleNext}
                  disabled={sessionIndex === studiedCards.length - 1}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                    sessionIndex < studiedCards.length - 1
                      ? isDarkMode
                        ? 'border-white/15 text-[#d0d5dd] hover:bg-white/5 cursor-pointer'
                        : 'border-slate-300 text-slate-700 hover:bg-white cursor-pointer'
                      : 'opacity-40 cursor-not-allowed border-transparent'
                  }`}
                >
                  Siguiente
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CARGAR MAZO (.apkg / .txt) */}
      {isDeckModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#15181f] rounded-2xl shadow-2xl border border-slate-200 dark:border-white/10 max-w-xl w-full p-6 animate-panel-enter space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <BookOpen className="h-5 w-5 text-[#ea6a12] dark:text-[#fb923c]" />
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-[#f2f4f7]">
                    Cargar mazo para el simulador
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-[#949ba8]">
                    Compatible con <strong>.apkg</strong> y notas en texto plano <strong>.txt / .tsv</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsDeckModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex border-b border-slate-200 dark:border-white/10 gap-4 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setImportMode('upload')}
                className={`pb-2.5 border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
                  importMode === 'upload'
                    ? 'border-[#ea6a12] text-[#ea6a12] dark:text-[#fb923c]'
                    : 'border-transparent text-slate-500 dark:text-[#949ba8] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <UploadCloud className="h-4 w-4" />
                Subir archivo
              </button>
              <button
                type="button"
                onClick={() => setImportMode('paste')}
                className={`pb-2.5 border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
                  importMode === 'paste'
                    ? 'border-[#ea6a12] text-[#ea6a12] dark:text-[#fb923c]'
                    : 'border-transparent text-slate-500 dark:text-[#949ba8] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <FileText className="h-4 w-4" />
                Pegar texto
              </button>
              <button
                type="button"
                onClick={() => setImportMode('preset')}
                className={`pb-2.5 border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
                  importMode === 'preset'
                    ? 'border-[#ea6a12] text-[#ea6a12] dark:text-[#fb923c]'
                    : 'border-transparent text-slate-500 dark:text-[#949ba8] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Sparkles className="h-4 w-4" />
                Mazos de ejemplo
              </button>
            </div>

            {importMode === 'upload' && (
              <div className="space-y-4">
                <div className="bg-slate-50 dark:bg-[#1b1f28] p-3.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs text-slate-700 dark:text-[#d0d5dd] space-y-1.5">
                  <div className="font-semibold flex items-center gap-1.5 text-[#d45b0b] dark:text-[#fbbf24]">
                    <Info className="h-3.5 w-3.5 shrink-0" />
                    ¿Qué formato conviene exportar?
                  </div>
                  <ul className="list-disc list-inside space-y-1 text-[11px] text-slate-600 dark:text-[#949ba8] pl-1">
                    <li>
                      <strong>.txt / .tsv (Recomendado):</strong> En Anki: <em>Archivo → Exportar → Notas en texto plano</em>.
                    </li>
                    <li>
                      <strong>.apkg:</strong> Paquete oficial exportado desde Anki Desktop.
                    </li>
                  </ul>
                </div>

                <div className="border-2 border-dashed border-slate-300 dark:border-white/15 rounded-xl p-6 text-center hover:border-[#ea6a12] transition-colors bg-slate-50 dark:bg-[#1b1f28]">
                  <UploadCloud className="h-8 w-8 text-slate-400 mx-auto mb-2" />
                  <label className="block text-xs font-bold text-slate-800 dark:text-[#f2f4f7] mb-1 cursor-pointer">
                    Haz clic para seleccionar tu archivo (.apkg o .txt)
                    <input
                      type="file"
                      accept=".apkg,.txt,.tsv,.csv,.json"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                  <p className="text-[11px] text-slate-500 dark:text-[#949ba8]">
                    Admite .apkg, .txt, .tsv, .csv
                  </p>
                </div>

                {isProcessingFile && (
                  <div className="text-center py-2 text-xs text-[#ea6a12] dark:text-[#fb923c] font-semibold">
                    Procesando archivo...
                  </div>
                )}

                {uploadedNotice && (
                  <div className="bg-amber-50 dark:bg-amber-950/40 p-4 rounded-xl border border-amber-200 dark:border-amber-700/40 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                    <div className="font-bold flex items-center gap-1.5">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      Formato moderno detectado (.apkg v3)
                    </div>
                    <p className="text-[12px] leading-relaxed">{uploadedNotice}</p>
                  </div>
                )}

                {uploadedFileInfo && parsedCardsFromUpload && parsedCardsFromUpload.length > 0 && (
                  <div className="space-y-3">
                    <div className="bg-emerald-50 dark:bg-emerald-950/40 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-700/40 text-xs flex items-center justify-between gap-3">
                      <div>
                        <span className="font-bold text-emerald-900 dark:text-emerald-300 block">
                          Archivo &quot;{uploadedFileInfo.name}&quot; listo
                        </span>
                        <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                          {uploadedFileInfo.format} · {uploadedFileInfo.count} tarjetas
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={applyUploadedCards}
                        className="px-3.5 py-2 bg-[#ea6a12] hover:bg-[#d45b0b] text-white font-semibold rounded-lg text-xs cursor-pointer flex items-center gap-1 whitespace-nowrap"
                      >
                        <Check className="h-3.5 w-3.5" /> Cargar hoy
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {importMode === 'paste' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 dark:text-[#949ba8]">
                  Formato por línea: <code>Pregunta [TAB] Respuesta [TAB] Pronunciación [TAB] Ejemplo</code>
                </p>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#d0d5dd] mb-1">
                    Nombre del mazo
                  </label>
                  <input
                    type="text"
                    value={customDeckName}
                    onChange={(e) => setCustomDeckName(e.target.value)}
                    className="w-full text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1b1f28] text-slate-900 dark:text-[#f2f4f7] p-2.5 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#d0d5dd] mb-1">
                    Tarjetas (una por línea)
                  </label>
                  <textarea
                    rows={5}
                    value={customDeckText}
                    onChange={(e) => setCustomDeckText(e.target.value)}
                    className="w-full text-xs font-mono rounded-xl border border-slate-300 dark:border-white/15 p-2.5 bg-slate-50 dark:bg-[#1b1f28] text-slate-900 dark:text-[#f2f4f7]"
                    placeholder="Palabra [TAB] Definición [TAB] Pronunciación [TAB] Ejemplo"
                  />
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={handleImportCustomDeck}
                    className="px-5 py-2 rounded-xl text-xs font-semibold bg-[#ea6a12] hover:bg-[#d45b0b] text-white cursor-pointer flex items-center gap-1.5"
                  >
                    <Check className="h-4 w-4" />
                    Cargar y estudiar hoy
                  </button>
                </div>
              </div>
            )}

            {importMode === 'preset' && (
              <div className="space-y-2.5">
                <p className="text-xs text-slate-600 dark:text-[#949ba8]">
                  Elige un mazo de ejemplo para probar el simulador y la lectura contextual:
                </p>

                <button
                  type="button"
                  onClick={() => {
                    setCustomDeckName('4000 Essential English Words');
                    setCustomDeckText(
                      'comprehensive\tComplete; including all or nearly all elements or aspects.\t/ˌkɑːm.prɪˈhen.sɪv/\tThe company conducted a comprehensive review of its security.\nimpeccable\tIn accordance with the highest standards; faultless.\t/ɪmˈpek.ə.bəl/\tHer English grammar and accent are impeccable.\nresilient\tAble to withstand or recover quickly from difficult conditions.\t/rɪˈzɪl.jənt/\tCommunities proved resilient after the severe storm.'
                    );
                    setImportMode('paste');
                  }}
                  className="w-full text-left p-3.5 rounded-xl bg-slate-50 dark:bg-[#1b1f28] border border-slate-200 dark:border-white/10 hover:border-[#ea6a12] transition-colors cursor-pointer"
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-[#f2f4f7]">
                    4000 Essential English Words
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-[#949ba8] mt-0.5">
                    Vocabulario en inglés con fonética IPA y oraciones de ejemplo.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCustomDeckName('MINADO Vocabulario Japonés');
                    setCustomDeckText(
                      '<ruby>挑戦<rt>ちょうせん</rt></ruby>\tDesafío, reto.\tchōsen\t<ruby>新<rt>あたら</rt></ruby>しい<ruby>仕事<rt>しごと</rt></ruby>に<ruby>挑戦<rt>ちょうせん</rt></ruby>する。\n<ruby>感謝<rt>かんしゃ</rt></ruby>\tGratitud, agradecimiento.\tkansha\t<ruby>心<rt>こころ</rt></ruby>から<ruby>感謝<rt>かんしゃ</rt></ruby>いたします。'
                    );
                    setImportMode('paste');
                  }}
                  className="w-full text-left p-3.5 rounded-xl bg-slate-50 dark:bg-[#1b1f28] border border-slate-200 dark:border-white/10 hover:border-[#ea6a12] transition-colors cursor-pointer"
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-[#f2f4f7]">
                    MINADO Vocabulario Japonés
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-[#949ba8] mt-0.5">
                    Kanji con lectura furigana sobrepuesta y audio.
                  </div>
                </button>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setIsDeckModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-[#949ba8] hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
