# Anki Day Review 🛡️
### Repaso adicional diario sin alterar la repetición espaciada (FSRS / SM-2)

**Anki Day Review** es una herramienta especializada diseñada para permitir a los estudiantes volver a repasar, tantas veces como deseen durante el mismo día y de forma totalmente manual, las tarjetas que ya han sido estudiadas en Anki, **sin alterar en absoluto los algoritmos de repetición espaciada, los intervalos, el factor de facilidad, las colas oficiales ni el historial de revisiones**.

---

## 1. Regla Fundamental de Seguridad

Queda terminantemente prohibido que una sesión de repaso adicional modifique la programación de Anki. La herramienta se rige por las siguientes garantías inmutables:

- **0 escrituras en `revlog`**: No se inserta ninguna revisión ficticia.
- **0 modificaciones en `cards`**: Los valores de `due`, `ivl`, `factor`, `reps`, `lapses`, `queue` y `type` permanecen inalterados.
- **Sin botones de calificación**: La interfaz no incluye botones como *Again*, *Hard*, *Good* o *Easy*. La autoevaluación es mental.
- **Compatible con FSRS y SM-2**: Al no emitir calificaciones, el modelo de memoria de FSRS y las matrices de estabilidad no sufren ninguna distorsión.
- **Totalmente local**: No requiere cuentas externas, ni envía datos fuera de tu dispositivo.

---

## 2. Compatibilidad por Plataforma

| Plataforma | Versiones Soportadas | Estado de la Integración | Mecanismo Técnico |
| :--- | :--- | :--- | :--- |
| **Anki Desktop (Linux / Win / macOS)** | Anki 2.1.50 hasta Anki 24.x+ (PyQt6 / PyQt5) | **100% Nativo y Verificado** | Complemento Python oficial (`aqt.mw`, menú Herramientas, `col.db` de solo lectura) |
| **AnkiDroid (Android)** | Android 8.0 (API 26) hasta Android 14+ | **Aplicación Companion Independiente** | Kotlin + SQLite de solo lectura mediante Storage Access Framework (SAF) |

> **Nota técnica fundamental sobre AnkiDroid:**
> AnkiDroid es una aplicación nativa Android (Java/Kotlin) y **no cuenta con un intérprete de Python**. No es posible instalar el complemento de escritorio en AnkiDroid. Además, las restricciones de *Scoped Storage* de Android 11+ impiden que apps externas lean directamente la base interna de AnkiDroid sin autorización explícita. Por ello, la integración en Android se realiza mediante la aplicación complementaria independiente (`android_companion/`).

---

## 3. Estructura del Proyecto

```text
anki-day-review/
├── anki_day_review/               # Complemento para Anki de escritorio (Linux / Win / Mac)
│   ├── __init__.py                # Registro del complemento y menú en Anki
│   ├── day_review_logic.py        # Algoritmo de corte de día y consultas de solo lectura
│   ├── ui_dialog.py               # Diálogo gráfico de repaso (PyQt6 / PyQt5)
│   ├── manifest.json              # Metadatos del complemento Anki
│   ├── config.json                # Configuración predeterminada (rollover_hour, etc.)
│   └── config.md                  # Documentación de las opciones de configuración
├── android_companion/             # Código fuente de la app Android complementaria
│   ├── TECNICA_ANKIDROID.md       # Investigación técnica y viabilidad de AnkiDroid
│   └── app/
│       ├── src/main/AndroidManifest.xml
│       ├── build.gradle.kts
│       └── src/main/java/com/ankidayreview/app/
│           ├── MainActivity.kt
│           ├── AnkiDroidContract.kt
│           └── ReviewSessionManager.kt
├── tests/
│   └── test_anki_day_review.py    # Suite de pruebas automatizadas en Python (14 casos)
├── src/                           # Aplicación web / banco de pruebas interactivo
├── GUIA_INSTALACION_LINUX.md      # Manual detallado paso a paso para usuarios Linux
├── GUIA_ANKIDROID.md              # Manual de uso y limitaciones en Android
└── README.md                      # Documento principal
```

