import React from 'react';
import { Cpu, Smartphone, Monitor, AlertTriangle, ShieldCheck, CheckCircle, Code, Layers, FileText } from 'lucide-react';

export const TechnicalResearchTab: React.FC = () => {
  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="bg-white dark:bg-[#15181f] rounded-2xl border border-slate-200 dark:border-white/10 p-6 shadow-xs transition-colors">
        <span className="text-xs font-semibold text-[#ea6a12] dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
          <Cpu className="h-4 w-4" />
          Investigación Técnica Obligatoria (Sección 4 y 5)
        </span>
        <h2 className="text-xl font-bold text-slate-900 dark:text-[#f2f4f7] mt-1">
          Arquitectura Comparada: Anki Desktop vs AnkiDroid
        </h2>
        <p className="text-xs text-slate-500 dark:text-[#949ba8] mt-1 max-w-3xl leading-relaxed">
          Análisis fundamentado sobre las restricciones de cada plataforma, APIs oficiales soportadas, viabilidad de complementos y coste de mantenimiento.
        </p>
      </div>

      {/* Cuadro comparativo principal */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Componente A: Anki de Escritorio */}
        <div className="bg-white dark:bg-[#15181f] rounded-2xl border border-slate-200 dark:border-white/10 p-6 shadow-xs flex flex-col justify-between transition-colors">
          <div>
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-white/8">
              <div className="h-9 w-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-[#ea6a12] dark:text-amber-400 flex items-center justify-center border border-amber-200 dark:border-amber-700/40">
                <Monitor className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-[#f2f4f7]">Componente A: Anki Desktop</h3>
                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">Linux, Windows, macOS</span>
              </div>
            </div>

            <div className="mt-4 space-y-3 text-xs text-slate-600 dark:text-[#c7ccd6] leading-relaxed">
              <div className="p-3 bg-slate-50 dark:bg-[#1b1f28] rounded-xl border border-slate-200 dark:border-white/10">
                <strong className="text-slate-800 dark:text-[#f2f4f7] block mb-1">Lenguaje & Runtime:</strong>
                Python 3.9+ / CPython con Qt (PyQt6 / PyQt5) y backend Rust oficial.
              </div>

              <div className="p-3 bg-slate-50 dark:bg-[#1b1f28] rounded-xl border border-slate-200 dark:border-white/10">
                <strong className="text-slate-800 dark:text-[#f2f4f7] block mb-1">Punto de Integración:</strong>
                Sistema de complementos oficial en <code className="text-[#ea6a12] dark:text-amber-300">~/.local/share/Anki2/addons21/</code>. Enganche en <code>aqt.mw</code> y menú <em>Herramientas</em>.
              </div>

              <div className="p-3 bg-slate-50 dark:bg-[#1b1f28] rounded-xl border border-slate-200 dark:border-white/10">
                <strong className="text-slate-800 dark:text-[#f2f4f7] block mb-1">Acceso a Datos:</strong>
                Consulta SQLite directa de <strong>SOLO LECTURA</strong> a <code>mw.col.db</code>:
                <code className="block bg-slate-900 dark:bg-[#0d0f12] text-slate-100 p-2.5 rounded-lg mt-1.5 font-mono text-[11px] border border-transparent dark:border-white/10">
                  SELECT DISTINCT cid FROM revlog WHERE id &gt;= ?
                </code>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-[#1b1f28] rounded-xl border border-slate-200 dark:border-white/10">
                <strong className="text-slate-800 dark:text-[#f2f4f7] block mb-1">Determinación del Corte:</strong>
                Nativa mediante <code>mw.col.sched.day_cutoff</code> o <code>timing_today().next_day_at - 86400</code>.
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/8 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
            <CheckCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Integración 100% nativa y empaquetada lista para instalar.
          </div>
        </div>

        {/* Componente B: AnkiDroid */}
        <div className="bg-white dark:bg-[#15181f] rounded-2xl border border-slate-200 dark:border-white/10 p-6 shadow-xs flex flex-col justify-between transition-colors">
          <div>
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-white/8">
              <div className="h-9 w-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center border border-emerald-200 dark:border-emerald-700/40">
                <Smartphone className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-[#f2f4f7]">Componente B: AnkiDroid</h3>
                <span className="text-xs text-amber-600 dark:text-amber-400 font-semibold">Android 8.0 - 14+</span>
              </div>
            </div>

            <div className="mt-4 space-y-3 text-xs text-slate-600 dark:text-[#c7ccd6] leading-relaxed">
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-xl border border-amber-200 dark:border-amber-700/40 text-amber-900 dark:text-amber-200">
                <strong className="block mb-1 font-bold">Incompatibilidad de Complementos Python:</strong>
                AnkiDroid corre sobre Android Runtime (ART/Dalvik) en Kotlin/Java. <strong>No tiene intérprete Python</strong>. Los archivos <code>.py</code> no funcionan en Android.
              </div>

              <div className="p-3 bg-slate-50 dark:bg-[#1b1f28] rounded-xl border border-slate-200 dark:border-white/10">
                <strong className="text-slate-800 dark:text-[#f2f4f7] block mb-1">Restricción de Scoped Storage (Android 11+):</strong>
                Android prohíbe que apps externas lean <code>/data/data/com.ichi2.anki/</code>. La base de datos privada está aislada por el sandbox del kernel Linux de Android.
              </div>

              <div className="p-3 bg-slate-50 dark:bg-[#1b1f28] rounded-xl border border-slate-200 dark:border-white/10">
                <strong className="text-slate-800 dark:text-[#f2f4f7] block mb-1">Limitación de ContentProvider:</strong>
                El <code>ContentProvider</code> de AnkiDroid permite insertar notas, pero <strong>no expone revlog completo</strong> con filtros arbitrarios de marca temporal para aplicaciones de terceros.
              </div>

              <div className="p-3 bg-slate-50 dark:bg-[#1b1f28] rounded-xl border border-slate-200 dark:border-white/10">
                <strong className="text-slate-800 dark:text-[#f2f4f7] block mb-1">Solución Técnica Adoptada:</strong>
                Aplicación complementaria nativa (Companion App) en Kotlin con <em>Storage Access Framework (SAF)</em> abriendo <code>collection.anki2</code> con <code>SQLiteDatabase.OPEN_READONLY</code>.
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/8 flex items-center gap-2 text-xs text-[#ea6a12] dark:text-amber-400 font-semibold">
            <CheckCircle className="h-4 w-4 text-[#ea6a12] dark:text-amber-400" />
            Código fuente completo provisto en <code>android_companion/</code>.
          </div>
        </div>
      </div>

      {/* Especificación común compartida */}
      <div className="bg-white dark:bg-[#15181f] rounded-2xl border border-slate-200 dark:border-white/10 p-6 shadow-xs transition-colors">
        <h3 className="text-base font-bold text-slate-900 dark:text-[#f2f4f7] mb-2 flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#ea6a12] dark:text-amber-400" />
          Especificación Común de Lógica entre Escritorio y Android
        </h3>
        <p className="text-xs text-slate-500 dark:text-[#949ba8] mb-4">
          Para garantizar paridad funcional absoluta sin importar la plataforma, ambas implementaciones implementan la misma máquina de estados y reglas de filtrado:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 bg-slate-50 dark:bg-[#1b1f28] rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#c7ccd6]">
            <span className="font-bold text-slate-800 dark:text-[#f2f4f7] block mb-1">1. Selección</span>
            <code className="text-[#ea6a12] dark:text-amber-300">revlog.id &gt;= start_day_ms</code>. Incluye tarjetas nuevas, de repaso y falladas.
          </div>
          <div className="p-3.5 bg-slate-50 dark:bg-[#1b1f28] rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#c7ccd6]">
            <span className="font-bold text-slate-800 dark:text-[#f2f4f7] block mb-1">2. Deduplicación</span>
            <code className="text-[#ea6a12] dark:text-amber-300">DISTINCT cid</code> por clave primaria estable. Máximo 1 aparición por día.
          </div>
          <div className="p-3.5 bg-slate-50 dark:bg-[#1b1f28] rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#c7ccd6]">
            <span className="font-bold text-slate-800 dark:text-[#f2f4f7] block mb-1">3. Estado Efímero</span>
            Orden, índice actual y revelación en memoria RAM. Cero persistencia en SQLite.
          </div>
          <div className="p-3.5 bg-slate-50 dark:bg-[#1b1f28] rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#c7ccd6]">
            <span className="font-bold text-slate-800 dark:text-[#f2f4f7] block mb-1">4. Regla FSRS</span>
            Cero llamadas al planificador, cero botones de calificación, integridad 100%.
          </div>
        </div>
      </div>
    </div>
  );
};
