"""Voiceover for the demo video, recorded line by line with the Chatterbox speech model
(Resemble AI, MIT licence) and placed so that every line starts on its slide beat.

    python3 make_voice.py <cues.json> <accent> <out_dir> [takes=4]

cues.json comes from `node render.cjs cues cues.json`. Its "vo" list is the VO table in
index.html: when each line starts and what is said. accent is british or indian; the voice is
cloned from voices/<accent>.wav, a short synthetic reference clip (see README).

Like a real voice session, every line is recorded several times and the best take is kept:
  1. Whisper must hear exactly the scripted words,
  2. the take must finish before the next line starts,
  3. of the takes left, the one with the highest UTMOS naturalness score wins.
Every take is kept in <out_dir>/takes/<accent>/, so after a change to the script or its timing only
new or changed lines are recorded again.
Writes <out_dir>/vo_<accent>.wav (48 kHz mono, processed like a broadcast voiceover) and
<out_dir>/vo_<accent>.json (where each line starts and ends; make_audio.py ducks the music
under it, and the report of the chosen takes).

Needs: torch, chatterbox-tts, faster-whisper, transformers, scipy, soundfile, and ffmpeg.
Model weights (Chatterbox, UTMOS22, Whisper small) download from Hugging Face on first run;
WHISPER_MODEL can point at a local faster-whisper model folder instead.
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import warnings
import zlib

import numpy as np
import soundfile as sf
import torch
from scipy.ndimage import maximum_filter1d
from scipy.signal import butter, lfilter, resample_poly, sosfilt

warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.abspath(__file__))
SR = 48000

# exaggeration: how animated the read is (0.5 neutral, higher is punchier).
# cfg: lower is slower and more deliberate.
ACCENTS = {
    "british": {"lang": "en", "ref": "voices/british.wav", "exaggeration": 0.7, "cfg": 0.35},
    "indian": {"lang": "en", "ref": "voices/indian.wav", "exaggeration": 0.7, "cfg": 0.35},
}
GAP = 0.08          # a line must end this long before the next one starts
TAIL = 1.3          # the last line ends this long before the video does


# ---------------------------------------------------------------- what Whisper should hear
SAY = [(r"\b4\s?k\b", "four k"), (r"\b16\b", "sixteen"), (r"\b8\b", "eight"), (r"\b256\b", "two fifty six"),
       (r"\b48\b", "forty eight"), (r"\bmega ?pixels?\b", "megapixel"), (r"\bautofocus\b", "auto focus"),
       (r"\bbuiltin\b", "built in"), (r"\bboard room\b", "boardroom"),
       (r"\bgb\b", "g b"), (r"\bpdf\b", "p d f"), (r"\bwww\b", ""), (r"\bbrain ?ad[sz] ?live\b", "brain ads live"),
       (r"\bbrain ?ad[sz]\b", "brain ads"), (r"\bcolors\b", "colours"), (r"\bright\b", "write")]


def words(s):
    s = s.lower().replace("-", " ").replace(".com", " dot com")
    s = re.sub(r"(\d)(gb|k)\b", r"\1 \2", s)
    s = re.sub(r"[^a-z0-9' ]", " ", s)
    s = " ".join(s.split())
    for a, b in SAY:
        s = re.sub(a, b, s)
    return s.split()


def wer(ref, hyp):
    d = np.arange(len(hyp) + 1)
    for i, r in enumerate(ref, 1):
        prev, d[0] = d.copy(), i
        for j, h in enumerate(hyp, 1):
            d[j] = min(prev[j] + 1, d[j - 1] + 1, prev[j - 1] + (r != h))
    return d[-1] / max(1, len(ref))


# ---------------------------------------------------------------- audio helpers
def trim(a, sr, lead=.025, tail=.06):
    """Cut leading and trailing silence, so a line's first word lands exactly on its beat."""
    win = int(.01 * sr)
    env = np.convolve(np.abs(a), np.ones(win) / win, mode="same")
    on = np.where(env > env.max() * 10 ** (-40 / 20))[0]
    if not len(on):
        return a
    return a[max(0, on[0] - int(lead * sr)): on[-1] + int(tail * sr)]


