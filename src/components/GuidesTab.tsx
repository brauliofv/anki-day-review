import React, { useState } from 'react';
import { Terminal, Copy, Check, ShieldAlert, Monitor, Smartphone, FolderCheck, LifeBuoy } from 'lucide-react';

export const GuidesTab: React.FC = () => {
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const handleCopy = (cmd: string) => {
    navigator.clipboard.writeText(cmd);
    setCopiedCmd(cmd);
    setTimeout(() => setCopiedCmd(null), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="bg-white dark:bg-[#15181f] rounded-2xl border border-slate-200 dark:border-white/10 p-6 shadow-xs transition-colors">
        <span className="text-xs font-semibold text-[#ea6a12] dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
          <Terminal className="h-4 w-4" />
          Instalación Guiada para Principiantes (Sección 9)
        </span>
        <h2 className="text-xl font-bold text-slate-900 dark:text-[#f2f4f7] mt-1">
          Guía Paso a Paso para Linux y Android
        </h2>
        <p className="text-xs text-slate-500 dark:text-[#949ba8] mt-1 max-w-2xl">
          Instrucciones ordenadas y transparentes con comandos que puedes copiar y pegar directamente en tu terminal.
        </p>
      </div>

      {/* Guía Linux */}
      <div className="bg-white dark:bg-[#15181f] rounded-2xl border border-slate-200 dark:border-white/10 p-6 shadow-xs space-y-6 transition-colors">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-white/8">
          <div className="h-8 w-8 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-[#ea6a12] dark:text-amber-400 flex items-center justify-center border border-amber-200 dark:border-amber-700/40">
            <Monitor className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-[#f2f4f7]">
              Instalación en Anki de Escritorio (Linux)
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#949ba8]">
              Compatible con Anki 2.1.50+, Anki 23.x y Anki 24.x
            </p>
          </div>
        </div>

        {/* Pasos */}
        <div className="space-y-4 text-xs">
          {/* Paso 1 */}
          <div className="border border-slate-200 dark:border-white/10 rounded-xl p-4 bg-slate-50/50 dark:bg-[#1b1f28]">
            <span className="font-bold text-slate-900 dark:text-[#f2f4f7] block mb-1">
              Paso 1: Copia de seguridad preventiva
            </span>
            <p className="text-slate-600 dark:text-[#c7ccd6] mb-1">
              Abre Anki, haz clic en <strong>Archivo → Exportar...</strong>, selecciona el formato <strong>Paquete de colección (*.colpkg)</strong>, marca &quot;Incluir medios&quot; y guarda el archivo en tu carpeta de Documentos.
            </p>
          </div>

          {/* Paso 2 */}
          <div className="border border-slate-200 dark:border-white/10 rounded-xl p-4 bg-slate-50/50 dark:bg-[#1b1f28]">
            <span className="font-bold text-slate-900 dark:text-[#f2f4f7] block mb-1">
              Paso 2: Comprobar la carpeta de complementos en Linux
            </span>
            <p className="text-slate-600 dark:text-[#c7ccd6] mb-2">
              Anki almacena los complementos en tu directorio de usuario:
            </p>
            <div className="bg-slate-900 dark:bg-[#0d0f12] border border-transparent dark:border-white/10 text-slate-100 p-2.5 rounded-lg font-mono text-[11px] flex items-center justify-between gap-2">
              <code className="overflow-x-auto">mkdir -p ~/.local/share/Anki2/addons21/</code>
              <button
                onClick={() => handleCopy('mkdir -p ~/.local/share/Anki2/addons21/')}
                className="text-slate-400 hover:text-white cursor-pointer shrink-0"
              >
                {copiedCmd === 'mkdir -p ~/.local/share/Anki2/addons21/' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {/* Paso 3 */}
          <div className="border border-slate-200 dark:border-white/10 rounded-xl p-4 bg-slate-50/50 dark:bg-[#1b1f28]">
            <span className="font-bold text-slate-900 dark:text-[#f2f4f7] block mb-1">
              Paso 3: Copiar la carpeta anki_day_review
            </span>
            <p className="text-slate-600 dark:text-[#c7ccd6] mb-2">
              Copia la carpeta del complemento directamente dentro de <code>addons21</code>:
            </p>
            <div className="bg-slate-900 dark:bg-[#0d0f12] border border-transparent dark:border-white/10 text-slate-100 p-2.5 rounded-lg font-mono text-[11px] flex items-center justify-between gap-2">
              <code className="overflow-x-auto">cp -r anki_day_review ~/.local/share/Anki2/addons21/anki_day_review</code>
              <button
                onClick={() => handleCopy('cp -r anki_day_review ~/.local/share/Anki2/addons21/anki_day_review')}
                className="text-slate-400 hover:text-white cursor-pointer shrink-0"
              >
                {copiedCmd === 'cp -r anki_day_review ~/.local/share/Anki2/addons21/anki_day_review' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {/* Paso 4 */}
          <div className="border border-slate-200 dark:border-white/10 rounded-xl p-4 bg-slate-50/50 dark:bg-[#1b1f28]">
            <span className="font-bold text-slate-900 dark:text-[#f2f4f7] block mb-1">
              Paso 4: Reiniciar Anki y repasar
            </span>
            <p className="text-slate-600 dark:text-[#c7ccd6]">
              Cierra y vuelve a abrir Anki. En la barra superior, ve a <strong>Herramientas → Repasar tarjetas de hoy (Anki Day Review)</strong> o presiona el atajo de teclado <strong>Ctrl + Alt + R</strong>.
            </p>
          </div>

          {/* Desinstalación */}
          <div className="border border-rose-200 dark:border-rose-700/40 rounded-xl p-4 bg-rose-50/50 dark:bg-rose-950/30">
            <span className="font-bold text-rose-900 dark:text-rose-200 block mb-1">
              Procedimiento de Desinstalación Limpia
            </span>
            <p className="text-rose-700 dark:text-rose-300/90 mb-2">
              Para eliminar el complemento sin dejar rastro:
            </p>
            <div className="bg-slate-900 dark:bg-[#0d0f12] border border-transparent dark:border-white/10 text-slate-100 p-2.5 rounded-lg font-mono text-[11px] flex items-center justify-between gap-2">
              <code className="overflow-x-auto">rm -rf ~/.local/share/Anki2/addons21/anki_day_review</code>
              <button
                onClick={() => handleCopy('rm -rf ~/.local/share/Anki2/addons21/anki_day_review')}
                className="text-slate-400 hover:text-white cursor-pointer shrink-0"
              >
                {copiedCmd === 'rm -rf ~/.local/share/Anki2/addons21/anki_day_review' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Guía de GitHub y Control de Versiones */}
      <div className="bg-white dark:bg-[#15181f] rounded-2xl border border-slate-200 dark:border-white/10 p-6 shadow-xs space-y-4 transition-colors">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-white/8">
          <div className="h-8 w-8 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center border border-amber-200 dark:border-amber-700/40">
            <FolderCheck className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-[#f2f4f7]">
              Control de Versiones y Repositorio en GitHub
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#949ba8]">
              El proyecto ya está inicializado con Git y su commit inicial v1.0.0 listo
            </p>
          </div>
        </div>

        <div className="text-xs text-slate-600 dark:text-[#c7ccd6] space-y-3 leading-relaxed">
          <p>
            Para subir este proyecto a tu cuenta de GitHub y ver la evolución en un repositorio propio:
          </p>

          <div className="border border-slate-200 dark:border-white/10 rounded-xl p-3.5 bg-slate-50 dark:bg-[#1b1f28]">
            <span className="font-bold text-slate-800 dark:text-[#f2f4f7] block mb-1">
              1. Crea un nuevo repositorio en GitHub:
            </span>
            <p className="text-slate-600 dark:text-[#c7ccd6] mb-1">
              Entra en <a href="https://github.com/new" target="_blank" rel="noreferrer" className="text-[#ea6a12] dark:text-amber-400 underline font-semibold">github.com/new</a> con el nombre <code>anki-day-review</code> (no marques README ni .gitignore).
            </p>
          </div>

          <div className="border border-slate-200 dark:border-white/10 rounded-xl p-3.5 bg-slate-50 dark:bg-[#1b1f28]">
            <span className="font-bold text-slate-800 dark:text-[#f2f4f7] block mb-1">
              2. Conecta tu repositorio local con tu cuenta y sube los cambios:
            </span>
            <div className="bg-slate-900 dark:bg-[#0d0f12] border border-transparent dark:border-white/10 text-slate-100 p-2.5 rounded-lg font-mono text-[11px] flex items-center justify-between gap-2 mb-2">
              <code className="overflow-x-auto">git remote add origin https://github.com/TU_USUARIO/anki-day-review.git && git push -u origin main</code>
              <button
                onClick={() => handleCopy('git remote add origin https://github.com/TU_USUARIO/anki-day-review.git && git push -u origin main')}
                className="text-slate-400 hover:text-white cursor-pointer shrink-0"
              >
                {copiedCmd?.includes('git remote add origin') ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
            <p className="text-slate-500 dark:text-[#949ba8] text-[11px]">
              Sustituye <code>TU_USUARIO</code> por tu nombre de usuario de GitHub.
            </p>
          </div>

          <div className="border border-slate-200 dark:border-white/10 rounded-xl p-3.5 bg-slate-50 dark:bg-[#1b1f28]">
            <span className="font-bold text-slate-800 dark:text-[#f2f4f7] block mb-1">
              3. Generar y publicar el APK en GitHub Releases:
            </span>
            <p className="text-slate-600 dark:text-[#c7ccd6] text-[11px]">
              Al subir cambios a <code>main</code> o <code>master</code> (o desde <strong>Actions → Build AnkiDayReview APK → Run workflow</strong>), GitHub Actions compila y publica automáticamente <code>AnkiDayReview.apk</code> en el Release <code>latest</code>.
            </p>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-[#15181f] rounded-2xl border border-slate-200 dark:border-white/10 p-6 shadow-xs space-y-4 transition-colors">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-white/8">
          <div className="h-8 w-8 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center border border-emerald-200 dark:border-emerald-700/40">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-[#f2f4f7]">
              Instalación y Uso en AnkiDroid (Android APK)
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#949ba8]">
              Descarga directa desde GitHub Releases / Actions o compilación local con Gradle
            </p>
          </div>
        </div>

        <div className="text-xs text-slate-600 dark:text-[#c7ccd6] space-y-3 leading-relaxed">
          <p>
            1. <strong className="text-slate-900 dark:text-[#f2f4f7]">Descarga desde GitHub (Recomendado)</strong>: Al subir cambios a <code>main</code> / <code>master</code> o pulsar <strong>Actions → Run workflow</strong>, GitHub Actions compila y publica automáticamente <strong><code>AnkiDayReview.apk</code></strong> en <strong>Releases (<code>latest</code>)</strong> y en <strong>Artifacts</strong>.
          </p>
          <p>
            2. <strong className="text-slate-900 dark:text-[#f2f4f7]">Compilación local opcional</strong>: Desde la carpeta <code>android_companion</code>, ejecuta:
          </p>
          <div className="bg-slate-900 dark:bg-[#0d0f12] border border-transparent dark:border-white/10 text-slate-100 p-2.5 rounded-lg font-mono text-[11px] flex items-center justify-between gap-2">
            <code>gradle assembleDebug</code>
            <button
              onClick={() => handleCopy('gradle assembleDebug')}
              className="text-slate-400 hover:text-white cursor-pointer shrink-0"
            >
              {copiedCmd === 'gradle assembleDebug' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
          <p>
            3. Instala el archivo <code>.apk</code> en tu teléfono Android (tocándolo desde Descargas o mediante <code>adb install</code>).
          </p>
          <p>
            4. En AnkiDroid, crea una copia de seguridad (<code>.colpkg</code>) o selecciona <code>collection.anki2</code> desde <strong>Anki Day Review</strong>. Se abrirá en modo de solo lectura estricto para repasar sin alterar la programación.
          </p>
        </div>
      </div>
    </div>
  );
};
