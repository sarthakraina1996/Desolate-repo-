# BrainADZ Live – Interactive Digital Board demo video

An 88-second, 1920×1080 product demo of the Interactive Digital Board for the landing page and ads, branded with
the BrainADZ Live logo. It has a British English female voiceover, original music, and sound effects on every
tap and pen stroke.

| File | What it is |
|---|---|
| `brainadz-digital-board-demo-british.mp4` | Finished video, British English female voice (H.264, 30 fps, AAC stereo) |
| `brainadz-digital-board-demo-british-720p.mp4` | Smaller copy for faster page loads |
| `poster.jpg` | Still frame to show before the video starts |
| `index.html` | The video's source: every scene, caption and animation, plus the sound cue for each tap, stroke and pop-up |
| `render.cjs` | Turns `index.html` into the silent MP4 and exports the sound cues |
| `make_voice.py` | Records the voiceover from the `VO` script in `index.html`, best take per line |
| `voices/` | Reference clips the voices are cloned from (synthetic): `british.wav`, and `indian.wav` for an Indian English version |
| `make_audio.py` | Makes the music and sound effects, and mixes them with the voiceover |
| `mux.sh` | Sets loudness to -14 LUFS and puts the soundtrack on the video |
| `assets/` | Logo (taken from the quotation PDF), fonts, and `hand-font.js` (handwriting strokes) |

## What the video shows

1. **Intro** – logo reveal with the "live" signal pulse; the voice says "Brain Ads Live. Digital Board." and the title
   lands on "Digital Board", with "Teach • Learn • Collaborate • Present" underneath.
2. **4K display** – the board powers on; 4K Ultra HD, toughened anti-glare glass.
3. **Smart whiteboard** – pen writes notes, switches colour, and a rough circle snaps to a perfect shape.
4. **Multi-touch** – five fingers draw at once, then split screen with two writers.
5. **Annotate anything** – a video lesson is paused and marked up, then saved as a screenshot.
6. **Wireless screen share** – a phone and a laptop cast; four screens side by side.
7. **Camera & meetings** (for corporate buyers) – the built-in camera on the top bezel switches on, "48 MP · Auto
   focus" pops up, the boardroom picture hunts and locks into sharp focus, then the room shrinks into a video call
   as colleagues in Mumbai, London and Dubai join.
8. **Android 16** – "About this board": Android 16, 8 GB RAM, 256 GB storage; then two apps open side by side.
9. **Smart tools** – spotlight, countdown timer and screen recording, each explained while it is shown.
10. **Save & share** – notes saved as a PDF and downloaded to a phone by QR code.
11. **Closing screen** – logo, "Book a demo", www.brainADZlive.com and corpsales@brainADZlive.com, ending on
    **"Interactive learning for tomorrow's young minds."**

### Handwriting

Writing on the board looks the way it does on a real interactive board: the ink appears under the pen tip,
stroke by stroke in writing order, and the pen lifts between strokes. The letters are real pen strokes from a
single-line handwriting font (EMS Tech, SIL Open Font License, based on Architects Daughter), stored in
`assets/hand-font.js`. Any `<div class="hw">` in `index.html` is turned into strokes, and `write()` animates them.

## Sound

- **Voiceover, slide by slide** – the narration follows the slides: each line is short and punchy, starts on its
  own beat, and the bullet it talks about pops in on that word (the `VO` table in `index.html`). It is recorded
  with Chatterbox (Resemble AI, MIT licence, free for commercial use), an expressive speech model with natural,
  human-sounding intonation, set to an animated ad read. Every line is recorded in several takes and the best take
  is kept: Whisper speech recognition must hear exactly the scripted words, the take must fit before the next
  line, and of those the most natural one (UTMOS score) wins. Then it is processed like a broadcast voiceover
  (EQ, de-esser, gentle compressor) so it sits clearly on top of the music.
  The voice is a British English female voice cloned from `voices/british.wav`. An Indian English female voice is
  set up too (`voices/indian.wav`): record it with `indian` in place of `british` in the commands below.
  The reference clips are synthetic (made with the Kokoro-82M model, Apache-2.0), not recordings of a real
  person. Chatterbox adds Resemble AI's inaudible watermark, which marks the audio as AI-generated.
- **Music** – an original, upbeat corporate track made in code (`make_audio.py`), so there is nothing to license.
  It drops under the voice and ends on a soft chord on the closing screen.
- **Sound effects** – taps, clicks, pen-on-glass, notification chimes and so on, placed exactly on the on-screen
  action. Slide changes are silent soft crossfades: no whooshes, risers or hits.
- **Loudness** – -14 LUFS integrated, -1.5 dB true peak: the usual level for YouTube, Meta and web ads.

To use a licensed music track or a recorded voice artist instead, mix it under or over the picture in any editor;
the script and its timings are the `VO` table in `index.html`.

## Use it on the landing page

```html
<video src="brainadz-digital-board-demo-british-720p.mp4" poster="poster.jpg"
       autoplay muted loop playsinline controls style="width:100%;height:auto"></video>
```

Browsers only autoplay video that starts muted. `controls` lets visitors turn the sound on.
Captions are part of the picture, so the video still makes sense with the sound off.

## Change text or timing

All on-screen text is plain HTML in `index.html`: the captions are the `<div class="cap">` blocks near the top,
and the closing screen is `#s12`. Scene lengths are the `DUR` list (seconds, one number per scene above).

The voiceover script is the `VO` table in `index.html`, one row per spoken line: the scene, the second within the
scene where the line starts, the words, and what pops in on screen as it is said (a bullet `b1`–`b3`, or an
element such as `#ctaH`). Change a line there, then re-export the cues and re-record the voice (below): the bullet
timing and the voice both follow the table, so they stay in sync.

Preview in Chrome by opening `index.html?play`, or jump to a moment with `index.html?t=42`.

## Re-render

Needs Node.js, Playwright with Chromium, ffmpeg, and Python 3 with
`torch chatterbox-tts faster-whisper transformers scipy soundfile` (plus `setuptools<81`, which Chatterbox's
watermarker needs). The first run downloads the Chatterbox, Whisper and UTMOS models from Hugging Face.
Recording takes about 45 minutes per voice on a 4-core CPU: every line is recorded at least four times. Every
take is kept in `takes/`, so after you change the script or its timing only new or changed lines are recorded.

```bash
node render.cjs video silent.mp4 30
```

```bash
node render.cjs cues cues.json
```

```bash
python3 make_voice.py cues.json british .
```

```bash
python3 make_audio.py cues.json vo_british.wav vo_british.json mix_british.wav
```

```bash
./mux.sh silent.mp4 mix_british.wav brainadz-digital-board-demo-british.mp4
```

```bash
./mux.sh silent.mp4 mix_british.wav brainadz-digital-board-demo-british-720p.mp4 1280
```

Use `indian` in place of `british` for an Indian English version. `vo_<accent>.json` lists the take chosen for each
line and what Whisper heard. To check frames: `node render.cjs stills ./stills 9.5,52,78`.
