# Anki Day Review 🛡️
### Repaso adicional diario sin alterar la repetición espaciada (FSRS / SM-2) + Estudio de Lectura Contextual

**Anki Day Review** permite volver a repasar, manualmente y tantas veces como quieras durante el mismo día, las tarjetas que ya estudiaste hoy en Anki, **sin alterar en absoluto el algoritmo de repetición espaciada, los intervalos, el factor de facilidad, las colas oficiales ni el historial `revlog`**.

Además, incorpora el **Estudio de Lectura Contextual con IA** en **Web**, **Anki Desktop** y **Android APK** para practicar las palabras repasadas hoy dentro de textos e historias reales con audio dual e historial sin conexión.

---

## 1. Regla Fundamental de Seguridad

Toda sesión de repaso adicional es **100% de solo lectura**:

- **0 escrituras en `revlog`**: No se registra ninguna revisión adicional ni ficticia.
- **0 modificaciones en `cards`**: Los campos `due`, `ivl`, `factor`, `reps`, `lapses`, `queue` y `type` permanecen idénticos.
- **Sin botones de calificación**: No existen botones *Again*, *Hard*, *Good* o *Easy*; la autoevaluación es libre y mental.
- **Compatible con FSRS y SM-2**: La programación oficial de Anki no sufre ninguna distorsión.
- **Privacidad total y local**: La lectura de tu base de datos SQLite ocurre localmente en tu ordenador o teléfono Android (para la generación contextual con IA solo se envían las palabras seleccionadas).

---

## 2. Compatibilidad y Descargas (GitHub Releases)

