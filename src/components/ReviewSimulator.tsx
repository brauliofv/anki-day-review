import React, { useState, useEffect, useMemo } from 'react';
import {
  AnkiCard,
  RevlogRecord,
  calculateDayCutoffMs,
  getStudiedCardsToday,
  renderClozeText,
  computeIntegrityDigest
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
  Check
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
  onAuditSessionTriggered
}) => {
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(() => Date.now());
  const [isDayReviewOpen, setIsDayReviewOpen] = useState(false);
  const [reviewOrder, setReviewOrder] = useState<'chronological' | 'reverse' | 'random'>('chronological');

  // Estado del repaso adicional (efímero en memoria)
  const [sessionIndex, setSessionIndex] = useState(0);
  const [isAnswerRevealed, setIsAnswerRevealed] = useState(false);
  const [audioPlayed, setAudioPlayed] = useState(false);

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

  const handleStartReview = () => {
    if (studiedCardIds.length === 0) return;
    setSessionIndex(0);
    setIsAnswerRevealed(false);
    setIsDayReviewOpen(true);
    onAuditSessionTriggered();
  };

  const handleMainAction = () => {
    if (!isAnswerRevealed) {
      setIsAnswerRevealed(true);
    } else {
      if (sessionIndex < studiedCards.length - 1) {
        setSessionIndex((prev) => prev + 1);
        setIsAnswerRevealed(false);
        setAudioPlayed(false);
      } else {
        // Fin del repaso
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

  // Simular estudio oficial de Anki (agrega a revlog y actualiza programación)
  const handleSimulateOfficialReview = (ease: number) => {
    const card = cards.find((c) => c.id === selectedOfficialCardId);
    if (!card) return;

    const easeLabels = { 1: 'Again (Repetir)', 2: 'Hard (Difícil)', 3: 'Good (Bien)', 4: 'Easy (Fácil)' };
    const now = currentTimeMs;

    // 1. Crear nuevo registro oficial en revlog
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

    // 2. Actualizar parámetros en cards (lo que hace Anki oficial)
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

    setOfficialStudyMessage(`¡Estudiada oficialmente con calificación "${easeLabels[ease as keyof typeof easeLabels]}"! Ahora aparece en el conjunto de hoy.`);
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
              Anki no utiliza una ventana arbitraria de las últimas 24 horas. El día de estudio comienza a la hora configurada como <strong>rollover</strong> (por defecto 04:00 AM).
            </p>
          </div>

          {/* Acción principal: Repasar tarjetas de hoy */}
          <div className="flex items-center gap-3">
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
              Preferencias de Anki: &quot;El nuevo día comienza a las {rolloverHour}:00&quot;
            </p>
          </div>

          <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
            <span className="font-semibold text-slate-700 block mb-1">Corte de estudio actual:</span>
            <div className="font-mono text-slate-900 bg-white px-2.5 py-1 rounded border border-slate-200 text-xs font-semibold">
              {formattedCutoff}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Las revisiones con marca de tiempo anterior a este corte pertenecen al día anterior.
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
              Total tarjetas deduplicadas hoy: <strong>{studiedCardIds.length}</strong>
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
            Para poder realizar un repaso adicional diario, primero deben existir tarjetas que hayan sido estudiadas hoy. Elige una tarjeta y pulsa una respuesta oficial de Anki:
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
                <div className="bg-slate-50 rounded-lg p-3 border border-slate-200 text-xs">
                  <div className="text-[11px] font-bold text-blue-600 mb-1">{card.deckName}</div>
                  <div
                    className="font-medium text-slate-800"
                    dangerouslySetInnerHTML={{ __html: renderClozeText(card.front, card.clozeOrdinal || 1, false) }}
                  />
                  <div className="mt-2 text-slate-500 text-[11px] flex gap-3 border-t border-slate-200 pt-2">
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
              Tarjetas únicas estudiadas desde las {String(rolloverHour).padStart(2, '0')}:00 de hoy. Cada tarjeta aparece exactamente una vez, independientemente de cuántas veces se haya revisado.
            </p>

            <div className="mt-4 space-y-2">
              {studiedCards.length === 0 ? (
                <div className="text-center py-8 bg-slate-50 rounded-lg border border-dashed border-slate-300">
                  <AlertCircle className="h-6 w-6 text-slate-400 mx-auto mb-2" />
                  <p className="text-xs font-semibold text-slate-700">
                    Todavía no se han estudiado tarjetas durante el día de hoy
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 max-w-sm mx-auto">
                    Usa el panel izquierdo para simular una revisión oficial o estudia normalmente en Anki.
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
                          <span className="text-[10px] text-slate-500">{card.deckName}</span>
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

          <div className="pt-4 border-t border-slate-100 mt-4">
            <button
              onClick={handleStartReview}
              disabled={studiedCardIds.length === 0}
              className={`w-full py-2.5 rounded-lg font-bold text-xs flex items-center justify-center gap-2 transition-all ${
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

      {/* DIÁLOGO MODAL: REPLICACIÓN EXACTA DE LA INTERFAZ DE ANKI DAY REVIEW */}
      {isDayReviewOpen && currentReviewCard && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in zoom-in duration-150">
            {/* Header del modal */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                  <Lock className="h-3 w-3" />
                  MODO REPASO SEGURO (0 CAMBIOS A FSRS/SM-2)
                </span>
                <span className="text-xs font-semibold text-slate-500">
                  [{currentReviewCard.deckName}]
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-slate-700 bg-white px-2.5 py-1 rounded-md border border-slate-200">
                  Tarjeta {sessionIndex + 1} de {studiedCards.length}
                </span>
                <button
                  onClick={() => setIsDayReviewOpen(false)}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-200 transition-colors"
                  title="Cerrar sesión (Esc)"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Contenido de la tarjeta */}
            <div className="p-8 overflow-y-auto flex-1 flex flex-col justify-center items-center text-center min-h-[300px] bg-slate-50/50">
              {/* Cara Frontal (Pregunta) */}
              <div className="max-w-lg w-full">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-widest block mb-2">
                  Pregunta
                </span>
                <div
                  className="text-xl md:text-2xl font-medium text-slate-900 leading-relaxed"
                  dangerouslySetInnerHTML={{
                    __html: renderClozeText(
                      currentReviewCard.front,
                      currentReviewCard.clozeOrdinal || 1,
                      isAnswerRevealed
                    ),
                  }}
                />

                {currentReviewCard.audioLabel && (
                  <div className="mt-4 flex items-center justify-center gap-2">
                    <button
                      onClick={() => setAudioPlayed(true)}
                      className="px-3 py-1.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 flex items-center gap-1.5 transition-colors"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      {audioPlayed ? 'Reproducido (Audio OK)' : `Reproducir: ${currentReviewCard.audioLabel}`}
                    </button>
                  </div>
                )}
              </div>

              {/* Cara Posterior (Respuesta) */}
              {isAnswerRevealed && (
                <div className="max-w-lg w-full mt-6 pt-6 border-t-2 border-dashed border-blue-200 animate-in fade-in slide-in-from-top-2 duration-200">
                  <span className="text-[11px] font-bold text-blue-600 uppercase tracking-widest block mb-2">
                    Respuesta
                  </span>
                  <div
                    className="text-lg md:text-xl font-normal text-slate-800 leading-relaxed"
                    dangerouslySetInnerHTML={{ __html: currentReviewCard.back }}
                  />

                  <div className="mt-4 inline-flex items-center gap-1.5 text-xs text-slate-500 bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-2xs">
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Autoevaluación mental: Compara lo que recordabas con la solución.
                  </div>
                </div>
              )}
            </div>

            {/* Controles inferiores (SIN BOTONES AGAIN/HARD/GOOD/EASY) */}
            <div className="px-6 py-4 border-t border-slate-100 bg-white flex items-center justify-between gap-3">
              <button
                onClick={handlePrev}
                disabled={sessionIndex === 0}
                className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-all ${
                  sessionIndex > 0
                    ? 'border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer'
                    : 'border-slate-200 text-slate-300 cursor-not-allowed'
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
                      ? 'border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer'
                      : 'border-slate-200 text-slate-300 cursor-not-allowed'
                  }`}
                >
                  Siguiente (→)
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>

                <button
                  onClick={() => setIsDayReviewOpen(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors"
                >
                  Salir (Esc)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
