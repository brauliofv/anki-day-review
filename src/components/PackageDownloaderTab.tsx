import React, { useState } from 'react';
import { Download, Copy, Check, FileCode, Folder, FileText, Smartphone, Monitor } from 'lucide-react';
import JSZip from 'jszip';

import initPyContent from '../../anki_day_review/__init__.py?raw';
import logicPyContent from '../../anki_day_review/day_review_logic.py?raw';
import uiDialogPyContent from '../../anki_day_review/ui_dialog.py?raw';
import storyReadingPyContent from '../../anki_day_review/story_reading.py?raw';
import manifestJsonContent from '../../anki_day_review/manifest.json?raw';
import configJsonContent from '../../anki_day_review/config.json?raw';
import configMdContent from '../../anki_day_review/config.md?raw';
import mainActivityContent from '../../android_companion/app/src/main/java/com/ankidayreview/app/MainActivity.kt?raw';
import ankiDroidContractContent from '../../android_companion/app/src/main/java/com/ankidayreview/app/AnkiDroidContract.kt?raw';
import contextualStoryServiceContent from '../../android_companion/app/src/main/java/com/ankidayreview/app/ContextualStoryService.kt?raw';
import ciWorkflowContent from '../../.github/workflows/ci.yml?raw';
import testAnkiDayReviewContent from '../../tests/test_anki_day_review.py?raw';

interface FileEntry {
  path: string;
  category: 'desktop' | 'android' | 'tests' | 'docs';
  content: string;
}

