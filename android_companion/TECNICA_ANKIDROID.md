# Investigación Técnica de Integración con AnkiDroid (Android)

Este documento detalla la investigación obligatoria sobre la viabilidad, restricciones del sistema operativo Android y opciones de integración técnica para **Anki Day Review** en Android.

---

## 1. ¿Por qué AnkiDroid NO puede utilizar el complemento de escritorio (.py / aqt)?

1. **Entorno de ejecución**:
   - Anki de escritorio se ejecuta sobre CPython con la biblioteca Qt (PyQt5 / PyQt6) para la interfaz de usuario, y su backend Rust compilado para arquitecturas x86_64 / arm64 de escritorio.
   - AnkiDroid es una aplicación nativa de Android desarrollada en **Java y Kotlin** que corre sobre la máquina virtual Android Runtime (ART/Dalvik).
   - **AnkiDroid no incluye un intérprete de Python** ni el framework `aqt`. Por tanto, los archivos `.py` colocados en `addons21` no tienen ningún efecto en AnkiDroid.

2. **Inexistencia de un sistema de complementos Python en AnkiDroid**:
   - El equipo de AnkiDroid ha dejado documentado formalmente que no soportará complementos en Python debido a restricciones de seguridad de Android (prohibición de ejecución de código dinámico no verificado en Google Play) y sobrecoste de empaquetar un entorno Python completo.

---

## 2. Investigación de las API Oficiales de AnkiDroid

AnkiDroid ofrece dos vías oficiales de interacción para aplicaciones de terceros:

### Vía A: La API Pública ContentProvider (`com.ichi2.anki.provider.CardContentProvider`)
- **Permisos requeridos en AndroidManifest.xml**:
  ```xml
  <uses-permission android:name="com.ichi2.anki.permission.READ_WRITE_DATABASE" />
  ```
- **Contrato de datos (`FlashCardsContract`)**:
  - `FlashCardsContract.Note`: Permite crear y consultar notas.
  - `FlashCardsContract.Card`: Permite consultar tarjetas.
  - `FlashCardsContract.Deck`: Permite consultar mazos.
  - `FlashCardsContract.ReviewInfo`: Proporciona información para el planificador oficial.

### Limitación crítica de la Vía A:
El `ContentProvider` público de AnkiDroid fue diseñado principalmente para que aplicaciones externas (como diccionarios, lectores de libros electrónicos o aplicaciones de idiomas) puedan **insertar tarjetas** en AnkiDroid. 
**No expone la tabla `revlog` completa** a través de URIs públicas de `ContentProvider` para lectura arbitraria con filtros por timestamp, con el fin de proteger la privacidad de los hábitos de estudio del usuario y evitar modificaciones no controladas.

### Vía B: Arquitectura de Aplicación Complementaria (Companion App) mediante Storage Access Framework (SAF)
A partir de **Android 11 (API 30)** y **Android 13/14 (API 33/34)**, Android introdujo **Scoped Storage** estricto:
- Ninguna aplicación externa puede acceder directamente a los datos privados de AnkiDroid en `/data/data/com.ichi2.anki/`.
- El directorio externo legacy `/sdcard/AnkiDroid/` está restringido o en proceso de migración al almacenamiento aislado de la app.

### Solución Arquitectónica Recomendada y Soportada:
Desarrollar una aplicación nativa para Android (**Anki Day Review Android Companion**):
1. **Modo 1: Apertura de archivo de colección compartida (`collection.anki2` o paquete `.colpkg`)**:
   - El usuario selecciona su colección mediante el selector de documentos estándar de Android (`Intent.ACTION_OPEN_DOCUMENT`).
   - La aplicación abre la base de datos SQLite en modo **estrictamente de solo lectura** (`openDatabase(..., OPEN_READONLY)`).
   - Ejecuta la misma consulta estándar de la especificación común:
     ```sql
     SELECT DISTINCT cid FROM revlog WHERE id >= ? ORDER BY id ASC
     ```
   - Presenta la interfaz de repaso seguro con Jetpack Compose / Material 3, mostrando pregunta, botón "Mostrar respuesta", navegación y cero botones de calificación.
2. **Modo 2: AnkiDroid API ContentProvider (cuando AnkiDroid expone soporte)**:
   - Utiliza `ContentResolver.query()` solicitando el permiso `com.ichi2.anki.permission.READ_WRITE_DATABASE`.

---

## 3. Matriz de Compatibilidad y Coste de Mantenimiento

| Plataforma | Soporte | Mecanismo | Nivel de Seguridad | Coste Mantenimiento |
| :--- | :--- | :--- | :--- | :--- |
| **Anki Desktop (Linux / Win / Mac)** | 100% Nativo | Python Add-on (`aqt`, Qt6/Qt5) | 100% Seguro (0 escrituras) | Bajo (código Python unificado) |
| **AnkiDroid (Android 8.0 - 14+)** | Nativo vía Companion App | Kotlin + SQLite Read-Only (SAF) | 100% Seguro (Apertura Read-Only) | Medio (requiere compilar APK Android) |

---

## 4. Estructura del Componente Android Provisto

El proyecto incluye el código fuente completo del módulo Android en `android_companion/`:
- `AndroidManifest.xml`: Declaración de permisos transparentes y actividades.
- `build.gradle.kts`: Configuración de Gradle, dependencias de AndroidX, SQLite y Material 3.
- `MainActivity.kt`: Interfaz de usuario con botón "Seleccionar colección", contador de tarjetas de hoy y pantalla de repaso.
- `AnkiDroidReviewContract.kt`: Definición del contrato y consultas SQL de solo lectura.
- `ReviewSessionManager.kt`: Máquina de estados en memoria para la sesión de repaso.
