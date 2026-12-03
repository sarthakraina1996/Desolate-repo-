"""Soundtrack for the demo video: original music, sound effects and the voiceover.

    python3 make_audio.py <cues.json> <vo.wav> <vo.json> <out.wav>

cues.json comes from `node render.cjs cues cues.json` (every tap, pen stroke,
scene change and pop-up in the video). vo.wav / vo.json come from make_voice.py.
Everything here is synthesised from scratch, so the music is free to use.
"""
import json
import sys
import wave

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

SR = 48000
rng = np.random.default_rng(7)


# ---------------------------------------------------------------- basics
def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def lp(x, f, order=2):
    return sosfilt(butter(order, f, "low", fs=SR, output="sos"), x, axis=-1)


def hp(x, f, order=2):
    return sosfilt(butter(order, f, "high", fs=SR, output="sos"), x, axis=-1)


def bp(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], "band", fs=SR, output="sos"), x, axis=-1)


def saw(f, n, ph=0.0):
    """Band-limited (polyBLEP) sawtooth."""
    dt = f / SR
    p = (ph + dt * np.arange(n)) % 1.0
    y = 2 * p - 1
    a = p < dt
    x = p[a] / dt
    y[a] -= x + x - x * x - 1
    b = p > 1 - dt
    x = (p[b] - 1) / dt
    y[b] -= x * x + x + x + 1
    return y


def sine(f, n, ph=0.0):
    return np.sin(2 * np.pi * f * np.arange(n) / SR + ph)


def env_adsr(n, a, r, sustain=1.0):
    e = np.full(n, sustain)
    na, nr = max(1, int(a * SR)), max(1, int(r * SR))
    e[:na] = np.linspace(0, 1, na) * sustain if na < n else np.linspace(0, 1, n)[:n] * sustain
    if nr < n:
        e[-nr:] *= np.linspace(1, 0, nr)
    return e


def expdec(n, tau):
    return np.exp(-np.arange(n) / (tau * SR))


def noise(n):
    return rng.standard_normal(n)


class Bus:
    def __init__(self, total):
        self.L = np.zeros(int(total * SR) + SR)
        self.R = np.zeros_like(self.L)

    def add(self, t, sig, gain=1.0, pan=0.0):
        """pan -1 (left) .. 1 (right); sig mono or (2, n)."""
        i = int(round(t * SR))
        if i < 0:
            sig = sig[..., -i:]
            i = 0
        if sig.ndim == 1:
            gl, gr = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
            l, r = sig * gl * 1.414, sig * gr * 1.414
        else:
            l, r = sig[0], sig[1]
        n = min(len(l), len(self.L) - i)
        if n <= 0:
            return
        self.L[i : i + n] += l[:n] * gain
        self.R[i : i + n] += r[:n] * gain

    def stereo(self):
        return np.vstack([self.L, self.R])


def reverb_ir(seconds=2.4, decay=0.5, tone=6000):
    n = int(seconds * SR)
    t = np.arange(n) / SR
    ir = np.vstack([noise(n), noise(n)]) * np.exp(-t / decay)
    ir = lp(ir, tone)
    ir[:, : int(0.018 * SR)] = 0
    return ir / np.sqrt((ir ** 2).sum(axis=1, keepdims=True))


def reverb(x, ir, wet):
    out = np.vstack([fftconvolve(x[0], ir[0])[: x.shape[1]], fftconvolve(x[1], ir[1])[: x.shape[1]]])
    return x + out * wet


# ---------------------------------------------------------------- instruments
def pad_note(m, dur):
    n = int(dur * SR)
    l = np.zeros(n)
    r = np.zeros(n)
    for cents, pan in ((-9, -0.7), (0, 0.0), (9, 0.7)):
        v = saw(hz(m) * 2 ** (cents / 1200), n, rng.random())
        l += v * (1 - pan) / 2
        r += v * (1 + pan) / 2
    e = env_adsr(n, 0.35, 0.7)
    return np.vstack([l, r]) * e


def bass_note(m, dur):
    n = int(dur * SR)
    f = hz(m)
    v = sine(f, n) * 0.8 + lp(saw(f, n), 600) * 0.45
    e = env_adsr(n, 0.006, 0.04) * (0.75 + 0.25 * expdec(n, 0.08))
    return v * e