export const PackageDownloaderTab: React.FC = () => {
  const [copiedFile, setCopiedFile] = useState<string | null>(null);
  const [selectedFileIndex, setSelectedFileIndex] = useState(0);
  const [isZipping, setIsZipping] = useState(false);

  // Archivos del proyecto completos directamente desde el código fuente
  const files: FileEntry[] = [
    {
      path: 'anki_day_review/__init__.py',
      category: 'desktop',
      content: initPyContent,
    },
    {
      path: 'anki_day_review/day_review_logic.py',
      category: 'desktop',
      content: logicPyContent,
    },
    {
      path: 'anki_day_review/ui_dialog.py',
      category: 'desktop',
      content: uiDialogPyContent,
    },
    {
      path: 'anki_day_review/story_reading.py',
      category: 'desktop',
      content: storyReadingPyContent,
    },
    {
      path: 'anki_day_review/manifest.json',
      category: 'desktop',
      content: manifestJsonContent,
    },
    {
      path: 'anki_day_review/config.json',
      category: 'desktop',
      content: configJsonContent,
    },
    {
      path: 'anki_day_review/config.md',
      category: 'desktop',
      content: configMdContent,
    },
    {
      path: 'android_companion/app/.../MainActivity.kt',
      category: 'android',
      content: mainActivityContent,
    },
    {
      path: 'android_companion/app/.../AnkiDroidContract.kt',
      category: 'android',
      content: ankiDroidContractContent,
    },
    {
      path: 'android_companion/app/.../ContextualStoryService.kt',
      category: 'android',
      content: contextualStoryServiceContent,
    },
    {
      path: '.github/workflows/ci.yml',
      category: 'docs',
      content: ciWorkflowContent,
    },
    {
      path: 'tests/test_anki_day_review.py',
      category: 'tests',
      content: testAnkiDayReviewContent,
    },
  ];

  const handleDownload = async (extension: 'ankiaddon' | 'zip') => {
    setIsZipping(true);
    try {
      const zip = new JSZip();

      // En .ankiaddon, los archivos van en la raíz del archivo comprimido
      // para que Anki los extraiga directamente en la carpeta del complemento
      const target = extension === 'ankiaddon' ? zip : zip.folder('anki_day_review') || zip;

      // Añadimos los archivos del add-on
      files
        .filter((f) => f.category === 'desktop')
        .forEach((f) => {
          const fileName = f.path.replace('anki_day_review/', '');
          target.file(fileName, f.content);
        });

      // Añadimos README de instalación
      target.file(
        'LEEME_INSTALACION.txt',
        `INSTRUCCIONES DE INSTALACIÓN SIN TERMINAL:
Opción 1: En Anki ve a Herramientas -> Complementos -> 'Instalar desde archivo...' y selecciona anki_day_review.ankiaddon.
Opción 2: O descomprime esta carpeta en ~/.local/share/Anki2/addons21/anki_day_review y reinicia Anki.`
      );

      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `anki_day_review.${extension}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error generando paquete:', err);
    } finally {
      setIsZipping(false);
    }
  };

  const handleCopyCode = (text: string, path: string) => {
    navigator.clipboard.writeText(text);
    setCopiedFile(path);
    setTimeout(() => setCopiedFile(null), 2000);
  };

  const selectedFile = files[selectedFileIndex];

  return (
    <div className="space-y-6">
      {/* Banner de descarga directa */}
      <div className="bg-gradient-to-br from-[#161922] via-[#15181f] to-[#1a1815] dark:from-[#1b1f28] dark:via-[#15181f] dark:to-[#211a13] rounded-2xl p-6 text-white shadow-md border border-slate-800/40 dark:border-amber-500/20 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <span className="text-xs uppercase font-bold tracking-wider text-amber-400 flex items-center gap-1.5">
            <Monitor className="h-4 w-4" />
            Paquete Listo para Anki Desktop (Linux / Win / Mac)
          </span>
          <h2 className="text-xl font-bold mt-1 text-[#f2f4f7]">
            Instalación Gráfica Directa (Sin Terminal)
          </h2>
          <p className="text-xs text-[#b5bcc9] mt-1 max-w-xl leading-relaxed">
            Descarga el archivo <code className="text-amber-300">.ankiaddon</code> para instalarlo directamente desde el menú <em>Herramientas → Complementos → Instalar desde archivo...</em> de Anki, o el <code className="text-amber-300">.zip</code> para extracción manual.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => handleDownload('ankiaddon')}
            disabled={isZipping}
            className="px-5 py-2.5 bg-[#ea6a12] hover:bg-[#d45b0b] text-white font-bold rounded-xl text-xs shadow-md flex items-center gap-2 cursor-pointer transition-all hover:scale-[1.02] disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            {isZipping ? 'Generando...' : 'Descargar .ankiaddon (1 Clic)'}
          </button>

          <button
            onClick={() => handleDownload('zip')}
            disabled={isZipping}
            className="px-4 py-2.5 bg-white/10 hover:bg-white/16 text-white border border-white/15 font-semibold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-all"
          >
            <Download className="h-3.5 w-3.5" />
            Descargar .zip
          </button>
        </div>
      </div>

      {/* Tarjeta explicativa: Instalación desde la UI de Anki y AnkiWeb */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="bg-white dark:bg-[#15181f] rounded-2xl border border-slate-200 dark:border-white/10 p-5 shadow-xs transition-colors">
          <div className="flex items-center gap-2 text-[#ea6a12] dark:text-amber-400 font-bold mb-2">
            <Monitor className="h-4 w-4" />
            1. ¿Cómo instalarlo desde la ventana de Anki sin terminal?
          </div>
          <ol className="list-decimal list-inside space-y-1.5 text-slate-600 dark:text-[#c7ccd6]">
            <li>Pulsa el botón naranja <strong>«Descargar .ankiaddon (1 Clic)»</strong> arriba.</li>
            <li>En Anki, ve a <strong>Herramientas → Complementos</strong>.</li>
            <li>Haz clic en el botón <strong>«Instalar desde archivo...»</strong> (abajo a la derecha).</li>
            <li>Selecciona el archivo descargado y pulsa Abrir.</li>
            <li>Reinicia Anki. ¡Listo! Aparecerá en el menú y con atajo <kbd className="bg-slate-100 dark:bg-[#1b1f28] text-slate-800 dark:text-[#f2f4f7] px-1.5 py-0.5 rounded border border-slate-300 dark:border-white/15 font-mono">Ctrl+Alt+R</kbd>.</li>
          </ol>
        </div>

        <div className="bg-white dark:bg-[#15181f] rounded-2xl border border-slate-200 dark:border-white/10 p-5 shadow-xs transition-colors">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold mb-2">
            <Smartphone className="h-4 w-4" />
            2. ¿Y para AnkiDroid o AnkiWeb con código numérico?
          </div>
          <ul className="space-y-1.5 text-slate-600 dark:text-[#c7ccd6]">
            <li>
              <strong>Para código numérico (AnkiWeb):</strong> Puedes subir este <code>.ankiaddon</code> a <a href="https://ankiweb.net/shared/addons/" target="_blank" rel="noreferrer" className="text-[#ea6a12] dark:text-amber-400 underline font-semibold">ankiweb.net/shared/addons</a>. AnkiWeb te dará un código (ej. <code>123456789</code>) que cualquier usuario podrá escribir en «Descargar complementos».
            </li>
            <li>
              <strong>En AnkiDroid:</strong> No existe tienda de complementos en la app Android. Se instala como una app estándar descargando <strong><code>AnkiDayReview.apk</code></strong> desde <strong>GitHub Releases</strong> (o <strong>Actions → Artifacts</strong>) y tocándolo para instalar con 1 toque.
            </li>
          </ul>
        </div>
      </div>

      {/* Explorador de código */}
      <div className="bg-white dark:bg-[#15181f] rounded-2xl border border-slate-200 dark:border-white/10 overflow-hidden shadow-xs grid grid-cols-1 md:grid-cols-3 transition-colors">
        {/* Lista de archivos */}
        <div className="border-b md:border-b-0 md:border-r border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-[#1b1f28] p-4">
          <h3 className="text-xs font-bold text-slate-700 dark:text-[#f2f4f7] uppercase tracking-wider mb-3">
            Archivos del Proyecto
          </h3>
          <div className="space-y-1">
            {files.map((file, idx) => (
              <button
                key={file.path}
                onClick={() => setSelectedFileIndex(idx)}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs font-mono flex items-center gap-2 transition-all cursor-pointer ${
                  selectedFileIndex === idx
                    ? 'bg-amber-50 dark:bg-[#ea6a12]/18 text-[#c2540a] dark:text-amber-300 font-bold border border-amber-200 dark:border-[#ea6a12]/40'
                    : 'text-slate-600 dark:text-[#949ba8] hover:bg-slate-100 dark:hover:bg-white/6 hover:text-slate-900 dark:hover:text-[#f2f4f7] border border-transparent'
                }`}
              >
                <FileCode className={`h-3.5 w-3.5 shrink-0 ${selectedFileIndex === idx ? 'text-[#ea6a12] dark:text-amber-400' : 'text-slate-400 dark:text-[#6f7785]'}`} />
                <span className="truncate">{file.path}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Visor de código seleccionado */}
        <div className="md:col-span-2 flex flex-col bg-[#11141a] text-slate-100">
          <div className="p-3 bg-[#0d0f12] border-b border-white/10 flex items-center justify-between">
            <span className="text-xs font-mono text-slate-300 flex items-center gap-2">
              <FileText className="h-3.5 w-3.5 text-amber-400" />
              {selectedFile.path}
            </span>
            <button
              onClick={() => handleCopyCode(selectedFile.content, selectedFile.path)}
              className="px-2.5 py-1 rounded-lg bg-[#1b1f28] hover:bg-[#252a36] border border-white/10 text-xs font-mono text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {copiedFile === selectedFile.path ? (
                <>
                  <Check className="h-3 w-3 text-emerald-400" />
                  Copiado
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copiar
                </>
              )}
            </button>
          </div>

          <div className="p-4 overflow-x-auto text-xs font-mono leading-relaxed max-h-[450px]">
            <pre className="text-slate-200">{selectedFile.content}</pre>
          </div>
        </div>
      </div>
    </div>
  );
};
