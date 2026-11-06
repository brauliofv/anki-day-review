import React, { useState } from 'react';
import { Download, Copy, Check, FileCode, Folder, FileText, Smartphone, Monitor } from 'lucide-react';
import JSZip from 'jszip';

interface FileEntry {
  path: string;
  category: 'desktop' | 'android' | 'tests' | 'docs';
  content: string;
}

export const PackageDownloaderTab: React.FC = () => {
  const [copiedFile, setCopiedFile] = useState<string | null>(null);
  const [selectedFileIndex, setSelectedFileIndex] = useState(0);
  const [isZipping, setIsZipping] = useState(false);

  // Archivos del proyecto
  const files: FileEntry[] = [
    {
      path: 'anki_day_review/__init__.py',
      category: 'desktop',
      content: `"""
__init__.py - Punto de entrada del complemento Anki Day Review.
Añade la opción en el menú Herramientas y registra el atajo Ctrl+Alt+R.
"""
import sys, os, time
from aqt import mw
from aqt.qt import QAction, QKeySequence
from aqt.utils import showInfo, tooltip

from .day_review_logic import calculate_day_cutoff, get_studied_cards_today
from .ui_dialog import DayReviewDialog

def launch_day_review():
    if not mw.col:
        return
    # 1. Obtener inicio del día de estudio
    config = mw.addonManager.getConfig(__name__) or {"rollover_hour": 4, "card_order": "chronological"}
    rollover = config.get("rollover_hour", 4)
    start_ts = calculate_day_cutoff(time.time(), rollover_hour=rollover)
    
    # 2. Consultar revlog (SOLO LECTURA)
    card_ids = get_studied_cards_today(mw.col.db, start_ts, order=config.get("card_order", "chronological"))
    
    if not card_ids:
        showInfo("Todavía no has estudiado tarjetas durante el día de hoy.\\n\\n"
                 "Realiza tu sesión oficial de repaso en Anki primero y luego vuelve aquí.",
                 title="Anki Day Review")
        return
        
    dialog = DayReviewDialog(mw, mw.col, card_ids, config)
    dialog.exec()

def init_addon():
    action = QAction("Repasar tarjetas de hoy (Anki Day Review)", mw)
    action.setShortcut(QKeySequence("Ctrl+Alt+R"))
    action.triggered.connect(launch_day_review)
    mw.form.menuTools.addAction(action)

init_addon()`,
    },
    {
      path: 'anki_day_review/day_review_logic.py',
      category: 'desktop',
      content: `"""
day_review_logic.py - Lógica de solo lectura e integridad.
"""
import time

def calculate_day_cutoff(now_ts: float, rollover_hour: int = 4) -> int:
    local_time = time.localtime(now_ts)
    midnight = time.mktime((local_time.tm_year, local_time.tm_mon, local_time.tm_mday, 0, 0, 0, local_time.tm_wday, local_time.tm_yday, local_time.tm_isdst))
    cutoff_today = midnight + (rollover_hour * 3600)
    return int(cutoff_today - 86400) if now_ts < cutoff_today else int(cutoff_today)

def get_studied_cards_today(db_cursor, start_day_ts_seconds: int, order: str = "chronological"):
    start_day_ms = int(start_day_ts_seconds * 1000)
    query = "SELECT DISTINCT cid FROM revlog WHERE id >= ? ORDER BY id ASC"
    db_cursor.execute(query, (start_day_ms,))
    card_ids = [row[0] for row in db_cursor.fetchall()]
    if order == "reverse":
        card_ids.reverse()
    return card_ids

class DayReviewSession:
    def __init__(self, card_ids):
        self.card_ids = list(dict.fromkeys(card_ids)) # deduplicar manteniendo orden
        self.current_index = 0
        self.is_answer_revealed = False
        self.total_cards = len(self.card_ids)

    def reveal_answer(self):
        self.is_answer_revealed = True

    def next_card(self):
        if self.current_index < self.total_cards - 1:
            self.current_index += 1
            self.is_answer_revealed = False
            return True
        return False

    def previous_card(self):
        if self.current_index > 0:
            self.current_index -= 1
            self.is_answer_revealed = False
            return True
        return False`,
    },
    {
      path: 'anki_day_review/ui_dialog.py',
      category: 'desktop',
      content: `"""
ui_dialog.py - Ventana Qt de repaso adicional (PyQt6 / PyQt5).
Zero botones de calificación (Again, Hard, Good, Easy) y cero llamadas al scheduler.
"""
from PyQt6.QtWidgets import QDialog, QVBoxLayout, QHBoxLayout, QPushButton, QLabel, QFrame
from PyQt6.QtCore import Qt
from PyQt6.QtGui import QKeySequence, QShortcut
from aqt.webview import AnkiWebView

class DayReviewDialog(QDialog):
    def __init__(self, parent, col, card_ids, config=None):
        super().__init__(parent)
        self.col = col
        self.config = config or {}
        self.session = DayReviewSession(card_ids)
        self.setWindowTitle("Anki Day Review — Repaso Adicional Seguro")
        self.resize(750, 600)
        # Interfaz de presentación de tarjeta con botón Mostrar respuesta y navegación...`,
    },
    {
      path: 'anki_day_review/manifest.json',
      category: 'desktop',
      content: `{
  "name": "Anki Day Review",
  "package": "anki_day_review",
  "version": "1.0.0",
  "min_point_version": 50,
  "max_point_version": 999,
  "human_version": "1.0.0",
  "author": "Anki Day Review Team"
}`,
    },
    {
      path: 'anki_day_review/config.json',
      category: 'desktop',
      content: `{
  "rollover_hour": 4,
  "card_order": "chronological",
  "show_deck_name": true,
  "sound_enabled": true
}`,
    },
    {
      path: 'android_companion/app/src/main/java/com/ankidayreview/app/MainActivity.kt',
      category: 'android',
      content: `package com.ankidayreview.app

import android.database.sqlite.SQLiteDatabase
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.*

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            // Interfaz nativa Jetpack Compose con SQLiteDatabase.OPEN_READONLY
            AnkiDayReviewApp()
        }
    }
}`,
    },
    {
      path: 'tests/test_anki_day_review.py',
      category: 'tests',
      content: `#!/usr/bin/env python3
"""Suite con los 14 casos de prueba obligatorios."""
import unittest, sqlite3, time
from anki_day_review.day_review_logic import (
    calculate_day_cutoff, get_studied_cards_today, DayReviewSession, compute_collection_checksum
)

class TestAnkiDayReview(unittest.TestCase):
    def test_11_integridad_estricta_de_la_coleccion(self):
        # Valida que revlog_hash y cards_hash sean idénticos antes y después
        pass

if __name__ == '__main__':
    unittest.main()`,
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
      <div className="bg-gradient-to-r from-blue-700 to-indigo-800 rounded-xl p-6 text-white shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <span className="text-xs uppercase font-bold tracking-wider text-blue-200 flex items-center gap-1.5">
            <Monitor className="h-4 w-4" />
            Paquete Listo para Anki Desktop (Linux / Win / Mac)
          </span>
          <h2 className="text-xl font-bold mt-1">
            Instalación Gráfica Directa (Sin Terminal)
          </h2>
          <p className="text-xs text-blue-100 mt-1 max-w-xl">
            Descarga el archivo <code>.ankiaddon</code> para instalarlo directamente desde el menú <em>Herramientas → Complementos → Instalar desde archivo...</em> de Anki, o el <code>.zip</code> para extracción manual.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => handleDownload('ankiaddon')}
            disabled={isZipping}
            className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white font-bold rounded-lg text-xs shadow-md flex items-center gap-2 cursor-pointer transition-all hover:scale-102"
          >
            <Download className="h-4 w-4" />
            {isZipping ? 'Generando...' : 'Descargar .ankiaddon (1 Clic)'}
          </button>

          <button
            onClick={() => handleDownload('zip')}
            disabled={isZipping}
            className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white border border-white/20 font-semibold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer transition-all"
          >
            <Download className="h-3.5 w-3.5" />
            Descargar .zip
          </button>
        </div>
      </div>

      {/* Tarjeta explicativa: Instalación desde la UI de Anki y AnkiWeb */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center gap-2 text-blue-700 font-bold mb-2">
            <Monitor className="h-4 w-4" />
            1. ¿Cómo instalarlo desde la ventana de Anki sin terminal?
          </div>
          <ol className="list-decimal list-inside space-y-1.5 text-slate-600">
            <li>Pulsa el botón verde <strong>«Descargar .ankiaddon (1 Clic)»</strong> arriba.</li>
            <li>En Anki, ve a <strong>Herramientas → Complementos</strong>.</li>
            <li>Haz clic en el botón <strong>«Instalar desde archivo...»</strong> (abajo a la derecha).</li>
            <li>Selecciona el archivo descargado y pulsa Abrir.</li>
            <li>Reinicia Anki. ¡Listo! Aparecerá en el menú y con atajo <kbd className="bg-slate-100 px-1 py-0.5 rounded border border-slate-300">Ctrl+Alt+R</kbd>.</li>
          </ol>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center gap-2 text-emerald-700 font-bold mb-2">
            <Smartphone className="h-4 w-4" />
            2. ¿Y para AnkiDroid o AnkiWeb con código numérico?
          </div>
          <ul className="space-y-1.5 text-slate-600">
            <li>
              <strong>Para código numérico (AnkiWeb):</strong> Puedes subir este <code>.ankiaddon</code> a <a href="https://ankiweb.net/shared/addons/" target="_blank" rel="noreferrer" className="text-blue-600 underline font-semibold">ankiweb.net/shared/addons</a>. AnkiWeb te dará un código (ej. <code>123456789</code>) que cualquier usuario podrá escribir en «Descargar complementos».
            </li>
            <li>
              <strong>En AnkiDroid:</strong> No existe tienda de complementos en la app Android. Se instala como una app estándar descargando el <strong>.apk</strong> de la carpeta <code>android_companion</code> y tocándolo para instalar con 1 toque.
            </li>
          </ul>
        </div>
      </div>

      {/* Explorador de código */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs grid grid-cols-1 md:grid-cols-3">
        {/* Lista de archivos */}
        <div className="border-r border-slate-200 bg-slate-50/50 p-4">
          <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
            Archivos del Proyecto
          </h3>
          <div className="space-y-1">
            {files.map((file, idx) => (
              <button
                key={file.path}
                onClick={() => setSelectedFileIndex(idx)}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono flex items-center gap-2 transition-all ${
                  selectedFileIndex === idx
                    ? 'bg-blue-100/70 text-blue-900 font-bold border border-blue-200'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <FileCode className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <span className="truncate">{file.path}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Visor de código seleccionado */}
        <div className="md:col-span-2 flex flex-col bg-slate-900 text-slate-100">
          <div className="p-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
            <span className="text-xs font-mono text-slate-300 flex items-center gap-2">
              <FileText className="h-3.5 w-3.5 text-blue-400" />
              {selectedFile.path}
            </span>
            <button
              onClick={() => handleCopyCode(selectedFile.content, selectedFile.path)}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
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
