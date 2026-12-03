"""British voiceover for the demo video, made with the Kokoro-82M speech model.

    python3 make_voice.py <model.onnx> <voices.npz> <voice> <out_dir>

voice: bf_emma (the British female voice used in the video), or another Kokoro bf_ voice.
Writes <out_dir>/vo_<voice>.wav (48 kHz mono, already placed on the video's
timeline) and vo_<voice>.json (where each line starts and ends, used to duck
the music under the voice).

Model: kokoro-q8.onnx, the q8 export of Kokoro-82M (Apache-2.0), for example
from the npm package kokoro-q8-shards (join the six parts in order).
Voices: the voices/*.bin files shipped in the npm package kokoro-js,
packed into one .npz (arrays shaped 510x1x256).
"""
import json
import sys
import wave

import numpy as np
from kokoro_onnx import Kokoro
from scipy.signal import resample_poly

SR = 48000
TOTAL = 86.6

# (start in seconds, latest end in seconds, text). Brand names are spelt the way
# they should sound: "Brain Ads Live", "brain ads live dot com".
LINES = [
    (1.55, 5.25, "Introducing the Brain Ads Live interactive digital board."),
    (6.35, 11.8, "Crystal-clear four K, behind tough, anti-glare glass. Big and bright enough for the whole room."),
    (12.5, 21.2, "Write naturally, with a pen or your finger. Switch colours in a tap, and rough shapes snap neatly into place."),
    (22.0, 28.1, "Multi-touch lets everyone join in. Even two people, writing side by side."),
    (28.9, 35.3, "Pause any video, slide or website, draw right over it, and save the moment."),
    (36.1, 42.9, "Cast wirelessly from phones, tablets and laptops, and show several screens at once."),
    (43.6, 49.5, "There's built-in Android, with an optional Windows P.C. Switch over in a single tap."),
    (50.3, 56.7, "Smart tools, like spotlight, timer and screen recording, keep every audience focused."),
    (57.4, 63.1, "Then save your notes as a P.D.F., and share them with a quick scan."),
    (63.9, 72.7, "And with the Brain Ads Live C.M.S., upload once, then schedule and publish to every screen, from anywhere."),
    (73.6, 78.9, "Interactive boards, wall displays, menu boards and floor standees. Displays for every space."),
    (80.1, 86.0, "Brain Ads Live. From vision to visibility. Book your demo today, at brain ads live dot com."),
]

# Southern British (RP) vowels for words espeak gives a northern short "a".
RP_FIXES = {"ɡlˈas": "ɡlˈɑːs", "klˈas": "klˈɑːs", "kˈast": "kˈɑːst", "ˈaftə": "ˈɑːftə",
            # say letter names as one word instead of with full stops between them
            "pˈiː.sˈiː.": "pˌiːsˈiː.", "pˈiː.dˈiː.ˈɛf.": "pˌiːdˌiːˈɛf", "sˈiː.ˈɛm.ˈɛs.": "sˌiːˌɛmˈɛs"}


def main(model, voices, voice, out_dir):
    k = Kokoro(model, voices)
    track = np.zeros(int(TOTAL * SR), dtype=np.float32)
    segs = []
    for start, end, text in LINES:
        ph = k.tokenizer.phonemize(text, "en-gb")
        for a, b in RP_FIXES.items():
            ph = ph.replace(a, b)
        slot = end - start
        speed = 1.0
        for _ in range(4):
            audio, sr = k.create(ph, voice=voice, speed=speed, lang="en-gb", is_phonemes=True)
            dur = len(audio) / sr
            if dur <= slot or speed >= 1.18:
                break
            speed = min(1.18, speed * dur / slot + 0.01)
        a = resample_poly(audio.astype(np.float64), SR, sr).astype(np.float32)
        a /= max(1e-6, float(np.abs(a).max()))
        a *= 0.89
        i = int(start * SR)
        a = a[: len(track) - i]
        track[i : i + len(a)] += a
        segs.append({"start": start, "end": round(start + len(a) / SR, 3), "speed": round(speed, 3), "text": text})
        print(f"{start:6.2f}s  {len(a) / SR:4.1f}s of {slot:4.1f}s  speed {speed:.2f}  {ph}")
    with wave.open(f"{out_dir}/vo_{voice}.wav", "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(track, -1, 1) * 32767).astype("<i2").tobytes())
    with open(f"{out_dir}/vo_{voice}.json", "w") as f:
        json.dump(segs, f, indent=1)


if __name__ == "__main__":
    main(*sys.argv[1:5])