def pluck(m, dur=0.45):
    n = int(dur * SR)
    f = hz(m)
    v = saw(f, n) * 0.6 + sine(f * 2, n) * 0.25 + sine(f, n) * 0.4
    return lp(v, 4200) * expdec(n, 0.11) * env_adsr(n, 0.002, 0.05)


def bell(f, dur=1.2, decay=0.6):
    n = int(dur * SR)
    v = sine(f, n) + 0.45 * sine(f * 2.0, n) * expdec(n, decay * 0.5) + 0.22 * sine(f * 3.01, n) * expdec(n, decay * 0.3) \
        + 0.1 * sine(f * 4.2, n) * expdec(n, decay * 0.2)
    return v * expdec(n, decay) * env_adsr(n, 0.003, 0.05)


def kick(level=1.0):
    n = int(0.45 * SR)
    t = np.arange(n) / SR
    f = 48 + 115 * np.exp(-t / 0.035)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.26)
    click = hp(noise(n), 2500) * np.exp(-t / 0.003) * 0.25
    return (body + click) * level


def clap():
    n = int(0.35 * SR)
    t = np.arange(n) / SR
    e = np.exp(-t / 0.12)
    for d in (0.0, 0.011, 0.022):
        i = int(d * SR)
        e[i : i + int(0.006 * SR)] += 0.8
    return bp(noise(n), 900, 3200) * e * 0.6


def snare():
    n = int(0.3 * SR)
    t = np.arange(n) / SR
    return bp(noise(n), 1500, 6000) * np.exp(-t / 0.09) * 0.7 + np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.05) * 0.5


def hat(open_=False):
    n = int((0.35 if open_ else 0.08) * SR)
    return hp(noise(n), 7500) * expdec(n, 0.18 if open_ else 0.03) * 0.5


def shaker():
    n = int(0.09 * SR)
    t = np.arange(n) / SR
    return bp(noise(n), 4500, 9500) * np.sin(np.pi * t / t[-1]) ** 2 * 0.35


def crash():
    n = int(3.0 * SR)
    return hp(noise(n), 3800) * expdec(n, 0.9) * 0.6


def impact():
    n = int(2.2 * SR)
    t = np.arange(n) / SR
    f = 34 + 40 * np.exp(-t / 0.12)
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.7)
    thump = lp(noise(n), 300) * np.exp(-t / 0.08) * 0.6
    return boom + thump


def swell(dur, lo=600, hi=9000):
    """Reverse-cymbal / riser: noise getting brighter and louder."""
    n = int(dur * SR)
    x = noise(n)
    dark, bright = lp(x, lo), hp(x, 2000)
    u = np.linspace(0, 1, n)
    return (dark * (1 - u) + bright * u) * u ** 2.2 * 0.5


