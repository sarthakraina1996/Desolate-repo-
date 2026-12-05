// LoopCue web player. Same protocol as the Android Lite player:
//   register (with measured capabilities) → pair with an expiring code/QR → poll the manifest
//   → download each file with resumable range requests and a SHA-256 check → switch to the new
//   version only when every file is saved (atomic) → play offline from the saved manifest,
//   evaluating the schedule locally → report delivery, playback (proof of play) and status.
// Kept dependency-free and small so it runs on low-memory signage browsers.
import { resolve, nextItem } from '@shared/schedule.js';

const API = '/api/player';
const LS = {
  token: 'lcp_token',
  active: 'lcp_manifest',
  queue: 'lcp_playback',
  states: 'lcp_states',
};
const CACHE = 'lcp-assets-v1';
const MAX_QUEUE = 2000;
const $ = (id) => document.getElementById(id);

let token = localStorage.getItem(LS.token);
let active = readJson(LS.active, null); // the manifest that is playing
let clockOffset = 0; // server time minus device time
let online = true;
let syncing = false;
let lastSyncOk = 0;
let pending = null; // a newer manifest being downloaded
const objectUrls = new Map(); // assetId -> blob URL
const cueStates = readJson(LS.states, {}); // cueId -> last reported state
const failures = new Map(); // assetId -> attempts

function readJson(k, d) {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? d;
  } catch {
    return d;
  }
}
const now = () => Date.now() + clockOffset;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- network ----------
async function call(path, { method = 'GET', body, headers = {}, raw } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body && !raw ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: raw ? body : body ? JSON.stringify(body) : undefined,
  });
  setOnline(true);
  if (res.status === 401) {
    // The device token was revoked (e.g. the screen was given to another player).
    localStorage.removeItem(LS.token);
    token = null;
    throw Object.assign(new Error('unauthorised'), { status: 401 });
  }
  return res;
}
function setOnline(v) {
  online = v;
  $('status').classList.toggle('show', !v && Boolean(active));
}

// ---------- capabilities, measured on this device ----------
async function measure() {
  const v = document.createElement('video');
  const can = (t) => Boolean(v.canPlayType(t));
  const h264 = can('video/mp4; codecs="avc1.42E01E"');
  const w = Math.round(screen.width * (window.devicePixelRatio || 1));
  const h = Math.round(screen.height * (window.devicePixelRatio || 1));
  let est = {};
  try {
    est = (await navigator.storage?.estimate?.()) || {};
  } catch {
    /* not available */
  }
  const ramMb = navigator.deviceMemory ? Math.round(navigator.deviceMemory * 1024) : null;
  return {
    playerKind: 'web',
    model: 'Web player (browser)',
    os: navigator.userAgent.slice(0, 100),
    appVersion: 'web-1.0',
    hardwareId:
      localStorage.getItem('lcp_hwid') ||
      (localStorage.setItem('lcp_hwid', crypto.randomUUID?.() || String(Math.random()).slice(2)),
      localStorage.getItem('lcp_hwid')),
    resolution: { w, h },
    ramMb,
    storageTotalMb: est.quota ? Math.round(est.quota / 1048576) : null,
    storageFreeMb: est.quota ? Math.round((est.quota - (est.usage || 0)) / 1048576) : null,
    appStorageMb: est.usage ? Math.round(est.usage / 1048576) : null,
    capabilities: {
      video720: h264,
      video1080: h264 && Math.max(w, h) >= 1920 && (ramMb || 2048) >= 1500,
      video4k: false,
      multiZone: true,
      capture: true,
      remoteRestart: true,
      maxVideoStreams: 1,
    },
  };
}

// ---------- boot ----------
async function boot() {
  const params = new URLSearchParams(location.search);
  if (params.get('token')) {
    token = params.get('token');
    localStorage.setItem(LS.token, token);
    // A new device token means a fresh start for this browser.
    localStorage.removeItem(LS.active);
    active = null;
    history.replaceState(null, '', '/player');
    call('/describe', { method: 'POST', body: await measure() }).catch(() => {});
  }
  // Keeps the player itself available after a power cut with no network.
  if ('serviceWorker' in navigator)
    navigator.serviceWorker.register('/player-sw.js', { scope: '/player' }).catch(() => {});
  if (active) startPlayback();
  for (;;) {
    try {
      if (!token) await register();
      const paired = await checkPairing();
      if (paired) break;
    } catch (e) {
      if (e.status !== 401) setOnline(false);
    }
    await sleep(3000);
  }
  syncLoop();
  reportLoop();
}

