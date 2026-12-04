#!/usr/bin/env node
// Renders the Collavue pitch video (1920×1080, 30 fps) with voiceover, music and subtitles.
//
//   node scripts/pitch/render.cjs <work-dir> <out.mp4>            the whole video
//   node scripts/pitch/render.cjs <work-dir> --stills 3,12.5,40    PNG stills at those seconds
//   node scripts/pitch/render.cjs <work-dir> --review              stills from every scene
//
// <work-dir> holds what the earlier steps made:
//   voice/<scene>.wav, voice/durations.json   python scripts/make-voiceover.py <model> <work>/voice scripts/pitch/narration.json
//   clips/<clip>/f_00000.jpg…, meta.json       node scripts/pitch/record-clips.cjs <url> <work>
//   music.wav (made here if missing)          python scripts/make-music.py <work>/music.wav <seconds>
//
// The scenes are drawn by pitch.html from scenes.json. Each scene lasts as long as its voice line
// (plus a short lead-in and pause) or its app clip, whichever is longer; scenes crossfade.

const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { once } = require('events');
const { chromium } = require('playwright');

const HERE = __dirname;
const ROOT = path.join(HERE, '..', '..');
const args = process.argv.slice(2);
const WORK = args[0] && path.resolve(args[0]);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] ?? true : null;
};
const STILLS = flag('--stills');
const REVIEW = args.includes('--review');
const OUT = !STILLS && !REVIEW ? args[1] && path.resolve(args[1]) : null;
if (!WORK || (!OUT && !STILLS && !REVIEW)) {
  console.error('Usage: node scripts/pitch/render.cjs <work-dir> <out.mp4> | --stills t1,t2 | --review');
  process.exit(1);
}

const FPS = 30;
const XF = 0.6; // crossfade between scenes, seconds
const CLIP_AT = 0.3; // an app clip starts this long into its scene
const LEAD = 0.6; // pause before the voice in each scene
const TAIL = 1.0; // pause after it

const narration = JSON.parse(fs.readFileSync(path.join(HERE, 'narration.json'), 'utf8'));
const spec = JSON.parse(fs.readFileSync(path.join(HERE, 'scenes.json'), 'utf8'));
const durations = JSON.parse(fs.readFileSync(path.join(WORK, 'voice', 'durations.json'), 'utf8'));
const fileUrl = (p) => 'file://' + path.resolve(p);

/** Seconds into the scene at which the voice reaches `phrase`. */
function cueTime(key, phrase, lead) {
  const line = narration.lines[key];
  const i = line.indexOf(phrase);
  if (i < 0) throw new Error(`Cue "${phrase}" is not in the ${key} line`);
  return +(lead + (durations[key] * i) / line.length).toFixed(3);
}

// ── Timeline ────────────────────────────────────────────────────────────────
let start = 0;
const scenes = spec.scenes.map((s, index) => {
  const voice = durations[s.key];
  if (voice == null) throw new Error(`No voice for ${s.key}: run make-voiceover.py first`);
  const lead = s.lead ?? LEAD;
  const tail = s.tail ?? TAIL;
  let clip = null;
  if (s.clip) {
    const dir = path.join(WORK, 'clips', s.clip);
    const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
    clip = { frames: meta.frames, seconds: meta.seconds, base: fileUrl(dir) + '/f_' };
  }
  const dur = +Math.max(lead + voice + tail, clip ? CLIP_AT + clip.seconds + 0.4 : 0).toFixed(3);
  // Every "cue" / "<name>Cue" phrase becomes a time in seconds under `at`.
  const at = {};
  for (const [k, v] of Object.entries(s)) {
    if (k.endsWith('Cue')) at[k] = cueTime(s.key, v, lead);
    if (Array.isArray(v) && v.some((x) => x && x.cue)) at[k] = v.map((x) => cueTime(s.key, x.cue, lead));
  }
  const scene = { ...s, index, start: +start.toFixed(3), dur, lead, voice, clip, at };
  start += dur - XF;
  return scene;
});
const last = scenes[scenes.length - 1];
const TOTAL = +(last.start + last.dur).toFixed(3);