# ---------------------------------------------------------------- sound effects
def sfx_sound(kind, d=0.0):
    n = lambda s: int(s * SR)  # noqa: E731
    if kind == "tap":
        m = n(0.08)
        return (sine(2300, m) * expdec(m, 0.010) + 0.5 * sine(1150, m) * expdec(m, 0.018)
                + hp(noise(m), 3000) * expdec(m, 0.002) * 0.4) * 0.5
    if kind == "click":
        m = n(0.06)
        return (bp(noise(m), 2000, 7000) * expdec(m, 0.003) + sine(170, m) * expdec(m, 0.012) * 0.6) * 0.6
    if kind in ("pen", "swipe"):
        m = max(n(0.08), n(d))
        t = np.arange(m) / SR
        if kind == "pen":
            rate = 9 + 3 * np.sin(2 * np.pi * 0.7 * t + rng.random() * 6)
            mod = 0.45 + 0.55 * np.abs(np.sin(2 * np.pi * np.cumsum(rate) / SR))
            x = bp(noise(m), 1300, 4800) * mod
        else:
            x = bp(noise(m), 500, 2200) * (0.7 + 0.3 * np.sin(2 * np.pi * 3 * t))
        fade = n(0.03)
        e = np.ones(m)
        e[:fade] = np.linspace(0, 1, fade)
        e[-fade:] *= np.linspace(1, 0, fade)
        return x * e * (0.5 if kind == "pen" else 0.35)
    if kind in ("whoosh", "whoosh2"):
        dur = 0.6 if kind == "whoosh" else 0.38
        m = n(dur)
        t = np.arange(m) / SR / dur
        x = noise(m)
        out = np.zeros(m)
        for (lo, hi), c in (((250, 700), 0.42), ((700, 1600), 0.5), ((1600, 3800), 0.56), ((3800, 8000), 0.6)):
            out += bp(x, lo, hi) * np.exp(-((t - c) / 0.17) ** 2)
        return out * (0.9 if kind == "whoosh" else 0.6)
    if kind == "ding":
        a = bell(hz(88), 1.0, 0.5)
        b = bell(hz(95), 1.0, 0.55)
        out = np.zeros(len(a) + n(0.09))
        out[: len(a)] += a
        out[n(0.09) : n(0.09) + len(b)] += b
        return out * 0.32
    if kind == "success":
        out = np.zeros(n(1.6))
        for i, m_ in enumerate((84, 88, 91, 96)):
            b = bell(hz(m_), 1.2, 0.55)
            j = n(0.075 * i)
            out[j : j + len(b)] += b[: len(out) - j]
        return out * 0.3
    if kind == "pop":
        m = n(0.12)
        t = np.arange(m) / SR
        f = 380 + 480 * (1 - np.exp(-t / 0.025))
        return np.sin(2 * np.pi * np.cumsum(f) / SR) * expdec(m, 0.035) * 0.45
    if kind == "power":
        m = n(1.4)
        t = np.arange(m) / SR
        hum = (np.sin(2 * np.pi * (44 + 16 * t) * t) * np.minimum(1, t / 0.35) * np.exp(-np.maximum(0, t - 0.35) / 0.25)) * 0.7
        spark = np.zeros(m)
        for f in rng.uniform(2500, 7000, 9):
            j = n(0.3 + rng.random() * 0.25)
            s = sine(f, m - j) * expdec(m - j, 0.25)
            spark[j:] += s * 0.06
        return hum + spark
    if kind == "shutter":
        m = n(0.2)
        x = bp(noise(m), 1500, 8000)
        e = np.zeros(m)
        for j in (0, n(0.05)):
            e[j : j + n(0.02)] += np.exp(-np.arange(n(0.02)) / (0.004 * SR))
        return x * e * 0.8
    if kind == "cast":
        out = np.zeros(n(0.5))
        for i, f in enumerate((660, 990, 1480)):
            s = sine(f, n(0.16)) * expdec(n(0.16), 0.05)
            j = n(0.09 * i)
            out[j : j + len(s)] += s
        return out * 0.32
    if kind == "chime":
        out = np.zeros(n(1.6))
        for i, m_ in enumerate((79, 83, 86)):
            b = bell(hz(m_), 1.4, 0.8)
            j = n(0.05 * i)
            out[j : j + len(b)] += b[: len(out) - j] * 0.6
        return out * 0.3
    if kind == "spot":
        m = n(0.45)
        t = np.arange(m) / SR
        f = 140 * np.exp(-t / 0.2) + 50
        return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.15) + lp(noise(m), 900) * np.exp(-t / 0.08) * 0.4) * 0.6
    if kind == "tick":
        m = n(0.05)
        return (sine(1750, m) * expdec(m, 0.008) + 0.5 * sine(880, m) * expdec(m, 0.012)) * 0.4
    if kind == "beep":
        m = n(0.14)
        return sine(1000, m) * env_adsr(m, 0.005, 0.02) * 0.22
    if kind == "ping":
        return bell(hz(91), 1.4, 0.45) * 0.16
    if kind == "logo":
        return impact() * 0.55
    if kind == "logo2":
        out = np.zeros(n(1.6))
        for i, m_ in enumerate((84, 88, 91)):
            b = bell(hz(m_), 1.4, 0.6)
            j = n(0.05 * i)
            out[j : j + len(b)] += b[: len(out) - j]
        return out * 0.18
    return np.zeros(1)


SFX_GAIN = {"tap": 0.55, "click": 0.6, "pen": 0.42, "swipe": 0.3, "whoosh": 0.55, "whoosh2": 0.45, "ding": 0.6,
            "success": 0.7, "pop": 0.5, "power": 0.75, "shutter": 0.7, "cast": 0.55, "chime": 0.6, "spot": 0.6,
            "tick": 0.5, "beep": 0.5, "ping": 0.6, "logo": 1.0, "logo2": 0.6}


