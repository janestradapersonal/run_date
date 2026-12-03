"""SOCIAL RACE · vídeo v2 (estilo kit-videos): gancho brutal, frases cortas, color saturado,
subtítulos palabra a palabra con la palabra entera resaltada y efectos de sonido en cada golpe.
Voz y clip IA en video/ai/ · tiempos por palabra en ai/palabras.json (python video/words.py)
Uso: python video/make_social_race_v2.py → video/social_race_promo_v2.mp4
"""
import json, math, os, subprocess, wave, glob
from functools import lru_cache
import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H, FPS, DUR = 1080, 1920, 30, 40.6
HERE = os.path.dirname(os.path.abspath(__file__))
AI, KIT = os.path.join(HERE, "ai"), os.path.join(HERE, "kit")
OUT = os.path.join(HERE, "social_race_promo_v4.mp4")
MIXWAV = os.path.join(HERE, "_mix_v2.wav")
CLIP, CLIP_FRAMES = os.path.join(AI, "clip_nfc.mp4"), os.path.join(HERE, "frames_ai")

CREAM, INK, GREY = (246, 244, 239), (17, 17, 17), (85, 82, 76)
RUN, BIKE, STRAVA, YEL, GREEN, WHITE = (255, 79, 26), (37, 99, 255), (252, 76, 2), (255, 210, 63), (18, 183, 106), (255, 255, 255)
F_BLACK = os.path.join(KIT, "ArchivoBlack-400.woff2")
F_BOLD = os.path.join(KIT, "Inter-700.woff2")


@lru_cache(maxsize=1024)
def font(size, path=F_BLACK):
    return ImageFont.truetype(path, max(8, int(size)))


def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def ease_out(t): return 1 - (1 - clamp(t)) ** 3
def ease_back(t):
    t = clamp(t); c1 = 2.2; c3 = c1 + 1
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2
def prog(t, s, d): return clamp((t - s) / d)


def text(d, xy, s, size, fill, path=F_BLACK, anchor="mm", stroke=0, sfill=INK):
    d.text(xy, s, font=font(size, path), fill=fill, anchor=anchor, stroke_width=stroke, stroke_fill=sfill)


def slam(d, s, x, y, t, t0, size, fill, path=F_BLACK, stroke=0, sfill=INK):
    """Entra desde grande (x2.2) a su tamaño, con rebote: efecto golpe."""
    if t < t0: return
    k = prog(t, t0, 0.22)
    sc = 2.2 - 1.2 * ease_out(k) if k < 1 else 1 + 0.04 * math.exp(-(t - t0 - 0.22) * 10) * math.sin((t - t0) * 40)
    text(d, (x, y), s, size * sc, fill, path, "mm", stroke, sfill)


def popin(d, s, x, y, t, t0, size, fill, path=F_BLACK):
    if t < t0: return
    k = ease_back(prog(t, t0, 0.3))
    text(d, (x, y + (1 - k) * 80), s, size * (0.6 + 0.4 * k), fill, path)


def rrect(d, box, r, **kw): d.rounded_rectangle(box, int(r), **kw)


def chip(d, cx, cy, s, size, fg, bg, t, t0, pad=34):
    if t < t0: return
    k = ease_back(prog(t, t0, 0.3))
    f = font(size * k, F_BLACK); w = d.textlength(s, font=f)
    rrect(d, (cx - w / 2 - pad * k, cy - size * 0.9 * k, cx + w / 2 + pad * k, cy + size * 0.9 * k), size * 0.9 * k, fill=bg)
    d.text((cx, cy), s, font=f, fill=fg, anchor="mm")


def sr_logo(d, cx, cy, s, k=1.0, bg=INK, fg=WHITE, acc=RUN):
    if k <= 0.02: return
    r = s * k
    rrect(d, (cx - r, cy - r, cx + r, cy + r), r * 0.5, fill=bg)
    f = font(s * 0.9 * k); w1 = d.textlength("S", font=f); w2 = d.textlength("R", font=f)
    d.text((cx - (w1 + w2) / 2, cy), "S", font=f, fill=fg, anchor="lm")
    d.text((cx - (w1 + w2) / 2 + w1, cy), "R", font=f, fill=acc, anchor="lm")


