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
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
        <span className="text-xs font-semibold text-blue-600 uppercase tracking-wider flex items-center gap-1.5">
          <Terminal className="h-4 w-4" />
          Instalación Guiada para Principiantes (Sección 9)
        </span>
        <h2 className="text-xl font-bold text-slate-900 mt-1">
          Guía Paso a Paso para Linux y Android
        </h2>
        <p className="text-xs text-slate-500 mt-1 max-w-2xl">
          Instrucciones ordenadas y transparentes con comandos que puedes copiar y pegar directamente en tu terminal.
        </p>
      </div>

      {/* Guía Linux */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-6">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
          <div className="h-8 w-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
            <Monitor className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Instalación en Anki de Escritorio (Linux)
            </h3>
            <p className="text-xs text-slate-500">
              Compatible con Anki 2.1.50+, Anki 23.x y Anki 24.x
            </p>
          </div>
        </div>

        {/* Pasos */}
        <div className="space-y-4 text-xs">
          {/* Paso 1 */}
          <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/50">
            <span className="font-bold text-slate-900 block mb-1">
              Paso 1: Copia de seguridad preventiva
            </span>
            <p className="text-slate-600 mb-2">
              Abre Anki, haz clic en <strong>Archivo → Exportar...</strong>, selecciona el formato <strong>Paquete de colección (*.colpkg)</strong>, marca &quot;Incluir medios&quot; y guarda el archivo en tu carpeta de Documentos.
            </p>
          </div>

          {/* Paso 2 */}
          <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/50">
            <span className="font-bold text-slate-900 block mb-1">
              Paso 2: Comprobar la carpeta de complementos en Linux
            </span>
            <p className="text-slate-600 mb-2">
              Anki almacena los complementos en tu directorio de usuario:
            </p>
            <div className="bg-slate-900 text-slate-100 p-2.5 rounded font-mono text-[11px] flex items-center justify-between">
              <code>mkdir -p ~/.local/share/Anki2/addons21/</code>
              <button
                onClick={() => handleCopy('mkdir -p ~/.local/share/Anki2/addons21/')}
                className="text-slate-400 hover:text-white"
              >
                {copiedCmd === 'mkdir -p ~/.local/share/Anki2/addons21/' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {/* Paso 3 */}
          <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/50">
            <span className="font-bold text-slate-900 block mb-1">
              Paso 3: Copiar la carpeta anki_day_review
            </span>
            <p className="text-slate-600 mb-2">
              Copia la carpeta del complemento directamente dentro de <code>addons21</code>:
            </p>
            <div className="bg-slate-900 text-slate-100 p-2.5 rounded font-mono text-[11px] flex items-center justify-between">
              <code>cp -r anki_day_review ~/.local/share/Anki2/addons21/anki_day_review</code>
              <button
                onClick={() => handleCopy('cp -r anki_day_review ~/.local/share/Anki2/addons21/anki_day_review')}
                className="text-slate-400 hover:text-white"
              >
                {copiedCmd === 'cp -r anki_day_review ~/.local/share/Anki2/addons21/anki_day_review' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {/* Paso 4 */}
          <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/50">
            <span className="font-bold text-slate-900 block mb-1">
              Paso 4: Reiniciar Anki y repasar
            </span>
            <p className="text-slate-600">
              Cierra y vuelve a abrir Anki. En la barra superior, ve a <strong>Herramientas → Repasar tarjetas de hoy (Anki Day Review)</strong> o presiona el atajo de teclado <strong>Ctrl + Alt + R</strong>.
            </p>
          </div>

          {/* Desinstalación */}
          <div className="border border-rose-200 rounded-lg p-4 bg-rose-50/50">
            <span className="font-bold text-rose-900 block mb-1">
              Procedimiento de Desinstalación Limpia
            </span>
            <p className="text-rose-700 mb-2">
              Para eliminar el complemento sin dejar rastro:
            </p>
            <div className="bg-slate-900 text-slate-100 p-2.5 rounded font-mono text-[11px] flex items-center justify-between">
              <code>rm -rf ~/.local/share/Anki2/addons21/anki_day_review</code>
              <button
                onClick={() => handleCopy('rm -rf ~/.local/share/Anki2/addons21/anki_day_review')}
                className="text-slate-400 hover:text-white"
              >
                {copiedCmd === 'rm -rf ~/.local/share/Anki2/addons21/anki_day_review' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Guía de GitHub y Control de Versiones */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
          <div className="h-8 w-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
            <FolderCheck className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Control de Versiones y Repositorio en GitHub
            </h3>
            <p className="text-xs text-slate-500">
              El proyecto ya está inicializado con Git y su commit inicial v1.0.0 listo
            </p>
          </div>
        </div>

        <div className="text-xs text-slate-600 space-y-3 leading-relaxed">
          <p>
            Para subir este proyecto a tu cuenta de GitHub y ver la evolución en un repositorio propio:
          </p>

          <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
            <span className="font-bold text-slate-800 block mb-1">
              1. Crea un nuevo repositorio en GitHub:
            </span>
            <p className="text-slate-600 mb-1">
              Entra en <a href="https://github.com/new" target="_blank" rel="noreferrer" className="text-blue-600 underline font-semibold">github.com/new</a> con el nombre <code>anki-day-review</code> (no marques README ni .gitignore).
            </p>
          </div>

          <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
            <span className="font-bold text-slate-800 block mb-1">
              2. Conecta tu repositorio local con tu cuenta y sube los cambios:
            </span>
            <div className="bg-slate-900 text-slate-100 p-2.5 rounded font-mono text-[11px] flex items-center justify-between mb-2">
              <code>git remote add origin https://github.com/TU_USUARIO/anki-day-review.git && git push -u origin main</code>
              <button
                onClick={() => handleCopy('git remote add origin https://github.com/TU_USUARIO/anki-day-review.git && git push -u origin main')}
                className="text-slate-400 hover:text-white"
              >
                {copiedCmd?.includes('git remote add origin') ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
            <p className="text-slate-500 text-[11px]">
              Sustituye <code>TU_USUARIO</code> por tu nombre de usuario de GitHub.
            </p>
          </div>

          <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
            <span className="font-bold text-slate-800 block mb-1">
              3. Subir la etiqueta de versión (GitHub Actions creará el .ankiaddon y el .apk automáticamente):
            </span>
            <div className="bg-slate-900 text-slate-100 p-2.5 rounded font-mono text-[11px] flex items-center justify-between">
              <code>git tag -a v1.1.0 -m &quot;Desktop + Android APK&quot; &amp;&amp; git push origin v1.1.0</code>
              <button
                onClick={() => handleCopy('git tag -a v1.1.0 -m "Desktop + Android APK" && git push origin v1.1.0')}
                className="text-slate-400 hover:text-white"
              >
                {copiedCmd?.includes('v1.1.0') ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </div>
      </div>
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
          <div className="h-8 w-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Instalación y Uso en AnkiDroid (Android APK)
            </h3>
            <p className="text-xs text-slate-500">
              Descarga directa desde GitHub Releases / Actions o compilación local con Gradle
            </p>
          </div>
        </div>

        <div className="text-xs text-slate-600 space-y-3 leading-relaxed">
          <p>
            1. <strong>Descarga desde GitHub (Recomendado)</strong>: Al subir cambios a <code>main</code> / <code>master</code> o pulsar <strong>Actions → Run workflow</strong>, GitHub Actions compila y publica automáticamente <strong><code>AnkiDayReview-android.apk</code></strong> en <strong>Releases (<code>latest</code>)</strong> y en <strong>Artifacts</strong>.
          </p>
          <p>
            2. <strong>Compilación local opcional</strong>: Desde la carpeta <code>android_companion</code>, ejecuta:
          </p>
          <div className="bg-slate-900 text-slate-100 p-2.5 rounded font-mono text-[11px] flex items-center justify-between">
            <code>gradle testDebugUnitTest assembleDebug</code>
            <button
              onClick={() => handleCopy('gradle testDebugUnitTest assembleDebug')}
              className="text-slate-400 hover:text-white"
            >
              {copiedCmd === 'gradle testDebugUnitTest assembleDebug' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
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