---

## 4. Instalación Rápida en Anki de Escritorio (Linux)

1. **Localizar la carpeta de complementos de Anki**:
   En Linux, la ruta estándar es:
   ```bash
   ~/.local/share/Anki2/addons21/
   ```

2. **Copiar o enlazar la carpeta `anki_day_review`**:
   ```bash
   cp -r anki_day_review ~/.local/share/Anki2/addons21/anki_day_review
   ```

3. **Reiniciar Anki**:
   Cierra y vuelve a abrir Anki.

4. **Verificar el menú**:
   En la barra superior de Anki, ve a **Herramientas (Tools)** → **Repasar tarjetas de hoy (Anki Day Review)** o presiona el atajo `Ctrl+Alt+R`.

---

## 5. Casos de Prueba Verificados (14 de 14)

El archivo `tests/test_anki_day_review.py` implementa y verifica automáticamente los 14 casos requeridos:

1. **Sin tarjetas estudiadas**: Muestra aviso informativo sin generar excepciones.
2. **Tarjetas de la mañana**: Se incluyen correctamente a partir de la hora de rollover.
3. **Nuevas y antiguas**: Se seleccionan tanto tarjetas recién aprendidas (`type 0`) como repasadas (`type 2`).
4. **Correctas e incorrectas**: No filtra por calificación (incluye tanto falladas *Again* como acertadas *Easy*).
5. **Deduplicación estricta**: Si una tarjeta se repasa varias veces en el día, aparece solo 1 vez.
6. **Repasos repetidos**: Es posible realizar múltiples sesiones adicionales en un mismo día.
7. **Corte de día de Anki**: Las tarjetas del día anterior quedan excluidas automáticamente según el rollover.
8. **Cierre voluntario**: El usuario puede cerrar la sesión en cualquier momento sin dejar huella en la colección.
9. **Tarjetas especiales**: Renderizado fiel de Cloze (`{{c1::...}}`), imágenes y etiquetas de audio.
10. **Revisiones de aprendizaje**: Captura tanto tarjetas normales como en cola de aprendizaje.
11. **Auditoría de integridad estricta**: Compara hashes SHA-256 de `cards` y `revlog` antes y después de la sesión, comprobando 0 cambios.
12. **Simulación de Android**: Comprueba las consultas SQLite idénticas para la aplicación companion.
13. **Manejo de excepciones**: Errores de conexión o permisos son interceptados con seguridad.
14. **Regresión**: El planificador oficial de Anki mantiene sus colas y fechas de repaso intactas.

Para ejecutar las pruebas en tu terminal:
```bash
python3 tests/test_anki_day_review.py
```

---

## 6. Procedimiento de Copia de Seguridad y Recuperación

Antes de instalar cualquier complemento en tu colección real:

1. **Crear una copia de seguridad en Anki**:
   - Ve a **Archivo** → **Exportar...**
   - Formato: **Paquete de colección de Anki (*.colpkg)**.
   - Marca la casilla **Incluir medios**.
   - Guarda el archivo en un lugar seguro (por ejemplo, `copia_seguridad_anki.colpkg`).
2. **Probar primero con un perfil de prueba**:
   - En Anki: **Archivo** → **Cambiar de perfil** → **Añadir**.
   - Nombre: `PerfilDePrueba`. Crea 3 o 4 tarjetas, estúdialas y prueba el complemento ahí antes de usarlo en tu perfil principal.
3. **Desinstalación limpia**:
   - Simplemente elimina la carpeta:
     ```bash
     rm -rf ~/.local/share/Anki2/addons21/anki_day_review
     ```
   - Reinicia Anki. Al no haber modificado la base de datos, tu colección queda exactamente como estaba.