def brand(d, cx, cy, size, c1=INK, c2=RUN):
    f = font(size); w1 = d.textlength("SOCIAL", font=f); w2 = d.textlength("RACE", font=f)
    x = cx - (w1 + w2) / 2
    d.text((x, cy), "SOCIAL", font=f, fill=c1, anchor="lm")
    d.text((x + w1, cy), "RACE", font=f, fill=c2, anchor="lm")


def runner(d, x, y, s, col):
    """Monigote corriendo (cabeza + cuerpo + piernas)."""
    d.ellipse((x - s * .28, y - s * 1.3, x + s * .28, y - s * .74), fill=col)
    w = max(4, int(s * .16))
    ph = math.sin(x / 18)
    d.line((x, y - s * .7, x - s * .1, y - s * .05), fill=col, width=w)
    d.line((x - s * .1, y - s * .05, x - s * .45 * ph, y + s * .55), fill=col, width=w)
    d.line((x - s * .1, y - s * .05, x + s * .45 * ph, y + s * .55), fill=col, width=w)
    d.line((x - s * .05, y - s * .55, x - s * .45 * -ph, y - s * .2), fill=col, width=w)
    d.line((x - s * .05, y - s * .55, x + s * .4 * -ph, y - s * .25), fill=col, width=w)


# ---------------------------------------------------------------- clip IA
_frames = []
def clip_img(sec):
    global _frames
    if not _frames: _frames = sorted(glob.glob(os.path.join(CLIP_FRAMES, "*.png")))
    i = int(clamp(sec, 0, 4.99) * FPS)
    return Image.open(_frames[min(i, len(_frames) - 1)]).convert("RGB")


def fmt_t(ms):
    ms = max(0, int(ms)); return f"{ms // 60000}:{ms // 1000 % 60:02d}.{ms // 100 % 10}"


# ---------------------------------------------------------------- escenas
def s_hook(img, t):              # 0 – 1.8  GANCHO: toque NFC + crono que arranca
    img.paste(clip_img(1.55 + t * 0.9))
    d = ImageDraw.Draw(img, "RGBA")
    if t < 0.12: d.rectangle((0, 0, W, H), fill=(255, 255, 255, int(255 * (1 - t / 0.12))))
    # anillo NFC que se expande
    for r in range(3):
        rad = ((t * 900 + r * 250) % 750)
        a = int(200 * (1 - rad / 750))
        d.ellipse((W / 2 - rad, 1000 - rad, W / 2 + rad, 1000 + rad), outline=(255, 79, 26, a), width=14)
    # crono gigante
    k = prog(t, 0.05, 0.25)
    rrect(d, (130, 230, W - 130, 470), 60, fill=(17, 17, 17, 220))
    slam(d, fmt_t((t - 0.05) * 1000 * 7), W / 2, 350, t, 0.05, 150, RUN)


def s_alone(img, t):             # 1.8 – 4.2  ¿Sales a correr solo…?
    img.paste(INK, (0, 0, W, H))
    d = ImageDraw.Draw(img)
    slam(d, "SOLO", W / 2, 480, t, 2.5, 330, RUN)
    y = 1050
    d.line((0, y + 90, W, y + 90), fill=(60, 60, 60), width=8)
    runner(d, 300 + (t - 1.8) * 40, y, 110, RUN)
    text(d, (300 + (t - 1.8) * 40, y + 170), "TÚ", 52, RUN)
    if t > 3.2:
        popin(d, "¿con quién?", W / 2, 1330, t, 3.55, 70, WHITE, F_BOLD)