// ── Icons and assets ────────────────────────────────────────────────────────
const VI = path.join(ROOT, 'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons');
const allGlyphs = JSON.parse(fs.readFileSync(path.join(VI, 'glyphmaps/Ionicons.json'), 'utf8'));
const used = new Set(['cellular', 'wifi', 'battery-full', 'help', 'globe-outline']);
for (const s of spec.scenes)
  for (const v of Object.values(s)) if (Array.isArray(v)) for (const x of v) if (x && x.icon) used.add(x.icon);
const glyphs = {};
for (const name of used) {
  if (allGlyphs[name] == null) throw new Error(`No Ionicon called ${name}`);
  glyphs[name] = allGlyphs[name];
}
const data = {
  fps: FPS,
  xf: XF,
  clipAt: CLIP_AT,
  website: spec.website,
  scenes,
  glyphs,
  ionicons: 'data:font/ttf;base64,' + fs.readFileSync(path.join(VI, 'Fonts/Ionicons.ttf')).toString('base64'),
  assets: {
    logo: fileUrl(path.join(ROOT, 'assets/images/logo.png')),
    mark: fileUrl(path.join(ROOT, 'assets/images/logo-mark.png')),
    word: fileUrl(path.join(ROOT, 'assets/images/logo-word.png')),
    brainadz: fileUrl(path.join(HERE, 'brainadz-live-logo.png')),
  },
};

// ── Subtitles ───────────────────────────────────────────────────────────────
// Each line is split into short phrases, timed by their share of the line's length.
const SPOKEN = [
  [/Brain Ads Live/g, 'BrainADZ Live'],
  [/A-S-C-I/g, 'ASCI'],
  [/G-S-T/g, 'GST'],
  [/U-P-I/g, 'UPI'],
];
function phrases(text) {
  const out = [];
  for (const sentence of text.match(/[^.?!]+[.?!]+/g) || [text]) {
    let s = sentence.trim();
    while (s.length > 84) {
      // Break at the comma or colon nearest the middle.
      const mid = s.length / 2;
      let best = -1;
      for (let i = 0; i < s.length; i++)
        if ((s[i] === ',' || s[i] === ':') && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
      if (best < 0) break;
      out.push(s.slice(0, best + 1).trim());
      s = s.slice(best + 1).trim();
    }
    out.push(s);
  }
  return out;
}
function srtTime(t) {
  const ms = Math.round(t * 1000);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
}
function subtitles() {
  const cues = [];
  for (const s of scenes) {
    const line = narration.lines[s.key];
    const parts = phrases(line);
    const t0 = s.start + s.lead;
    let done = 0;
    for (const part of parts) {
      const a = t0 + (s.voice * done) / line.length;
      done += part.length + 1;
      const b = t0 + (s.voice * Math.min(done, line.length)) / line.length;
      let text = part;
      for (const [re, to] of SPOKEN) text = text.replace(re, to);
      cues.push({ a, b: b + 0.15, text });
    }
  }
  return cues.map((c, i) => `${i + 1}\n${srtTime(c.a)} --> ${srtTime(c.b)}\n${c.text}\n`).join('\n');
}

// ── Audio ───────────────────────────────────────────────────────────────────
function mixAudio(out) {
  const music = path.join(WORK, 'music.wav');
  if (!fs.existsSync(music)) {
    const py = process.env.PYTHON || 'python3';
    execFileSync(py, [path.join(ROOT, 'scripts/make-music.py'), music, String(Math.ceil(TOTAL + 2))], { stdio: 'inherit' });
  }
  const inputs = [];
  const graph = [];
  const labels = [];
  scenes.forEach((s, i) => {
    const ms = Math.round((s.start + s.lead) * 1000);
    inputs.push('-i', path.join(WORK, 'voice', `${s.key}.wav`));
    graph.push(`[${i}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${ms}:all=1[v${i}]`);
    labels.push(`[v${i}]`);
  });
  const m = scenes.length;
  inputs.push('-i', music);
  graph.push(
    `${labels.join('')}amix=inputs=${labels.length}:normalize=0:dropout_transition=0,` +
      `highpass=f=70,loudnorm=I=-17:TP=-2:LRA=11,aresample=48000,apad=whole_dur=${TOTAL}[voice]`,
    `[${m}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${TOTAL},asetpts=N/SR/TB,` +
      `afade=t=in:st=0:d=1.5,afade=t=out:st=${(TOTAL - 4).toFixed(2)}:d=4,volume=-9dB[mus]`,
    '[voice]asplit=2[vmain][vkey]',
    '[mus][vkey]sidechaincompress=threshold=0.03:ratio=3:attack=40:release=700[duck]',
    '[vmain][duck]amix=inputs=2:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,' +
      `atrim=0:${TOTAL},afade=t=out:st=${(TOTAL - 2.5).toFixed(2)}:d=2.5[out]`,
  );
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', graph.join(';'), '-map', '[out]', '-c:a', 'pcm_s16le', out], {
    stdio: 'inherit',
  });
}

