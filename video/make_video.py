"""RUN DATE · vídeo promocional vertical (1080x1920, 30 fps, ~21 s).
Genera los fotogramas con Pillow, una base musical a 128 BPM con numpy y lo une todo con ffmpeg.
Uso:  python video/make_video.py   →  video/rundate_promo.mp4
"""
import math, os, subprocess, wave, random
from functools import lru_cache
import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H, FPS, DUR = 1080, 1920, 30, 21.0
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "rundate_promo.mp4")
WAV = os.path.join(HERE, "_music.wav")

NAVY, NAVY2, NAVY3 = (10, 26, 47), (16, 38, 65), (26, 53, 87)
LIME, SEA, CORAL, SAND, MUTED = (198, 255, 61), (45, 226, 197), (255, 107, 74), (245, 239, 230), (143, 163, 191)
STRAVA = (252, 76, 2)
FONT_BLACK_IT = "C:/Windows/Fonts/seguibli.ttf"
FONT_BOLD = "C:/Windows/Fonts/segoeuib.ttf"


@lru_cache(maxsize=512)
def font(size, path=FONT_BLACK_IT):
    return ImageFont.truetype(path, max(8, int(size)))


def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def ease_out(t):
    return 1 - (1 - clamp(t)) ** 3


def ease_back(t):
    t = clamp(t); c1 = 1.70158; c3 = c1 + 1
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2


def prog(t, start, dur):
    return clamp((t - start) / dur)


def text_c(d, xy, s, size, fill, path=FONT_BLACK_IT, anchor="mm"):
    d.text(xy, s, font=font(size, path), fill=fill, anchor=anchor)


def rrect(d, box, r, fill=None, outline=None, width=0):
    d.rounded_rectangle(box, r, fill=fill, outline=outline, width=width)


