"""SOCIAL RACE · vídeo promocional vertical (1080x1920, 30 fps, ~31,5 s).
Voz en off y clip de IA (Higgsfield) en video/ai/ + gráficos animados con Pillow + base musical con numpy.
Uso:  python video/make_social_race.py   →  video/social_race_promo.mp4
"""
import math, os, subprocess, wave, glob
from functools import lru_cache
import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H, FPS, DUR = 1080, 1920, 30, 40.6
HERE = os.path.dirname(os.path.abspath(__file__))
AI = os.path.join(HERE, "ai")
OUT = os.path.join(HERE, "social_race_promo.mp4")
WAV = os.path.join(HERE, "_music_sr.wav")
VOICE = os.path.join(AI, "voz.mp3")
VOICE2 = os.path.join(AI, "voz2.mp3")   # "Muy pronto te diremos dónde están las etiquetas…"
VOICE2_AT = 30.5
CLIP = os.path.join(AI, "clip_nfc.mp4")
CLIP_FRAMES = os.path.join(HERE, "frames_ai")
CLIP_AT, CLIP_LEN = 10.5, 5.0

BG, INK, INK2, LINE = (246, 244, 239), (17, 17, 17), (85, 82, 76), (230, 226, 218)
RUN, BIKE, STRAVA, WHITE = (255, 79, 26), (37, 99, 255), (252, 76, 2), (255, 255, 255)
F_BLACK = "C:/Windows/Fonts/seguibli.ttf"   # Segoe UI Black Italic
F_BOLD = "C:/Windows/Fonts/segoeuib.ttf"


@lru_cache(maxsize=512)
def font(size, path=F_BLACK):
    return ImageFont.truetype(path, max(8, int(size)))


def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def ease_out(t): return 1 - (1 - clamp(t)) ** 3
def ease_back(t):
    t = clamp(t); c1 = 1.70158; c3 = c1 + 1
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2
def prog(t, s, d): return clamp((t - s) / d)
def mix(a, b, u): return tuple(int(a[i] + (b[i] - a[i]) * u) for i in range(3))


def text(d, xy, s, size, fill, path=F_BLACK, anchor="mm"):
    d.text(xy, s, font=font(size, path), fill=fill, anchor=anchor)


def pop(d, s, x, y, t, t0, size, fill, path=F_BLACK, anchor="mm"):
    """Texto que entra con rebote."""
    k = ease_back(prog(t, t0, 0.35))
    if k <= 0.01: return
    text(d, (x, y + (1 - k) * 60), s, size * (0.7 + 0.3 * k), fill, path, anchor)


def rrect(d, box, r, fill=None, outline=None, width=0):
    d.rounded_rectangle(box, r, fill=fill, outline=outline, width=width)


def chip(d, cx, cy, s, size, fg, bg, pad=26):
    f = font(size, F_BOLD); w = d.textlength(s, font=f)
    rrect(d, (cx - w / 2 - pad, cy - size * 0.85, cx + w / 2 + pad, cy + size * 0.85), int(size * 0.85), fill=bg)
    d.text((cx, cy), s, font=f, fill=fg, anchor="mm")


def brand(d, cx, cy, size, k=1.0):
    f = font(size); w1 = d.textlength("SOCIAL", font=f); w2 = d.textlength("RACE", font=f)
    x = cx - (w1 + w2) / 2
    d.text((x, cy), "SOCIAL", font=f, fill=INK, anchor="lm")
    d.text((x + w1, cy), "RACE", font=f, fill=RUN, anchor="lm")


