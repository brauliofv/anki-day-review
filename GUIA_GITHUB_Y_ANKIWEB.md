# Guía de Publicación en AnkiWeb, Instalación Gráfica (Sin Terminal) y Gestión con GitHub

Esta guía responde a tus dudas clave:
1. **¿Se puede instalar desde la ventana de complementos de Anki sin tocar la terminal?** Sí, de dos formas muy sencillas.
2. **¿Cómo funciona en AnkiDroid?** Explicación de por qué en Android se instala como una app estándar (.apk) y no como complemento.
3. **¿Cómo crear el repositorio en GitHub y llevar el control de versiones?** Paso a paso con comandos y automatización mediante GitHub Actions.

---

## 1. Instalación en Anki de Escritorio SIN Terminal

Anki dispone de dos métodos 100% gráficos para instalar complementos sin necesidad de abrir la consola:

### Método A: «Instalar desde archivo...» con 1 Clic (Inmediato)
En Anki 2.1.50 o superior:
1. Descarga el paquete empaquetado **`anki_day_review.ankiaddon`** (disponible en la pestaña *Descargar Add-on* de esta aplicación o en GitHub Releases).
2. Abre Anki en tu ordenador.
3. En la barra de menú superior, haz clic en **Herramientas (Tools)** → **Complementos (Add-ons)**.
4. En la ventana que aparece, haz clic en el botón **«Instalar desde archivo...»** (abajo a la derecha).
5. Selecciona el archivo `anki_day_review.ankiaddon`.
6. Anki te mostrará el mensaje: *"Complemento instalado con éxito. Por favor, reinicia Anki para que los cambios surtan efecto."*
7. Reinicia Anki. ¡Listo! Ya verás la opción en el menú Herramientas o pulsando `Ctrl+Alt+R`.

### Método B: Publicar en AnkiWeb para tener un Código Numérico (Ejemplo: `987654321`)
Para que cualquier usuario del mundo pueda instalar tu complemento simplemente escribiendo un número en:
*Herramientas → Complementos → Descargar complementos... → Código*:

1. Inicia sesión con tu cuenta gratuita en **[AnkiWeb](https://ankiweb.net)**.
2. Ve a la sección **Compartir complementos** (*Share Add-on*):  
   URL: `https://ankiweb.net/shared/addons/`
3. Haz clic en **«Upload New Add-on»** (Subir nuevo complemento).
4. Sube el archivo `anki_day_review.ankiaddon` o el `.zip` que contiene la carpeta `anki_day_review`.
5. Rellena el título (*Anki Day Review - Repaso diario sin alterar FSRS*), la descripción y la compatibilidad (Anki 2.1.50+).
6. Al guardar, AnkiWeb le asignará automáticamente un **código numérico único de 8 a 10 dígitos** (por ejemplo: `1842918402`).
7. A partir de ese momento, cualquier persona en Linux, Windows o Mac solo tiene que:
   - Abrir Anki → **Herramientas** → **Complementos**.
   - Pulsar **«Descargar complementos...»**.
   - Pegar tu código numérico y pulsar **Aceptar**.

---

## 2. ¿Cómo Funciona en AnkiDroid (Android)?

En AnkiDroid la situación es diferente a la del escritorio por la arquitectura del sistema operativo:
- **AnkiDroid no tiene pestaña de "Complementos de AnkiWeb"**: AnkiDroid no ejecuta Python ni el framework Qt, por lo que los complementos de escritorio no son compatibles.
- **¿Cómo se instala en Android sin terminal?**  
  De la misma manera que instalas cualquier aplicación en tu teléfono:
  1. Descargas el archivo **`AnkiDayReview-android.apk`** directamente en el móvil (desde GitHub **Releases** o **Actions → Artifacts**).
  2. En las notificaciones o en la carpeta Descargas de tu teléfono, tocas el archivo `.apk`.
  3. Si es la primera vez, Android te pedirá confirmar *"Permitir instalar aplicaciones de esta fuente"*.
  4. Tocas **«Instalar»**.
  5. La app queda instalada en tu pantalla de inicio junto a AnkiDroid. Al abrirla, pulsas *"Cargar colección"* y seleccionas tu base de datos de AnkiDroid para repasar en modo solo lectura.
  *(A futuro, si publicas la app en Google Play Store o F-Droid, la instalación será con el botón estándar de la tienda).*

---

## 3. Crear el Repositorio en GitHub Paso a Paso

Para tener el control de versiones, ver la evolución y permitir que GitHub compile automáticamente los instalables:

### Paso 1: Inicializar el repositorio Git local
En la raíz de este proyecto:

```bash
# 1. Configurar tu identidad en Git (si no lo has hecho antes)
git config --global user.name "Tu Nombre o Alias"
git config --global user.email "tu_correo@ejemplo.com"

# 2. Inicializar el repositorio local
git init

# 3. Añadir todos los archivos del proyecto
git add .

# 4. Crear el commit inicial
git commit -m "feat: version inicial de Anki Day Review v1.0.0"
```

### Paso 2: Crear el repositorio en tu cuenta de GitHub
Tienes dos formas:

#### Opción 2A: Mediante la web de GitHub
1. Entra en [github.com/new](https://github.com/new).
2. Nombre del repositorio: `anki-day-review`
3. Descripción: `Repaso adicional diario de tarjetas estudiadas en Anki sin alterar FSRS ni intervalos`
4. Selecciona **Público** (o Privado, según prefieras).
5. **No marques** "Add a README file" ni ".gitignore" (ya los tenemos creados y configurados en el proyecto).
6. Haz clic en **Create repository**.

#### Opción 2B: Mediante GitHub CLI (`gh`) en tu terminal
Si tienes instalado `gh`:
```bash
gh repo create anki-day-review --public --source=. --remote=origin --push
```

### Paso 3: Conectar tu repositorio local con GitHub y subirlo
Si usaste la Opción 2A, copia la URL que te da GitHub y ejecuta:

```bash
# Cambiar el nombre de la rama a 'main'
git branch -M main

# Vincular con tu repositorio en GitHub (sustituye con tu usuario)
git remote add origin https://github.com/TU_USUARIO/anki-day-review.git

# Subir los archivos por primera vez
git push -u origin main
```

---

## 4. Crear Versiones y Generar `.ankiaddon` y `.apk` Automáticos (GitHub Actions)

El proyecto incluye el archivo **`.github/workflows/ci.yml`**. Cada vez que subes cambios a `main` o creas una etiqueta de versión (*tag*), GitHub compila automáticamente ambos paquetes:

### Opción A: Crear un Release público con etiqueta (`v*`)
```bash
# 1. Crear una etiqueta de versión v1.1.0
git tag -a v1.1.0 -m "Lanzamiento Desktop + Android APK"

# 2. Subir la etiqueta a GitHub
git push origin v1.1.0
```

GitHub Actions automáticamente:
1. Ejecutará los **19 casos de prueba** de Python y las **pruebas unitarias JUnit** de Android.
2. Empaquetará **`anki_day_review.ankiaddon`** (Anki Desktop).
3. Compilará **`AnkiDayReview-android.apk`** (Android / AnkiDroid).
4. Creará una entrada en la pestaña **Releases** de tu repositorio donde tú y tus usuarios podrán descargar tanto el `.ankiaddon` como el `.apk` directamente desde el navegador o teléfono.

### Opción B: Compilar sin crear Release (desde la pestaña Actions)
En cada `push` a `main`, o entrando en GitHub a **Actions → CI & Release Build → Run workflow**, encontrarás ambos archivos listos para descargar en la sección **Artifacts** al finalizar la ejecución.
