"""Voiceover for the demo video, made with the Kokoro-82M speech model.

    python3 make_voice.py <model.onnx> <voices.npz> <accent> <out_dir> [voice]

accent: british (British English, female voice bf_emma) or indian (Indian English,
female voice: Kokoro's Hindi voice hf_beta blended 70/30 with bf_emma). Writes <out_dir>/vo_<accent>.wav (48 kHz mono, placed on the
video's timeline and processed like a broadcast voiceover) and vo_<accent>.json (where
each line starts and ends, used to duck the music under the voice).

Model: kokoro-q8.onnx, the q8 export of Kokoro-82M (Apache-2.0), for example from the
npm package kokoro-q8-shards (join the six parts in order).
Voices: the voices/*.bin files shipped in the npm package kokoro-js, packed into one
.npz (arrays shaped 510x1x256).
"""
import json
import re
import sys
import wave

import numpy as np
from kokoro_onnx import Kokoro
from scipy.ndimage import maximum_filter1d
from scipy.signal import butter, lfilter, resample_poly, sosfilt

SR = 48000
TOTAL = 73.0

ACCENTS = {
    "british": {"voice": "bf_emma", "speed": 1.03},
    # Kokoro's Hindi female voice with a little of bf_emma for crisp English consonants
    "indian": {"voice": "hf_beta*0.7+bf_emma*0.3", "speed": 1.0},
}

# Script, one entry per scene: start time, latest end time, then the sentences.
# Each sentence is spoken on its own, followed by a short deliberate pause, which is what
# gives the read its punch. A sentence can be (text, pause after, speed factor).
# Brand names are spelt the way they should sound: "Brain Ads Live".
LINES = [
    (1.5, 5.3, [("Meet the Brain Ads Live", .16, .98), ("Interactive Digital Board!", 0, .96)]),
    (6.3, 11.8, [("Stunning four K.", .3, .95), ("Tough, anti-glare glass.", .3, 1), "A brilliant view, from every seat."]),
    (12.5, 21.3, ["Write naturally, with a pen, or your finger.", "Switch colours in a tap.",
                  "And watch rough shapes snap perfectly into place!"]),
    (22.0, 28.2, ["Multi-touch means everyone joins in.", "Two students, side by side, at the same time!"]),
    (29.1, 35.4, [("Pause any video.", .26, 1), ("Draw right over it.", .26, 1), "And save the moment, in a single tap."]),
    (36.1, 43.0, ["Share wirelessly, from phones, tablets and laptops.", "Even several screens at once!"]),
    (43.5, 49.8, [("Android sixteen.", .3, .95), "Eight G B RAM. Two fifty-six G B storage.", "Fast, smooth, ready!"]),
    (50.3, 56.8, [("Spotlight, timer, screen recording.", .3, 1), "Smart tools, that keep every learner focused."]),
    (57.4, 63.2, ["Then save the lesson as a P.D.F.", "Share it, with one quick scan."]),
    (64.0, 68.3, [("Brain Ads Live.", .3, .96), "Book your demo now, at brain ads live dot com."]),
    (68.5, 71.6, [("Interactive learning, for tomorrow's young minds.", 0, .9)]),
]

# Pronunciation fixes on the British phonemes (espeak en-gb).
RP_FIXES = {"ɡlˈas": "ɡlˈɑːs", "klˈas": "klˈɑːs", "kˈast": "kˈɑːst", "ˈaftə": "ˈɑːftə",
            # letter names as one word instead of with full stops between them
            "pˈiː.sˈiː.": "pˌiːsˈiː.", "pˈiː.dˈiː.ˈɛf.": "pˌiːdˌiːˈɛf.", "pˈiː.dˈiː.ˈɛf": "pˌiːdˌiːˈɛf",
            "dʒˈiː bˈiː": "dʒˌiːbˈiː"}


def indian(ph):
    """Indian English sounds: retroflex t and d inside words, aspirated t at the start of a
    word, dental th, tapped r, one sound for v and w, and pure vowels in 'day' and 'go'.
    (Checked with Whisper: every line still transcribes word for word.)"""
    ph = ph.replace("tʃ", "\0").replace("dʒ", "\1")
    ph = re.sub(r"(^|\s)t", r"\1tʰ", ph)
    ph = re.sub(r"(?<=\S)t(?!ʰ)", "ʈ", ph)
    ph = re.sub(r"(?<=\S)d", "ɖ", ph)
    ph = ph.replace("\0", "tʃ").replace("\1", "dʒ")
    ph = ph.replace("θ", "tʰ").replace("ð", "d")
    ph = ph.replace("eɪ", "eː").replace("əʊ", "oː").replace("ɹ", "ɾ")
    return ph.replace("w", "ʋ").replace("v", "ʋ")


BRAND = "bɹˈeɪn ˈadz lˈaɪv"  # "Brain Ads Live": keep it clear in both accents


def phonemes(k, text, accent):
    ph = k.tokenizer.phonemize(text, "en-gb")
    for a, b in RP_FIXES.items():
        ph = ph.replace(a, b)
    if accent != "indian":
        return ph
    return indian(ph.replace(BRAND, "\2")).replace("\2", "bɾˈeːn ˈadz lˈaɪv")


