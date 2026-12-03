// Renders index.html to video, frame by frame.
//
//   node render.cjs video  <out.mp4> [fps=30] [from=0] [to=end] [width=1920]
//   node render.cjs stills <outdir> <t1,t2,...>
//   node render.cjs cues   <cues.json>          (sound cue times for make_audio.py)
//
// Needs Playwright (Chromium) and ffmpeg on the PATH.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

async function open() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') console.log('[page]', m.text()); });
  page.on('pageerror', (e) => console.log('[page error]', e.message));
  await page.goto('file://' + path.resolve(__dirname, 'index.html'));
  await page.waitForFunction('window.READY === true', null, { timeout: 30000 });
  return { browser, page };
}

async function stills(outdir, times) {
  fs.mkdirSync(outdir, { recursive: true });
  const { browser, page } = await open();
  for (const t of times) {
    await page.evaluate((t) => window.R(t), t);
    await page.screenshot({ path: path.join(outdir, `t${t.toFixed(2).padStart(6, '0')}.png`) });
  }
  await browser.close();
}

async function video(out, fps, from, to, width) {
  const { browser, page } = await open();
  const total = await page.evaluate('window.TOTAL');
  const end = Number.isFinite(to) ? to : total;
  const n = Math.round((end - from) * fps);
  const vf = width && width !== 1920 ? ['-vf', `scale=${width}:-2:flags=lanczos`] : [];
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
    ...vf, '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out],
    { stdio: ['pipe', 'inherit', 'inherit'] });
  const started = Date.now();
  for (let i = 0; i < n; i++) {
    await page.evaluate((t) => window.R(t), from + i / fps);
    const buf = await page.screenshot({ type: 'jpeg', quality: 96 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    if (i % 300 === 0) console.log(`frame ${i}/${n} (${((Date.now() - started) / 1000).toFixed(0)}s)`);
  }
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  await browser.close();
  console.log(`done: ${out} (${n} frames, ${(n / fps).toFixed(1)}s)`);
}

(async () => {
  const [mode, a, b, c, d, e] = process.argv.slice(2);
  if (mode === 'stills') await stills(a, b.split(',').map(Number));
  else if (mode === 'cues') {
    // sound cue list for make_audio.py: every tap, pen stroke, scene change and pop-up
    const { browser, page } = await open();
    const cues = await page.evaluate(() => ({ total: window.TOTAL, st: window.ST, sfx: window.SFX, vo: window.VO_PLAN }));
    fs.writeFileSync(a || 'cues.json', JSON.stringify(cues, null, 1));
    console.log(`${cues.sfx.length} cues -> ${a || 'cues.json'}`);
    await browser.close();
  }
  else if (mode === 'video') await video(a || 'out.mp4', +(b || 30), +(c || 0), d ? +d : NaN, e ? +e : 1920);
  else console.log('usage: node render.cjs video <out.mp4> [fps] [from] [to] [width] | stills <outdir> <t1,t2,...>');
})();