def s_pace(img, t):              # 4.2 – 5.9  …o tu gente va a otro ritmo
    img.paste(BIKE, (0, 0, W, H))
    d = ImageDraw.Draw(img)
    slam(d, "OTRO", W / 2, 360, t, 4.45, 230, WHITE)
    slam(d, "RITMO", W / 2, 580, t, 5.15, 230, YEL)
    y1, y2 = 980, 1260
    for y, sp, col, lab in [(y1, 900, WHITE, "SU RITMO"), (y2, 160, YEL, "TU RITMO")]:
        k = clamp((t - 4.25) / 1.6)
        rrect(d, (90, y - 50, W - 90, y + 50), 50, fill=(255, 255, 255, 40) if False else (60, 110, 255))
        x = 140 + min(W - 280, sp * k)
        rrect(d, (90, y - 50, x + 50, y + 50), 50, fill=col)
        text(d, (130, y - 95), lab, 44, WHITE, F_BLACK, "lm")


def s_brand(img, t):             # 5.9 – 10.4  Esto es Social Race · gratis · abierta · Barcelona
    img.paste(RUN, (0, 0, W, H))
    d = ImageDraw.Draw(img)
    k = ease_back(prog(t, 6.0, 0.35))
    sr_logo(d, W / 2, 470, 150, k, INK, WHITE, YEL)
    if t > 6.45:
        sc = 1 + 0.6 * (1 - ease_out(prog(t, 6.45, 0.25)))
        brand(d, W / 2, 790, 150 * sc, WHITE, INK)
    chip(d, W / 2, 1010, "GRATIS", 82, INK, YEL, t, 8.0)
    chip(d, W / 2, 1180, "ABIERTA A TODOS", 70, WHITE, INK, t, 8.62)
    chip(d, W / 2, 1340, "BARCELONA", 70, RUN, WHITE, t, 9.48)


def s_clip(img, t):              # 10.4 – 15.95  clip IA: toca, da todo, toca
    sec = t - 10.4
    src = clip_img(sec * 0.9)
    if 13.15 <= t < 14.4:   # DA TODO: zoom + temblor
        z = 1.18 + 0.04 * math.sin(t * 50)
        cw, ch = int(W / z), int(H / z)
        ox = (W - cw) // 2 + int(10 * math.sin(t * 73)); oy = (H - ch) // 2 + int(10 * math.cos(t * 61))
        src = src.crop((ox, oy, ox + cw, oy + ch)).resize((W, H))
    img.paste(src)
    d = ImageDraw.Draw(img, "RGBA")
    d.rectangle((0, 0, W, 520), fill=(0, 0, 0, 70))
    if t < 13.15:
        chip(d, W / 2, 260, "1  TOCA LA SALIDA", 76, WHITE, RUN, t, 10.55)
    elif t < 14.45:
        if t < 13.25: d.rectangle((0, 0, W, H), fill=(255, 255, 255, 180))
        slam(d, "DA", W / 2, 230, t, 13.18, 190, YEL, stroke=10)
        slam(d, "TODO", W / 2, 420, t, 13.38, 230, YEL, stroke=10)
    else:
        chip(d, W / 2, 260, "2  TOCA LA META", 76, WHITE, INK, t, 14.48)
        if t > 15.38:
            k = prog(t, 15.38, 0.5)
            d.ellipse((W / 2 - 600 * k, 1000 - 600 * k, W / 2 + 600 * k, 1000 + 600 * k), outline=(255, 210, 63, int(255 * (1 - k))), width=30)


def phone(d, x0, y0, x1, y1, bg=CREAM):
    rrect(d, (x0, y0, x1, y1), 90, fill=INK)
    rrect(d, (x0 + 20, y0 + 20, x1 - 20, y1 - 20), 72, fill=bg)