def trim(a, sr):
    """Cut the model's leading/trailing silence so pauses are exactly what the script says."""
    env = np.convolve(np.abs(a), np.ones(int(.01 * sr)) / int(.01 * sr), mode="same")
    on = np.where(env > env.max() * 10 ** (-38 / 20))[0]
    if not len(on):
        return a
    m = int(.03 * sr)
    return a[max(0, on[0] - m): on[-1] + m]


# ---------------------------------------------------------------- broadcast voice chain
def biquad(kind, f, gain_db=0.0, q=0.8):
    a = 10 ** (gain_db / 40)
    w = 2 * np.pi * f / SR
    al = np.sin(w) / (2 * q)
    c = np.cos(w)
    if kind == "peak":
        b = [1 + al * a, -2 * c, 1 - al * a]
        d = [1 + al / a, -2 * c, 1 - al / a]
    else:  # high shelf
        sa = 2 * np.sqrt(a) * al
        b = [a * ((a + 1) + (a - 1) * c + sa), -2 * a * ((a - 1) + (a + 1) * c), a * ((a + 1) + (a - 1) * c - sa)]
        d = [(a + 1) - (a - 1) * c + sa, 2 * ((a - 1) - (a + 1) * c), (a + 1) - (a - 1) * c - sa]
    return np.array([[b[0] / d[0], b[1] / d[0], b[2] / d[0], 1, d[1] / d[0], d[2] / d[0]]])


def envelope(x, attack, release):
    """Level follower: rises within `attack` seconds, falls with a `release` time constant."""
    held = maximum_filter1d(x, max(1, int(attack * SR)), origin=0)
    r = np.exp(-1 / (release * SR))
    return np.maximum(held, lfilter([1 - r], [1, -r], held))


def broadcast(x):
    """EQ, de-esser and compressor: a clear, forward voice that sits on top of music."""
    x = sosfilt(butter(2, 80, "high", fs=SR, output="sos"), x)
    x = sosfilt(biquad("peak", 300, -2.5, 1.0), x)      # less boxiness
    x = sosfilt(biquad("peak", 3200, 3.0, 0.9), x)      # presence
    x = sosfilt(biquad("shelf", 9000, 2.0), x)          # air
    # de-esser: tame harsh 5-9 kHz when it gets loud relative to the voice
    ess = sosfilt(butter(2, [5000, 9000], "band", fs=SR, output="sos"), x)
    ee = envelope(np.abs(ess), .001, .04)
    ev = envelope(np.abs(x), .001, .04) + 1e-6
    red = np.clip(1.6 * ev / (ee + 1e-6) * .35, .35, 1.0)
    x = x - ess * (1 - red)
    # compressor, 3:1 above -20 dBFS
    lev = 20 * np.log10(envelope(np.abs(x), .004, .09) + 1e-7)
    gain = np.where(lev > -20, (-20 + (lev + 20) / 3) - lev, 0.0)
    x = x * 10 ** (gain / 20)
    return x / (np.abs(x).max() + 1e-9) * .89


def main(model, voices, accent, out_dir, voice=None):
    cfg = ACCENTS[accent]
    voice = voice or cfg["voice"]
    k = Kokoro(model, voices)
    if "*" in voice:  # blend of voices, e.g. hf_alpha*0.7+bf_emma*0.3
        packed = np.load(voices)
        voice = sum(float(w) * packed[n] for n, w in (p.split("*") for p in voice.split("+"))).astype(np.float32)
    track = np.zeros(int(TOTAL * SR))
    segs = []
    for start, end, sentences in LINES:
        items = [(s, .24, 1.0) if isinstance(s, str) else s for s in sentences]
        items[-1] = (items[-1][0], 0, items[-1][2])
        speed, squeeze = cfg["speed"], 1.0
        for _ in range(6):
            parts = []
            for text, pause, sp in items:
                audio, sr = k.create(phonemes(k, text, accent), voice=voice, speed=speed * sp, lang="en-gb", is_phonemes=True)
                parts += [trim(audio.astype(np.float64), sr), np.zeros(int(pause * squeeze * sr))]
            line = np.concatenate(parts)
            dur = len(line) / sr
            if dur <= end - start:
                break
            if speed < 1.2:  # too long: speak a little faster, then tighten the pauses
                speed = min(1.2, speed * (dur / (end - start)) ** .7 + .01)
            else:
                squeeze *= .7
        a = resample_poly(line, SR, sr)
        a /= np.abs(a).max() + 1e-9
        i = int(start * SR)
        a = a[: len(track) - i]
        track[i: i + len(a)] += a
        segs.append({"start": start, "end": round(start + len(a) / SR, 3), "speed": round(speed, 3),
                     "text": " ".join(t for t, _, _ in items)})
        print(f"{start:6.2f}s  {len(a) / SR:4.1f}s of {end - start:4.1f}s  speed {speed:.2f}  {phonemes(k, items[0][0], accent)}")
    track = broadcast(track)
    with wave.open(f"{out_dir}/vo_{accent}.wav", "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(track, -1, 1) * 32767).astype("<i2").tobytes())
    with open(f"{out_dir}/vo_{accent}.json", "w") as f:
        json.dump(segs, f, indent=1)


if __name__ == "__main__":
    main(*sys.argv[1:6])
