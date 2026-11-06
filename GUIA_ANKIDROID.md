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

## 3. Instrucciones de Compilación de la Aplicación Android

Si deseas compilar el APK de prueba en tu máquina:

### Requisitos:
- Android Studio Iguana / Jellyfish o superior.
- JDK 17 configurado.
- Android SDK con API 34.

### Comandos de terminal:
```bash
# Acceder a la carpeta del proyecto Android
cd android_companion

# Compilar el paquete instalable (APK debug)
./gradlew assembleDebug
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

## 4. Cómo Exportar tu Colección desde AnkiDroid para el Repaso

Para disponer del archivo `collection.anki2` en tu móvil:
1. En AnkiDroid, pulsa en el menú lateral (icono de tres líneas) → **Ajustes** → **Avanzado**.
2. Pulsa en **"Crear copia de seguridad"** o exporta tu colección a la memoria del teléfono.
3. Abre **Anki Day Review** en tu Android, pulsa "Cargar collection.anki2" y selecciona dicha copia.
4. Podrás repasar todas las tarjetas de hoy tantas veces como desees sin alterar en nada tu sesión de AnkiDroid.