# ---------------------------------------------------------------- music
def music(total, st):
    """Original track timed to the video: groove from the first scene change, a build over the
    last three bars before the closing screen, and a big hit when it appears."""
    G0, CTA = st[1], st[-1]
    B = max(12, round((CTA - G0) / 2.0))  # bars of about 2 s (120 bpm)
    bar = (CTA - G0) / B
    beat = bar / 4
    pad, bass, arp, drums, fx = (Bus(total) for _ in range(5))
    PADS = {"C": [60, 64, 67, 74], "G": [59, 62, 67, 69], "Am": [57, 60, 64, 67], "F": [53, 57, 60, 64]}
    ROOT = {"C": 36, "G": 43, "Am": 45, "F": 41}
    ARP = {"C": [72, 76, 79, 84], "G": [71, 74, 79, 83], "Am": [69, 72, 76, 81], "F": [69, 72, 77, 81]}
    prog = ["C", "G", "Am", "F"]
    kicks = []

    # intro: swell into the logo, then a soft pad and a few plucks
    fx.add(0.2, swell(0.85), 0.5)
    for c, t0, t1 in (("F", 1.05, G0 - bar), ("G", G0 - bar, G0)):
        for m in PADS[c]:
            pad.add(t0, pad_note(m, t1 - t0 + 0.7), 0.05)
    for i in range(10):
        t = G0 - 2 * bar + i * beat * 0.5 + bar * 0.5
        c = "F" if t < G0 - bar else "G"
        arp.add(t, pluck(ARP[c][[0, 2, 1, 3][i % 4]]), 0.16 * min(1, (i + 2) / 6), pan=0.3 * np.sin(i))
    fx.add(G0 - 1.1, swell(1.1, 400, 7000), 0.35)

    build0 = B - 3
    pattern = [0, 1, 2, 3, 2, 1, 2, 3]
    for b in range(B):
        t0 = G0 + b * bar
        c = prog[b % 4]
        build = b >= build0
        for m in PADS[c]:
            pad.add(t0, pad_note(m, bar + 0.7), 0.045 if build else 0.05)
        # bass: 8ths (stops in the last bar of the build)
        if b < B - 1:
            for k in range(8):
                bass.add(t0 + k * beat / 2, bass_note(ROOT[c], beat / 2 * 0.9), 0.32 if k % 2 == 0 else 0.24)
        # arpeggio: 8ths from bar 2, 16ths through the middle of the video
        if b >= 2:
            n16 = 12 <= b < build0
            steps = 16 if n16 else 8
            for k in range(steps):
                arp.add(t0 + k * bar / steps, pluck(ARP[c][pattern[k % 8]]), 0.1 if n16 else 0.13, pan=0.35 * np.sin(k * 1.3))
        # bell melody lifting into the build
        if build0 - 4 <= b < build0:
            for k, m in enumerate(([84, 83], [83, 81], [81, 79], [77, 79])[b % 4]):
                arp.add(t0 + k * 2 * beat, bell(hz(m), 1.4, 0.55), 0.07, pan=-0.2 + 0.4 * k)
        # drums
        for k in range(4):
            tk = t0 + k * beat
            if not build or (b < B - 1 and k % 2 == 0):
                drums.add(tk, kick(0.85 if b >= 4 else 0.6))
                kicks.append(tk)
            if 4 <= b < build0 and k in (1, 3):
                drums.add(tk, clap(), 0.5)
            if not build:
                drums.add(tk + beat / 2, hat(open_=(k == 3 and b % 2 == 1)), 0.35, pan=0.25)
            if 12 <= b < build0:
                for s_ in (0.25, 0.75):
                    drums.add(tk + beat * s_, shaker(), 0.3, pan=-0.3)
        if b % 8 == 7 and b < build0:  # fill every 8 bars
            for s_ in range(4):
                drums.add(t0 + 3 * beat + s_ * beat / 4, snare(), 0.18 + s_ * 0.05)
        if b == B - 1:  # snare roll into the closing screen
            for s_ in range(16):
                drums.add(t0 + s_ * beat / 4, snare(), 0.08 + 0.3 * s_ / 15)
    fx.add(G0 + build0 * bar, swell(3 * bar, 300, 9000), 0.55)

    # closing hit
    drums.add(CTA, crash(), 0.6)
    drums.add(CTA, impact(), 0.55)
    drums.add(CTA, kick(1.0))
    end = total - CTA
    for m in [48] + PADS["C"] + [79]:
        pad.add(CTA, pad_note(m, end), 0.055)
    bass.add(CTA, sine(hz(36), int(end * SR)) * expdec(int(end * SR), 2.2), 0.45)
    for i, m in enumerate([72, 76, 79, 84, 79, 76, 72, 76, 79, 84]):
        arp.add(CTA + 0.9 + i * beat, pluck(m), 0.1 * (1 - i / 12), pan=0.4 * np.sin(i))

    # sidechain pumping from the kicks
    n = len(pad.L)
    sc = np.ones(n)
    t = np.arange(int(0.5 * SR)) / SR
    shape = 1 - 0.5 * np.exp(-t / 0.13)
    for tk in kicks:
        i = int(tk * SR)
        j = min(n, i + len(shape))
        sc[i:j] = np.minimum(sc[i:j], shape[: j - i])
    pad_s = lp(pad.stereo(), 2600) * sc
    bass_s = lp(bass.stereo(), 900) * (0.4 + 0.6 * sc)
    arp_s = arp.stereo() * (0.7 + 0.3 * sc)
    # dotted-8th ping-pong echo on the arp
    d = int(beat * 0.75 * SR)
    echo = np.zeros_like(arp_s)
    for k, g in enumerate((0.32, 0.18, 0.1), start=1):
        src = arp_s[(k + 1) % 2]
        echo[k % 2, k * d :] += src[: -k * d] * g
    arp_s = arp_s + lp(echo, 3500)
    # brighten the pad over the build
    u = np.clip((np.arange(n) / SR - (G0 + build0 * bar)) / (3 * bar), 0, 1) * (np.arange(n) / SR < CTA)
    pad_s = pad_s * (1 - u) + lp(pad.stereo(), 6000) * sc * u
    mix = pad_s + bass_s + arp_s * 0.9 + drums.stereo() * 0.8 + fx.stereo()
    ir = reverb_ir(2.6, 0.6)
    wet = np.vstack([fftconvolve(x, h)[:n] for x, h in zip(pad_s + arp_s + fx.stereo() + drums.stereo() * 0.15, ir)])
    return hp(mix + wet * 0.28, 30)


