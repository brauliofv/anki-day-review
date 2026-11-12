import React, { useState, useEffect, useMemo } from 'react';
import {
  AnkiCard,
  RevlogRecord,
  calculateDayCutoffMs,
  getStudiedCardsToday,
  renderClozeText,
  computeIntegrityDigest,
  importLightweightDeck,
  parseApkgOrTextDeck,
} from '../utils/dayReviewEngine';
import {
  Play,
  RotateCcw,
  CheckCircle,
  HelpCircle,
  Volume2,
  Calendar,
  Clock,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  X,
  AlertCircle,
  Lock,
  Layers,
  Check,
  Moon,
  Sun,
  UploadCloud,
  BookOpen,
  ThumbsUp,
  Meh,
  Eye,
  FileText,
  FileCode,
  Info
} from 'lucide-react';

interface ReviewSimulatorProps {
  cards: AnkiCard[];
  revlog: RevlogRecord[];
  onCardsChange: (cards: AnkiCard[]) => void;
  onRevlogChange: (revlog: RevlogRecord[]) => void;
  rolloverHour: number;
  onRolloverHourChange: (hour: number) => void;
  onAuditSessionTriggered: () => void;
}

export const ReviewSimulator: React.FC<ReviewSimulatorProps> = ({
  cards,
  revlog,
  onCardsChange,
  onRevlogChange,
  rolloverHour,
  onRolloverHourChange,
  onAuditSessionTriggered,
}) => {
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(() => Date.now());
  const [isDayReviewOpen, setIsDayReviewOpen] = useState(false);
  const [reviewOrder, setReviewOrder] = useState<'chronological' | 'reverse' | 'random'>('chronological');

  // Estado del repaso adicional (efímero en memoria)
  const [sessionIndex, setSessionIndex] = useState(0);
  const [isAnswerRevealed, setIsAnswerRevealed] = useState(false);
  const [audioPlayed, setAudioPlayed] = useState(false);

  // Modo visual de Anki en el diálogo (Oscuro o Claro)
  const [isDarkMode, setIsDarkMode] = useState(true);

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

  // Cálculo del inicio del día de estudio
  const dayCutoffMs = useMemo(() => {
    return calculateDayCutoffMs(currentTimeMs, rolloverHour);
  }, [currentTimeMs, rolloverHour]);

  // Lista de tarjetas estudiadas hoy
  const studiedCardIds = useMemo(() => {
    return getStudiedCardsToday(revlog, dayCutoffMs, reviewOrder);
  }, [revlog, dayCutoffMs, reviewOrder]);

  const studiedCards = useMemo(() => {
    const cardMap = new Map(cards.map((c) => [c.id, c]));
    return studiedCardIds.map((id) => cardMap.get(id)).filter(Boolean) as AnkiCard[];
  }, [studiedCardIds, cards]);

  const currentReviewCard = studiedCards[sessionIndex] || null;

  // Manejo de teclado para el diálogo de repaso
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

  // Reproductor de pronunciación y audio con síntesis de voz Web API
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

  // Manejo de carga de archivo (.apkg o .txt / .tsv)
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
        format: result.format
      });
      setUploadedNotice(result.userNotice || null);
      setParsedCardsFromUpload(result.cards);
      setCustomDeckName(result.deckName);
    } catch (err) {
      console.error("Error al procesar archivo:", err);
    } finally {
      setIsProcessingFile(false);
    }
  };

  // Aplicar las tarjetas procesadas desde archivo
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
    setOfficialStudyMessage(`¡Se cargaron ${parsedCardsFromUpload.length} tarjetas de "${customDeckName}" (${uploadedFileInfo?.format}) y ya están listas para repasar hoy!`);
    setTimeout(() => setOfficialStudyMessage(null), 5000);
  };

  // Importar desde texto pegado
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
    setOfficialStudyMessage(`¡Se cargaron ${imported.length} tarjetas de "${customDeckName}" y ya están listas para repasar hoy!`);
    setTimeout(() => setOfficialStudyMessage(null), 5000);
  };

  // Simular estudio oficial de Anki (agrega a revlog y actualiza programación)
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

    setOfficialStudyMessage(`¡Estudiada oficialmente con "${easeLabels[ease as keyof typeof easeLabels]}"! Ahora aparece en el conjunto diario.`);
    setTimeout(() => setOfficialStudyMessage(null), 4000);
  };

  const formattedCutoff = useMemo(() => {
    const d = new Date(dayCutoffMs);
    return `${d.toLocaleDateString()} a las ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }, [dayCutoffMs]);

  return (
    <div className="space-y-6">
      {/* Barra de control de tiempo y corte de día */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <span className="text-xs font-semibold text-blue-600 uppercase tracking-wider flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              Determinación del Día de Estudio de Anki
            </span>
            <h2 className="text-lg font-bold text-slate-900 mt-0.5">
              Control de Rollover & Conjunto Diario
            </h2>
            <p className="text-xs text-slate-500 mt-1 max-w-2xl">
              Anki fija el inicio del día a la hora de <strong>rollover</strong> (por defecto 04:00 AM). Las tarjetas estudiadas después de esta hora forman el conjunto disponible para repasos adicionales seguros.
            </p>
          </div>

          {/* Acciones principales: Cargar mazo y Repasar */}
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setIsDeckModalOpen(true)}
              className="px-3.5 py-2.5 rounded-lg border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
            >
              <UploadCloud className="h-3.5 w-3.5 text-blue-600" />
              Cargar Mazo (.apkg / .txt)
            </button>

            <button
              onClick={handleStartReview}
              disabled={studiedCardIds.length === 0}
              className={`px-5 py-2.5 rounded-lg font-semibold text-sm flex items-center gap-2 shadow-xs transition-all ${
                studiedCardIds.length > 0
                  ? 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer hover:shadow-md'
                  : 'bg-slate-100 text-slate-400 cursor-not-allowed'
              }`}
            >
              <Play className="h-4 w-4 fill-current" />
              Repasar tarjetas de hoy
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                  studiedCardIds.length > 0 ? 'bg-blue-800 text-white' : 'bg-slate-200 text-slate-500'
                }`}
              >
                {studiedCardIds.length}
              </span>
            </button>
          </div>
        </div>

        {/* Ajustes interactivos de hora y rollover */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 text-xs">
          <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
            <div className="flex justify-between items-center mb-1">
              <span className="font-semibold text-slate-700">Hora de Rollover (Anki):</span>
              <span className="font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded">
                {String(rolloverHour).padStart(2, '0')}:00 AM
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="23"
              value={rolloverHour}
              onChange={(e) => onRolloverHourChange(parseInt(e.target.value, 10))}
              className="w-full accent-blue-600 cursor-pointer"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Ajuste idéntico a Preferencias de Anki: &quot;Próximo día a las {rolloverHour}:00&quot;
            </p>
          </div>

          <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
            <span className="font-semibold text-slate-700 block mb-1">Corte de estudio actual:</span>
            <div className="font-mono text-slate-900 bg-white px-2.5 py-1 rounded border border-slate-200 text-xs font-semibold">
              {formattedCutoff}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Solo las tarjetas estudiadas a partir de esta marca entran en el repaso de hoy.
            </p>
          </div>

          <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
            <span className="font-semibold text-slate-700 block mb-1">Orden de presentación:</span>
            <div className="flex gap-1.5">
              {(['chronological', 'reverse', 'random'] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => setReviewOrder(mode)}
                  className={`flex-1 py-1 px-1.5 rounded text-[11px] font-medium border text-center ${
                    reviewOrder === mode
                      ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {mode === 'chronological' ? 'Cronológico' : mode === 'reverse' ? 'Inverso' : 'Aleatorio'}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Tarjetas únicas estudiadas hoy: <strong>{studiedCardIds.length}</strong>
            </p>
          </div>
        </div>
      </div>

      {/* Panel de simulación de estudio oficial vs Anki Day Review */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Columna Izquierda: Simular sesión oficial en Anki */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Sesión Oficial de Anki
              </span>
              <h3 className="text-base font-bold text-slate-900">
                1. Simular estudio normal en Anki
              </h3>
            </div>
            <span className="text-xs px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-200 rounded-md font-medium">
              Escribe en revlog y planificador
            </span>
          </div>

          <p className="text-xs text-slate-600 mt-3">
            Para poder realizar un repaso adicional diario, primero deben existir tarjetas que hayan sido estudiadas hoy en Anki. Selecciona una tarjeta y califícala:
          </p>

          <div className="mt-4 space-y-3">
            <label className="block text-xs font-semibold text-slate-700">
              Seleccionar tarjeta a estudiar en Anki:
            </label>
            <select
              value={selectedOfficialCardId}
              onChange={(e) => setSelectedOfficialCardId(parseInt(e.target.value, 10))}
              className="w-full text-xs rounded-lg border-slate-200 bg-slate-50 p-2 font-medium text-slate-900 focus:bg-white focus:border-blue-500"
            >
              {cards.map((c) => {
                const isStudied = studiedCardIds.includes(c.id);
                return (
                  <option key={c.id} value={c.id}>
                    [{c.deckName}] {c.front.replace(/<[^>]*>?/gm, '').slice(0, 45)}...{' '}
                    {isStudied ? '✓ (Ya estudiada hoy)' : '• (Pendiente hoy)'}
                  </option>
                );
              })}
            </select>

            {/* Tarjeta seleccionada preview */}
            {(() => {
              const card = cards.find((c) => c.id === selectedOfficialCardId);
              if (!card) return null;
              return (
                <div className="bg-slate-50 rounded-lg p-3 border border-slate-200 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-blue-600">{card.deckName}</span>
                    {card.pronunciation && (
                      <span className="text-[11px] font-mono text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                        {card.pronunciation}
                      </span>
                    )}
                  </div>
                  <div
                    className="font-medium text-slate-800"
                    dangerouslySetInnerHTML={{ __html: renderClozeText(card.front, card.clozeOrdinal || 1, false) }}
                  />
                  {card.definition && (
                    <div className="text-[11px] text-slate-500 italic">
                      {card.definition}
                    </div>
                  )}
                  <div className="text-slate-500 text-[11px] flex gap-3 border-t border-slate-200 pt-2">
                    <span>Intervalo actual: <strong>{card.ivl}d</strong></span>
                    <span>Factor facilidad: <strong>{(card.factor / 10).toFixed(0)}%</strong></span>
                    <span>Repeticiones: <strong>{card.reps}</strong></span>
                  </div>
                </div>
              );
            })()}

            {/* Botones oficiales de Anki */}
            <div>
              <span className="text-[11px] font-semibold text-slate-700 block mb-1.5">
                Emitir calificación oficial de Anki:
              </span>
              <div className="grid grid-cols-4 gap-2">
                <button
                  onClick={() => handleSimulateOfficialReview(1)}
                  className="py-2 px-1 text-xs font-semibold rounded bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition-colors"
                >
                  Again (1)
                </button>
                <button
                  onClick={() => handleSimulateOfficialReview(2)}
                  className="py-2 px-1 text-xs font-semibold rounded bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition-colors"
                >
                  Hard (2)
                </button>
                <button
                  onClick={() => handleSimulateOfficialReview(3)}
                  className="py-2 px-1 text-xs font-semibold rounded bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 transition-colors"
                >
                  Good (3)
                </button>
                <button
                  onClick={() => handleSimulateOfficialReview(4)}
                  className="py-2 px-1 text-xs font-semibold rounded bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100 transition-colors"
                >
                  Easy (4)
                </button>
              </div>
            </div>

            {officialStudyMessage && (
              <div className="bg-emerald-50 text-emerald-800 p-2.5 rounded-lg border border-emerald-200 text-xs flex items-center gap-2">
                <CheckCircle className="h-4 w-4 shrink-0 text-emerald-600" />
                {officialStudyMessage}
              </div>
            )}
          </div>
        </div>

        {/* Columna Derecha: Tarjetas disponibles para repaso adicional */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <span className="text-[11px] font-semibold text-emerald-600 uppercase tracking-wider flex items-center gap-1">
                  <Lock className="h-3 w-3" /> Modo Seguro
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  2. Conjunto Diario de Anki Day Review
                </h3>
              </div>
              <span className="text-xs px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-md font-medium">
                0 cambios a FSRS / SM-2
              </span>
            </div>

            <p className="text-xs text-slate-600 mt-3">
              Tarjetas únicas estudiadas desde las {String(rolloverHour).padStart(2, '0')}:00 de hoy. Se muestran con su pronunciación, formato, audio y ejemplos idénticos a Anki.
            </p>

            <div className="mt-4 space-y-2">
              {studiedCards.length === 0 ? (
                <div className="text-center py-8 bg-slate-50 rounded-lg border border-dashed border-slate-300">
                  <AlertCircle className="h-6 w-6 text-slate-400 mx-auto mb-2" />
                  <p className="text-xs font-semibold text-slate-700">
                    Todavía no se han estudiado tarjetas durante el día de hoy
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 max-w-sm mx-auto">
                    Usa el panel izquierdo o el botón &quot;Cargar Mazo (.apkg / .txt)&quot; arriba para poblar el conjunto de hoy.
                  </p>
                </div>
              ) : (
                <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                  {studiedCards.map((card, idx) => (
                    <div
                      key={card.id}
                      className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100/80 transition-colors flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="h-5 w-5 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-[10px] shrink-0">
                          {idx + 1}
                        </span>
                        <div className="truncate">
                          <span
                            className="font-semibold text-slate-800 block truncate"
                            dangerouslySetInnerHTML={{
                              __html: renderClozeText(card.front, card.clozeOrdinal || 1, false)
                            }}
                          />
                          <div className="flex items-center gap-2 text-[10px] text-slate-500">
                            <span>{card.deckName}</span>
                            {card.pronunciation && (
                              <span className="text-emerald-700 font-mono">{card.pronunciation}</span>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-medium text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded shrink-0">
                        Listo para repasar
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 mt-4 flex gap-2">
            <button
              onClick={handleStartReview}
              disabled={studiedCardIds.length === 0}
              className={`flex-1 py-2.5 rounded-lg font-bold text-xs flex items-center justify-center gap-2 transition-all ${
                studiedCardIds.length > 0
                  ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs cursor-pointer'
                  : 'bg-slate-100 text-slate-400 cursor-not-allowed'
              }`}
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Iniciar Repaso Adicional ({studiedCardIds.length} tarjetas)
            </button>
          </div>
        </div>
      </div>

      {/* DIÁLOGO MODAL: REPLICACIÓN EXACTA DE LA VENTANA DE ANKI DAY REVIEW */}
      {isDayReviewOpen && currentReviewCard && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            className={`rounded-2xl shadow-2xl border max-w-2xl w-full overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in duration-150 ${
              isDarkMode
                ? 'bg-[#2f2f2f] border-zinc-700 text-zinc-100'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            {/* Header del modal con interruptor de Dark/Light Mode */}
            <div
              className={`px-6 py-3.5 border-b flex items-center justify-between ${
                isDarkMode ? 'bg-[#272727] border-zinc-700' : 'bg-slate-50 border-slate-100'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-950/80 text-emerald-300 border border-emerald-600">
                  <Lock className="h-3 w-3" />
                  MODO REPASO SEGURO (0 CAMBIOS A FSRS/SM-2)
                </span>
                <span className="text-xs font-semibold opacity-75">
                  [{currentReviewCard.deckName}]
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                {/* Conmutador de Tema Claro / Oscuro para verificar cómo se ve en Anki */}
                <button
                  onClick={() => setIsDarkMode(!isDarkMode)}
                  className={`p-1.5 rounded-lg border text-xs flex items-center gap-1 transition-colors ${
                    isDarkMode
                      ? 'bg-zinc-800 border-zinc-600 text-zinc-200 hover:bg-zinc-700'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                  title={isDarkMode ? 'Cambiar a Modo Claro' : 'Cambiar a Modo Oscuro'}
                >
                  {isDarkMode ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5 text-blue-600" />}
                  <span className="text-[11px] font-medium hidden sm:inline">
                    {isDarkMode ? 'Tema Oscuro (Anki)' : 'Tema Claro'}
                  </span>
                </button>

                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded-md border ${
                    isDarkMode
                      ? 'bg-zinc-800 border-zinc-600 text-zinc-300'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  {sessionIndex + 1} de {studiedCards.length}
                </span>

                <button
                  onClick={() => setIsDayReviewOpen(false)}
                  className="opacity-60 hover:opacity-100 p-1 rounded-md transition-opacity"
                  title="Cerrar sesión (Esc)"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Contenedor de la tarjeta (renderizado fiel al webview nativo de Anki) */}
            <div
              className={`p-8 overflow-y-auto flex-1 flex flex-col justify-center items-center text-center min-h-[340px] ${
                isDarkMode ? 'bg-[#2f2f2f]' : 'bg-[#ffffff]'
              }`}
            >
              {/* Cara Frontal (Pregunta) */}
              <div className="max-w-lg w-full space-y-3">
                <span className="text-[11px] font-bold opacity-50 uppercase tracking-widest block">
                  Pregunta
                </span>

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

                {/* Pronunciación fonética IPA */}
                {currentReviewCard.pronunciation && (
                  <div className="flex items-center justify-center gap-2">
                    <span className="font-mono text-base font-medium text-emerald-400 bg-emerald-950/40 px-3 py-1 rounded-full border border-emerald-800/60 inline-flex items-center gap-1.5">
                      {currentReviewCard.pronunciation}
                    </span>
                    <button
                      onClick={() => speakText(currentReviewCard.audioText || currentReviewCard.front)}
                      className="p-1.5 rounded-full bg-blue-600/20 text-blue-400 hover:bg-blue-600/30 transition-colors cursor-pointer"
                      title="Escuchar pronunciación"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {/* Botón de reproducción de audio nativo de Anki */}
                {currentReviewCard.audioLabel && !currentReviewCard.pronunciation && (
                  <div className="mt-2 flex items-center justify-center">
                    <button
                      onClick={() => speakText(currentReviewCard.audioText || currentReviewCard.front)}
                      className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      {audioPlayed ? 'Reproducido (Audio OK)' : `Reproducir: ${currentReviewCard.audioLabel}`}
                    </button>
                  </div>
                )}
              </div>

              {/* Cara Posterior (Respuesta) */}
              {isAnswerRevealed && (
                <div
                  className={`max-w-lg w-full mt-6 pt-6 border-t-2 border-dashed animate-in fade-in slide-in-from-top-2 duration-200 ${
                    isDarkMode ? 'border-zinc-700' : 'border-blue-200'
                  }`}
                >
                  <span className="text-[11px] font-bold text-blue-400 uppercase tracking-widest block mb-2">
                    Respuesta
                  </span>

                  <div
                    className="text-lg md:text-xl font-normal leading-relaxed text-left max-w-md mx-auto"
                    dangerouslySetInnerHTML={{ __html: currentReviewCard.back }}
                  />

                  {/* Ejemplo de uso en contexto */}
                  {currentReviewCard.example && (
                    <div
                      className={`mt-4 p-3 rounded-lg text-left text-xs italic ${
                        isDarkMode ? 'bg-zinc-800/80 border border-zinc-700' : 'bg-blue-50/60 border border-blue-100 text-slate-700'
                      }`}
                    >
                      <span className="font-semibold not-italic block mb-1 text-blue-400">Ejemplo en contexto:</span>
                      <div dangerouslySetInnerHTML={{ __html: currentReviewCard.example }} />
                    </div>
                  )}

                  {/* Widget de Autoevaluación Mental (Formativo, sin registro en Anki) */}
                  <div className="mt-5 flex items-center justify-center gap-3">
                    <span className="text-xs opacity-60">Autoevaluación:</span>
                    <button
                      onClick={() => setMentalFeedback({ ...mentalFeedback, [currentReviewCard.id]: 'good' })}
                      className={`px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1 transition-all ${
                        mentalFeedback[currentReviewCard.id] === 'good'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : isDarkMode
                          ? 'bg-zinc-800 text-emerald-300 hover:bg-zinc-700'
                          : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      <ThumbsUp className="h-3 w-3" /> Recordada
                    </button>
                    <button
                      onClick={() => setMentalFeedback({ ...mentalFeedback, [currentReviewCard.id]: 'hard' })}
                      className={`px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1 transition-all ${
                        mentalFeedback[currentReviewCard.id] === 'hard'
                          ? 'bg-amber-600 text-white shadow-xs'
                          : isDarkMode
                          ? 'bg-zinc-800 text-amber-300 hover:bg-zinc-700'
                          : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                      }`}
                    >
                      <Meh className="h-3 w-3" /> Me costó
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Controles inferiores (SIN BOTONES AGAIN/HARD/GOOD/EASY DE ANKI) */}
            <div
              className={`px-6 py-4 border-t flex items-center justify-between gap-3 ${
                isDarkMode ? 'bg-[#272727] border-zinc-700' : 'bg-white border-slate-100'
              }`}
            >
              <button
                onClick={handlePrev}
                disabled={sessionIndex === 0}
                className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-all ${
                  sessionIndex > 0
                    ? isDarkMode
                      ? 'border-zinc-600 text-zinc-300 hover:bg-zinc-800 cursor-pointer'
                      : 'border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer'
                    : 'opacity-40 cursor-not-allowed border-transparent'
                }`}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Anterior (←)
              </button>

              <button
                onClick={handleMainAction}
                className="px-6 py-2.5 rounded-lg font-bold text-xs bg-blue-600 hover:bg-blue-700 text-white shadow-xs hover:shadow-md flex items-center gap-2 transition-all cursor-pointer"
              >
                {!isAnswerRevealed ? (
                  <>
                    Mostrar respuesta (Espacio)
                  </>
                ) : sessionIndex < studiedCards.length - 1 ? (
                  <>
                    Siguiente tarjeta (Espacio)
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    Finalizar repaso adicional
                    <CheckCircle className="h-3.5 w-3.5" />
                  </>
                )}
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleNext}
                  disabled={sessionIndex === studiedCards.length - 1}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-all ${
                    sessionIndex < studiedCards.length - 1
                      ? isDarkMode
                        ? 'border-zinc-600 text-zinc-300 hover:bg-zinc-800 cursor-pointer'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer'
                      : 'opacity-40 cursor-not-allowed border-transparent'
                  }`}
                >
                  Siguiente (→)
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>

                <button
                  onClick={() => setIsDayReviewOpen(false)}
                  className="px-3 py-2 text-xs font-medium opacity-60 hover:opacity-100 transition-opacity"
                >
                  Salir (Esc)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CARGAR O PROBAR MAZO LIGERO (.apkg O .txt) */}
      {isDeckModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full p-6 animate-in fade-in zoom-in duration-150 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-blue-600" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Cargar Mazo para Pruebas en el Simulador
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Soporta archivos <strong>.apkg</strong> y notas en texto plano <strong>.txt / .tsv</strong>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsDeckModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Pestañas de modo de carga */}
            <div className="flex border-b border-slate-200 gap-4 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setImportMode('upload')}
                className={`pb-2 border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
                  importMode === 'upload'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <UploadCloud className="h-4 w-4" />
                Subir Archivo (.apkg o .txt)
              </button>
              <button
                type="button"
                onClick={() => setImportMode('paste')}
                className={`pb-2 border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
                  importMode === 'paste'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <FileText className="h-4 w-4" />
                Pegar Texto
              </button>
              <button
                type="button"
                onClick={() => setImportMode('preset')}
                className={`pb-2 border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
                  importMode === 'preset'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Sparkles className="h-4 w-4" />
                Mazos de Ejemplo
              </button>
            </div>

            {/* MODO 1: SUBIR ARCHIVO */}
            {importMode === 'upload' && (
              <div className="space-y-4">
                <div className="bg-blue-50/70 p-3 rounded-lg border border-blue-200 text-xs text-blue-900 space-y-1.5">
                  <div className="font-bold flex items-center gap-1 text-blue-700">
                    <Info className="h-3.5 w-3.5 shrink-0" />
                    ¿Qué extensión y archivo debes usar?
                  </div>
                  <ul className="list-disc list-inside space-y-1 text-[11px] text-blue-800/90 pl-1">
                    <li>
                      <strong>Extensión .txt / .tsv (Recomendado):</strong> En Anki ve a <em>Archivo → Exportar → Notas en texto plano (.txt)</em>. Elige tu mazo y pulsa Exportar. Súbelo aquí: preserva exactamente los campos, HTML, audios y etiquetas.
                    </li>
                    <li>
                      <strong>Extensión .apkg:</strong> Paquete oficial exportado desde Anki (<em>Archivo → Exportar → Paquete de mazo de Anki .apkg</em>). El simulador descomprime la base de datos interna y extrae las tarjetas.
                    </li>
                  </ul>
                </div>

                <div className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center hover:border-blue-500 transition-colors bg-slate-50">
                  <UploadCloud className="h-8 w-8 text-slate-400 mx-auto mb-2" />
                  <label className="block text-xs font-bold text-slate-700 mb-1 cursor-pointer">
                    Haz clic aquí para seleccionar tu mazo (.apkg o .txt)
                    <input
                      type="file"
                      accept=".apkg,.txt,.tsv,.csv,.json"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                  <p className="text-[11px] text-slate-500">
                    Formatos admitidos: <strong>.apkg</strong>, <strong>.txt</strong>, <strong>.tsv</strong>, <strong>.csv</strong>
                  </p>
                </div>

                {isProcessingFile && (
                  <div className="text-center py-2 text-xs text-blue-600 font-semibold animate-pulse">
                    Procesando y leyendo tarjetas del archivo...
                  </div>
                )}

                {uploadedNotice && (
                  <div className="bg-amber-50 p-4 rounded-xl border border-amber-200 text-xs text-amber-900 space-y-2 animate-in fade-in">
                    <div className="font-bold flex items-center gap-1.5 text-amber-800">
                      <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                      Formato de paquete moderno detectado (.apkg v3)
                    </div>
                    <p className="text-[12px] leading-relaxed text-amber-900">
                      {uploadedNotice}
                    </p>
                    <div className="bg-white/80 p-2.5 rounded-lg border border-amber-200 text-[11px] text-amber-950 font-mono">
                      💡 En Anki: Menú <strong>Archivo → Exportar → Formato: &quot;Notas en texto plano (.txt)&quot;</strong>
                    </div>
                  </div>
                )}

                {uploadedFileInfo && parsedCardsFromUpload && parsedCardsFromUpload.length > 0 && (
                  <div className="space-y-3">
                    <div className="bg-emerald-50 p-3 rounded-lg border border-emerald-200 text-xs flex items-center justify-between">
                      <div>
                        <span className="font-bold text-emerald-800 block">
                          ✓ Archivo &quot;{uploadedFileInfo.name}&quot; analizado con éxito
                        </span>
                        <span className="text-[11px] text-emerald-700">
                          Formato: {uploadedFileInfo.format} • {uploadedFileInfo.count} tarjetas detectadas
                        </span>
                      </div>
                      <button
                        onClick={applyUploadedCards}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs shadow-xs cursor-pointer flex items-center gap-1"
                      >
                        <Check className="h-3.5 w-3.5" /> Cargar y Repasar
                      </button>
                    </div>

                    {/* Previsualización de las primeras 3 tarjetas */}
                    <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 max-h-40 overflow-y-auto space-y-1.5 text-xs">
                      <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                        Muestra de tarjetas leídas correctamente:
                      </span>
                      {parsedCardsFromUpload.slice(0, 3).map((c, i) => (
                        <div key={i} className="bg-white p-2 rounded border border-slate-200 flex justify-between gap-2">
                          <div className="truncate font-medium text-slate-800">
                            {c.front.replace(/<[^>]*>/g, '').slice(0, 50)}...
                          </div>
                          <span className="text-[10px] text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-100 shrink-0">
                            Tarjeta {i + 1}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* MODO 2: PEGAR TEXTO */}
            {importMode === 'paste' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-600">
                  Pega el texto de tus tarjetas (separadas por tabulación o punto y coma: <code>Pregunta [TAB] Respuesta [TAB] Pronunciación [TAB] Ejemplo</code>):
                </p>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nombre del Mazo:
                  </label>
                  <input
                    type="text"
                    value={customDeckName}
                    onChange={(e) => setCustomDeckName(e.target.value)}
                    className="w-full text-xs rounded-lg border border-slate-300 p-2 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tarjetas (una por línea):
                  </label>
                  <textarea
                    rows={5}
                    value={customDeckText}
                    onChange={(e) => setCustomDeckText(e.target.value)}
                    className="w-full text-xs font-mono rounded-lg border border-slate-300 p-2 bg-slate-50 focus:bg-white"
                    placeholder="Palabra [TAB] Definición [TAB] Pronunciación [TAB] Ejemplo"
                  />
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    onClick={handleImportCustomDeck}
                    className="px-5 py-2 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-xs cursor-pointer flex items-center gap-1.5"
                  >
                    <Check className="h-4 w-4" />
                    Cargar y Estudiar Hoy
                  </button>
                </div>
              </div>
            )}

            {/* MODO 3: PRESETS */}
            {importMode === 'preset' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-600">
                  Selecciona uno de los mazos de ejemplo prediseñados para probar cómo se ve el diseño en modo oscuro y el audio:
                </p>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCustomDeckName('4000 Essential English Words');
                      setCustomDeckText(
                        'comprehensive\tComplete; including all or nearly all elements or aspects.\t/ˌkɑːm.prɪˈhen.sɪv/\tThe company conducted a comprehensive review of its security.\nimpeccable\tIn accordance with the highest standards; faultless.\t/ɪmˈpek.ə.bəl/\tHer English grammar and accent are impeccable.\nresilient\tAble to withstand or recover quickly from difficult conditions.\t/rɪˈzɪl.jənt/\tCommunities proved resilient after the severe storm.'
                      );
                      setImportMode('paste');
                    }}
                    className="w-full text-left p-3 rounded-lg bg-blue-50/70 border border-blue-200 hover:bg-blue-100/70 transition-colors"
                  >
                    <div className="text-xs font-bold text-blue-800">4000 Essential English Words</div>
                    <div className="text-[11px] text-blue-600 mt-0.5">Vocabulario en inglés con fonética IPA, definición y oraciones de ejemplo.</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCustomDeckName('MINADO Vocabulario Japonés');
                      setCustomDeckText(
                        '<ruby>挑戦<rt>ちょうせん</rt></ruby>\tDesafío, reto, intentarlo.\tchōsen\t<ruby>新<rt>あたら</rt></ruby>しい<ruby>仕事<rt>しごと</rt></ruby>に<ruby>挑戦<rt>ちょうせん</rt></ruby>する。\n<ruby>感謝<rt>かんしゃ</rt></ruby>\tGratitud, agradecimiento.\tkansha\t<ruby>心<rt>こころ</rt></ruby>から<ruby>感謝<rt>かんしゃ</rt></ruby>いたします。'
                      );
                      setImportMode('paste');
                    }}
                    className="w-full text-left p-3 rounded-lg bg-amber-50/70 border border-amber-200 hover:bg-amber-100/70 transition-colors"
                  >
                    <div className="text-xs font-bold text-amber-900">MINADO Vocabulario Japonés</div>
                    <div className="text-[11px] text-amber-700 mt-0.5">Kanji con lectura furigana sobrepuesta con etiquetas ruby y audio.</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCustomDeckName('Flamenco-POP::POP');
                      setCustomDeckText(
                        'Compás por Bulerías (12 tiempos)\tAcentos principales en 3, 6, 8, 10 y 12.\tRitmo y métrica flamenca\tEl compás de amalgama une compases de 6/8 y 3/4.\nCadencia Andaluza (Tetracordio)\tProgresión armónica: Am - G - F - E.\tArmonía modal flamenca\tFundamental en el modo de Mi (frígio mayorizado).'
                      );
                      setImportMode('paste');
                    }}
                    className="w-full text-left p-3 rounded-lg bg-purple-50/70 border border-purple-200 hover:bg-purple-100/70 transition-colors"
                  >
                    <div className="text-xs font-bold text-purple-900">Flamenco-POP::POP (Música y Teoría)</div>
                    <div className="text-[11px] text-purple-700 mt-0.5">Mazo de música con conceptos rítmicos, compases y armonía.</div>
                  </button>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setIsDeckModalOpen(false)}
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100"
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