# ---------------------------------------------------------------- escenas
def s_hook(img, t):              # 0 – 6.0  ¿Eres competitivo? ¿Entrenas solo?
    d = ImageDraw.Draw(img)
    if t < 1.9:
        pop(d, "¿ERES", W / 2, 760, t, 0.35, 170, INK)
        pop(d, "COMPETITIVO?", W / 2, 940, t, 0.6, 118, RUN)
        return
    # Corredor solo vs. grupo que va a otro ritmo
    pop(d, "¿ENTRENAS", W / 2, 420, t, 1.95, 140, INK)
    pop(d, "SOLO?", W / 2, 580, t, 2.15, 170, RUN)
    y = 1050
    d.line((80, y, W - 80, y), fill=LINE, width=10)
    # grupo rápido que se aleja
    for i in range(3):
        x = 300 + (t - 2) * 260 + i * 70
        if x < W - 60: d.ellipse((x - 26, y - 26 - 80, x + 26, y + 26 - 80), fill=INK2)
    # tú, solo
    x = 180 + (t - 2) * 70
    d.ellipse((x - 34, y - 34 + 80, x + 34, y + 34 + 80), fill=RUN)
    text(d, (x, y + 160), "TÚ", 50, RUN)
    if t > 4.2:
        pop(d, "Tu gente va a otro ritmo…", W / 2, 1420, t, 4.25, 64, INK2, F_BOLD)
    if t > 5.0:
        pop(d, "o no tienes con quién.", W / 2, 1510, t, 4.9, 64, INK2, F_BOLD)


def s_brand(img, t):             # 6.0 – 10.5  Esto es Social Race
    d = ImageDraw.Draw(img)
    k = ease_back(prog(t, 6.05, 0.45))
    rrect(d, (W / 2 - 110 * k, 560 - 110 * k, W / 2 + 110 * k, 560 + 110 * k), int(56 * k), fill=INK)
    if k > 0.5: text(d, (W / 2, 560), "SR", 120 * k, WHITE)
    if t > 6.4: brand(d, W / 2, 860, 150)
    if t > 7.6: chip(d, W / 2, 1100, "GRATIS", 62, WHITE, RUN)
    if t > 8.3: chip(d, W / 2, 1250, "ABIERTA A TODOS", 62, WHITE, INK)
    if t > 9.0: chip(d, W / 2, 1400, "📍 BARCELONA".replace("📍 ", ""), 62, INK, (236, 232, 224))


_clip_cache = {}
def clip_frame(t):
    files = sorted(glob.glob(os.path.join(CLIP_FRAMES, "*.png")))
    if not files: return None
    i = min(len(files) - 1, int((t - CLIP_AT) * FPS))
    if i not in _clip_cache:
        _clip_cache.clear(); _clip_cache[i] = Image.open(files[i]).convert("RGB")
    return _clip_cache[i]


def caption(d, y, s, size, fg, bg):
    f = font(size); w = d.textlength(s, font=f)
    rrect(d, (W / 2 - w / 2 - 40, y - size * 0.75, W / 2 + w / 2 + 40, y + size * 0.75), 30, fill=bg)
    d.text((W / 2, y), s, font=f, fill=fg, anchor="mm")


def s_clip(img, t):              # 10.5 – 15.5  clip IA + pasos
    fr = clip_frame(t)
    if fr is not None: img.paste(fr)
    d = ImageDraw.Draw(img)
    if t < 13.2:   caption(d, 1500, "1 · TOCA LA SALIDA", 84, WHITE, RUN)
    elif t < 14.5: caption(d, 1500, "2 · DA TODO", 100, WHITE, INK)
    else:          caption(d, 1500, "3 · TOCA LA META", 84, WHITE, RUN)


def phone(d, x0, y0, x1, y1):
    rrect(d, (x0, y0, x1, y1), 90, fill=INK)
    rrect(d, (x0 + 22, y0 + 22, x1 - 22, y1 - 22), 70, fill=BG)