def tighten(a, sr, keep=.2):
    """Shorten pauses inside a take to `keep` seconds."""
    win = int(.02 * sr)
    env = np.convolve(np.abs(a), np.ones(win) / win, mode="same")
    quiet = env < env.max() * 10 ** (-38 / 20)
    out, i = [], 0
    while i < len(a):
        j = i
        while j < len(a) and quiet[j] == quiet[i]:
            j += 1
        seg = a[i:j]
        if quiet[i] and (j - i) > keep * sr:
            h = int(keep * sr / 2)
            seg = np.concatenate([seg[:h], seg[-h:]])
        out.append(seg)
        i = j
    return np.concatenate(out)


def tempo(a, sr, factor):
    """Speed up by `factor` without changing pitch (ffmpeg atempo)."""
    with tempfile.TemporaryDirectory() as d:
        sf.write(f"{d}/i.wav", a, sr)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"{d}/i.wav", "-af", f"atempo={factor:.4f}", f"{d}/o.wav"], check=True)
        return sf.read(f"{d}/o.wav", dtype="float32")[0]


def active_rms(a, sr):
    win = int(.03 * sr)
    env = np.sqrt(np.convolve(a ** 2, np.ones(win) / win, mode="same"))
    act = env > env.max() * 0.1
    return float(np.sqrt(np.mean(a[act] ** 2))) if act.any() else 1e-6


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
    held = maximum_filter1d(x, max(1, int(attack * SR)), origin=0)
    r = np.exp(-1 / (release * SR))
    return np.maximum(held, lfilter([1 - r], [1, -r], held))


def broadcast(x):
    """EQ, de-esser and a gentle compressor: clear and forward over music, still natural."""
    x = sosfilt(butter(2, 80, "high", fs=SR, output="sos"), x)
    x = sosfilt(biquad("peak", 300, -2.0, 1.0), x)      # less boxiness
    x = sosfilt(biquad("peak", 3200, 2.5, 0.9), x)      # presence
    x = sosfilt(biquad("shelf", 9000, 1.5), x)          # air
    ess = sosfilt(butter(2, [5000, 9000], "band", fs=SR, output="sos"), x)
    ee = envelope(np.abs(ess), .001, .04)
    ev = envelope(np.abs(x), .001, .04) + 1e-6
    red = np.clip(1.6 * ev / (ee + 1e-6) * .35, .35, 1.0)
    x = x - ess * (1 - red)
    lev = 20 * np.log10(envelope(np.abs(x), .005, .12) + 1e-7)
    gain = np.where(lev > -22, (-22 + (lev + 22) / 2.5) - lev, 0.0)   # 2.5:1 above -22 dBFS
    x = x * 10 ** (gain / 20)
    return x / (np.abs(x).max() + 1e-9) * .89


# ---------------------------------------------------------------- judges
class Judge:
    def __init__(self):
        from faster_whisper import WhisperModel
        from transformers import AutoModel
        self.asr = WhisperModel(os.environ.get("WHISPER_MODEL", "small"), device="cpu", compute_type="int8",
                                  cpu_threads=torch.get_num_threads())
        self.mos = AutoModel.from_pretrained("prj-beatrice/utmos22-torch-native", trust_remote_code=True).eval()

    def __call__(self, a, sr, text):
        x = resample_poly(a, 16000, sr).astype(np.float32)
        segs, _ = self.asr.transcribe(np.pad(x, 1600), language="en", beam_size=5, vad_filter=False)
        heard = " ".join(s.text.strip() for s in segs)
        with torch.inference_mode():
            mos = float(self.mos(torch.from_numpy(x), sampling_rate=16000).scores[0])
        return wer(words(text), words(heard)), mos, heard


def load_voice(cfg):
    if cfg["lang"] == "en":
        from chatterbox.tts import ChatterboxTTS
        m = ChatterboxTTS.from_pretrained(device="cpu")
        say = lambda t: m.generate(t, exaggeration=cfg["exaggeration"], cfg_weight=cfg["cfg"])  # noqa: E731
    else:  # the multilingual model, told the speaker's language (an Indian English accent for "hi")
        from chatterbox.mtl_tts import ChatterboxMultilingualTTS
        m = ChatterboxMultilingualTTS.from_pretrained(device="cpu")
        say = lambda t: m.generate(t, language_id=cfg["lang"], exaggeration=cfg["exaggeration"], cfg_weight=cfg["cfg"])  # noqa: E731
    m.prepare_conditionals(os.path.join(HERE, cfg["ref"]), exaggeration=cfg["exaggeration"])
    return say, m.sr


