# Guía de Uso e Integración para AnkiDroid (Android)

Esta guía explica la realidad técnica de AnkiDroid, cómo compilar o utilizar la aplicación complementaria **Anki Day Review Companion** y cómo realizar repasos adicionales en tu dispositivo Android.

---

## 1. Aclaración Importante: Por qué NO se puede instalar un archivo `.py` en AnkiDroid

Los complementos estándar de Anki (archivos Python en `addons21`) **solo funcionan en las versiones de escritorio** (Linux, Windows, macOS).

En Android:
- AnkiDroid es una aplicación nativa escrita en Java y Kotlin.
- Android no incluye Python ni la biblioteca gráfica Qt.
- Google Play prohíbe además la carga de scripts de código no verificados que modifiquen la aplicación principal en tiempo de ejecución.
- El sistema de almacenamiento aislado de Android (*Scoped Storage*, introducido en Android 11 y reforzado en Android 13/14) impide que aplicaciones externas accedan libremente a la carpeta privada `/data/data/com.ichi2.anki/` de AnkiDroid.

Por estos motivos, la solución para Android es una **aplicación complementaria nativa independiente** desarrollada en Kotlin con Jetpack Compose.

---

## 2. Cómo Funciona la Aplicación Complementaria de Android

La aplicación `android_companion` opera según el siguiente flujo de seguridad garantizada:

1. **Apertura mediante Storage Access Framework (SAF)**:
   - El usuario pulsa "Cargar collection.anki2".
   - El sistema Android muestra el selector oficial de documentos del teléfono.
   - Puedes seleccionar tu archivo de colección exportado desde AnkiDroid o sincronizado desde AnkiWeb / Google Drive.

2. **Modo Estrictamente de Solo Lectura**:
   - La base de datos SQLite se abre mediante:
     ```kotlin
     SQLiteDatabase.openDatabase(filePath, null, SQLiteDatabase.OPEN_READONLY)
     ```
   - Si la aplicación intentara escribir un solo byte, el motor SQLite de Android lanzaría una excepción inmediata `SQLiteReadOnlyDatabaseException`.

3. **Consulta Exacta del Día**:
   - Ejecuta:
     ```sql
     SELECT DISTINCT cid FROM revlog WHERE id >= ? ORDER BY id ASC
     ```
   - Identifica las tarjetas estudiadas hoy respetando el horario de cambio de día (rollover a las 04:00 AM).

4. **Interfaz de Repaso Seguro**:
   - Muestra la pregunta.
   - Botón "Mostrar respuesta".
   - Navegación Anterior / Siguiente.
   - **Sin botones de calificación** (ni Again, ni Good, etc.).

---

## 3. Cómo Obtener e Instalar el APK (GitHub o Compilación Local)

### Opción A: Descargar el APK directamente desde GitHub (Recomendado, sin Android Studio)
1. Cada `push` a `main` o `master` (o clic en **Actions → Run workflow**) ejecuta **`.github/workflows/ci.yml`**, que compila **`AnkiDayReview-android.apk`** y actualiza el Release **`latest`**.
2. Entra en tu repositorio de GitHub:
   - Pestaña **Releases** (`latest` o etiqueta `v*`), o
   - Pestaña **Actions** → última ejecución → sección **Artifacts** (`anki_day_review-android-apk`).
3. Descarga el archivo **`AnkiDayReview-android.apk`** en tu teléfono Android, tócalo para abrirlo y confirma **Instalar**.

### Opción B: Compilación local desde terminal
Requisitos: JDK 17, Android SDK (API 34) y Gradle 8.5 (o Android Studio Iguana+).
```bash
# Acceder a la carpeta del proyecto Android
cd android_companion

# Ejecutar pruebas unitarias y compilar el APK
gradle testDebugUnitTest assembleDebug
```

El archivo APK generado se ubicará en:
```text
android_companion/app/build/outputs/apk/debug/app-debug.apk
```

Puedes instalarlo en tu teléfono mediante cable USB y `adb`:
```bash
adb install android_companion/app/build/outputs/apk/debug/app-debug.apk
```

---

## 4. Cómo Usar tu Colección de AnkiDroid

1. En **AnkiDroid**, pulsa el menú lateral → **Crear copia de seguridad** (genera un archivo `.colpkg`) o exporta/copia `collection.anki2`.
2. Abre **Anki Day Review** en tu Android y pulsa **«Cargar collection.anki2 / .colpkg»**.
3. Selecciona el archivo: la app lo copia a una caché privada en modo `SQLiteDatabase.OPEN_READONLY` (0 escrituras posibles).
4. Opcionalmente filtra por mazo o elige el orden y pulsa **«Repasar tarjetas de hoy»**.