def s_finish(img, t):            # 15.5 – 21.0  resultado + gente de tu nivel
    d = ImageDraw.Draw(img)
    if t < 16.1:   # toque de meta
        k = prog(t, 15.5, 0.6)
        for r in range(3):
            rad = 120 + ((k * 3 + r) % 3) * 120
            d.ellipse((W / 2 - rad, 960 - rad, W / 2 + rad, 960 + rad), outline=RUN, width=10)
        text(d, (W / 2, 960), "🏁".replace("🏁", "META"), 110, INK)
        return
    phone(d, 140, 170, W - 140, 1800)
    if t < 18.5:
        k = ease_back(prog(t, 16.15, 0.4))
        rrect(d, (200, 330, W - 200, 1000), 50, fill=RUN)
        text(d, (W / 2, 420), "🏃 PASSEIG MARÍTIM".replace("🏃 ", ""), 44, WHITE, F_BOLD)
        ms = min(505300, int(505300 * ease_out(prog(t, 16.2, 1.2))))
        m, s, dd = ms // 60000, (ms % 60000) // 1000, (ms % 1000) // 100
        text(d, (W / 2, 600), f"{m}:{s:02d}.{dd}", 190 * (0.8 + 0.2 * k), WHITE)
        for i, (v, l) in enumerate([("4:00", "MIN/KM"), ("15,0", "KM/H"), ("3º", "DE 41")]):
            cx = 320 + i * 220
            rrect(d, (cx - 95, 760, cx + 95, 930), 26, fill=mix(RUN, INK, 0.18))
            text(d, (cx, 820), v, 56, WHITE); text(d, (cx, 885), l, 26, WHITE, F_BOLD)
        if t > 17.2: chip(d, W / 2, 1120, "¡NUEVO RÉCORD! 🔥".replace(" 🔥", ""), 52, WHITE, INK)
        if t > 17.6: pop(d, "TU PUESTO", W / 2, 1330, t, 17.6, 80, INK)
        if t > 17.9: pop(d, "EN EL RANKING", W / 2, 1440, t, 17.9, 80, RUN)
        return
    text(d, (W / 2, 360), "GENTE DE", 92, INK)
    text(d, (W / 2, 470), "TU NIVEL", 92, RUN)
    rows = [("Laia", "8:21 · 4 s más rápida", RUN), ("Marc", "8:27 · mismo tiempo", BIKE), ("Nora", "8:34 · 9 s más lenta", (18, 183, 106))]
    for i, (n, sub, col) in enumerate(rows):
        k = ease_out(prog(t, 18.6 + i * 0.35, 0.4))
        if k <= 0: continue
        y = 640 + i * 230; x = (1 - k) * 600
        rrect(d, (200 + x, y, W - 200 + x, y + 190), 36, fill=WHITE)
        rrect(d, (230 + x, y + 45, 330 + x, y + 145), 28, fill=col)
        text(d, (280 + x, y + 95), n[0], 56, WHITE)
        text(d, (360 + x, y + 70), n, 50, INK, F_BOLD, "lm")
        text(d, (360 + x, y + 125), sub, 30, INK2, F_BOLD, "lm")
        rrect(d, (W - 400 + x, y + 60, W - 225 + x, y + 130), 20, fill=STRAVA)
        text(d, (W - 312 + x, y + 95), "Seguir", 34, WHITE, F_BOLD)
    if t > 19.6: pop(d, "para entrenar juntos", W / 2, 1450, t, 19.6, 62, INK, F_BOLD)


def s_strava(img, t):            # 21.0 – 24.8  pon tu Strava
    d = ImageDraw.Draw(img)
    pop(d, "AL EMPEZAR,", W / 2, 400, t, 21.0, 100, INK)
    pop(d, "PON TU STRAVA", W / 2, 530, t, 21.4, 110, STRAVA)
    rrect(d, (120, 760, W - 120, 1180), 46, fill=(255, 241, 234), outline=(255, 211, 191), width=6)
    text(d, (180, 850), "Tu Strava", 54, INK, F_BOLD, "lm")
    rrect(d, (170, 920, W - 170, 1060), 30, fill=WHITE, outline=STRAVA if t > 22 else LINE, width=6)
    url = "strava.app.link/tu-perfil"
    n = int(len(url) * ease_out(prog(t, 22.0, 1.2)))
    text(d, (210, 990), url[:n] + ("|" if int(t * 3) % 2 and n < len(url) else ""), 50, INK, F_BOLD, "lm")
    if t > 22.9: pop(d, "✓".replace("✓", "Así te encuentran"), W / 2, 1360, t, 22.9, 78, INK)
    if t > 23.4:
        for i in range(5):
            k = ease_back(prog(t, 23.4 + i * 0.1, 0.3))
            cx = W / 2 + (i - 2) * 150
            d.ellipse((cx - 55 * k, 1530 - 55 * k, cx + 55 * k, 1530 + 55 * k), fill=[RUN, BIKE, INK, STRAVA, (18, 183, 106)][i])


