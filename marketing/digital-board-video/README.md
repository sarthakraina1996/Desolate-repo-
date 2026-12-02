# BrainADZ Live – Interactive Digital Board demo video

An 87-second, 1920×1080 product demo for the landing page and ads, branded with the BrainADZ Live logo.

| File | What it is |
|---|---|
| `brainadz-digital-board-demo.mp4` | The finished video (H.264, 30 fps, no audio) |
| `brainadz-digital-board-demo-720p.mp4` | Smaller copy for faster page loads |
| `poster.jpg` | Still frame to show before the video starts |
| `index.html` | The video's source: every scene, caption and animation |
| `render.cjs` | Turns `index.html` into the MP4 |
| `assets/` | Logo (taken from the quotation PDF) and fonts |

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

## Use it on the landing page

```html
<video src="brainadz-digital-board-demo-720p.mp4" poster="poster.jpg"
       autoplay muted loop playsinline style="width:100%;height:auto"></video>
```

Browsers only autoplay muted video, and the video has no sound track, so nothing is lost.

## Change text or timing

All on-screen text is plain HTML in `index.html`: the captions are the `<div class="cap">` blocks near the top, and the closing screen is `#s12`.
Scene lengths are the `DUR` list (seconds, one number per scene above).

Preview in Chrome by opening `index.html?play`, or jump to a moment with `index.html?t=42`.

## Re-render

Needs Node.js, Playwright with Chromium, and ffmpeg.

```bash
node render.cjs video brainadz-digital-board-demo.mp4 30
node render.cjs video brainadz-digital-board-demo-720p.mp4 30 0 "" 1280
node render.cjs stills ./stills 9.5,66.6,83
```