def s_result(img, t):            # 15.95 – 18.55  tu tiempo, tu puesto, ranking
    img.paste(YEL, (0, 0, W, H))
    d = ImageDraw.Draw(img)
    k = ease_back(prog(t, 15.95, 0.35))
    off = (1 - k) * 900
    phone(d, 150, 140 + off, W - 150, 1480 + off)
    rrect(d, (210, 260 + off, W - 210, 860 + off), 50, fill=RUN)
    text(d, (W / 2, 340 + off), "PASSEIG MARÍTIM", 40, WHITE)
    ms = 505300 * ease_out(prog(t, 16.1, 0.8))
    text(d, (W / 2, 520 + off), fmt_t(ms), 170, WHITE)
    for i, (v, l, tt) in enumerate([("4:00", "MIN/KM", 16.3), ("15,0", "KM/H", 16.5), ("3º", "DE 41", 16.9)]):
        cx = 335 + i * 205
        rrect(d, (cx - 92, 660 + off, cx + 92, 820 + off), 28, fill=(215, 60, 15))
        if t >= tt:
            sc = 1 + 0.5 * (1 - ease_out(prog(t, tt, 0.2)))
            text(d, (cx, 720 + off), v, 54 * sc, WHITE); text(d, (cx, 785 + off), l, 24, WHITE, F_BOLD)
    # ranking
    rows = [("1", "Laia", "8:21.4"), ("2", "Marc", "8:24.0"), ("3", "TÚ", "8:25.3"), ("4", "Nora", "8:31.9")]
    for i, (p, n, tm) in enumerate(rows):
        tt = 17.4 + i * 0.09
        if t < tt: continue
        x = (1 - ease_out(prog(t, tt, 0.25))) * 700
        y = 920 + i * 130 + off
        me = n == "TÚ"
        rrect(d, (210 + x, y, W - 210 + x, y + 110), 30, fill=RUN if me else WHITE)
        col = WHITE if me else INK
        text(d, (265 + x, y + 55), p, 54, col)
        text(d, (330 + x, y + 55), n, 48, col, F_BLACK, "lm")
        text(d, (W - 250 + x, y + 55), tm, 42, col, F_BLACK, "rm")


def s_buddies(img, t):           # 18.55 – 20.8  gente de tu nivel
    img.paste(INK, (0, 0, W, H))
    d = ImageDraw.Draw(img)
    slam(d, "GENTE DE", W / 2, 280, t, 18.6, 120, WHITE)
    slam(d, "TU NIVEL", W / 2, 420, t, 19.3, 150, YEL)
    rows = [("Laia", "4 s más rápida", RUN), ("Marc", "mismo tiempo", BIKE), ("Nora", "6 s más lenta", GREEN)]
    for i, (n, sub, col) in enumerate(rows):
        tt = 19.5 + i * 0.2
        if t < tt: continue
        x = (1 - ease_out(prog(t, tt, 0.3))) * 900
        y = 600 + i * 220
        rrect(d, (110 + x, y, W - 110 + x, y + 180), 44, fill=(36, 36, 36))
        rrect(d, (145 + x, y + 35, 255 + x, y + 145), 32, fill=col)
        text(d, (200 + x, y + 90), n[0], 64, WHITE)
        text(d, (290 + x, y + 65), n, 52, WHITE, F_BLACK, "lm")
        text(d, (290 + x, y + 125), sub, 32, (190, 190, 190), F_BOLD, "lm")
        rrect(d, (W - 340 + x, y + 55, W - 145 + x, y + 125), 22, fill=STRAVA)
        text(d, (W - 242 + x, y + 90), "Seguir", 36, WHITE, F_BOLD)


def s_strava(img, t):            # 20.8 – 24.6  pon tu Strava
    img.paste(STRAVA, (0, 0, W, H))
    d = ImageDraw.Draw(img)
    slam(d, "PON TU", W / 2, 300, t, 22.5, 150, WHITE)
    slam(d, "STRAVA", W / 2, 470, t, 22.75, 200, INK)
    if t < 22.5:
        slam(d, "AL", W / 2, 330, t, 21.8, 200, WHITE)
        slam(d, "EMPEZAR", W / 2, 520, t, 21.95, 170, INK)
    rrect(d, (110, 700, W - 110, 940), 46, fill=WHITE)
    text(d, (160, 760), "Tu Strava", 40, GREY, F_BOLD, "lm")
    url = "strava.app.link/tu-perfil"
    n = int(len(url) * ease_out(prog(t, 22.6, 0.8)))
    text(d, (160, 860), url[:n] + ("|" if int(t * 4) % 2 and n < len(url) else ""), 52, INK, F_BOLD, "lm")
    if t > 23.4:
        slam(d, "TE ENCUENTRAN", W / 2, 1100, t, 23.58, 104, WHITE)
        for i in range(5):
            k = ease_back(prog(t, 23.75 + i * 0.08, 0.3))
            cx = W / 2 + (i - 2) * 170
            d.ellipse((cx - 62 * k, 1300 - 62 * k, cx + 62 * k, 1300 + 62 * k), fill=[RUN, BIKE, INK, YEL, GREEN][i], outline=WHITE, width=int(8 * k) or 1)