def race_card(d, y, col, tag, name, route, k):
    x = (1 - k) * -900
    rrect(d, (90 + x, y, W - 90 + x, y + 470), 60, fill=col)
    text(d, (150 + x, y + 80), tag, 40, WHITE, F_BOLD, "lm")
    text(d, (150 + x, y + 200), name[0], 104, WHITE, F_BLACK, "lm")
    text(d, (150 + x, y + 310), name[1], 104, WHITE, F_BLACK, "lm")
    text(d, (150 + x, y + 410), route, 38, WHITE, F_BOLD, "lm")


def s_races(img, t):             # 24.8 – 28.0  dos carreras
    d = ImageDraw.Draw(img)
    race_card(d, 230, RUN, "CORRIENDO", ("PASSEIG", "MARÍTIM"), "Hotel Vela → final del paseo", ease_out(prog(t, 24.85, 0.5)))
    race_card(d, 800, BIKE, "EN BICI", ("SUBIDA AL", "TIBIDABO"), "Hasta la cima", ease_out(prog(t, 26.0, 0.5)))
    if t > 26.6: pop(d, "Corre o pedalea.", W / 2, 1480, t, 26.6, 70, INK, F_BOLD)
    if t > 27.0: pop(d, "Ranking nuevo cada mes", W / 2, 1580, t, 27.0, 54, INK2, F_BOLD)


def s_outro(img, t):             # 28.0 – fin
    d = ImageDraw.Draw(img)
    k = ease_back(prog(t, 28.05, 0.45))
    rrect(d, (W / 2 - 100 * k, 520 - 100 * k, W / 2 + 100 * k, 520 + 100 * k), int(50 * k), fill=INK)
    if k > 0.5: text(d, (W / 2, 520), "SR", 110 * k, WHITE)
    brand(d, W / 2, 780, 150)
    if t > 29.35:
        pop(d, "¿CUÁNTO", W / 2, 1010, t, 29.35, 150, INK)
        pop(d, "VALES?", W / 2, 1170, t, 29.55, 170, RUN)


def pin(d, cx, cy, col, k):
    r = 70 * k
    d.ellipse((cx - r, cy - r * 1.6, cx + r, cy + r * 0.4), fill=col)
    d.polygon([(cx - r * 0.75, cy - r * 0.2), (cx + r * 0.75, cy - r * 0.2), (cx, cy + r * 1.3)], fill=col)
    d.ellipse((cx - r * 0.38, cy - r * 0.98, cx + r * 0.38, cy - r * 0.22), fill=WHITE)


def s_soon(img, t):              # 30.5 – fin  próximamente ubicación + síguenos / regístrate
    d = ImageDraw.Draw(img)
    pop(d, "MUY PRONTO", W / 2, 330, t, 30.9, 80, RUN)
    pop(d, "DÓNDE ESTÁN", W / 2, 460, t, 31.3, 104, INK)
    pop(d, "LAS ETIQUETAS", W / 2, 580, t, 31.6, 104, INK)
    # mapa simple con dos chinchetas (salida y meta)
    rrect(d, (120, 700, W - 120, 1150), 50, fill=(236, 232, 224))
    pts = [(250 + i * 6, 1000 - 180 * math.sin(i / 100 * math.pi * 0.9) - i * 1.2) for i in range(101)]
    n = int(100 * ease_out(prog(t, 32.4, 1.6)))
    if n > 1: d.line(pts[:n + 1], fill=INK2, width=12, joint="curve")
    pin(d, 250, 990, RUN, ease_back(prog(t, 32.2, 0.4)))
    pin(d, 850, 860, INK, ease_back(prog(t, 33.8, 0.4)))
    if t > 32.4: text(d, (250, 1090), "SALIDA", 34, INK, F_BOLD)
    if t > 34.0: text(d, (850, 960), "META", 34, INK, F_BOLD)
    if t > 36.3: pop(d, "Mientras tanto…", W / 2, 1290, t, 36.3, 62, INK2, F_BOLD)
    if t > 37.6:
        k = ease_back(prog(t, 37.6, 0.35))
        rrect(d, (W / 2 - 400 * k, 1390, W / 2 + 400 * k, 1530), 40, fill=INK)
        if k > 0.6: text(d, (W / 2, 1460), "SÍGUENOS", 70, WHITE)
    if t > 38.2:
        k = ease_back(prog(t, 38.2, 0.35))
        rrect(d, (W / 2 - 400 * k, 1570, W / 2 + 400 * k, 1710), 40, fill=RUN)
        if k > 0.6: text(d, (W / 2, 1640), "REGÍSTRATE YA", 70, WHITE)
    if t > 38.8: text(d, (W / 2, 1800), "janestradapersonal.github.io/run_date", 40, INK2, F_BOLD)