class Takes:
    """Recorded and judged takes, kept on disk. A take is named by the voice settings, the reference
    clip, the words and the take number, and the seed comes from the words, so a take recorded for
    a line is found again however the script around it is re-timed."""

    def __init__(self, cfg, folder):
        self.cfg, self.folder = cfg, folder
        self.ref = hashlib.sha1(open(os.path.join(HERE, cfg["ref"]), "rb").read()).hexdigest()
        os.makedirs(folder, exist_ok=True)
        self.say = self.judge = None

    def get(self, text, k):
        key = hashlib.sha1(json.dumps([self.cfg, self.ref, text, k]).encode()).hexdigest()[:20]
        path = os.path.join(self.folder, key + ".npz")
        if os.path.exists(path):
            z = np.load(path)
            return {"a": z["a"].astype(np.float64), "sr": int(z["sr"]), "wer": float(z["wer"]), "mos": float(z["mos"]),
                    "heard": str(z["heard"]), "take": k}
        if self.say is None:        # load the models only when something has to be recorded
            self.say, self.sr = load_voice(self.cfg)
            self.judge = Judge()
        torch.manual_seed(zlib.crc32(text.encode()) % 100000 * 100 + k)
        a = trim(self.say(text).squeeze(0).numpy().astype(np.float64), self.sr)
        e, mos, heard = self.judge(a, self.sr, text)
        np.savez(path, a=a.astype(np.float32), sr=self.sr, wer=e, mos=mos, heard=heard)
        return {"a": a, "sr": self.sr, "wer": e, "mos": mos, "heard": heard, "take": k}


def main(cues_path, accent, out_dir, takes=4):
    torch.set_num_threads(len(os.sched_getaffinity(0)))   # all the CPUs this process may use
    cfg = ACCENTS[accent]
    cues = json.load(open(cues_path))
    plan, total = cues["vo"], cues["total"]
    store = Takes(cfg, os.path.join(out_dir, "takes", accent))
    track = np.zeros(int(total * SR), dtype=np.float64)
    segs = []
    for n, line in enumerate(plan):
        start, text = line["t"], line["say"]
        end = plan[n + 1]["t"] - GAP if n + 1 < len(plan) else total - TAIL
        room = end - start
        cands = []
        for k in range(int(takes) * 2):     # extra takes only if none is right yet
            c = store.get(text, k)
            c["dur"] = len(c["a"]) / c["sr"]
            cands.append(c)
            good = [c for c in cands if c["wer"] == 0 and c["dur"] <= room]
            if k + 1 >= int(takes) and good:
                break
        good = [c for c in cands if c["wer"] == 0 and c["dur"] <= room]
        fix = ""
        if good:
            best = max(good, key=lambda c: c["mos"])
        else:   # nothing fits as recorded: take the clearest take and tighten it
            best = min(cands, key=lambda c: (c["wer"], -c["mos"]))
        a, sr = best["a"], best["sr"]
        if not good:
            if len(a) / sr > room:
                a, fix = tighten(a, sr), "pauses tightened"
            if len(a) / sr > room:
                f = min(1.12, len(a) / sr / room)
                a, fix = tempo(a.astype(np.float32), sr, f).astype(np.float64), f"pauses tightened, {f:.2f}x speed"
        a = resample_poly(a, SR, sr)
        a *= 10 ** (-20 / 20) / active_rms(a, SR)
        i = int(start * SR)
        a = a[: len(track) - i]
        track[i: i + len(a)] += a
        segs.append({"start": start, "end": round(start + len(a) / SR, 3), "text": text, "take": best["take"],
                     "of": len(cands), "mos": round(best["mos"], 2), "heard": best["heard"], "fix": fix})
        flag = "" if best["wer"] == 0 else f"  !! heard: {best['heard']}"
        print(f"{start:6.2f}s  {len(a) / SR:4.2f}s of {room:4.2f}s  take {best['take'] + 1}/{len(cands)}  "
              f"MOS {best['mos']:.2f}  {text}{'  [' + fix + ']' if fix else ''}{flag}", flush=True)
    track = broadcast(track)
    sf.write(os.path.join(out_dir, f"vo_{accent}.wav"), track.astype(np.float32), SR, subtype="PCM_16")
    with open(os.path.join(out_dir, f"vo_{accent}.json"), "w") as f:
        json.dump(segs, f, indent=1)


if __name__ == "__main__":
    main(*sys.argv[1:5])