def race_card(d, y, col, emoji_fn, tag, l1, l2, sub, k):
    x = (1 - k) * 1100
    rrect(d, (70 + x, y, W - 70 + x, y + 560), 64, fill=col)
    text(d, (130 + x, y + 80), tag, 44, WHITE, F_BLACK, "lm")
    text(d, (130 + x, y + 220), l1, 120, WHITE, F_BLACK, "lm")
    text(d, (130 + x, y + 350), l2, 120, WHITE, F_BLACK, "lm")
    text(d, (130 + x, y + 470), sub, 40, WHITE, F_BOLD, "lm")
    emoji_fn(d, W - 190 + x, y + 455)


def bike(d, x, y):
    for cx in (x - 55, x + 55):
        d.ellipse((cx - 45, y + 20, cx + 45, y + 110), outline=WHITE, width=10)
    d.line((x - 55, y + 65, x, y + 10, x + 55, y + 65, x - 10, y + 65, x - 55, y + 65), fill=WHITE, width=9)
    d.ellipse((x - 25, y - 70, x + 15, y - 30), fill=WHITE)


def s_races(img, t):             # 24.6 – 27.95  dos carreras
    img.paste(CREAM, (0, 0, W, H))
    d = ImageDraw.Draw(img)
    race_card(d, 180, RUN, lambda d, x, y: runner(d, x, y, 90, WHITE), "CORRIENDO", "PASSEIG", "MARÍTIM", "Del Hotel Vela al final del paseo", ease_out(prog(t, 24.7, 0.35)))
    race_card(d, 800, BIKE, bike, "EN BICI", "SUBIDA AL", "TIBIDABO", "Hasta la cima", ease_out(prog(t, 26.3, 0.35)))


def s_outro(img, t):             # 27.95 – 30.4  Social Race. ¿Cuánto vales?
    img.paste(INK, (0, 0, W, H))
    d = ImageDraw.Draw(img)
    sr_logo(d, W / 2, 420, 130, ease_back(prog(t, 28.0, 0.35)), WHITE, INK, RUN)
    if t > 28.1:
        sc = 1 + 0.6 * (1 - ease_out(prog(t, 28.1, 0.25)))
        brand(d, W / 2, 700, 150 * sc, WHITE, RUN)
    slam(d, "¿CUÁNTO", W / 2, 960, t, 28.9, 170, WHITE)
    slam(d, "VALES?", W / 2, 1160, t, 29.55, 220, YEL)


def pin(d, cx, cy, col, k):
    if k <= 0.02: return
    r = 72 * k
    d.ellipse((cx - r, cy - r * 1.6, cx + r, cy + r * 0.4), fill=col)
    d.polygon([(cx - r * .75, cy - r * .2), (cx + r * .75, cy - r * .2), (cx, cy + r * 1.3)], fill=col)
    d.ellipse((cx - r * .38, cy - r * .98, cx + r * .38, cy - r * .22), fill=WHITE)


