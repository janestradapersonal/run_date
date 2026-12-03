"""Voz con ElevenLabs (clave en ../.env, nunca se imprime) + tiempos por palabra → ai/voz_el.mp3, ai/palabras_el.json"""
import base64, json, os, sys, requests
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
env = dict(l.strip().split("=", 1) for l in open(os.path.join(ROOT, ".env"), encoding="utf-8") if "=" in l and not l.startswith("#"))
KEYS = [env[k].strip().strip('"') for k in ("ELEVENLABS_API_KEY", "ELEVENLABS_API_KEY_2") if env.get(k)]
VOICE = sys.argv[1] if len(sys.argv) > 1 else "nMPrFLO7QElx9wTR0JGo"   # Ginyin - Energetic (España)
TEXT = ("¿Eres competitivo? ¿Sales a correr solo porque no tienes con quién? ¿O tu gente va a otro ritmo? "
        "Esto es Social Race: una carrera gratis y abierta a todos en Barcelona. "
        "Acercas el móvil a la etiqueta de salida. Das todo. Y lo acercas a la de meta. "
        "Tu tiempo, tu puesto en el ranking del mes... y gente de tu mismo nivel para entrenar juntos. "
        "Por eso, al empezar, pon tu Strava: así te encuentran. "
        "Correr en el Passeig Marítim o bici al Tibidabo. Social Race. ¿Cuánto vales? "
        "Muy pronto te diremos dónde están exactamente las etiquetas de salida y de meta. "
        "Mientras tanto, síguenos y regístrate ya en la web.")
body = {"text": TEXT, "model_id": "eleven_multilingual_v2",
        "voice_settings": {"stability": 0.4, "similarity_boost": 0.75, "style": 0.35, "use_speaker_boost": True}}
for i, key in enumerate(KEYS):
    r = requests.post(f"https://api.elevenlabs.io/v1/text-to-speech/{VOICE}/with-timestamps",
                      params={"output_format": "mp3_44100_128"}, headers={"xi-api-key": key}, json=body, timeout=120)
    if r.ok: break
    print(f"cuenta {i+1}: {r.status_code} {r.text[:200]}")
else:
    sys.exit(1)
j = r.json()
open(os.path.join(ROOT, "video", "ai", "voz_el.mp3"), "wb").write(base64.b64decode(j["audio_base64"]))
al = j["alignment"]; words, cur = [], None
for ch, s, e in zip(al["characters"], al["character_start_times_seconds"], al["character_end_times_seconds"]):
    if ch.isspace():
        if cur: words.append(cur); cur = None
        continue
    if cur is None: cur = {"w": ch, "s": s, "e": e}
    else: cur["w"] += ch; cur["e"] = e
if cur: words.append(cur)
json.dump(words, open(os.path.join(ROOT, "video", "ai", "palabras_el.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print(f"OK cuenta {i+1}: {len(words)} palabras, {words[-1]['e']:.2f} s")