# ---------------------------------------------------------------- main
def read_wav(path):
    with wave.open(path) as w:
        assert w.getframerate() == SR
        return np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float64) / 32768


def main(cues_path, vo_path, vo_json, out):
    cues = json.load(open(cues_path))
    total = cues["total"]
    n = int(total * SR)
    mus = music(total, cues["st"])[:, :n]

    sfx = Bus(total)
    for c in cues["sfx"]:
        s = sfx_sound(c["type"], c.get("d", 0))
        pan = {"whoosh": -0.2, "whoosh2": 0.2}.get(c["type"], rng.uniform(-0.15, 0.15))
        sfx.add(c["t"], s, SFX_GAIN.get(c["type"], 0.5) * c.get("v", 1), pan)
    sfx_s = sfx.stereo()[:, :n]
    sfx_s = reverb(sfx_s, reverb_ir(1.4, 0.3), 0.12)

    vo = read_wav(vo_path)[:n]
    vo = hp(vo, 75)
    vo = np.pad(vo, (0, n - len(vo)))
    segs = json.load(open(vo_json))
    # even out the lines (same loudness each), then duck music and soften effects under the voice
    duck = np.zeros(n)
    for s in segs:
        a, b = int(s["start"] * SR), int(s["end"] * SR)
        level = 20 * np.log10(np.sqrt((vo[a:b] ** 2).mean()) + 1e-9)
        vo[a:b] *= 10 ** (np.clip(-18.0 - level, -6, 6) / 20)
        duck[max(0, a - int(0.15 * SR)) : b + int(0.1 * SR)] = 1
    k = int(0.25 * SR)
    duck = np.convolve(duck, np.hanning(2 * k) / np.hanning(2 * k).sum(), mode="same")
    mus_g = 1 - 0.74 * duck
    sfx_g = 1 - 0.4 * duck

    mix = mus * 0.5 * mus_g + sfx_s * 0.8 * sfx_g + np.vstack([vo, vo]) * 0.95
    fade = int(1.4 * SR)
    mix[:, -fade:] *= np.linspace(1, 0, fade) ** 1.5
    mix /= np.abs(mix).max() / 0.89
    pcm = (np.clip(mix.T, -1, 1) * 32767).astype("<i2")
    with wave.open(out, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    print(f"wrote {out}: {total:.1f}s, {len(cues['sfx'])} effects, {len(segs)} voice lines")


if __name__ == "__main__":
    main(*sys.argv[1:5])