def s_soon(img, t):              # 30.4 – fin  muy pronto la ubicación · síguenos · regístrate
    img.paste(CREAM, (0, 0, W, H))
    d = ImageDraw.Draw(img)
    slam(d, "MUY PRONTO", W / 2, 230, t, 30.5, 110, RUN)
    popin(d, "DÓNDE ESTÁN", W / 2, 370, t, 32.0, 96, INK)
    popin(d, "LAS ETIQUETAS", W / 2, 480, t, 33.7, 96, INK)
    rrect(d, (90, 590, W - 90, 1150), 56, fill=(232, 227, 217))
    # "?" grande mientras no se sabe
    if t < 34.4: text(d, (W / 2, 870), "?", 300 + 20 * math.sin(t * 6), (205, 198, 186))
    pts = [(240 + i * 6.2, 1000 - 200 * math.sin(i / 100 * math.pi * 0.9) - i * 1.3) for i in range(101)]
    n = int(100 * ease_out(prog(t, 34.55, 0.6)))
    if n > 1: d.line(pts[:n + 1], fill=GREY, width=14, joint="curve")
    pin(d, 240, 1000, RUN, ease_back(prog(t, 34.48, 0.35)))
    pin(d, 860, 870, INK, ease_back(prog(t, 35.1, 0.35)))
    if t > 34.6: text(d, (240, 1095), "SALIDA", 36, INK)
    if t > 35.2: text(d, (860, 965), "META", 36, INK)
    if t > 35.98:
        k = ease_back(prog(t, 37.44, 0.3))
        if k > 0.02:
            rrect(d, (W / 2 - 420 * k, 1220, W / 2 + 420 * k, 1360), 44, fill=INK)
            text(d, (W / 2, 1290), "SÍGUENOS", 76 * k, WHITE)
        k = ease_back(prog(t, 38.26, 0.3))
        if k > 0.02:
            rrect(d, (W / 2 - 420 * k, 1390, W / 2 + 420 * k, 1530), 44, fill=RUN)
            text(d, (W / 2, 1460), "REGÍSTRATE YA", 76 * k, WHITE)
    if t > 38.9: popin(d, "janestradapersonal.github.io/run_date", W / 2, 1600, t, 38.9, 36, GREY, F_BOLD)


SCENES = [(0, s_hook), (1.8, s_alone), (4.2, s_pace), (5.9, s_brand), (10.4, s_clip), (15.95, s_result),
          (18.55, s_buddies), (20.8, s_strava), (24.6, s_races), (27.95, s_outro), (30.4, s_soon)]
CUTS = [s for s, _ in SCENES[1:]]


# ---------------------------------------------------------------- subtítulos palabra a palabra
def load_words():
    ws = json.load(open(os.path.join(AI, "palabras.json"), encoding="utf-8"))
    fix = {0: 0.43, }
    for i, w in enumerate(ws):
        if w["w"].startswith("Social") and abs(w["s"] - 27.24) < 0.1: w["s"] = 28.09
        if w["w"].startswith("Race") and abs(w["s"] - 28.22) < 0.1: w["s"] = 28.45
        if w["w"] == "Muy": w["s"] = 30.95
        if i in fix: w["s"] = fix[i]
    for i, w in enumerate(ws):
        w["n"] = ws[i + 1]["s"] if i + 1 < len(ws) else w["e"] + 0.5
    return ws


WORDS_OLD = load_words()
DUR_OLD = DUR
SPEED = 1.05   # voz acelerada en local (ai/voz_el_fast.mp3)
WORDS = json.load(open(os.path.join(AI, "palabras_el.json"), encoding="utf-8"))
for w in WORDS: w["s"] /= SPEED; w["e"] /= SPEED
for i, w in enumerate(WORDS): w["n"] = WORDS[i + 1]["s"] if i + 1 < len(WORDS) else w["e"] + 0.5
DUR = round(WORDS[-1]["e"] + 1.0, 2)
_NEW = [0.0] + [w["s"] for w in WORDS] + [DUR]
_OLD = [0.0] + [w["s"] for w in WORDS_OLD] + [DUR_OLD]
def warp(t):      # tiempo del vídeo nuevo → tiempo de la animación original
    return float(np.interp(t, _NEW, _OLD))
def unwarp(t):    # tiempo de la animación original → vídeo nuevo
    return float(np.interp(t, _OLD, _NEW))


