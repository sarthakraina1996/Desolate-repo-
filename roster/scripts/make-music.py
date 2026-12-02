"""Composes the demo video's background music: an original, upbeat, bright launch-style track.

Everything is synthesised here (no samples, no third-party music), so there is nothing to license.
112 BPM in D major over a I-V-vi-IV progression: warm pad, plucky arpeggio with ping-pong echo,
sub bass, soft four-on-the-floor kick, claps on 2 and 4, light hats, and a hall-style reverb.
A quiet intro builds in, there is a short breakdown in the middle, and the end stays open
so the video can fade it out.

Usage:
  pip install numpy scipy soundfile
  python scripts/make-music.py <out.wav> [seconds]
"""

import sys

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, sosfilt

SR = 44100
BPM = 112
BEAT = 60 / BPM
BAR = 4 * BEAT
out_path = sys.argv[1]
seconds = float(sys.argv[2]) if len(sys.argv) > 2 else 200.0
n = int(seconds * SR)
rng = np.random.default_rng(11)

# D major, I-V-vi-IV: D, A, Bm, G (pad voicings, bass roots)
CHORDS = [([62, 66, 69], 38), ([61, 64, 69], 45), ([59, 62, 66], 47), ([59, 62, 67], 43)]


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def lp(x, cutoff, order=2):
    return sosfilt(butter(order, cutoff, "low", fs=SR, output="sos"), x)


def hp(x, cutoff, order=2):
    return sosfilt(butter(order, cutoff, "high", fs=SR, output="sos"), x)


def bp(x, low, high, order=2):
    return sosfilt(butter(order, [low, high], "band", fs=SR, output="sos"), x)


def add(buf, start, sig):
    i = int(start * SR)
    if i >= len(buf):
        return
    j = min(len(buf), i + len(sig))
    buf[i:j] += sig[: j - i]


def tone(freq, length, harmonics):
    t = np.arange(int(length * SR)) / SR
    return sum(a * np.sin(2 * np.pi * freq * k * t + k) for k, a in harmonics)


bars = int(seconds / BAR) + 1
pad, pluck_l, pluck_r, bass, kick, clap, hat, sparkle = (np.zeros(n) for _ in range(8))

for b in range(bars):
    t0 = b * BAR
    notes, root = CHORDS[b % 4]
    intro = b < 4
    breakdown = 36 <= b < 40
    outro = b >= bars - 4

    # Pad: soft saw-like tone, two voices detuned for width, swelling in and overlapping the next bar.
    length = BAR + 0.6
    t = np.arange(int(length * SR)) / SR
    env = np.minimum(1, t / 0.35) * np.where(t > BAR, np.exp(-(t - BAR) / 0.25), 1)
    chord = np.zeros(len(t))
    for m in notes:
        for cents in (-7, 7):
            f = hz(m) * 2 ** (cents / 1200)
            chord += tone(f, length, [(k, 0.5 / k**1.3) for k in range(1, 8)])[: len(t)]
    add(pad, t0, chord * env * (0.06 if intro else 0.075))

    # Pluck arpeggio in eighths, alternating left and right.
    if b >= 2:
        pattern = [0, 1, 2, 12, 2, 1, 12, 1]
        for step, offset in enumerate(pattern):
            m = notes[offset] if offset < 12 else notes[0] + 12
            p = tone(hz(m), 0.6, [(1, 1.0), (2, 0.35), (3, 0.12), (4, 0.05)])
            tt = np.arange(len(p)) / SR
            p *= np.minimum(1, tt / 0.004) * np.exp(-tt / 0.16)
            gain = 0.14 if not intro else 0.08
            add(pluck_l if step % 2 == 0 else pluck_r, t0 + step * BEAT / 2, p * gain)
            add(pluck_r if step % 2 == 0 else pluck_l, t0 + step * BEAT / 2, p * gain * 0.35)
            if b >= 40 and not outro and step % 2 == 1:
                s = tone(hz(m + 12), 0.4, [(1, 1.0), (2, 0.2)])
                ts = np.arange(len(s)) / SR
                add(sparkle, t0 + step * BEAT / 2, s * np.exp(-ts / 0.09) * 0.06)

    if intro or breakdown:
        continue

    # Bass: eighth-note pulses on the root, with a little second harmonic for small speakers.
    for step in range(8):
        bl = tone(hz(root), BEAT / 2, [(1, 1.0), (2, 0.25)])
        tb = np.arange(len(bl)) / SR
        bl *= np.minimum(1, tb / 0.006) * np.exp(-tb / 0.18)
        add(bass, t0 + step * BEAT / 2, bl * 0.10)

    for beat in range(4):
        bt = t0 + beat * BEAT
        if not outro:
            # Kick: pitch sweep from 120 Hz down to 45 Hz.
            tk = np.arange(int(0.35 * SR)) / SR
            f = 45 + 75 * np.exp(-tk / 0.035)
            k = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tk / 0.13)
            add(kick, bt, k * 0.26)
        if b >= 8 and beat in (1, 3):
            # Clap: three quick noise bursts, band-passed.
            tc = np.arange(int(0.3 * SR)) / SR
            noise = rng.standard_normal(len(tc))
            envc = sum(np.where(tc >= d, np.exp(-(tc - d) / (0.012 if d < 0.02 else 0.09)), 0) for d in (0, 0.009, 0.018))
            add(clap, bt, bp(noise, 1200, 6500) * envc * 0.16)
        if b >= 8:
            th = np.arange(int(0.08 * SR)) / SR
            h = hp(rng.standard_normal(len(th)), 7000) * np.exp(-th / 0.022)
            add(hat, bt + BEAT / 2, h * 0.09)