async function register() {
  const r = await call('/register', { method: 'POST', body: await measure() });
  if (!r.ok) throw new Error('register failed');
  const b = await r.json();
  token = b.token;
  localStorage.setItem(LS.token, token);
}

let pairShownCode = null;
async function checkPairing() {
  const r = await call('/pairing');
  const b = await r.json();
  if (b.paired) {
    $('pairing').classList.remove('show');
    return true;
  }
  // Unpaired: forget anything saved from an earlier pairing.
  if (active) {
    active = null;
    localStorage.removeItem(LS.active);
    stopPlayback();
  }
  $('pairing').classList.add('show');
  if (b.code !== pairShownCode) {
    pairShownCode = b.code;
    $('pairCode').textContent = b.code;
    const svg = await (await call('/pairing/qr.svg')).text();
    $('pairQr').innerHTML = svg;
  }
  const mins = Math.max(0, Math.round((Date.parse(b.expiresAt) - Date.now()) / 60000));
  $('pairExpiry').textContent = `Code changes in ${mins} min`;
  return false;
}

// ---------- manifest sync ----------
async function syncLoop() {
  for (;;) {
    let wait = 20;
    try {
      wait = await syncOnce();
    } catch (e) {
      if (e.status === 401) return location.reload();
      if (e instanceof TypeError) setOnline(false); // network unreachable; other errors retry quietly
    }
    await sleep(Math.max(5, wait) * 1000);
  }
}

async function syncOnce() {
  if (syncing) return 20;
  syncing = true;
  try {
    const have = pending?.version || active?.version || '';
    const r = await call(`/manifest?have=${encodeURIComponent(have)}`);
    if (r.status === 409) {
      // Unpaired from the studio.
      active = null;
      localStorage.removeItem(LS.active);
      stopPlayback();
      pairShownCode = null;
      while (!(await checkPairing())) await sleep(3000);
      return 1;
    }
    const m = await r.json();
    clockOffset = Date.parse(m.serverTime) - Date.now();
    lastSyncOk = Date.now();
    if (m.command) runCommand(m.command, m);
    if (m.unchanged) return m.pollSeconds || 20;
    if (m.version === active?.version) {
      Object.assign(active, { screen: m.screen });
      return m.pollSeconds || 20;
    }
    pending = m;
    await download(m);
    return m.pollSeconds || 20;
  } finally {
    syncing = false;
  }
}

// Saves every file of a manifest, then switches to it in one step.
async function download(m) {
  const cache = await caches.open(CACHE);
  const missing = [];
  for (const a of m.assets) if (!(await cache.match(assetKey(a.id)))) missing.push(a);
  const total = missing.reduce((s, a) => s + a.bytes, 0);
  let done = 0;
  const cuesOf = (assetId) =>
    m.entries.filter((e) => e.items.some((i) => i.assetId === assetId)).map((e) => e.cueId);
  const newCues = m.entries
    .map((e) => e.cueId)
    .filter((c) => !['saved', 'playing'].includes(cueStates[c]));
  if (!active)
    showIdle(
      'Getting content ready…',
      missing.length ? `${missing.length} files · ${mb(total)}` : '',
    );
  if (missing.length)
    await sendCueStates(
      newCues.map((cueId) => ({
        cueId,
        state: 'downloading',
        detail: `Downloading ${mb(total)}`,
        bytesTotal: total,
        bytesDone: 0,
      })),
    );
  let lastReport = 0;
  for (const a of missing) {
    try {
      await fetchAsset(a, cache, (n) => {
        const pct = total ? (done + n) / total : 1;
        if (!active) $('progress').firstElementChild.style.width = `${Math.round(pct * 100)}%`;
        if (Date.now() - lastReport > 4000) {
          lastReport = Date.now();
          sendCueStates(
            newCues.map((cueId) => ({
              cueId,
              state: 'downloading',
              detail: `Downloading ${Math.round(pct * 100)}%`,
              bytesTotal: total,
              bytesDone: done + n,
            })),
          ).catch(() => {});
        }
      });
      done += a.bytes;
      failures.delete(a.id);
    } catch (e) {
      const n = (failures.get(a.id) || 0) + 1;
      failures.set(a.id, n);
      if (e.checksum || n >= 3) {
        await sendCueStates(
          cuesOf(a.id).map((cueId) => ({
            cueId,
            state: 'failed',
            detail: e.checksum
              ? 'A file failed its integrity check; retrying'
              : `Download keeps failing: ${e.message}`,
          })),
        );
      }
      throw e; // try again on the next sync; the partial file is kept for resuming
    }
  }
  // Atomic switch: the new manifest becomes active only now that everything is saved.
  active = m;
  pending = null;
  localStorage.setItem(LS.active, JSON.stringify(m));
  await sendCueStates(
    m.entries
      .map((e) => e.cueId)
      .filter((c) => cueStates[c] !== 'playing')
      .map((cueId) => ({ cueId, state: 'saved' })),
  );
  await collectGarbage(m, cache);
  hideIdle();
  startPlayback(true);
  report().catch(() => {});
}

