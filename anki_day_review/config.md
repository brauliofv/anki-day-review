# Configuración de Anki Day Review

Este archivo describe las opciones disponibles en `config.json` para personalizar el comportamiento del repaso adicional diario:

- **`rollover_hour`** (entero, por defecto `4`):
  Hora del día en la que se considera que comienza un nuevo día de estudio (formato 24h: 0 a 23).
  Debe coincidir con la opción "El nuevo día comienza a las" de las preferencias de Anki (por defecto 04:00 AM).
  Si Anki proporciona su corte mediante la API interna, ese valor se utilizará de forma automática.

- **`card_order`** (cadena, opciones: `"chronological"`, `"reverse"`, `"random"`):
  - `"chronological"` (por defecto): Muestra las tarjetas en el orden en que fueron estudiadas hoy (primero la más temprana).
  - `"reverse"`: Muestra primero las tarjetas estudiadas más recientemente.
  - `"random"`: Mezcla aleatoriamente las tarjetas en cada sesión.

- **`show_deck_name`** (booleano, por defecto `true`):
  Muestra el nombre del mazo al que pertenece la tarjeta en la parte superior.

- **`sound_enabled`** (booleano, por defecto `true`):
  Permite la reproducción de archivos de audio incluidos en la tarjeta (`[sound:...]`).

- **`story_backend_url`** (cadena):
  Dirección del servicio de lectura contextual utilizado para generar relatos temáticos a partir de las palabras repasadas hoy.
