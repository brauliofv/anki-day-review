# Guía de Instalación Paso a Paso para Linux (Anki de Escritorio)

Esta guía explica de forma sencilla y ordenada cómo instalar, probar y desinstalar el complemento **Anki Day Review** en cualquier distribución de Linux (Ubuntu, Debian, Fedora, Arch Linux, etc.).

---

## Requisitos Previos

1. Tener instalado Anki de escritorio (versión 2.1.50 o superior, incluyendo Anki 23.x y Anki 24.x).
2. Tener configurado tu perfil de Anki con tus mazos.

---

## Paso 1: Crear una Copia de Seguridad Preventiva

Antes de instalar cualquier complemento, es una buena práctica respaldar tu colección:

1. Abre Anki.
2. Haz clic en el menú superior: **Archivo** → **Exportar...**
3. En el desplegable de formato, selecciona: **Paquete de colección de Anki (*.colpkg)**.
4. Asegúrate de marcar la casilla **"Incluir medios"**.
5. Haz clic en **Exportar...** y guarda el archivo en tu carpeta de Documentos.

*(Si alguna vez necesitaras restaurar esta copia, simplemente irías a Archivo → Importar... y seleccionarías este archivo).*

---

## Paso 2: Crear un Perfil de Prueba (Recomendado para la primera verificación)

1. En Anki, haz clic en **Archivo** → **Cambiar de perfil**.
2. Pulsa en **Añadir** y escribe el nombre: `PruebaDayReview`.
3. Haz doble clic en el perfil nuevo para entrar.
4. Añade 2 tarjetas sencillas (ejemplo: "¿Capital de Francia? -> París").
5. Realiza un repaso de esas tarjetas pulsando "Comenzar a estudiar" y respondiendo "Bien".

---

## Paso 3: Localizar la Carpeta de Complementos de Anki en Linux

En Linux, Anki guarda los complementos en la ruta oculta de tu usuario:

```bash
~/.local/share/Anki2/addons21/
```

Puedes abrir una terminal y comprobar si la carpeta existe con este comando:
```bash
ls -la ~/.local/share/Anki2/addons21/
```

Si la carpeta `addons21` no existiera todavía (por ejemplo, si es una instalación limpia de Anki sin otros complementos), créala con:
```bash
mkdir -p ~/.local/share/Anki2/addons21/
```

---

## Paso 4: Copiar el Complemento Anki Day Review

Copia la carpeta `anki_day_review` dentro de la carpeta de complementos:

```bash
# Suponiendo que has descargado o clonado el proyecto en ~/anki-day-review:
cp -r ~/anki-day-review/anki_day_review ~/.local/share/Anki2/addons21/anki_day_review
```

Comprueba que los archivos estén en su lugar:
```bash
ls -l ~/.local/share/Anki2/addons21/anki_day_review
```

Deberías ver los archivos:
- `__init__.py`
- `day_review_logic.py`
- `ui_dialog.py`
- `manifest.json`
- `config.json`
- `config.md`

---

## Paso 5: Iniciar Anki y Comprobar la Instalación

1. Cierra Anki por completo si estaba abierto y vuelve a iniciarlo.
2. En la barra de menú superior, haz clic en **Herramientas (Tools)**.
3. Observarás una nueva opción:
   **"Repasar tarjetas de hoy (Anki Day Review)"**
4. También puedes acceder mediante el atajo de teclado:
   `Ctrl + Alt + R`

---

## Paso 6: Realizar tu Primer Repaso Adicional Seguro

1. Haz clic en la opción del menú o pulsa `Ctrl + Alt + R`.
2. Si has estudiado tarjetas hoy, se abrirá la ventana de **Anki Day Review**:
   - Verás el distintivo verde: `🛡️ MODO REPASO ADICIONAL (SEGURO — 0 CAMBIOS A FSRS/SM-2)`.
   - Aparece la pregunta de la tarjeta.
   - Pulsa la **Barra Espaciadora** o el botón azul **"Mostrar respuesta"**.
   - Se revelará la respuesta. Evalúa mentalmente tu recuerdo.
   - Pulsa de nuevo la **Barra Espaciadora** o el botón **"Siguiente tarjeta"**.
   - Puedes usar las **Flechas Izquierda / Derecha** para moverte hacia adelante y hacia atrás libremente.
   - Pulsa **Esc** o "Terminar" en cualquier momento para salir.

---

## Paso 7: Comprobar la Integridad de tu Programación

Para convencerte de que nada ha cambiado:
1. Revisa las estadísticas oficiales de Anki (**Estadísticas** en la barra superior).
2. Observarás que no se ha registrado ninguna revisión adicional y que los intervalos futuros de tus tarjetas no se han movido ni un solo día.

---

## Cómo Desinstalar el Complemento

Para desinstalarlo en cualquier momento:
1. Cierra Anki.
2. Ejecuta en tu terminal:
   ```bash
   rm -rf ~/.local/share/Anki2/addons21/anki_day_review
   ```
3. Vuelve a abrir Anki. El complemento habrá desaparecido limpiamente sin dejar ningún residuo.
