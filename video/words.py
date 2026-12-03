"""Tiempos por palabra de las voces (faster-whisper) → ai/palabras.json"""
import json, sys, subprocess
import numpy as np
def load(f):
    raw = subprocess.run(["ffmpeg","-loglevel","error","-i",f,"-f","s16le","-ac","1","-ar","16000","-"],capture_output=True,check=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768
from faster_whisper import WhisperModel
m = WhisperModel("small", device="cpu", compute_type="int8")
out = []
for f, off, prompt in [("ai/voz.mp3", 0.0, "Social Race, Strava, Passeig Marítim, Tibidabo."), ("ai/voz2.mp3", 30.5, "Social Race.")]:
    segs, _ = m.transcribe(load(f), language="es", word_timestamps=True, initial_prompt=prompt, vad_filter=False)
    for s in segs:
        for w in s.words:
            out.append({"w": w.word.strip(), "s": round(w.start + off, 3), "e": round(w.end + off, 3)})
json.dump(out, open("ai/palabras.json", "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print(" ".join(f"{x['w']}[{x['s']:.2f}]" for x in out))