def bg(img, t):
    d = ImageDraw.Draw(img)
    # glow suave
    for i in range(6):
        rad = 900 - i * 120
        c = tuple(int(NAVY[k] + (NAVY3[k] - NAVY[k]) * (i / 6) * 0.6) for k in range(3))
        cx = 820 + 60 * math.sin(t * 0.6)
        d.ellipse((cx - rad, -400 - rad // 2, cx + rad, -400 + rad * 1.4), fill=c)
    return d


def wave_points(x0, y0, x1, y1, amp, phase, n=80):
    pts = []
    for i in range(n + 1):
        u = i / n
        x = x0 + (x1 - x0) * u
        y = y0 + (y1 - y0) * u + amp * math.sin(u * math.pi * 3 + phase)
        pts.append((x, y))
    return pts


def dashed(d, pts, col, w, dash=36, gap=22, offset=0.0):
    acc = -offset % (dash + gap)
    for (xa, ya), (xb, yb) in zip(pts, pts[1:]):
        seg = math.hypot(xb - xa, yb - ya)
        pos = 0.0
        while pos < seg:
            cyc = (acc + pos) % (dash + gap)
            step = min(seg - pos, (dash - cyc) if cyc < dash else (dash + gap - cyc))
            if cyc < dash:
                u0, u1 = pos / seg, (pos + step) / seg
                d.line([(xa + (xb - xa) * u0, ya + (yb - ya) * u0), (xa + (xb - xa) * u1, ya + (yb - ya) * u1)], fill=col, width=w)
            pos += max(step, 0.5)
        acc += seg


def fmt(ms):
    m, s = divmod(ms / 1000, 60)
    return f"{int(m)}:{int(s):02d}.{int((ms % 1000) / 100)}"


def pop_word(d, word, y, t0, t, col, size=290):
    p = prog(t, t0, 0.35)
    if p <= 0:
        return
    s = size * (0.4 + 0.6 * ease_back(p))
    text_c(d, (W / 2, y), word, s, col)


def nfc_scene(d, t, t0, label, col):
    """Móvil que se acerca a la etiqueta NFC con ondas."""
    cx, cy = W / 2, 1200
    # etiqueta
    rrect(d, (cx - 170, cy - 170, cx + 170, cy + 170), 40, fill=NAVY2, outline=col, width=8)
    text_c(d, (cx, cy - 20), "NFC", 110, col)
    text_c(d, (cx, cy + 80), label, 40, SAND, FONT_BOLD)
    # móvil
    p = ease_out(prog(t, t0 + 0.2, 0.7))
    py = 1900 - (1900 - (cy - 20)) * p
    px = cx + 260 * (1 - p)
    rrect(d, (px - 150, py - 290, px + 150, py + 290), 44, fill=(20, 20, 24), outline=SAND, width=6)
    rrect(d, (px - 128, py - 262, px + 128, py + 262), 30, fill=NAVY3)
    rrect(d, (px - 40, py - 250, px + 40, py - 234), 8, fill=(20, 20, 24))
    # ondas al contacto
    tc = t - (t0 + 0.9)
    if tc > 0:
        for k in range(3):
            r = ((tc * 520) + k * 120) % 420 + 180
            a = clamp(1 - (r - 180) / 420)
            c = tuple(int(NAVY[i] + (col[i] - NAVY[i]) * a) for i in range(3))
            d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=c, width=8)
        # tick
        if tc > 0.15:
            rrect(d, (px - 128, py - 262, px + 128, py + 262), 30, fill=col)
            d.line([(px - 55, py), (px - 10, py + 50), (px + 65, py - 50)], fill=NAVY, width=24, joint="curve")


# ---------------------------------------------------------------- escenas
def scene_hook(img, t):
    d = bg(img, t)
    p1, p2, p3 = (ease_out(prog(t, s, 0.35)) for s in (0.0, 0.35, 0.7))
    text_c(d, (W / 2 - 400 * (1 - p1), 560), "HOTEL VELA", 120, LIME)
    if p2 > 0:
        text_c(d, (W / 2, 700), "↓", 120 * p2, SAND, FONT_BOLD)
    text_c(d, (W / 2 + 400 * (1 - p3), 850), "FINAL DEL PASEO", 104, CORAL)
    p4 = prog(t, 1.2, 0.35)
    if p4 > 0:
        text_c(d, (W / 2, 1180), "¿CUÁNTO", 170 * (0.5 + 0.5 * ease_back(p4)), SAND)
        text_c(d, (W / 2, 1360), "TARDAS?", 170 * (0.5 + 0.5 * ease_back(p4)), SAND)
    text_c(d, (W / 2, 1700), "Barceloneta · Barcelona", 44, MUTED, FONT_BOLD)


def scene_tap_start(img, t):
    d = bg(img, t)
    pop_word(d, "TOCA.", 430, 0.0, t, LIME)
    text_c(d, (W / 2, 640), "Acerca el móvil a la NFC del Hotel Vela", 46, SAND, FONT_BOLD)
    nfc_scene(d, t, 0.0, "SALIDA", LIME)


def scene_run(img, t):
    d = bg(img, t)
    pop_word(d, "CORRE.", 380, 0.0, t, SEA, 250)
    # cronómetro acelerado
    p = clamp(t / 2.9)
    ms = int(533600 * (p ** 1.4))
    text_c(d, (W / 2, 760), fmt(ms), 230, LIME)
    # recorrido
    pts = wave_points(140, 1260, 940, 1180, 70, 0.4)
    dashed(d, pts, SEA, 14, offset=t * 160)
    for (x, y), c in ((pts[0], LIME), (pts[-1], CORAL)):
        d.ellipse((x - 34, y - 34, x + 34, y + 34), fill=c)
    i = int(p * (len(pts) - 1))
    rx, ry = pts[i]
    d.ellipse((rx - 26, ry - 26, rx + 26, ry + 26), fill=SAND, outline=NAVY, width=6)
    text_c(d, (140, 1350), "Hotel Vela", 38, SAND, FONT_BOLD, "mm")
    text_c(d, (930, 1270), "Meta", 38, SAND, FONT_BOLD, "mm")
    q = ease_out(prog(t, 0.9, 0.4))
    if q > 0:
        rrect(d, (90, 1530 + 80 * (1 - q), W - 90, 1730 + 80 * (1 - q)), 40, fill=NAVY2)
        text_c(d, (W / 2, 1600 + 80 * (1 - q)), "¿Se te apaga el móvil? Da igual.", 46, SAND, FONT_BOLD)
        text_c(d, (W / 2, 1670 + 80 * (1 - q)), "El crono está en el servidor.", 40, MUTED, FONT_BOLD)


def scene_tap_finish(img, t):
    d = bg(img, t)
    if t < 1.35:
        pop_word(d, "TOCA.", 430, 0.0, t, CORAL)
        text_c(d, (W / 2, 640), "NFC al final del paseo marítimo", 46, SAND, FONT_BOLD)
        nfc_scene(d, t, -0.1, "META", CORAL)
        return
    p = ease_back(prog(t, 1.35, 0.45))
    y0 = 420 + 600 * (1 - p)
    text_c(d, (W / 2, y0 - 120), "¡NUEVO RÉCORD!", 70, CORAL)
    rrect(d, (80, y0, W - 80, y0 + 760), 60, fill=LIME)
    text_c(d, (W / 2, y0 + 90), "TU TIEMPO", 46, NAVY, FONT_BOLD)
    text_c(d, (W / 2, y0 + 270), "8:53.6", 250, NAVY)
    for k, (big, small) in enumerate((("4:14", "MIN/KM"), ("14,2", "KM/H"), ("3º", "DE 10"))):
        x = 110 + k * 293
        rrect(d, (x, y0 + 470, x + 267, y0 + 690), 36, fill=(178, 230, 55))
        text_c(d, (x + 133, y0 + 555), big, 84, NAVY)
        text_c(d, (x + 133, y0 + 640), small, 34, NAVY, FONT_BOLD)
    q = ease_out(prog(t, 2.0, 0.4))
    if q > 0:
        text_c(d, (W / 2, 1400 + 40 * (1 - q)), "Tiempo · ritmo · puesto del mes", 50, SAND, FONT_BOLD)


def buddy(d, y, name, pace, diff, col, strava, xoff):
    rrect(d, (80 + xoff, y, W - 80 + xoff, y + 200), 44, fill=NAVY2)
    d.ellipse((120 + xoff, y + 40, 240 + xoff, y + 160), fill=col)
    text_c(d, (180 + xoff, y + 100), name[0], 64, NAVY)
    text_c(d, (280 + xoff, y + 72), name, 58, SAND, FONT_BLACK_IT, "lm")
    text_c(d, (280 + xoff, y + 140), f"{pace} /km · {diff}", 38, MUTED, FONT_BOLD, "lm")
    if strava:
        rrect(d, (W - 330 + xoff, y + 60, W - 120 + xoff, y + 140), 24, fill=STRAVA)
        text_c(d, (W - 225 + xoff, y + 100), "Seguir", 42, (255, 255, 255), FONT_BOLD)


def scene_buddies(img, t):
    d = bg(img, t)
    p = ease_out(prog(t, 0, 0.35))
    text_c(d, (W / 2, 330), "ENCUENTRA", 120 * (0.6 + 0.4 * p), SAND)
    text_c(d, (W / 2, 470), "GENTE DE", 120 * (0.6 + 0.4 * p), SAND)
    text_c(d, (W / 2, 620), "TU RITMO", 150 * (0.6 + 0.4 * p), LIME)
    rows = [("Marc", "4:08", "6 s más rápido", CORAL, True), ("Nora", "4:19", "5 s más lento", LIME, True), ("Laia", "4:12", "mismo ritmo", SEA, True)]
    for k, r in enumerate(rows):
        q = ease_out(prog(t, 0.5 + k * 0.25, 0.45))
        buddy(d, 820 + k * 240, *r, xoff=int(1100 * (1 - q)))
    q = ease_out(prog(t, 1.6, 0.4))
    if q > 0:
        text_c(d, (W / 2, 1640), "Síguelos en Strava.", 56, SAND, FONT_BOLD)
        text_c(d, (W / 2, 1720), "Quedad para correr juntos.", 56, SEA, FONT_BOLD)


def scene_monthly(img, t):
    d = bg(img, t)
    pop_word(d, "INTENTOS", 330, 0.0, t, SAND, 160)
    pop_word(d, "ILIMITADOS", 500, 0.15, t, LIME, 150)
    names = [("Laia", "7:54"), ("Marc", "8:36"), ("TÚ", "8:53"), ("Nora", "9:05"), ("Pau", "9:24")]
    swap = ease_out(prog(t, 1.4, 0.5))  # TÚ sube del 3º al 2º
    order_y = {0: 0, 1: 1 + swap * 1, 2: 2 - swap * 1, 3: 3, 4: 4}
    for k, (n, tm) in enumerate(names):
        q = ease_out(prog(t, 0.4 + k * 0.1, 0.35))
        if q <= 0:
            continue
        y = 760 + order_y[k] * 150
        me = n == "TÚ"
        rrect(d, (100, y, W - 100, y + 126), 30, fill=(46, 70, 40) if me else NAVY2, outline=LIME if me else None, width=4)
        pos = int(round(order_y[k])) + 1
        text_c(d, (170, y + 63), f"{pos}", 64, [LIME, SEA, CORAL, MUTED, MUTED][pos - 1])
        text_c(d, (250, y + 63), n, 58, SAND, FONT_BLACK_IT, "lm")
        shown = "8:31" if me and swap > 0.5 else tm
        text_c(d, (W - 140, y + 63), shown, 58, LIME if me else SAND, FONT_BLACK_IT, "rm")
    q = ease_out(prog(t, 1.8, 0.4))
    if q > 0:
        text_c(d, (W / 2, 1620), "RANKING NUEVO", 96 * (0.7 + 0.3 * q), CORAL)
        text_c(d, (W / 2, 1730), "CADA MES", 96 * (0.7 + 0.3 * q), CORAL)


def scene_outro(img, t):
    d = bg(img, t)
    p = ease_back(prog(t, 0, 0.5))
    # logo
    s = 2.6 * p
    cx, cy = W / 2, 560
    if s > 0.05:
        rrect(d, (cx - 160 * s / 2.6, cy - 160 * s / 2.6, cx + 160 * s / 2.6, cy + 160 * s / 2.6), int(40 * s / 2.6) + 1, fill=NAVY2)
        pts = [(cx + (x - 32) * s * 1.6, cy + (y - 32) * s * 1.6) for x, y in
               [(14 + 36 * u, 40 - 14 * math.sin(u * math.pi * 2.2)) for u in [i / 30 for i in range(31)]]]
        d.line(pts, fill=SEA, width=max(2, int(8 * s)), joint="curve")
        r = 11 * s
        d.ellipse((pts[0][0] - r, pts[0][1] - r, pts[0][0] + r, pts[0][1] + r), fill=LIME)
        d.ellipse((pts[-1][0] - r, pts[-1][1] - r, pts[-1][0] + r, pts[-1][1] + r), fill=CORAL)
    q = ease_out(prog(t, 0.3, 0.4))
    if q > 0:
        f = font(190)
        wr = d.textlength("RUN", font=f); wd = d.textlength("DATE", font=f)
        x0 = W / 2 - (wr + wd) / 2
        d.text((x0, 900), "RUN", font=f, fill=SAND, anchor="lm")
        d.text((x0 + wr, 900), "DATE", font=f, fill=LIME, anchor="lm")
    q2 = ease_out(prog(t, 0.7, 0.4))
    if q2 > 0:
        text_c(d, (W / 2, 1070), "TOCA. CORRE. TOCA.", 80, SEA)
    q3 = ease_out(prog(t, 1.1, 0.4))
    if q3 > 0:
        rrect(d, (100, 1260, W - 100, 1560), 50, fill=LIME)
        text_c(d, (W / 2, 1350), "Carrera de diciembre", 64, NAVY)
        text_c(d, (W / 2, 1460), "Busca la etiqueta en el Hotel Vela", 46, NAVY, FONT_BOLD)
        text_c(d, (W / 2, 1720), "Sin app · Sin GPS · Gratis", 50, SAND, FONT_BOLD)


SCENES = [(0.0, 2.6, scene_hook), (2.6, 5.0, scene_tap_start), (5.0, 8.2, scene_run),
          (8.2, 11.6, scene_tap_finish), (11.6, 14.8, scene_buddies), (14.8, 17.8, scene_monthly),
          (17.8, DUR, scene_outro)]
BEEPS = [3.7, 9.2]  # sonido NFC


def frame(t):
    img = Image.new("RGB", (W, H), NAVY)
    for s, e, fn in SCENES:
        if s <= t < e:
            fn(img, t - s)
            # barrido de transición
            dt = t - s
            if dt < 0.18 and s > 0:
                d = ImageDraw.Draw(img)
                x = W * (1 - dt / 0.18)
                d.polygon([(x - 300, 0), (x + 500, 0), (x + 200, H), (x - 600, H)], fill=LIME)
            break
    # barra de progreso estilo reel
    d = ImageDraw.Draw(img)
    d.rectangle((0, H - 10, W * t / DUR, H), fill=LIME)
    return img


# ---------------------------------------------------------------- música
def music():
    sr = 44100; n = int(sr * DUR); out = np.zeros(n)
    bpm = 128; beat = 60 / bpm
    rng = np.random.default_rng(3)
    tt = np.arange(int(sr * 0.35)) / sr
    kick = np.sin(2 * np.pi * (50 + 120 * np.exp(-tt * 30)) * tt) * np.exp(-tt * 9)
    hat_t = np.arange(int(sr * 0.05)) / sr
    hat = rng.uniform(-1, 1, hat_t.size) * np.exp(-hat_t * 90) * 0.25
    clap_t = np.arange(int(sr * 0.15)) / sr
    clap = rng.uniform(-1, 1, clap_t.size) * np.exp(-clap_t * 30) * 0.4
    bass_notes = [41.2, 41.2, 49.0, 36.7]  # E1 E1 G1 D1
    def add(sig, at, g=1.0):
        i = int(at * sr); j = min(n, i + sig.size)
        if i < n: out[i:j] += sig[: j - i] * g
    b = 0; tpos = 0.0
    while tpos < DUR - 0.5:
        intro = tpos < 2.6
        add(kick, tpos, 0.5 if intro else 0.9)
        add(hat, tpos + beat / 2, 0.8)
        if b % 2 == 1 and not intro: add(clap, tpos, 0.8)
        f = bass_notes[(b // 4) % 4] * 2
        bt = np.arange(int(sr * beat * 0.45)) / sr
        add(np.sign(np.sin(2 * np.pi * f * (bt + 0))) * 0.12 * np.exp(-bt * 6), tpos + beat / 2)
        b += 1; tpos += beat
    for at in BEEPS:
        bt = np.arange(int(sr * 0.18)) / sr
        beep = np.sin(2 * np.pi * 1760 * bt) * 0.35 * np.minimum(1, (0.18 - bt) * 40)
        add(beep, at); add(beep, at + 0.2)
    out[-int(sr * 0.8):] *= np.linspace(1, 0, int(sr * 0.8))
    out = np.tanh(out * 1.2) * 0.8
    pcm = (out * 32767).astype(np.int16)
    with wave.open(WAV, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(pcm.tobytes())


def main():
    music()
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
           "-r", str(FPS), "-i", "-", "-i", WAV, "-c:v", "libx264", "-preset", "medium", "-crf", "20",
           "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", OUT]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    total = int(DUR * FPS)
    for i in range(total):
        proc.stdin.write(frame(i / FPS).tobytes())
        if i % 60 == 0:
            print(f"frame {i}/{total}", flush=True)
    proc.stdin.close(); proc.wait()
    os.remove(WAV)
    # miniaturas para revisar
    for s in (1.8, 4.2, 7.0, 10.5, 13.5, 17.0, 20.0):
        frame(s).resize((360, 640)).save(os.path.join(HERE, "frames", f"t{s:04.1f}.png")) if os.path.isdir(os.path.join(HERE, "frames")) else None
    print("OK", OUT)


if __name__ == "__main__":
    os.makedirs(os.path.join(HERE, "frames"), exist_ok=True)
    main()
