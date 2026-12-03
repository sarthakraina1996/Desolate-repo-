# BrainADZ Live – Interactive Digital Board demo video

An 87-second, 1920×1080 product demo for the landing page and ads, branded with the BrainADZ Live logo,
with a British female voiceover, original music and sound effects on every tap and pen stroke.

| File | What it is |
|---|---|
| `brainadz-digital-board-demo.mp4` | The finished video (H.264, 30 fps, AAC stereo, British female voice) |
| `brainadz-digital-board-demo-720p.mp4` | Smaller copy for faster page loads |
| `poster.jpg` | Still frame to show before the video starts |
| `index.html` | The video's source: every scene, caption and animation, plus the sound cue for each tap, stroke and pop-up |
| `render.cjs` | Turns `index.html` into the silent MP4 and exports the sound cues |
| `make_voice.py` | Makes the voiceover (script and timings are the `LINES` list) |
| `make_audio.py` | Makes the music and sound effects, and mixes them with the voiceover |
| `mux.sh` | Sets loudness to -14 LUFS and puts the soundtrack on the video |
| `assets/` | Logo (taken from the quotation PDF), fonts, and `hand-font.js` (handwriting strokes) |

## What the video shows

1. **Intro** – logo reveal with the "live" signal pulse, "Interactive Digital Board".
2. **4K display** – the board powers on; 4K Ultra HD, toughened anti-glare glass.
3. **Smart whiteboard** – pen writes notes, switches colour, and a rough circle snaps to a perfect shape.
4. **Multi-touch** – five fingers draw at once, then split screen with two writers.
5. **Annotate anything** – a video lesson is paused and marked up, then saved as a screenshot.
6. **Wireless screen share** – a phone and a laptop cast; four screens side by side.
7. **Android + Windows** – the input menu switches from Android to the Windows PC module.
8. **Smart tools** – spotlight, countdown timer and screen recording.
9. **Save & share** – notes saved as a PDF and downloaded to a phone by QR code.
10. **BrainADZ Live CMS** – a promo is dragged into a playlist, scheduled and published to 3 menu boards, a wall display, a floor standee and the board.
11. **Product line-up** – interactive board, 43" wall display, 43" menu boards, 55" floor standee.
12. **Call to action** – "See it live. Book a demo." with www.brainADZlive.com and corpsales@brainADZlive.com.

### Handwriting

Writing on the board looks the way it does on a real interactive board: the ink appears under the pen tip,
stroke by stroke in writing order, and the pen lifts between strokes. The letters are real pen strokes from a
single-line handwriting font (EMS Tech, SIL Open Font License, based on Architects Daughter), stored in
`assets/hand-font.js`. Any `<div class="hw">` in `index.html` is turned into strokes, and `write()` animates them.

## Sound

- **Voiceover** – a natural British (Received Pronunciation) voice, one line per scene, spoken by the
  Kokoro-82M speech model (Apache-2.0, free for commercial use), female voice "Emma".
  Other British female voices: `bf_isabella`, `bf_alice`, `bf_lily`. The brand is pronounced "Brain Ads Live".
- **Music** – an original, upbeat corporate track made in code (`make_audio.py`), so there is nothing to license.
  It drops under the voice and builds into a hit on the closing screen.
- **Sound effects** – taps, clicks, pen-on-glass, whooshes, notification chimes and so on, placed exactly
  on the on-screen action.
- **Loudness** – -14 LUFS integrated, -1.5 dB true peak: the usual level for YouTube, Meta and web ads.

To use a licensed music track instead, mix it under the voice in any editor, or ask for `make_audio.py` to load a file.

## Use it on the landing page

```html
<video src="brainadz-digital-board-demo-720p.mp4" poster="poster.jpg"
       autoplay muted loop playsinline controls style="width:100%;height:auto"></video>
```

Browsers only autoplay video that starts muted. `controls` lets visitors turn the sound on.
Captions are part of the picture, so the video still makes sense with the sound off.

## Change text or timing

All on-screen text is plain HTML in `index.html`: the captions are the `<div class="cap">` blocks near the top, and the closing screen is `#s12`.
Scene lengths are the `DUR` list (seconds, one number per scene above).
The spoken script is the `LINES` list in `make_voice.py`: start time, latest end time and text for each line.

Preview in Chrome by opening `index.html?play`, or jump to a moment with `index.html?t=42`.

## Re-render

Needs Node.js, Playwright with Chromium, ffmpeg, and Python 3 with `numpy scipy kokoro-onnx`.

The voice model files are not in the repo (they are about 90 MB):
`kokoro-q8.onnx` is the q8 export of Kokoro-82M (for example the npm package `kokoro-q8-shards`; join its six parts in order),
and `voices-gb.npz` packs the `voices/bf_*.bin` and `voices/bm_*.bin` files from the npm package `kokoro-js` (float32 arrays, 510×1×256).

```bash
node render.cjs video silent.mp4 30
```

```bash
node render.cjs cues cues.json
```

```bash
python3 make_voice.py kokoro-q8.onnx voices-gb.npz bf_emma .
```

```bash
python3 make_audio.py cues.json vo_bf_emma.wav vo_bf_emma.json mix.wav
```

```bash
./mux.sh silent.mp4 mix.wav brainadz-digital-board-demo.mp4
```

```bash
./mux.sh silent.mp4 mix.wav brainadz-digital-board-demo-720p.mp4 1280
```

To try another voice, use its name in place of `bf_emma`. To check frames: `node render.cjs stills ./stills 9.5,66.6,83`.