| Plataforma | Versiones Soportadas | Artefacto / Descarga | Mecanismo Técnico |
| :--- | :--- | :--- | :--- |
| **Anki Desktop (Linux / Win / macOS)** | Anki 2.1.50 hasta Anki 26.x (PyQt6 / PyQt5, incluido Ubuntu Snap) | **`anki_day_review.ankiaddon`** (desde `anki_day_review/` o pestaña Instalador Web) | Complemento Python oficial (`aqt.mw`, botón en mazo + `Ctrl+Alt+R`, doble motor `AnkiWebView` / `QTextBrowser` y módulo `story_reading.py`) |
| **AnkiDroid (Android)** | Android 8.0 (API 26) hasta Android 14+ | [**Descargar `AnkiDayReview.apk` (última versión)**](https://github.com/brauliofv/anki-day-review/releases/latest/download/AnkiDayReview.apk) | App nativa Kotlin + Jetpack Compose, Material 3 (Twilight Dark / Daylight Light), WebView HTML/CSS/imágenes, audio inline y SQLite `OPEN_READONLY` vía ContentProvider / SAF |
| **Simulador y Estudio Web** | Navegadores modernos | **`npm run dev`** (`server.ts` + Vite/React) | Simulador completo con importador `.apkg`/`.colpkg`, estudio de lectura contextual, auditoría FSRS y empaquetador `.ankiaddon` |

> **Nota técnica sobre AnkiDroid:**
> AnkiDroid es una aplicación nativa Android (Java/Kotlin) y **no dispone de intérprete Python ni de sistema de complementos `.ankiaddon`**. Además, *Scoped Storage* en Android 11+ impide leer directamente carpetas privadas de otras apps. Por ello, en Android se distribuye la aplicación independiente **`AnkiDayReview.apk`** compilada desde `android_companion/`.

---

## 3. Características Principales

### 3.1 Diseño Dual Twilight Dark y Daylight Light
- **Dos temas completos sincronizados en Web y Android**:
  - **Twilight Dark** (predeterminado): fondo carbón profundo (`#0D0F12`), tarjetas estructuradas (`#15181F`), acentos ámbar-naranja (`#EA6A12`) y dorado cálido para metas e hitos.
  - **Daylight Light**: fondo claro limpio (`#F5F6F8`), superficies blancas (`#FFFFFF`) y el mismo sistema semántico ámbar-naranja y esmeralda para indicadores FSRS.
- **Conmutador en 1 clic**: botón **Claro / Oscuro** disponible en la barra superior de la Web y en la pantalla principal de Android.

### 3.2 Estudio de Lectura Contextual con IA (Web, Anki Desktop y Android)
Conecta las palabras repasadas hoy con relatos o diálogos reales para aprender en contexto:
- **11 temáticas disponibles**:
  1. Fotografía
  2. Ciencia
  3. Medicina
  4. Viajes y cultura
  5. Tecnología e IA
  6. Misterio y ficción
  7. Vida cotidiana
  8. Historia y arte
  9. Negocios y productividad
  10. Propuesta aleatoria
  11. Tema libre personalizado (escribe tu propio tema)
- **Nivel CEFR, formato y extensión**: elige entre **`A1-A2`**, **`B1-B2`** o **`C1`**, formato **Historia** o **Diálogo**, y extensión **Breve** o **Media**.
- **Botón «📋 Prompt» 100% offline (Web, Escritorio y Android)**: genera automáticamente un *prompt* estructurado con tus palabras, temática, nivel, formato y extensión, y lo copia al portapapeles **sin usar servidor ni terminal**, listo para pegar en ChatGPT, Gemini, Claude o tu IA favorita.
- **Descarte automático inteligente + lista editable**: filtra y aparta automáticamente tarjetas de **solo imagen**, **solo audio** (`[sound:...]`), nombres de archivo o marcadores vacíos (con visor desplegable de descartadas), permitiendo marcar/desmarcar palabras o añadir palabras manuales.
- **Lote recomendado inteligente**: selecciona automáticamente hasta **12 palabras** en el idioma/sistema de escritura dominante, **priorizando las tarjetas falladas hoy** (`[Refuerzo]`), además de accesos rápidos para **Falladas**, **Todas** o **Ninguna**.
- **Texto interactivo y traducción desplegable**: palabras objetivo resaltadas en su idioma original; al tocar una palabra se muestra su significado en español (glosario integrado) y pronunciación, con panel desplegable de traducción completa.
- **Modo huecos (Cloze)**: oculta las palabras objetivo dentro del relato (`[_____]`) para poner a prueba tu memoria activa y revelarlas una a una o todas juntas.
- **Audio dual**:
  - **🔊 Voz natural IA** (servidor Gemini TTS cuando hay conexión).
  - **🗣️ TTS del sistema / dispositivo** (totalmente funcional **sin conexión** en Web, Desktop y Android).
- **Historial offline persistente**: guarda automáticamente hasta **20 lecturas** en local (`localStorage` en Web, `reading_history.json` en Anki Desktop y `SharedPreferences` en Android), con marcador de **favoritas (`★`)** para releer y escuchar sin internet.

### 3.3 Complemento de Escritorio (`anki_day_review/`)
- **Acceso directo por mazo y global**: botones **«🔄 Repasar tarjetas de hoy»** y **«📖 Lectura contextual con IA»** en la pantalla de entrada de cada mazo, además de acceso global desde **Herramientas** o `Ctrl+Alt+R`.
- **Doble motor de renderizado**:
  - **Visor WebEngine (`AnkiWebView`)**: activo por defecto para respetar al 100% el CSS personalizado del mazo, tarjetas Cloze, tablas, furigana (`<ruby>`), modo oscuro (`nightMode`) e imágenes responsivas.
  - **Visor Nativo Qt (`QTextBrowser`)**: conmutable en 1 clic desde el encabezado como respaldo en entornos como Ubuntu Snap.
- **Audio interactivo**: reproducción automática al mostrar pregunta/respuesta, botones clicables dentro de la tarjeta (`[anki:play:...]`) y botón dedicado **`🔊 Audio (R)`**.
- **Inspector de Diagnóstico en vivo**: botón **«🔍 Diagnóstico»** para inspeccionar ID de tarjeta, HTML crudo, longitud y estado de audios.

### 3.4 Aplicación Android Companion (`android_companion/`)
- **Detección y conexión automática con AnkiDroid (1 toque)**: detecta **AnkiDroid**, solicita permiso y consulta las tarjetas estudiadas hoy (`rated:1`) vía `ContentResolver.query` (solo lectura).
- **Lectura contextual e historial offline**: acceso directo tanto desde el inicio como tras cargar tarjetas de hoy, con Lote recomendado, Cloze interactivo, Voz IA y TTS offline.
- **Diseño CSS fiel del modelo y audio inline**: conserva estilos de Anki, convierte `[sound:...]` y `[anki:play:...]` en botones **`▶`** para reproducir `.mp3` desde la caché local e incluye lector `TextToSpeech`.
- **Caché multimedia persistente + modo archivo**: importa imágenes y audios `.mp3` desde `.colpkg`/`.apkg` heredado o desde la carpeta `collection.media`, o abre manualmente `collection.anki2`/`.colpkg` en `SQLiteDatabase.OPEN_READONLY`.

---

## 4. Configurar el «Servidor de lectura» (Cómo evitar el error HTTP 404)

Para generar lecturas nuevas con IA y escuchar la **Voz IA del servidor** desde **Anki Desktop** o **Android APK**, el campo **«Servidor de lectura»** debe apuntar a una instancia activa del servidor Express (`server.ts`).

> **¿Por qué puede aparecer `HTTP 404` con la URL `ais-pre-...run.app`?**
> La URL `https://ais-pre-...run.app` corresponde a la vista compartida de AI Studio y **devuelve `404` si la aplicación aún no ha sido publicada/desplegada en Cloud Run**. Por su parte, la URL `ais-dev-...run.app` requiere sesión de navegador con cookies de Google (`302`), por lo que no acepta peticiones directas desde Anki Desktop o Android.

Tienes **3 opciones** para usar Lectura Contextual sin errores:

### Opción 1: Usar el Simulador Web directamente (sin configurar URL)
- Al abrir la aplicación web en tu navegador (AI Studio o en local), las rutas `/api/story/generate` y `/api/story/tts` funcionan automáticamente en el mismo dominio sin necesitar URL externa.

### Opción 2: Desplegar el servidor en Cloud Run (para usar desde Desktop y Android en cualquier lugar)
1. Despliega el proyecto en **Google Cloud Run** (botón **Deploy** en AI Studio o `gcloud run deploy`) asegurando que la variable `GEMINI_API_KEY` esté configurada y el servicio permita invocación pública.
2. Copia la URL pública resultante (ej. `https://anki-day-review-xxxx.a.run.app`).
3. Pégala en **Servidor de lectura** dentro de Anki Desktop (o en Android bajo **Servidor**) y pulsa **Comprobar conexión** (Desktop guardará la URL en `config.json`).

### Opción 3: Ejecutar el servidor localmente en tu ordenador (`http://127.0.0.1:3000`)
Ideal si ya tienes el repositorio en tu PC con Node.js 20+:
```bash
npm install
GEMINI_API_KEY="tu_clave_de_gemini" npm run dev
```
- **En Anki Desktop (mismo PC)**: pulsa el botón **«Usar local»** o escribe `http://127.0.0.1:3000`.
- **En Android (mismo Wi-Fi)**: escribe la IP local de tu ordenador (por ejemplo `http://192.168.1.50:3000`).

*(Recuerda que también puedes usar el botón **«📋 Prompt»** en cualquier momento para copiar las instrucciones listas sin conexión, y que todas las lecturas ya generadas permanecen accesibles en **Historial offline** junto con **TTS Sistema / TTS**).*

---

## 5. Descarga e Instalación desde GitHub (Android APK)

### Opción A: Descargar `AnkiDayReview.apk` ya compilado (Sin terminal)
1. Descarga el APK directamente desde GitHub Releases:
   - **Descarga directa:** [AnkiDayReview.apk (última versión)](https://github.com/brauliofv/anki-day-review/releases/latest/download/AnkiDayReview.apk)
   - **Página de Releases:** [Ver todas las publicaciones (`latest`)](https://github.com/brauliofv/anki-day-review/releases/latest)
2. Ábrelo en tu teléfono Android, permite la instalación de aplicaciones desde esa fuente si Android lo solicita y pulsa **Instalar**.

### Opción B: Cómo genera GitHub el `.apk` automáticamente
El flujo **`.github/workflows/ci.yml`** compila automáticamente **`android_companion/`** en cada `push` a `main`/`master` (o manualmente desde **Actions → Build AnkiDayReview APK → Run workflow**) usando **JDK 21** y **Gradle 8.5**, publicando **`AnkiDayReview.apk`** en el Release **`latest`**.

> Para **Anki Desktop**, descarga `anki_day_review.ankiaddon` desde el generador de la aplicación web o comprime los archivos de `anki_day_review/` e instálalo desde **Herramientas → Complementos → «Instalar desde archivo...»**.

---

## 6. Cómo usar en Android (AnkiDroid)

### Paso 1: Conectar y repasar
1. Abre **AnkiDroid** y realiza tu sesión oficial del día.
2. Abre **Anki Day Review**: detectará AnkiDroid automáticamente en tu teléfono.
3. La primera vez pulsa **«Conectar con AnkiDroid (Dar permiso)»** y acepta el permiso en Android.
4. Elige el mazo y el orden, y pulsa **«Repasar tarjetas de hoy»** o **«📖 Lectura contextual con tus palabras»**.

### Paso 2: Cargar imágenes y audios `.mp3` (una sola vez)
Por seguridad de Android 11+ (*Scoped Storage*), AnkiDroid no permite que otras apps lean directamente su carpeta privada `Android/data/com.ichi2.anki/files/AnkiDroid/collection.media`.

#### Método recomendado (Opción A — Exportar `.colpkg` desde AnkiDroid, sin apps extra)
1. En **AnkiDroid**, toca los **3 puntos (`⋮`)** arriba a la derecha → **Exportar** → elige **Paquete de colección (`.colpkg`)**.
2. Activa **"Incluir archivos multimedia"** y **"Soporte para versiones anteriores de Anki"**.
3. Guarda el archivo en la carpeta **Descargas (`Download`)** de tu teléfono.
4. Abre **Anki Day Review**, baja a **Imágenes y audios .mp3 locales** y pulsa **«📦 Importar medios de .colpkg / .apkg (heredado)»** → selecciona ese `.colpkg` en **Descargas**.
5. **Espera unos segundos** a que termine de extraer los archivos y crear la caché multimedia local hasta ver el aviso con el total importado.

*(Una vez creada la caché, puedes borrar el `.colpkg` de Descargas si quieres; las imágenes y audios quedarán guardados en la app).*

#### Método alternativo (Opción B — Importar carpeta `collection.media`)
- Si tu AnkiDroid usa la ruta visible `Almacenamiento interno / AnkiDroid / collection.media` o copiaste esa carpeta a `Descargas/AnkiMedia`, usa **«📁 Importar carpeta de medios (collection.media)»**.

---

## 7. Estructura del Proyecto

```text
anki-day-review/
├── .github/workflows/
│   └── ci.yml                             # Workflow Android: JDK 21 + Gradle 8.5 -> AnkiDayReview.apk (Release latest)
├── server.ts                              # Servidor Express + Vite API (/api/health, /api/story/generate, /api/story/tts)
├── anki_day_review/                       # Complemento para Anki Desktop (Python / PyQt6 & PyQt5)
│   ├── __init__.py                        # Hooks de mazo, menú Herramientas y atajo Ctrl+Alt+R
│   ├── day_review_logic.py                # Cutoff de día (rollover) y consultas SQL solo lectura
│   ├── ui_dialog.py                       # Diálogo de repaso con doble motor (WebEngine / Qt), audio y diagnóstico
│   ├── story_reading.py                   # Estudio de lectura contextual, Cloze, historial offline y voz dual
│   ├── manifest.json                      # Metadatos del add-on
│   ├── config.json                        # Configuración predeterminada (incluye story_backend_url)
│   └── config.md                          # Documentación de configuración
├── android_companion/                     # Proyecto completo Gradle/Kotlin para Android (.apk)
│   ├── build.gradle.kts                   # Configuración Gradle raíz (AGP 8.2.2 / Kotlin 1.9.22)
│   ├── settings.gradle.kts                # Definición del módulo :app
│   ├── gradle.properties                  # Parámetros AndroidX y JVM
│   ├── TECNICA_ANKIDROID.md               # Investigación técnica sobre AnkiDroid y Scoped Storage
│   └── app/
│       ├── build.gradle.kts               # Dependencias Compose, Material 3 y SQLite
│       ├── proguard-rules.pro             # Reglas de empaquetado
│       └── src/
│           ├── main/
│           │   ├── AndroidManifest.xml
│           │   ├── res/                   # Iconos adaptativos, strings y temas Claro/Oscuro
│           │   └── java/com/ankidayreview/app/
│           │       ├── MainActivity.kt
│           │       ├── AnkiDroidContract.kt
│           │       ├── ContextualStoryService.kt
│           │       └── ReviewSessionManager.kt
│           └── test/java/com/ankidayreview/app/
│               └── ReviewSessionManagerTest.kt
├── tests/
│   └── test_anki_day_review.py            # Suite de pruebas Python (25 casos, incluye lectura contextual, historial y prompt offline)
├── src/                                   # Simulador web interactivo, Estudio Contextual y generador .ankiaddon
├── GUIA_INSTALACION_LINUX.md              # Guía detallada para Linux
├── GUIA_ANKIDROID.md                      # Guía detallada para Android / AnkiDroid
├── GUIA_GITHUB_Y_ANKIWEB.md               # Guía de publicación en GitHub y AnkiWeb
└── README.md                              # Documentación principal
```

---

## 8. Pruebas Automatizadas

- **Complemento de escritorio y lógica Python (25 pruebas)**:
  ```bash
  python3 tests/test_anki_day_review.py
  ```
- **Lógica Android (JUnit 4) y compilación local del APK**:
  ```bash
  cd android_companion
  gradle testDebugUnitTest assembleDebug
  ```
- **Simulador web (Node.js)**:
  ```bash
  npx --yes tsx --test src/utils/dayReviewEngine.test.ts
  npm run lint
  npm run build
  ```

---

## 9. Copia de Seguridad y Desinstalación Limpia (Escritorio)

1. Antes de probar cualquier complemento nuevo, guarda un respaldo en Anki: **Archivo → Exportar → Paquete de colección (*.colpkg)**.
2. Para desinstalar desde la interfaz de Anki: **Herramientas → Complementos → Seleccionar «Anki Day Review» → Eliminar**.
3. O manualmente en Linux:
   ```bash
   rm -rf ~/.local/share/Anki2/addons21/anki_day_review
   ```
   En Android basta con desinstalar la app **Anki Day Review** como cualquier otra aplicación.
