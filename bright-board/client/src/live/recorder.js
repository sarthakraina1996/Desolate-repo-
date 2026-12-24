// Local recording of a live session, on the host's device.
//
// What is recorded is composed, not captured: each video frame is drawn from the audience render
// tree (the read-only board page), a host's shared screen, and camera tiles, plus the voices in
// the room. The host's tools, side panel, private chat, attendance, notes and notifications are
// never drawn, because the compositor has no access to them. Nothing here uses screen capture.
//
// Crash tolerance: MediaRecorder hands over a chunk every second, and each chunk is written to
// IndexedDB before the next. If the tab closes or the device restarts, the chunks recorded so far
// remain and can be recovered into a playable file. Free space is checked before starting and
// while recording; the recording stops cleanly before storage runs out.
import { boardFonts as fonts } from '../lib/svg-fonts.js';

const DB = 'bright-board-recordings';
const W = 1280;
const H = 720;
const FPS = 15;
const MIN_START_BYTES = 300 * 1024 * 1024;
const MIN_FREE_BYTES = 100 * 1024 * 1024;

// ---------- chunk store ----------
let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      const recs = db.createObjectStore('recs', { keyPath: 'id' });
      recs.createIndex('owner', 'owner');
      const chunks = db.createObjectStore('chunks', { keyPath: ['recId', 'seq'] });
      chunks.createIndex('rec', 'recId');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return dbp;
}
const done = (t) => new Promise((resolve, reject) => { t.oncomplete = () => resolve(); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error || new Error('aborted')); });
const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