// ── Frames ──────────────────────────────────────────────────────────────────
async function openStage(browser) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(fileUrl(path.join(HERE, 'pitch.html')));
  await page.evaluate((d) => window.setup(d), data);
  if (errors.length) throw new Error('pitch.html: ' + errors.join(' | '));
  return page;
}
const frameAt = (page, t) => page.evaluate((t) => window.render(t), t);

(async () => {
  console.log(`${scenes.length} scenes, ${TOTAL.toFixed(1)} s`);
  for (const s of scenes) console.log(`  ${s.key.padEnd(10)} ${s.start.toFixed(2).padStart(7)} s  ${s.dur.toFixed(2)} s${s.clip ? `  (clip ${s.clip.seconds} s)` : ''}`);
  const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  const page = await openStage(browser);

  if (STILLS || REVIEW) {
    const dir = path.join(WORK, 'stills');
    fs.mkdirSync(dir, { recursive: true });
    const times = STILLS
      ? String(STILLS).split(',').map(Number)
      : scenes.flatMap((s) => [s.start + XF + 0.2, s.start + s.lead + s.voice * 0.6, s.start + s.dur - XF - 0.05]);
    for (const t of times) {
      await frameAt(page, t);
      const file = path.join(dir, `t${t.toFixed(2).padStart(7, '0')}.png`);
      await page.screenshot({ path: file });
      console.log(file);
    }
    await browser.close();
    return;
  }

  const silent = path.join(WORK, 'pitch-video.mp4');
  const ff = spawn(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(FPS), silent],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  const n = Math.round(TOTAL * FPS);
  const t0 = Date.now();
  for (let f = 0; f < n; f++) {
    await frameAt(page, f / FPS);
    const jpg = await page.screenshot({ type: 'jpeg', quality: 94 });
    if (!ff.stdin.write(jpg)) await once(ff.stdin, 'drain');
    if (f % 300 === 0) console.log(`frame ${f}/${n}  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  ff.stdin.end();
  await once(ff, 'close');
  await browser.close();

  const audio = path.join(WORK, 'pitch-audio.wav');
  mixAudio(audio);
  const srt = OUT.replace(/\.mp4$/i, '') + '.srt';
  fs.writeFileSync(srt, subtitles());
  execFileSync(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-i', silent, '-i', audio, '-i', srt,
      '-map', '0:v', '-map', '1:a', '-map', '2', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-c:s', 'mov_text',
      '-metadata:s:s:0', 'language=eng', '-metadata', 'title=Collavue, powered by BrainADZ Live',
      '-movflags', '+faststart', OUT],
    { stdio: 'inherit' },
  );
  console.log(`Wrote ${OUT} and ${srt}`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