SCENES = [(0, s_hook), (6.0, s_brand), (CLIP_AT, s_clip), (CLIP_AT + CLIP_LEN, s_finish), (21.0, s_strava), (24.8, s_races), (28.0, s_outro), (VOICE2_AT, s_soon)]


def frame(t):
    img = Image.new("RGB", (W, H), BG)
    fn = [f for s, f in SCENES if t >= s][-1]
    fn(img, t)
    d = ImageDraw.Draw(img)
    # barra de progreso arriba
    d.rectangle((0, 0, int(W * t / DUR), 12), fill=RUN)
    return img


def music():
    sr = 44100; n = int(sr * DUR); out = np.zeros(n)
    bpm = 124; beat = 60 / bpm
    rng = np.random.default_rng(7)
    tt = np.arange(int(sr * 0.35)) / sr
    kick = np.sin(2 * np.pi * (50 + 110 * np.exp(-tt * 30)) * tt) * np.exp(-tt * 9)
    ht = np.arange(int(sr * 0.05)) / sr
    hat = rng.uniform(-1, 1, ht.size) * np.exp(-ht * 90) * 0.2
    notes = [55.0, 55.0, 65.4, 49.0]
    def add(sig, at, g=1.0):
        i = int(at * sr); j = min(n, i + sig.size)
        if i < n: out[i:j] += sig[: j - i] * g
    b, tp = 0, 0.0
    while tp < DUR - 0.5:
        add(kick, tp, 0.35 if tp < 6 else 0.6)
        add(hat, tp + beat / 2, 0.6)
        f = notes[(b // 4) % 4] * 2
        bt = np.arange(int(sr * beat * 0.45)) / sr
        add(np.sign(np.sin(2 * np.pi * f * bt)) * 0.07 * np.exp(-bt * 6), tp + beat / 2)
        b += 1; tp += beat
    for at in (10.8, 15.6):  # pitidos NFC
        bt = np.arange(int(sr * 0.16)) / sr
        bp = np.sin(2 * np.pi * 1760 * bt) * 0.3 * np.minimum(1, (0.16 - bt) * 40)
        add(bp, at); add(bp, at + 0.19)
    out[-int(sr * 1.2):] *= np.linspace(1, 0, int(sr * 1.2))
    out = np.tanh(out * 1.1) * 0.6
    with wave.open(WAV, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((out * 32767).astype(np.int16).tobytes())


def extract_clip():
    os.makedirs(CLIP_FRAMES, exist_ok=True)
    for f in glob.glob(os.path.join(CLIP_FRAMES, "*.png")): os.remove(f)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", CLIP, "-t", str(CLIP_LEN),
                    "-vf", f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={FPS}",
                    os.path.join(CLIP_FRAMES, "%04d.png")], check=True)


def main():
    if os.path.exists(CLIP): extract_clip()
    music()
    silent = OUT + ".silent.mp4"
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
           "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-preset", "medium", silent]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i in range(int(DUR * FPS)):
        p.stdin.write(frame(i / FPS).tobytes())
    p.stdin.close(); p.wait()
    # voz + música (la música baja cuando habla la voz)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", silent, "-i", VOICE, "-i", WAV, "-i", VOICE2,
                    "-filter_complex",
                    f"[3:a]aresample=44100,adelay={int(VOICE2_AT*1000)}:all=1[v2];"
                    "[1:a]aresample=44100[v1];[v1][v2]amix=inputs=2:duration=longest:normalize=0,volume=1.6,asplit=2[v][vk];[2:a]aresample=44100[m];"
                    "[m][vk]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=300[md];"
                    "[v][md]amix=inputs=2:duration=longest:normalize=0[a]",
                    "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", OUT], check=True)
    os.remove(silent)
    print("OK", OUT)


if __name__ == "__main__":
    main()