# Sidechain-style pump: the pad and bass dip on every kick, the modern "breathing" feel.
tt = np.arange(n) / SR
since_beat = np.mod(tt, BEAT)
drums_on = (tt >= 4 * BAR) & ~((tt >= 36 * BAR) & (tt < 40 * BAR))
pump = np.where(drums_on, 1 - 0.38 * np.exp(-since_beat / 0.11), 1)
pad = lp(pad, 5000) * pump
bass = lp(bass, 900) * pump

# Ping-pong echo on the plucks (dotted eighth).
delay = int(0.75 * BEAT * SR)
echo_l, echo_r = pluck_l.copy(), pluck_r.copy()
for tap in range(1, 4):
    g = 0.32**tap
    src_l, src_r = (pluck_r, pluck_l) if tap % 2 else (pluck_l, pluck_r)
    echo_l[delay * tap :] += src_l[: n - delay * tap] * g
    echo_r[delay * tap :] += src_r[: n - delay * tap] * g

# Hall-style reverb: decaying stereo noise impulse response.
ir_t = np.arange(int(1.6 * SR)) / SR
ir_l = lp(rng.standard_normal(len(ir_t)), 6000) * np.exp(-ir_t / 0.42)
ir_r = lp(rng.standard_normal(len(ir_t)), 6000) * np.exp(-ir_t / 0.42)
ir_l, ir_r = ir_l / np.abs(ir_l).sum() * 18, ir_r / np.abs(ir_r).sum() * 18
send = pad * 0.6 + (echo_l + echo_r) * 0.5 + clap * 0.8 + sparkle
rev_l = fftconvolve(send, ir_l)[:n]
rev_r = fftconvolve(send, ir_r)[:n]

left = pad * 0.95 + echo_l + bass + kick + clap + hat * 0.8 + sparkle + rev_l * 0.35
right = pad * 1.05 + echo_r + bass + kick + clap + hat * 1.1 + sparkle + rev_r * 0.35
mix = np.stack([left, right], axis=1)
mix = hp(mix.T, 30).T
air = hp(mix.T, 3500).T
mix = mix + air * 0.6
mix = np.tanh(mix * 1.4) / np.tanh(1.4)
mix *= 0.89 / np.max(np.abs(mix))
sf.write(out_path, mix.astype(np.float32), SR, subtype="PCM_16")
print(f"Wrote {out_path}: {seconds:.0f}s, {bars} bars at {BPM} BPM")