def chunks(ws):
    out, cur = [], []
    for i, w in enumerate(ws):
        cur.append(w)
        gap = (ws[i + 1]["s"] - w["e"]) if i + 1 < len(ws) else 9
        if w["w"][-1] in ".,?!" or len(cur) >= 3 or gap > 0.35:
            out.append(cur); cur = []
    if cur: out.append(cur)
    return out


CHUNKS = chunks(WORDS)


def captions(img, t, on_yellow=False):
    cur = None
    for i, c in enumerate(CHUNKS):
        end = CHUNKS[i + 1][0]["s"] if i + 1 < len(CHUNKS) else c[-1]["e"] + 0.4
        end = min(end, c[-1]["e"] + 0.6)
        if c[0]["s"] <= t < end: cur = c
    if not cur: return
    d = ImageDraw.Draw(img)
    words = [w["w"].upper() for w in cur]
    size = 96
    f = font(size); sp = d.textlength(" ", font=f)
    widths = [d.textlength(w, font=f) for w in words]
    total = sum(widths) + sp * (len(words) - 1)
    if total > W - 120:
        size *= (W - 120) / total; f = font(size); sp = d.textlength(" ", font=f)
        widths = [d.textlength(w, font=f) for w in words]; total = sum(widths) + sp * (len(words) - 1)
    x = (W - total) / 2; y = 1700
    k0 = ease_back(prog(t, cur[0]["s"], 0.18))
    for w, s, wd in zip(cur, words, widths):
        active = w["s"] <= t < w["n"]
        said = t >= w["s"]
        if active:
            k = ease_back(prog(t, w["s"], 0.15))
            pad = 16
            rrect(d, (x - pad, y - size * 0.72 - pad * 0.4 * k, x + wd + pad, y + size * 0.62 + pad * 0.4 * k), 22, fill=INK if on_yellow else YEL)
            fs = font(size * (0.9 + 0.1 * k))
            d.text((x + wd / 2, y), s, font=fs, fill=YEL if on_yellow else INK, anchor="mm")
        else:
            d.text((x + wd / 2, y + (1 - k0) * 30), s, font=f, fill=WHITE if said else (255, 255, 255), anchor="mm",
                   stroke_width=9, stroke_fill=INK)
        x += wd + sp


def frame(tn):
    t = warp(tn)
    img = Image.new("RGB", (W, H), CREAM)
    fn = [f for s, f in SCENES if t >= s][-1]
    fn(img, t)
    # punch-in en cada corte
    last = max([c for c in CUTS if c <= t] or [-9])
    if t - last < 0.25:
        z = 1 + 0.08 * (1 - ease_out((t - last) / 0.25))
        cw, ch = int(W / z), int(H / z)
        img = img.crop(((W - cw) // 2, (H - ch) // 2, (W - cw) // 2 + cw, (H - ch) // 2 + ch)).resize((W, H))
    captions(img, tn, fn is s_result)
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, int(W * tn / DUR), 12), fill=YEL if fn in (s_brand, s_strava) else RUN)
    return img


# ---------------------------------------------------------------- audio: música + sfx + voz
SR = 44100
def load_wav(name):
    p = os.path.join(KIT, name + ".wav")
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", p, "-f", "s16le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768


SFX = [  # (segundo, efecto, volumen)
    (0.0, "snap", .9), (0.05, "counter", .5), (1.8, "whoosh", .7), (2.5, "pop", .8), (4.2, "whoosh", .7), (4.45, "pop", .7), (5.15, "pop", .7),
    (5.9, "whoosh", .8), (6.0, "star", .7), (8.0, "pop", .8), (8.62, "pop", .8), (9.48, "pop", .8),
    (10.4, "whoosh", .8), (10.55, "switch", .6), (13.18, "snap", 1.0), (14.48, "switch", .6), (15.38, "chime", .8),
    (15.95, "whoosh", .7), (16.1, "counter", .6), (16.9, "star", .8), (17.4, "tick", .6), (17.5, "tick", .6), (17.6, "tick", .6),
    (18.55, "whoosh", .7), (19.5, "pop", .7), (19.7, "pop", .7), (19.9, "pop", .7),
    (20.8, "whoosh", .7), (22.6, "fill", .6), (23.58, "success", .7),
    (24.6, "whoosh", .8), (26.3, "whoosh", .8), (27.95, "whoosh", .7), (28.9, "pop", .8), (29.55, "snap", 1.0),
    (30.4, "whoosh", .7), (34.48, "pop", .8), (35.1, "pop", .8), (37.44, "pop", .8), (38.26, "success", .8),
]