const assetKey = (id) => `/player-asset/${id}`;
const mb = (b) =>
  b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;

// Resumable download: partial bytes are kept in IndexedDB and continued with a Range request.
async function fetchAsset(a, cache, onProgress) {
  const part = await idb('get', a.id);
  let chunks = part?.chunks || [];
  let have = chunks.reduce((s, c) => s + c.size, 0);
  if (have >= a.bytes) {
    chunks = [];
    have = 0;
  }
  const res = await call(`/assets/${encodeURIComponent(a.id)}`, {
    headers: have ? { Range: `bytes=${have}-` } : {},
  });
  if (res.status === 200 && have) {
    chunks = [];
    have = 0;
  } else if (!res.ok && res.status !== 206) throw new Error(`HTTP ${res.status}`);
  const expected = res.headers.get('X-Content-SHA256') || a.sha256;
  const reader = res.body.getReader();
  let buffered = [];
  let bufferedBytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffered.push(value);
    bufferedBytes += value.length;
    onProgress(have + bufferedBytes);
    if (bufferedBytes > 1048576) {
      chunks.push(new Blob(buffered));
      have += bufferedBytes;
      buffered = [];
      bufferedBytes = 0;
      await idb('put', a.id, { chunks });
    }
  }
  if (bufferedBytes) chunks.push(new Blob(buffered));
  const blob = new Blob(chunks, {
    type: res.headers.get('Content-Type') || (a.type === 'video' ? 'video/mp4' : 'image/jpeg'),
  });
  const hash = await sha256(blob);
  await idb('delete', a.id);
  if (hash !== expected) throw Object.assign(new Error('checksum mismatch'), { checksum: true });
  await cache.put(
    assetKey(a.id),
    new Response(blob, {
      headers: { 'Content-Type': blob.type, 'Content-Length': String(blob.size) },
    }),
  );
}

