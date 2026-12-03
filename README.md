# RUN DATE 🏃🌊

**Toca. Corre. Toca.** Carrera mensual en la Barceloneta: NFC en el **Hotel Vela** (salida) y NFC al **final del Passeig Marítim** (meta).
Sin app ni GPS: la hora de salida y la de llegada las pone el servidor, así que da igual que se te bloquee o apague el móvil.

- Intentos ilimitados, cuenta tu mejor tiempo del mes.
- Historial con todos tus intentos y tu mejor marca.
- Ranking mensual (se reinicia cada mes).
- "Tu gente": corredores con tu mismo ritmo (±25 s/km) con botón para seguirles en Strava.

## Enlaces para las etiquetas NFC

Con la web publicada en GitHub Pages (`https://janestradapersonal.github.io/run_date/`):

| Etiqueta | Dónde | Enlace a grabar (registro URL/URI) |
|---|---|---|
| 🟢 SALIDA | Hotel Vela | `https://janestradapersonal.github.io/run_date/?nfc=start&k=75eb7b929449` |
| 🏁 META | Final del Passeig Marítim | `https://janestradapersonal.github.io/run_date/?nfc=finish&k=37a0aec796ca` |

Para grabarlas: app gratuita **NFC Tools** (Android/iPhone) → *Escribir* → *Añadir registro* → *URL/URI* → pega el enlace → *Escribir* y acerca la etiqueta. Después, en *Otros* → *Bloquear etiqueta* para que nadie pueda reescribirla.

> Si algún día alguien difunde los enlaces, cambia `start_key` / `finish_key` en la tabla `settings` de Supabase y reescribe las etiquetas.

## Puesta en marcha (15 min)

1. **Supabase** (gratis): crea un proyecto en supabase.com → *SQL Editor* → pega `supabase/schema.sql` → *Run*.
2. En *Project Settings → API* copia la **Project URL** y la **anon/publishable key** y pégalas en `config.js`.
3. Ajusta la distancia real en Supabase: `update settings set distance_m = 2100;` (mídela en Strava/Google Maps).
4. Sube el repo a GitHub y activa **Settings → Pages → Deploy from branch → main / (root)**.

Mientras `config.js` no tenga Supabase, la web funciona en **modo demo** (datos solo en el móvil, con corredores de ejemplo).

## Antitrampas incluido
- Claves secretas en los enlaces NFC (abrir la web a mano no inicia ni para el crono).
- Tiempos más rápidos que 2:30 min/km se rechazan.
- Una salida caduca a las 2 horas.
- Los emails nunca se muestran públicamente.

## Archivos
- `index.html`, `styles.css`, `app.js`, `config.js` — la web (estática, sin dependencias).
- `supabase/schema.sql` — base de datos y funciones.
- `video/` — vídeo promocional vertical.
