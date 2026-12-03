# SOCIAL RACE 🏃🚴

Carreras gratis y abiertas a todos en Barcelona, con etiquetas NFC. Dos carreras:
- 🏃 **Correr** · Passeig Marítim: Hotel Vela → final del Passeig Marítim (2,1 km).
- 🚴 **Bici** · Subida al Tibidabo (distancia y puntos exactos por confirmar).

La etiqueta que tocas decide la carrera: nadie tiene que elegir nada.
Sin app ni GPS: la hora de salida y la de llegada las pone el servidor, así que da igual que se te bloquee o apague el móvil.

- Intentos ilimitados, cuenta tu mejor tiempo del mes.
- Historial con todos tus intentos y tu mejor marca.
- Ranking mensual (se reinicia cada mes).
- "Gente de tu nivel": quien hace un tiempo parecido al tuyo (±8 %) en la misma carrera, con botón para seguirle en Strava.

## Enlaces para las etiquetas NFC

Con la web publicada en GitHub Pages (`https://janestradapersonal.github.io/run_date/`):

| Etiqueta | Dónde | Enlace a grabar (registro URL/URI) |
|---|---|---|
| 🏃 SALIDA correr | Hotel Vela | `https://janestradapersonal.github.io/run_date/?nfc=start&k=75eb7b929449` |
| 🏃 META correr | Final del Passeig Marítim | `https://janestradapersonal.github.io/run_date/?nfc=finish&k=37a0aec796ca` |
| 🚴 SALIDA bici | Inicio de la subida al Tibidabo | `https://janestradapersonal.github.io/run_date/?nfc=start&k=f84196128d6d` |
| 🚴 META bici | Cima del Tibidabo | `https://janestradapersonal.github.io/run_date/?nfc=finish&k=ebf1f935f813` |

> La URL sigue siendo `/run_date/` a propósito: si se renombrara el repositorio, las etiquetas ya grabadas dejarían de funcionar.

Para grabarlas: app gratuita **NFC Tools** (Android/iPhone) → *Escribir* → *Añadir registro* → *URL/URI* → pega el enlace → *Escribir* y acerca la etiqueta. Después, en *Otros* → *Bloquear etiqueta* para que nadie pueda reescribirla.

> Si algún día alguien difunde los enlaces, cambia `start_key` / `finish_key` en la tabla `courses` de Supabase y reescribe las etiquetas.

## Puesta en marcha (15 min)

1. **Supabase** (gratis): crea un proyecto en supabase.com → *SQL Editor* → pega `supabase/schema.sql` → *Run*.
2. En *Project Settings → API* copia la **Project URL** y la **anon/publishable key** y pégalas en `config.js`.
3. Aplica también `supabase/002_*.sql`, `003_*.sql` y `004_two_courses.sql`. Ajusta distancias y nombres en la tabla `courses`, p. ej. `update courses set distance_m = 4500, start_label = '...' where id = 'tibidabo';`.
4. Sube el repo a GitHub y activa **Settings → Pages → Deploy from branch → main / (root)**.

Mientras `config.js` no tenga Supabase, la web funciona en **modo demo** (datos solo en el móvil, con corredores de ejemplo).

## Antitrampas incluido
- Claves secretas en los enlaces NFC (abrir la web a mano no inicia ni para el crono).
- Tiempos imposibles se rechazan (correr: más rápido que 2:30 min/km; bici: más de 60 km/h).
- Una salida caduca a las 2 horas.
- Los emails nunca se muestran públicamente.

## Archivos
- `index.html`, `styles.css`, `app.js`, `config.js` — la web (estática, sin dependencias).
- `supabase/schema.sql` — base de datos y funciones.
- `video/` — vídeo promocional vertical.