export async function recList(owner) {
  const db = await open();
  const all = await req(db.transaction('recs').objectStore('recs').index('owner').getAll(owner));
  return all.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
export async function recGet(id) {
  const db = await open();
  return req(db.transaction('recs').objectStore('recs').get(id));
}
export async function recPut(meta) {
  const db = await open();
  const t = db.transaction('recs', 'readwrite');
  t.objectStore('recs').put(meta);
  return done(t);
}
async function putChunk(recId, seq, blob, meta) {
  const db = await open();
  const t = db.transaction(['chunks', 'recs'], 'readwrite');
  t.objectStore('chunks').put({ recId, seq, blob });
  t.objectStore('recs').put(meta);
  return done(t);
}
// The chunks, in order, as one file.
export async function recBlob(id) {
  const db = await open();
  const meta = await recGet(id);
  const rows = await req(db.transaction('chunks').objectStore('chunks').index('rec').getAll(id));
  rows.sort((a, b) => a.seq - b.seq);
  return new Blob(rows.map((r) => r.blob), { type: meta?.mime || 'video/webm' });
}
export async function recDelete(id) {
  const db = await open();
  const keys = await req(db.transaction('chunks').objectStore('chunks').index('rec').getAllKeys(id));
  const t = db.transaction(['chunks', 'recs'], 'readwrite');
  for (const k of keys) t.objectStore('chunks').delete(k);
  t.objectStore('recs').delete(id);
  return done(t);
}
// A recording left "recording" or "paused" by a closed tab is marked interrupted so it can be recovered.
export async function recInterrupted(owner, activeId) {
  const list = await recList(owner);
  const out = [];
  for (const r of list) {
    if (r.id === activeId || r.state === 'finished' || r.state === 'uploaded') continue;
    if (r.state !== 'interrupted') await recPut({ ...r, state: 'interrupted' });
    out.push({ ...r, state: 'interrupted' });
  }
  return out;
}

export async function freeSpace() {
  try {
    const e = await navigator.storage?.estimate?.();
    return e && e.quota ? e.quota - (e.usage || 0) : null;
  } catch { return null; }
}

export function recordingSupported() {
  return typeof MediaRecorder === 'function' && typeof HTMLCanvasElement !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream && typeof indexedDB !== 'undefined';
}
export function pickMime() {
  for (const m of ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']) if (MediaRecorder.isTypeSupported?.(m)) return m;
  return '';
}

// ---------- board snapshot ----------
// The audience <svg> as an image. Styles are inlined and the board fonts embedded, because an
// SVG drawn as an image cannot read the page's style sheets or fonts.
const STYLE_PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity', 'mix-blend-mode', 'font-family', 'font-size', 'font-weight', 'font-style', 'display', 'visibility'];
export async function svgImage(svg) {
  const clone = svg.cloneNode(true);
  const src = [svg, ...svg.querySelectorAll('*')];
  const dst = [clone, ...clone.querySelectorAll('*')];
  src.forEach((el, i) => {
    const cs = getComputedStyle(el);
    const d = dst[i];
    let style = d.getAttribute('style') || '';
    for (const p of STYLE_PROPS) { const v = cs.getPropertyValue(p); if (v) style += `;${p}:${v}`; }
    d.setAttribute('style', style);
    d.removeAttribute('class');
  });
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', W);
  clone.setAttribute('height', H);
  const css = await fonts(new XMLSerializer().serializeToString(clone));
  if (css) { const st = document.createElementNS('http://www.w3.org/2000/svg', 'style'); st.textContent = css; clone.insertBefore(st, clone.firstChild); }
  const xml = new XMLSerializer().serializeToString(clone);
  const img = new Image();
  img.decoding = 'async';
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  await img.decode();
  return img;
}

// ---------- the picture and the sound ----------
// One 1280 × 720 picture and one sound track, put together from parts it is handed; used for a
// recording, for a stream to another place, and for the window shown in a call.
// source(): { svg: <svg> of the audience view | null, screen: MediaStream | null, cams: [{ name, stream }] }
// audio(): MediaStreamTrack[] (voices to mix)
export function createMixer({ source, audio }) {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const videos = new Map();
  let board = null; let boardDirty = true; let boardBusy = false; let lastSnap = 0;
  let observer = null; let observed = null;
  let timer = 0;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const actx = new Ctx();
  const dest = actx.createMediaStreamDestination();
  // Silence of our own. A sound track that nothing feeds makes the browser hold back the picture too,
  // and a recording with nobody's voice in it would be empty.
  const hush = actx.createConstantSource(); hush.offset.value = 0; hush.connect(dest); hush.start();
  const sources = new Map();

  const videoFor = (stream) => {
    let v = videos.get(stream.id);
    if (!v) { v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = stream; v.play().catch(() => {}); videos.set(stream.id, v); }
    return v;
  };
  const fit = (sw, sh, x, y, w, h) => { const k = Math.min(w / sw, h / sh); const dw = sw * k; const dh = sh * k; return [x + (w - dw) / 2, y + (h - dh) / 2, dw, dh]; };

  function watch(svg) {
    if (observed === svg) return;
    observer?.disconnect();
    observed = svg;
    boardDirty = true;
    if (!svg) return;
    observer = new MutationObserver(() => { boardDirty = true; });
    observer.observe(svg, { subtree: true, childList: true, attributes: true, characterData: true });
  }
  async function snap(svg) {
    if (boardBusy || !boardDirty || performance.now() - lastSnap < 120) return;
    boardBusy = true; boardDirty = false; lastSnap = performance.now();
    try { board = await svgImage(svg); } catch { boardDirty = true; } finally { boardBusy = false; }
  }
  function mixAudio() {
    const want = new Map((audio() || []).filter((t) => t && t.readyState === 'live').map((t) => [t.id, t]));
    for (const [tid, node] of sources) if (!want.has(tid)) { node.disconnect(); sources.delete(tid); }
    for (const [tid, t] of want) if (!sources.has(tid)) { const n = actx.createMediaStreamSource(new MediaStream([t])); n.connect(dest); sources.set(tid, n); }
  }
  let tick = 0;
  function draw() {
    const s = source();
    watch(s.svg);
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W, H);
    if (s.screen) {
      const v = videoFor(s.screen);
      g.fillStyle = '#0b1324';
      g.fillRect(0, 0, W, H);
      if (v.videoWidth) g.drawImage(v, ...fit(v.videoWidth, v.videoHeight, 0, 0, W, H));
    } else if (s.svg) {
      snap(s.svg);
      if (board) g.drawImage(board, 0, 0, W, H);
    }
    // Camera tiles along the bottom right, at most four.
    const cams = (s.cams || []).slice(0, 4);
    const tw = 224; const th = 126; const gap = 10;
    cams.forEach((c, i) => {
      const x = W - (tw + gap) * (i + 1); const y = H - th - gap;
      const v = videoFor(c.stream);
      g.save();
      g.beginPath(); g.roundRect?.(x, y, tw, th, 10) ?? g.rect(x, y, tw, th); g.clip();
      g.fillStyle = '#1b2a4a'; g.fillRect(x, y, tw, th);
      if (v.videoWidth) { const k = Math.max(tw / v.videoWidth, th / v.videoHeight); const dw = v.videoWidth * k; const dh = v.videoHeight * k; g.drawImage(v, x + (tw - dw) / 2, y + (th - dh) / 2, dw, dh); }
      g.fillStyle = 'rgba(11,19,36,0.66)'; g.fillRect(x, y + th - 24, tw, 24);
      g.fillStyle = '#fff'; g.font = '600 13px Manrope, system-ui, sans-serif'; g.textBaseline = 'middle';
      g.fillText(String(c.name).slice(0, 28), x + 8, y + th - 12);
      g.restore();
    });
    if (++tick % FPS === 0) mixAudio();
  }

  return {
    canvas,
    start() {
      actx.resume?.().catch(() => {}); // made by a press, so it may sound
      draw(); mixAudio();
      timer = setInterval(draw, 1000 / FPS);
      return new MediaStream([...canvas.captureStream(FPS).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    },
    stop() {
      clearInterval(timer);
      observer?.disconnect();
      for (const v of videos.values()) { v.srcObject = null; }
      videos.clear();
      for (const n of sources.values()) n.disconnect();
      actx.close().catch(() => {});
    },
  };
}

// ---------- the recorder ----------
export function createRecorder({ owner, sessionId, title, source, audio, onChange, onStop }) {
  const id = (crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const mixer = createMixer({ source, audio });
  let spaceTimer = 0; let mr = null; let seq = 0;
  let meta = null;
  let activeMs = 0; let resumedAt = 0;
  let stopping = null;

  const durationMs = () => activeMs + (resumedAt ? performance.now() - resumedAt : 0);
  const emit = () => onChange?.({ id, sessionId, state: meta?.state, bytes: meta?.bytes || 0, durationMs: durationMs() });

  async function checkSpace() {
    const free = await freeSpace();
    if (free !== null && free < MIN_FREE_BYTES) { onStop?.({ reason: 'space' }); stop(); }
  }

  async function start() {
    const free = await freeSpace();
    if (free !== null && free < MIN_START_BYTES) throw new Error(`There is not enough free space on this device to record (${Math.round(free / 1048576)} MB free; at least ${MIN_START_BYTES / 1048576} MB is needed).`);
    navigator.storage?.persist?.().catch(() => {});
    const mime = pickMime();
    const stream = mixer.start();
    mr = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 96_000 });
    meta = { id, owner, sessionId, title, mime: mr.mimeType || mime || 'video/webm', startedAt: new Date().toISOString(), state: 'recording', bytes: 0, chunks: 0, durationMs: 0 };
    await recPut(meta);
    let writes = Promise.resolve();
    mr.ondataavailable = (e) => {
      if (!e.data?.size) return;
      const n = seq++;
      meta = { ...meta, bytes: meta.bytes + e.data.size, chunks: n + 1, durationMs: Math.round(durationMs()) };
      const snapshot = meta;
      writes = writes.then(() => putChunk(id, n, e.data, snapshot)).catch((err) => { onStop?.({ reason: 'storage', error: err }); stop(); });
      emit();
    };
    mr.onerror = () => { onStop?.({ reason: 'error' }); stop(); };
    mr.onstop = () => { stopping?.resolveWrites(writes); };
    mr.start(1000);
    resumedAt = performance.now();
    spaceTimer = setInterval(checkSpace, 15_000);
    emit();
  }
  async function pause() {
    if (mr?.state !== 'recording') return;
    mr.pause();
    activeMs += performance.now() - resumedAt; resumedAt = 0;
    meta = { ...meta, state: 'paused', durationMs: Math.round(activeMs) };
    await recPut(meta);
    emit();
  }
  async function resume() {
    if (mr?.state !== 'paused') return;
    mr.resume();
    resumedAt = performance.now();
    meta = { ...meta, state: 'recording' };
    await recPut(meta);
    emit();
  }
  // Resolves once the last chunk is on disk and the recording is marked finished.
  function stop() {
    if (stopping) return stopping.promise;
    let resolveWrites;
    const wrote = new Promise((r) => { resolveWrites = r; });
    stopping = { resolveWrites, promise: null };
    stopping.promise = (async () => {
      clearInterval(spaceTimer);
      if (resumedAt) { activeMs += performance.now() - resumedAt; resumedAt = 0; }
      if (mr && mr.state !== 'inactive') { mr.stop(); await (await wrote); } else stopping.resolveWrites(Promise.resolve());
      mixer.stop();
      meta = { ...meta, state: 'finished', durationMs: Math.round(activeMs), finishedAt: new Date().toISOString() };
      await recPut(meta);
      emit();
      return meta;
    })();
    return stopping.promise;
  }
  return { id, start, pause, resume, stop, get meta() { return meta; }, durationMs };
}
