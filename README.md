# Anki Day Review 🛡️
### Repaso adicional diario sin alterar la repetición espaciada (FSRS / SM-2)

**Anki Day Review** permite volver a repasar, manualmente y tantas veces como quieras durante el mismo día, las tarjetas que ya estudiaste hoy en Anki, **sin alterar en absoluto el algoritmo de repetición espaciada, los intervalos, el factor de facilidad, las colas oficiales ni el historial `revlog`**.

---

## 1. Regla Fundamental de Seguridad

Toda sesión de repaso adicional es **100% de solo lectura**:

- **0 escrituras en `revlog`**: No se registra ninguna revisión adicional ni ficticia.
- **0 modificaciones en `cards`**: Los campos `due`, `ivl`, `factor`, `reps`, `lapses`, `queue` y `type` permanecen idénticos.
- **Sin botones de calificación**: No existen botones *Again*, *Hard*, *Good* o *Easy*; la autoevaluación es libre y mental.
- **Compatible con FSRS y SM-2**: La programación oficial de Anki no sufre ninguna distorsión.
- **Privacidad total y local**: Todo se ejecuta localmente en tu ordenador o teléfono Android.

---

## 2. Compatibilidad y Descargas (GitHub Releases)

| Plataforma | Versiones Soportadas | Artefacto Generado en GitHub | Mecanismo Técnico |
| :--- | :--- | :--- | :--- |
| **Anki Desktop (Linux / Win / macOS)** | Anki 2.1.50 hasta Anki 26.x (PyQt6 / PyQt5, incluido Ubuntu Snap) | **`anki_day_review.ankiaddon`** | Complemento Python oficial (`aqt.mw`, botón en mazo + `Ctrl+Alt+R`, doble motor `AnkiWebView` / `QTextBrowser`) |
| **AnkiDroid (Android)** | Android 8.0 (API 26) hasta Android 14+ | **`AnkiDayReview-android.apk`** | App nativa Kotlin + Jetpack Compose, WebView HTML/CSS/imágenes y SQLite `OPEN_READONLY` vía Storage Access Framework (SAF) |

> **Nota técnica sobre AnkiDroid:**
> AnkiDroid es una aplicación nativa Android (Java/Kotlin) y **no dispone de intérprete Python ni de sistema de complementos `.ankiaddon`**. Además, *Scoped Storage* en Android 11+ impide leer directamente carpetas privadas de otras apps. Por ello, en Android se distribuye la aplicación independiente **`AnkiDayReview-android.apk`** en `android_companion/`.

---

## 3. Características Principales

### Complemento de Escritorio (`anki_day_review/`)
- **Acceso directo por mazo y global**: Botón **«🔄 Repasar tarjetas de hoy»** en la pantalla de entrada de cada mazo (filtrando ese mazo y submazos), además de acceso global desde **Herramientas** o `Ctrl+Alt+R`.
- **Doble motor de renderizado**:
  - **Visor WebEngine (`AnkiWebView`)**: Activo por defecto para respetar al 100% el CSS personalizado del mazo, tarjetas Cloze, tablas, furigana (`<ruby>`), modo oscuro (`nightMode`) e imágenes responsivas.
  - **Visor Nativo Qt (`QTextBrowser`)**: Conmutable en 1 clic desde el encabezado como respaldo inmune a restricciones gráficas de Ubuntu Snap.
- **Audio interactivo**: Reproducción automática al mostrar pregunta/respuesta, botones clicables dentro de la tarjeta (`[anki:play:...]`) y botón dedicado **`🔊 Audio (R)`**.
- **Inspector de Diagnóstico en vivo**: Botón **«🔍 Diagnóstico»** para inspeccionar ID de tarjeta, HTML crudo, longitud y estado de audios.

### Aplicación Android Companion (`android_companion/`)
- **Lectura directa por SAF**: Abre copias de seguridad **`.colpkg` / `.apkg`** o archivos **`collection.anki2` / `collection.anki21`** en modo `SQLiteDatabase.OPEN_READONLY`.
- **Extracción de medios**: Descomprime imágenes de `.colpkg` en caché temporal de solo lectura para mostrarlas dentro de las tarjetas.
- **Filtros y orden**: Permite filtrar por mazo específico o todos los mazos, y elegir orden **Cronológico**, **Inverso** o **Aleatorio**.
- **Renderizado WebView + TTS**: Muestra HTML, CSS del modelo, Cloze `{{c1::...}}`, Modo Oscuro/Claro y lectura en voz alta mediante `TextToSpeech` (**🔊 Audio**).