async function sha256(blob) {
  const buf = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function collectGarbage(m, cache) {
  const keep = new Set(m.assets.map((a) => assetKey(a.id)));
  for (const req of await cache.keys()) {
    const p = new URL(req.url).pathname;
    if (!keep.has(p)) {
      await cache.delete(req);
      const id = p.split('/').pop();
      if (objectUrls.has(id)) {
        URL.revokeObjectURL(objectUrls.get(id));
        objectUrls.delete(id);
      }
    }
  }
}

// Tiny IndexedDB key/value store for partial downloads.
let dbp;
function idb(op, key, value) {
  dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open('lcp', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('parts');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp.then(
    (db) =>
      new Promise((res, rej) => {
        const tx = db.transaction('parts', op === 'get' ? 'readonly' : 'readwrite');
        const st = tx.objectStore('parts');
        const q = op === 'get' ? st.get(key) : op === 'put' ? st.put(value, key) : st.delete(key);
        q.onsuccess = () => res(q.result);
        q.onerror = () => rej(q.error);
      }),
  );
}

// ---------- playback ----------
const stage = $('stage');
let layers = [];
let front = 0;
let timer = null;
let loopState = { entryKey: null, index: 0, contentMs: 0, sponsorMs: 0, sponsorIndex: 0 };
let current = null; // { item, startedAt, el }
let watch = null;

function startPlayback(reset) {
  if (!layers.length) {
    for (let i = 0; i < 2; i++) {
      const box = document.createElement('div');
      box.className = 'layer';
      stage.appendChild(box);
      layers.push(box);
    }
  }
  if (reset) loopState = { entryKey: null, index: 0, contentMs: 0, sponsorMs: 0, sponsorIndex: 0 };
  if (!timer) showNext();
  // Re-check the schedule often so overrides and dayparts switch on time, even offline.
  clearInterval(watch);
  watch = setInterval(() => {
    if (!active || !current) return;
    const r = resolve(active.entries, now(), active.screen.timezone, active.fallback);
    const key = r.entry ? `${r.entry.cueId}:` : 'none';
    if (key !== loopState.entryKey && !current.sponsor) {
      clearTimeout(timer);
      showNext();
    }
  }, 5000);
}
function stopPlayback() {
  clearTimeout(timer);
  clearInterval(watch);
  timer = null;
  current = null;
  for (const l of layers) {
    l.classList.remove('on');
    l.innerHTML = '';
  }
}

async function urlFor(assetId) {
  if (objectUrls.has(assetId)) return objectUrls.get(assetId);
  const cache = await caches.open(CACHE);
  const res = await cache.match(assetKey(assetId));
  if (!res) return null;
  const u = URL.createObjectURL(await res.blob());
  objectUrls.set(assetId, u);
  return u;
}

async function showNext() {
  clearTimeout(timer);
  if (!active) return;
  finishCurrent();
  const r = resolve(active.entries, now(), active.screen.timezone, active.fallback);
  const n = nextItem(r, loopState);
  if (!n.item) {
    showIdle(active.screen.name, 'Nothing scheduled right now');
    timer = setTimeout(showNext, 10000);
    return;
  }
  hideIdle();
  const url = await urlFor(n.item.assetId);
  if (!url) {
    // A file went missing from storage: fetch it again on the next sync.
    active.version = 'repair';
    timer = setTimeout(showNext, 2000);
    return;
  }
  const back = layers[1 - front];
  back.innerHTML = '';
  let el;
  if (n.item.type === 'video') {
    el = document.createElement('video');
    el.src = url;
    el.muted = true;
    el.playsInline = true;
    el.autoplay = true;
    el.loop = false;
    el.onended = () => showNext();
  } else {
    el = document.createElement('img');
    el.src = url;
    el.decoding = 'async';
  }
  el.style.cssText = 'width:100%;height:100%;object-fit:contain;display:block';
  back.appendChild(el);
  if (el.decode) await el.decode().catch(() => {});
  back.classList.add('on');
  layers[front].classList.remove('on');
  const old = layers[front];
  setTimeout(() => {
    if (!old.classList.contains('on')) old.innerHTML = '';
  }, 800);
  front = 1 - front;
  current = { item: n.item, sponsor: n.sponsor, startedAt: now(), el };
  if (n.item.cueId && cueStates[n.item.cueId] !== 'playing')
    sendCueStates([{ cueId: n.item.cueId, state: 'playing' }]).catch(() => {});
  timer = setTimeout(showNext, n.item.durationMs || 10000);
}

// Each finished showing is one proof-of-play event, kept in a bounded queue until reported.
function finishCurrent() {
  if (!current) return;
  const dur = Math.round(now() - current.startedAt);
  if (dur > 500) {
    const q = readJson(LS.queue, []);
    q.push({
      key: `${current.startedAt}-${current.item.assetId}`,
      cueId: current.item.cueId || null,
      sponsorId: current.item.sponsorId || null,
      creative: current.item.creative || 'Untitled',
      startedAt: new Date(current.startedAt).toISOString(),
      durationMs: dur,
    });
    localStorage.setItem(LS.queue, JSON.stringify(q.slice(-MAX_QUEUE)));
  }
  current = null;
}

function showIdle(text, sub) {
  $('idleText').textContent = text;
  $('idleSub').textContent = sub || '';
  $('idle').classList.add('show');
}
function hideIdle() {
  $('idle').classList.remove('show');
}

// ---------- reports ----------
async function sendCueStates(list) {
  if (!list.length) return;
  for (const c of list) cueStates[c.cueId] = c.state;
  localStorage.setItem(LS.states, JSON.stringify(cueStates));
  try {
    await call('/report', { method: 'POST', body: { cues: list } });
  } catch {
    setOnline(false);
  }
}

async function report() {
  const q = readJson(LS.queue, []);
  let est = {};
  try {
    est = (await navigator.storage?.estimate?.()) || {};
  } catch {
    /* ignore */
  }
  const cache = await caches.open(CACHE);
  const cached = (await cache.keys()).map((r) => new URL(r.url).pathname.split('/').pop());
  const body = {
    activeVersion: active?.version || null,
    pendingVersion: pending?.version || null,
    cacheReady: Boolean(active),
    cacheNote: pending ? 'Downloading a new version' : active ? null : 'Nothing saved yet',
    cachedAssets: cached,
    storageFreeMb: est.quota ? Math.round((est.quota - (est.usage || 0)) / 1048576) : undefined,
    storageTotalMb: est.quota ? Math.round(est.quota / 1048576) : undefined,
    appStorageMb: est.usage ? Math.round(est.usage / 1048576) : undefined,
    playback: q.slice(0, 500),
    lastPlayback: current
      ? {
          creative: current.item.creative,
          cueId: current.item.cueId,
          at: new Date(current.startedAt).toISOString(),
        }
      : undefined,
  };
  const r = await call('/report', { method: 'POST', body });
  if (r.ok) {
    // Remove only what was sent; newer events stay queued.
    const sent = new Set(body.playback.map((e) => e.key));
    localStorage.setItem(
      LS.queue,
      JSON.stringify(readJson(LS.queue, []).filter((e) => !sent.has(e.key))),
    );
  }
}
async function reportLoop() {
  for (;;) {
    await sleep(30000);
    try {
      await report();
    } catch {
      setOnline(false);
    }
    // Offline for a while: say so on screen (small, in the corner).
    if (Date.now() - lastSyncOk > 90000) setOnline(false);
  }
}

// ---------- remote commands ----------
async function runCommand(cmd, m) {
  if (cmd === 'identify') {
    $('idName').textContent = m.screen.name;
    $('idCode').textContent = m.screen.code;
    $('idQr').innerHTML = await (await call('/pairing/qr.svg')).text();
    $('identify').classList.add('show');
    setTimeout(() => $('identify').classList.remove('show'), 30000);
  } else if (cmd === 'restart') {
    setTimeout(() => location.reload(), 500);
  } else if (cmd === 'resync') {
    const cache = await caches.open(CACHE);
    for (const a of m.assets || []) {
      const res = await cache.match(assetKey(a.id));
      if (res && (await sha256(await res.blob())) !== a.sha256) await cache.delete(assetKey(a.id));
    }
    if (active) active.version = 'resync';
    setTimeout(() => syncOnce().catch(() => {}), 100);
  } else if (cmd === 'capture') {
    captureScreen().catch(() => {});
  }
}

// A capture of what is on screen now, drawn from the playing image or video frame.
async function captureScreen() {
  const W = active?.screen?.width || 1920;
  const H = active?.screen?.height || 1080;
  const scale = Math.min(1, 1280 / Math.max(W, H));
  const c = document.createElement('canvas');
  c.width = Math.round(W * scale);
  c.height = Math.round(H * scale);
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  const el = current?.el;
  if (el) {
    const iw = el.videoWidth || el.naturalWidth || c.width;
    const ih = el.videoHeight || el.naturalHeight || c.height;
    const k = Math.min(c.width / iw, c.height / ih);
    g.drawImage(el, (c.width - iw * k) / 2, (c.height - ih * k) / 2, iw * k, ih * k);
  }
  g.fillStyle = 'rgba(0,0,0,.55)';
  g.fillRect(0, c.height - 28, c.width, 28);
  g.fillStyle = '#fff';
  g.font = '14px sans-serif';
  g.fillText(
    `${active?.screen?.name || ''} · captured ${new Date(now()).toLocaleString()}`,
    10,
    c.height - 9,
  );
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
  await call('/capture', {
    method: 'POST',
    body: blob,
    raw: true,
    headers: { 'Content-Type': 'image/jpeg', 'X-Captured-At': new Date(now()).toISOString() },
  });
}

window.addEventListener('online', () => syncOnce().catch(() => {}));
window.addEventListener('beforeunload', finishCurrent);
boot();