def build_audio():
    n = int(SR * DUR)
    music = np.zeros(n)
    bpm = 132; beat = 60 / bpm
    rng = np.random.default_rng(11)
    tt = np.arange(int(SR * .32)) / SR
    kick = np.sin(2 * np.pi * (48 + 120 * np.exp(-tt * 32)) * tt) * np.exp(-tt * 10)
    ht = np.arange(int(SR * .045)) / SR
    hat = rng.uniform(-1, 1, ht.size) * np.exp(-ht * 95) * .22
    ct = np.arange(int(SR * .14)) / SR
    clap = rng.uniform(-1, 1, ct.size) * np.exp(-ct * 28) * .3
    notes = [55.0, 55.0, 65.41, 49.0]
    def add(buf, sig, at, g=1.0):
        i = int(at * SR); j = min(n, i + sig.size)
        if 0 <= i < n: buf[i:j] += sig[: j - i] * g
    b, tp = 0, 0.0
    while tp < DUR - .3:
        add(music, kick, tp, .55)
        add(music, hat, tp + beat / 2, .7)
        if b % 2: add(music, clap, tp, .6)
        f = notes[(b // 4) % 4] * 2
        bt = np.arange(int(SR * beat * .5)) / SR
        add(music, np.sign(np.sin(2 * np.pi * f * bt)) * .06 * np.exp(-bt * 5), tp + beat / 2)
        b += 1; tp += beat
    music[-int(SR * 1.2):] *= np.linspace(1, 0, int(SR * 1.2))
    # voz
    def dec(p):
        raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", p, "-f", "s16le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
        return np.frombuffer(raw, np.int16).astype(np.float32) / 32768
    voice = np.zeros(n)
    add(voice, dec(os.path.join(AI, "voz_el_fast.mp3")), 0.0)
    voice *= 1.3
    # sidechain: la música baja cuando habla la voz
    env = np.convolve(np.abs(voice), np.ones(2205) / 2205, mode="same")
    duck = 1 - 0.6 * np.clip(env / 0.04, 0, 1)
    sfx = np.zeros(n)
    cache = {}
    for at, name, g in SFX:
        if name not in cache: cache[name] = load_wav(name)
        add(sfx, cache[name], unwarp(at), g * .55)
    mix = voice + music * duck * .55 + sfx
    mix = np.tanh(mix * 1.05) * .92
    with wave.open(MIXWAV, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((mix * 32767).astype(np.int16).tobytes())


def main():
    if not glob.glob(os.path.join(CLIP_FRAMES, "*.png")):
        os.makedirs(CLIP_FRAMES, exist_ok=True)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", CLIP, "-vf",
                        f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={FPS}",
                        os.path.join(CLIP_FRAMES, "%04d.png")], check=True)
    build_audio()
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
           "-i", MIXWAV, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "19", "-preset", "medium",
           "-c:a", "aac", "-b:a", "192k", "-af", "loudnorm=I=-14:TP=-1.5", "-shortest", OUT]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i in range(int(DUR * FPS)):
        p.stdin.write(frame(i / FPS).tobytes())
    p.stdin.close(); p.wait()
    print("OK", OUT)


if __name__ == "__main__":
    import sys
    if len(sys.argv) > 1:   # vista previa: python make_social_race_v2.py 1.2 5 13.3 ...
        os.makedirs(os.path.join(HERE, "_prev"), exist_ok=True)
        for s in sys.argv[1:]:
            frame(float(s)).resize((270, 480)).save(os.path.join(HERE, "_prev", f"{s}.png"))
    else:
        main()