---

## 4. Descarga e Instalación desde GitHub

### Opción A: Descargar `.ankiaddon` y `.apk` ya compilados (Sin terminal)
1. Ve a la pestaña **Releases** de tu repositorio en GitHub (o a la última ejecución en **Actions → Artifacts**).
2. Descarga:
   - **Escritorio**: `anki_day_review.ankiaddon` → En Anki ve a **Herramientas → Complementos → «Instalar desde archivo...»**, selecciónalo y reinicia Anki.
   - **Android**: `AnkiDayReview-android.apk` → Ábrelo en tu teléfono Android, acepta instalar desde esa fuente y tócalo para instalar.

### Opción B: Cómo se generan automáticamente el `.apk` y `.ankiaddon` en GitHub
El flujo **`.github/workflows/ci.yml`** compila ambos instalables en la nube de GitHub:
- **En cada `push` a `main` o `master`** (o ejecutando manualmente desde la pestaña **Actions → Run workflow**): ejecuta todas las pruebas, compila el APK con JDK 21 + Gradle 8.5 y **publica/actualiza automáticamente el Release `latest`** con **`AnkiDayReview-android.apk`** y **`anki_day_review.ankiaddon`** listos para descargar (además de guardarlos en **Artifacts**).
- **Si prefieres una versión numerada**:
  ```bash
  git tag -a v1.1.0 -m "Release Desktop + Android APK"
  git push origin v1.1.0
  ```
  GitHub Actions creará el Release `v1.1.0` con ambos archivos adjuntos.

---

## 5. Cómo usar en Android (AnkiDroid)

1. Abre **AnkiDroid** y realiza tu sesión oficial del día.
2. Exporta una copia de respaldo desde AnkiDroid: menú lateral → **Crear copia de seguridad** (`.colpkg`) o copia `collection.anki2`.
3. Abre **Anki Day Review** en tu teléfono y pulsa **«Cargar collection.anki2 / .colpkg»**.
4. Elige el mazo y el orden, y pulsa **«Repasar tarjetas de hoy»**.

---

## 6. Estructura del Proyecto

```text
anki-day-review/
├── .github/workflows/
│   └── ci.yml                             # CI/CD: Tests + .ankiaddon + Android .apk + GitHub Release
├── anki_day_review/                       # Complemento para Anki Desktop (Python / PyQt6 & PyQt5)
│   ├── __init__.py                        # Hooks de mazo, menú Herramientas y atajo Ctrl+Alt+R
│   ├── day_review_logic.py                # Cutoff de día (rollover) y consultas SQL solo lectura
│   ├── ui_dialog.py                       # Diálogo con doble motor (WebEngine / Qt), audio y diagnóstico
│   ├── manifest.json                      # Metadatos del add-on
│   ├── config.json                        # Configuración predeterminada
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
│           │       └── ReviewSessionManager.kt
│           └── test/java/com/ankidayreview/app/
│               └── ReviewSessionManagerTest.kt
├── tests/
│   └── test_anki_day_review.py            # Suite de pruebas Python (19 casos)
├── src/                                   # Simulador web interactivo y generador .ankiaddon
├── GUIA_INSTALACION_LINUX.md              # Guía detallada para Linux
├── GUIA_ANKIDROID.md                      # Guía detallada para Android / AnkiDroid
├── GUIA_GITHUB_Y_ANKIWEB.md               # Guía de publicación en GitHub y AnkiWeb
└── README.md                              # Documentación principal
```

---

## 7. Pruebas Automatizadas

- **Complemento de escritorio y lógica Python (19 pruebas)**:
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
  ```

---

## 8. Copia de Seguridad y Desinstalación Limpia (Escritorio)

1. Antes de probar cualquier complemento nuevo, guarda un respaldo en Anki: **Archivo → Exportar → Paquete de colección (*.colpkg)**.
2. Para desinstalar desde la interfaz de Anki: **Herramientas → Complementos → Seleccionar «Anki Day Review» → Eliminar**.
3. O manualmente en Linux:
   ```bash
   rm -rf ~/.local/share/Anki2/addons21/anki_day_review
   ```
   En Android basta con desinstalar la app **Anki Day Review** como cualquier otra aplicación.
