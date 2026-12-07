// The host page of the LoopCue artifact. It runs LoopCue's real server in this page, keeps
// the demo's state between visits, and shows three devices, each a frame of this artifact:
// a computer (Hub and Studio), a phone (the mobile controller) and a screen (the player).
// Frames send their /api requests here as messages; each has its own cookies and storage.
import './shims/env.js';
import initSqlJs from 'sql.js/dist/sql-asm-memory-growth.js';
import { setSqlJs, setOnWrite } from './shims/sqlite.js';
import * as fsx from './shims/fs.js';
import { setSvgFonts } from './shims/sharp.js';
import { openStore } from './store.js';
import interUrl from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url';
import slabUrl from '@fontsource-variable/roboto-slab/files/roboto-slab-latin-wght-normal.woff2?url';
import '@fontsource-variable/inter';
import '@fontsource-variable/roboto-slab';
import './host.css';

const $ = (s, el = document) => el.querySelector(s);
const PASSWORD = 'LoopCue@2026'; // the public demo password (README)

// ---------- devices ----------
const PEOPLE = [
  ['admin@brainadzlive.com', 'Sarthak Raina', 'BrainADZ admin'],
  ['ops@brainadzlive.com', 'Rakesh Singh', 'BrainADZ players & publishes'],
  ['finance@brainadzlive.com', 'Anand Upadhyay', 'BrainADZ invoices & receipts'],
  ['anita@brewbake.in', 'Anita Kapoor', 'Brew & Bake head office'],
  ['meera@brewbake.in', 'Meera Iyer', 'Brew & Bake content editor'],
  ['rohan@brewbake.in', 'Rohan Mehta', 'Brew & Bake branch manager, CP'],
  ['accounts@brewbake.in', 'Kavita Arora', 'Brew & Bake billing contact'],
  ['principal@sunrise.edu.in', 'Sunrise School', 'Second client'],
];
const DEVICES = {
  desk: {
    label: 'Computer',
    page: 'app.html',
    w: 1280,
    h: 800,
    who: 'admin@brainadzlive.com',
    home: '/hub',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  },
  phone: {
    label: 'Phone',
    page: 'app.html',
    w: 390,
    h: 844,
    who: 'anita@brewbake.in',
    home: '/m',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  },
  screen: {
    label: 'Screen',
    page: 'player.html',
    w: 1280,
    h: 720,
    ua: 'Mozilla/5.0 (Linux; Android 11; LoopCue Web Player) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  },
};
const ORDER = ['desk', 'phone', 'screen'];

// Per-frame state that is saved with the demo: cookies, route, storage, who is signed in.
let frames = {};
const freshFrames = () => ({
  desk: { jar: {}, route: '/hub', storage: {}, who: DEVICES.desk.who },
  phone: { jar: {}, route: '/m', storage: {}, who: DEVICES.phone.who },
  screen: { jar: {}, route: '/', storage: {}, screen: 'CPM101' },
});

let server = null;
let store = null;
const el = {}; // per frame: { box, iframe, addr, cover }

// ---------- small UI helpers ----------
function toast(text, kind = '') {
  const t = Object.assign(document.createElement('div'), { className: `toast ${kind}` });
  t.textContent = text;
  $('#toasts').appendChild(t);
  setTimeout(() => t.classList.add('out'), 4200);
  setTimeout(() => t.remove(), 4800);
}
function bootStep(text) {
  const s = $('#boot-step');
  if (s) s.textContent = text;
}

// ---------- requests into the server ----------
const cookieHeader = (jar) =>
  Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
function keepCookies(jar, res) {
  for (const sc of [].concat(res.headers['set-cookie'] || [])) {
    const [pair] = String(sc).split(';');
    const i = pair.indexOf('=');
    const name = pair.slice(0, i).trim();
    const value = pair.slice(i + 1).trim();
    if (/max-age=0|expires=thu, 01 jan 1970/i.test(sc) || !value) delete jar[name];
    else jar[name] = value;
  }
}
async function request(frame, { method = 'GET', url, headers = {}, body, formEntries }) {
  const f = frames[frame];
  const h = { ...headers, 'user-agent': DEVICES[frame]?.ua || navigator.userAgent };
  if (f) h.cookie = cookieHeader(f.jar);
  const res = await server.handle({ method, url, headers: h, body, formEntries });
  if (f) {
    const before = JSON.stringify(f.jar);
    keepCookies(f.jar, res);
    if (JSON.stringify(f.jar) !== before) markDirty(true);
  }
  const headersOut = {};
  for (const [k, v] of Object.entries(res.headers))
    if (k !== 'set-cookie') headersOut[k] = Array.isArray(v) ? v.join(', ') : String(v);
  let out = res.body;
  if (out == null) out = '';
  else if (typeof out !== 'string' && !(out instanceof Blob))
    out = new Blob([out], { type: headersOut['content-type'] || '' });
  return { status: res.statusCode, headers: headersOut, body: out };
}
const jsonOf = async (r) => JSON.parse(typeof r.body === 'string' ? r.body : await r.body.text());
const H = { 'content-type': 'application/json', 'x-requested-with': 'loopcue' };

// The sandbox payment provider delivers its signed webhook to the server over HTTP. Here
// "the server's address" is this page, so those calls are answered by the in-page server.
const pageFetch = window.fetch.bind(window);
window.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input.url;
  const m = /^https?:\/\/(127\.0\.0\.1|localhost):\d+(\/api\/.*)$/.exec(url);
  if (!m || !server) return pageFetch(input, init);
  const headers = {};
  new Headers(init.headers || {}).forEach((v, k) => (headers[k] = v));
  const r = await request(null, { method: init.method || 'GET', url: m[2], headers, body: init.body });
  markDirty(true);
  return new Response(r.body, { status: r.status, headers: r.headers });
};

// Signs a device in as someone (or out, with no email).
async function signIn(frame, email) {
  const f = frames[frame];
  if (Object.keys(f.jar).length)
    await request(frame, { method: 'POST', url: '/api/auth/logout', headers: H, body: '{}' }).catch(() => {});
  f.jar = {};
  f.who = email || null;
  if (!email) return;
  const r = await request(frame, {
    method: 'POST',
    url: '/api/auth/login',
    headers: H,
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (r.status !== 200) throw new Error((await jsonOf(r)).error || 'Sign-in failed');
}

// A fresh player token for the screen frame, for the screen with this code.
async function newScreenToken(code) {
  const jar = { jar: {} };
  frames.__op = jar;
  await signIn('__op', 'ops@brainadzlive.com');
  const list = await jsonOf(await request('__op', { url: '/api/hub/screens', headers: H }));
  const rows = Array.isArray(list) ? list : list.screens || list.rows || [];
  const s = rows.find((x) => x.code === code);
  if (!s) throw new Error(`Screen ${code} not found`);
  const r = await request('__op', { method: 'POST', url: `/api/studio/screens/${s.id}/web-player`, headers: H, body: '{}' });
  const { token } = await jsonOf(r);
  await signIn('__op', null);
  delete frames.__op;
  return token;
}

// ---------- frames ----------
function frameSrc(frame) {
  const d = DEVICES[frame];
  const f = frames[frame];
  const q = new URLSearchParams({ f: frame });
  if (f.token) q.set('token', f.token);
  return `${d.page}?${q}`;
}
function loadFrame(frame) {
  el[frame].iframe.src = frameSrc(frame);
}
function send(frame, msg) {
  el[frame]?.iframe.contentWindow?.postMessage(msg, '*');
}
function frameOf(source) {
  return ORDER.find((k) => el[k]?.iframe.contentWindow === source);
}

window.addEventListener('message', async (e) => {
  const d = e.data;
  if (!d || d.lc !== 'req') return;
  const frame = frameOf(e.source);
  if (!frame) return;
  const reply = (value, error) => e.source.postMessage({ lc: 'res', id: d.id, value, error }, '*');
  const f = frames[frame];
  try {
    switch (d.type) {
      case 'hello':
        if (frame === 'screen' && f.token) {
          delete f.token; // the player saves it in its own storage
          markDirty(true);
        }
        return reply({ route: f.route, storage: f.storage, frame });
      case 'fetch': {
        const r = await request(frame, d);
        if (d.method !== 'GET' && frame !== 'screen') markDirty(true);
        return reply(r);
      }
      case 'route':
        if (f.route !== d.path) {
          f.route = d.path;
          markDirty(false);
        }
        if (el[frame].addr) el[frame].addr.textContent = d.path;
        return undefined;
      case 'storage':
        f.storage = d.data || {};
        markDirty(false);
        return undefined;
      case 'download':
        return saveFile(d.blob, d.filename);
      case 'openPlayer':
        if (d.token) {
          frames.screen.token = d.token;
          frames.screen.storage = {};
          loadFrame('screen');
          focus('screen');
          toast('The screen is now this player. It pairs and starts playing in a moment.');
          markDirty(true);
        }
        return undefined;
      case 'notice':
        return toast(d.text);
      default:
        return reply(undefined, `Unknown request ${d.type}`);
    }
  } catch (err) {
    console.error(err);
    if (d.id) reply(undefined, err.message || 'Request failed');
    return undefined;
  }
});

// ---------- downloads ----------
let downloads = null;
async function saveFile(blob, filename) {
  if (downloads) {
    try {
      await downloads.save({ filename, data: blob });
      return;
    } catch (e) {
      if (e?.code === 'declined') return;
      toast(
        e?.code === 'rejected_extension'
          ? `${filename} is a file type that can't be downloaded here.`
          : 'The file could not be saved.',
        'bad',
      );
      return;
    }
  }
  if (window.claude) return toast('Downloads are not available in this view.', 'bad');
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ---------- saving ----------
let dirty = false;
let soonTimer = 0;
let saving = null;
let lastSaved = 0;
let stopped = false; // another tab took over
let serverDirty = false;
setOnWrite(() => {
  serverDirty = true;
});
fsx.onChange(() => {
  serverDirty = true;
});
function markDirty(soon) {
  dirty = true;
  if (soon) {
    clearTimeout(soonTimer);
    soonTimer = setTimeout(saveNow, 6000);
  }
}
function chip(state, text) {
  const c = $('#save');
  c.dataset.state = state;
  $('#save-text').textContent = text;
}
const timeOf = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const WHERE = {
  cloud: 'Saved to your Claude account',
  browser: 'Saved in this browser',
  memory: 'Not saved: preview only',
};
function showSaved() {
  if (store.kind === 'memory') return chip('memory', WHERE.memory);
  chip('ok', lastSaved ? `${WHERE[store.kind]} · ${timeOf(lastSaved)}` : WHERE[store.kind]);
}

async function sha(bytes) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...h.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function snapshotFiles() {
  return fsx
    .listFiles()
    .filter((f) => !f.path.startsWith('/data/loopcue.db'))
    .map((f) => ({
      path: f.path,
      data: f.data,
      mtime: f.mtime,
      size: f.data instanceof Blob ? f.data.size : f.data.byteLength,
      type: f.data instanceof Blob ? f.data.type : '',
      small: !(f.data instanceof Blob),
    }));
}
async function saveNow() {
  clearTimeout(soonTimer);
  if (!store || store.kind === 'memory' || stopped) {
    dirty = serverDirty = false;
    return;
  }
  if (saving) {
    await saving;
    if (!dirty && !serverDirty) return;
  }
  if (!dirty && !serverDirty) return;
  saving = (async () => {
    dirty = serverDirty = false;
    chip('busy', 'Saving…');
    try {
      if (await store.overtaken()) {
        stopped = true;
        chip('warn', 'Opened in another tab: changes here are not saved');
        toast('This demo was saved from another tab or device. Reload to pick up its changes.', 'bad');
        return;
      }
      const dbBytes = server.db.raw.exportBytes();
      lastSaved = await store.save({
        dbBytes,
        dbHash: await sha(dbBytes),
        files: snapshotFiles(),
        frames: saveableFrames(),
      });
      showSaved();
    } catch (e) {
      console.error('Save failed', e);
      dirty = true;
      chip(
        'warn',
        e?.code === 'quota_exceeded' ? 'Storage full: use Reset demo to free space' : 'Not saved yet: retrying',
      );
    }
  })();
  await saving;
  saving = null;
}
const saveableFrames = () =>
  Object.fromEntries(ORDER.map((k) => [k, { ...frames[k], token: frames[k].token || undefined }]));
// Background changes (players, workers) are saved every two minutes; app actions sooner.
setInterval(() => {
  if (dirty || serverDirty) saveNow();
}, 120000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveNow();
});
window.addEventListener('pagehide', () => saveNow());

// ---------- the server ----------
async function loadFonts() {
  const dataUrl = async (u) => {
    const b = await (await pageFetch(u)).blob();
    return new Promise((r) => {
      const fr = new FileReader();
      fr.onload = () => r(fr.result);
      fr.readAsDataURL(new Blob([b], { type: 'font/woff2' }));
    });
  };
  try {
    const [inter, slab] = await Promise.all([dataUrl(interUrl), dataUrl(slabUrl)]);
    const face = (fam, src) =>
      `@font-face{font-family:'${fam}';src:url(${src}) format('woff2');font-weight:100 900;font-style:normal}`;
    setSvgFonts(face('Inter', inter) + face('Roboto Slab', slab) + face('DejaVu Serif', slab));
  } catch (e) {
    console.warn('Design fonts unavailable', e);
  }
}

async function startServer() {
  const { startServer: start, DB_FILE } = await import('./server.js');
  return { start, DB_FILE };
}

function stopServer() {
  if (!server) return;
  clearInterval(server.ctx.timer);
  try {
    server.db.raw.close();
  } catch {
    /* already closed */
  }
  server = null;
}

// Starts the server on saved state, or on a fresh demo; returns true for a fresh one.
async function bootServer(saved) {
  const { start, DB_FILE } = await startServer();
  fsx.clearAll();
  if (saved) {
    fsx.putFile(DB_FILE, saved.db);
    for (const f of saved.files)
      fsx.putFile(f.path, f.small ? new Uint8Array(await f.blob.arrayBuffer()) : f.blob, f.mtime);
  }
  server = start();
  bootStep(saved ? 'Opening your saved demo…' : 'Creating the demo: clients, screens, designs, invoices…');
  await server.ready;
  return !saved;
}

async function freshDevices() {
  frames = freshFrames();
  bootStep('Signing in the computer and the phone…');
  await signIn('desk', DEVICES.desk.who);
  await signIn('phone', DEVICES.phone.who);
  bootStep('Pairing the screen…');
  frames.screen.token = await newScreenToken('CPM101');
}

// ---------- layout ----------
let focused = 'desk';
const CHROME = {
  desk: { top: 40, side: 0, bottom: 0 },
  phone: { top: 14, side: 14, bottom: 14 },
  screen: { top: 16, side: 16, bottom: 56 },
};
const outer = (k) => {
  const d = DEVICES[k];
  const c = CHROME[k];
  return { w: d.w + c.side * 2, h: d.h + c.top + c.bottom + 30 };
};
function layout() {
  const stage = $('#stage');
  const W = stage.clientWidth;
  const Hh = stage.clientHeight;
  const narrow = W < 860;
  document.body.classList.toggle('narrow', narrow);
  const place = (k, x, y, w, h, show = true) => {
    const o = outer(k);
    const s = Math.min(w / o.w, h / o.h, 1.25);
    const box = el[k].box;
    box.style.width = `${o.w}px`;
    box.style.height = `${o.h}px`;
    box.style.transform = `translate(${x + (w - o.w * s) / 2}px, ${y + (h - o.h * s) / 2}px) scale(${s})`;
    box.style.visibility = show ? 'visible' : 'hidden';
    box.classList.toggle('is-focus', k === focused);
  };
  const pad = 18;
  if (narrow) {
    for (const k of ORDER) place(k, pad / 2, pad / 2, W - pad, Hh - pad, k === focused);
  } else {
    const others = ORDER.filter((k) => k !== focused);
    const railW = Math.min(360, Math.max(240, W * 0.26));
    place(focused, pad, pad, W - railW - pad * 3, Hh - pad * 2);
    const each = (Hh - pad * 3) / 2;
    others.forEach((k, i) => place(k, W - railW - pad, pad + i * (each + pad), railW, each));
  }
  for (const b of document.querySelectorAll('#tabs button'))
    b.setAttribute('aria-pressed', String(b.dataset.k === focused));
}
function focus(k) {
  focused = k;
  layout();
}

// ---------- building the page ----------
function personOptions(selected, phone) {
  const list = phone ? PEOPLE.filter(([e]) => !e.startsWith('finance') && !e.startsWith('ops')) : PEOPLE;
  return (
    list
      .map(
        ([e, n, r]) =>
          `<option value="${e}" ${e === selected ? 'selected' : ''}>${n} · ${r}</option>`,
      )
      .join('') + `<option value="" ${selected ? '' : 'selected'}>Signed out</option>`
  );
}
function buildDevice(k) {
  const d = DEVICES[k];
  const box = document.createElement('section');
  box.className = `device ${k}`;
  box.setAttribute('aria-label', d.label);
  let top = '';
  if (k === 'desk')
    top = `<div class="bar"><span class="dots"><i></i><i></i><i></i></span>
      <span class="addr"><b>loopcue.brainadzlive.com</b><span data-addr>${frames.desk.route}</span></span>
      <label class="who">Signed in as <select data-who>${personOptions(frames.desk.who)}</select></label></div>`;
  if (k === 'phone') top = `<div class="notch"></div>`;
  const caption =
    k === 'desk'
      ? 'Computer · Control Hub and client Studio'
      : k === 'phone'
        ? `<span>Phone · </span><select data-who>${personOptions(frames.phone.who, true)}</select>`
        : 'Screen · CP Counter Menu (CPM101), web player';
  box.innerHTML = `${top}<div class="glass"><iframe title="${d.label}" width="${d.w}" height="${d.h}"
      allow="autoplay; fullscreen; clipboard-write"></iframe></div>
    ${k === 'screen' ? '<div class="stand"></div>' : ''}
    <div class="cap">${caption}</div>
    <button class="cover" type="button" aria-label="Bring the ${d.label.toLowerCase()} to the front"><span>Open ${d.label.toLowerCase()}</span></button>`;
  $('#stage').appendChild(box);
  el[k] = {
    box,
    iframe: $('iframe', box),
    addr: $('[data-addr]', box),
  };
  $('.cover', box).addEventListener('click', () => focus(k));
  $('[data-who]', box)?.addEventListener('change', async (e) => {
    try {
      await signIn(k, e.target.value);
      frames[k].route = DEVICES[k].home;
      frames[k].storage = {};
      loadFrame(k);
      markDirty(true);
    } catch (err) {
      toast(err.message, 'bad');
    }
  });
  loadFrame(k);
}

// The guide: the release demos, with buttons that set the devices up for each step.
const GUIDE = [
  {
    title: 'Change a price from the phone',
    lead: 'Anita (Brew & Bake head office) publishes the ₹180 iced latte offer from her phone. Watch the screen pick it up.',
    steps: [
      ['Open Quick Publish on the phone', () => go('phone', '/m/publish')],
      ['Pick “Iced latte offer · ₹180”, preview it, target the Connaught Place screens, and send.', null],
      ['Watch the screen: Waiting, Downloading, Saved, Playing.', () => focus('screen')],
      ['See the delivery on the computer (Hub → Operations)', () => go('desk', '/hub/operations')],
    ],
  },
  {
    title: 'Billing with a test clock',
    lead: 'Invoices, reminders and payments run on the server’s worker, with a clock you can move forward.',
    steps: [
      ['Open Finance on the computer (signed in as the admin)', () => go('desk', '/hub/finance', 'admin@brainadzlive.com')],
      ['On the phone, open Account and pay the open invoice with the sandbox checkout', () => go('phone', '/m/account')],
      ['The pay page waits on “Confirming” until the signed webhook arrives, then the invoice is paid.', null],
      ['Move the test clock 7 days on the Hub home page and watch reminders go out', () => go('desk', '/hub', 'admin@brainadzlive.com')],
      ['See the messages in Hub → Reminders', () => go('desk', '/hub/reminders')],
    ],
  },
  {
    title: 'Roles and client isolation',
    lead: 'Every request is checked by the server. Switch who is signed in on each device and compare.',
    steps: [
      ['Computer as Anita: 5 screens across both outlets', () => go('desk', '/studio/screens', 'anita@brewbake.in')],
      ['Computer as Rohan (branch manager): only the 4 at Connaught Place', () => go('desk', '/studio/screens', 'rohan@brewbake.in')],
      ['Computer as Kavita (billing contact): invoices only', () => go('desk', '/studio/billing', 'accounts@brewbake.in')],
      ['Computer as Sunrise School: only its own screen', () => go('desk', '/studio/screens', 'principal@sunrise.edu.in')],
      ['Back to the BrainADZ admin', () => go('desk', '/hub', 'admin@brainadzlive.com')],
    ],
  },
];
async function go(k, path, who) {
  focus(k);
  if (who && frames[k].who !== who) {
    await signIn(k, who);
    const sel = $('[data-who]', el[k].box);
    if (sel) sel.value = who;
    frames[k].route = path;
    loadFrame(k);
    markDirty(true);
    return;
  }
  send(k, { lc: 'cmd', cmd: 'navigate', path });
}
function buildGuide() {
  const body = $('#guide-body');
  GUIDE.forEach((g, gi) => {
    const sec = document.createElement('section');
    sec.innerHTML = `<h3>${gi + 1}. ${g.title}</h3><p>${g.lead}</p><ol></ol>`;
    const ol = $('ol', sec);
    for (const [text, act] of g.steps) {
      const li = document.createElement('li');
      if (act) {
        const b = Object.assign(document.createElement('button'), { type: 'button', className: 'step' });
        b.textContent = text;
        b.addEventListener('click', () => {
          act();
          if (document.body.classList.contains('narrow')) toggleGuide(false);
        });
        li.appendChild(b);
      } else li.textContent = text;
      ol.appendChild(li);
    }
    body.appendChild(sec);
  });
}
function toggleGuide(open = !document.body.classList.contains('guide-open')) {
  document.body.classList.toggle('guide-open', open);
  $('#guide-btn').setAttribute('aria-expanded', String(open));
  requestAnimationFrame(layout);
  setTimeout(layout, 260);
}

async function resetDemo() {
  if (!confirm('Start the demo again from the beginning? Everything changed here is removed.')) return;
  $('#boot').hidden = false;
  bootStep('Resetting…');
  chip('busy', 'Resetting…');
  try {
    await store.clear();
  } catch (e) {
    console.warn('Could not clear saved state', e);
  }
  stopServer();
  stopped = false;
  await bootServer(null);
  await freshDevices();
  for (const k of ORDER) {
    const sel = $('[data-who]', el[k].box);
    if (sel) sel.value = frames[k].who || '';
    loadFrame(k);
  }
  dirty = true;
  await saveNow();
  showSaved();
  $('#boot').hidden = true;
  toast('The demo is back at the start.');
}

// ---------- start ----------
async function main() {
  bootStep('Starting the database…');
  setSqlJs(await initSqlJs());
  await loadFonts();
  bootStep('Looking for your saved demo…');
  store = await openStore();
  let saved = null;
  try {
    saved = await store.load();
  } catch (e) {
    console.warn('Saved state could not be read; starting fresh', e);
  }
  const fresh = await bootServer(saved);
  if (fresh) await freshDevices();
  else {
    frames = { ...freshFrames(), ...saved.frames };
    for (const k of ORDER) frames[k] = { ...freshFrames()[k], ...(saved.frames[k] || {}) };
    lastSaved = saved.savedAt;
  }
  buildGuide();
  for (const k of ORDER) buildDevice(k);
  for (const b of document.querySelectorAll('#tabs button'))
    b.addEventListener('click', () => focus(b.dataset.k));
  $('#guide-btn').addEventListener('click', () => toggleGuide());
  $('#guide-close').addEventListener('click', () => toggleGuide(false));
  $('#reset').addEventListener('click', resetDemo);
  new ResizeObserver(layout).observe($('#stage'));
  layout();
  $('#boot').hidden = true;
  if (fresh) {
    dirty = true;
    if (store.kind !== 'memory') saveNow();
    else showSaved();
    if (window.innerWidth >= 1100) toggleGuide(true);
  } else showSaved();
  window.claude
    ?.use?.('downloads')
    .then((d) => {
      downloads = d;
    })
    .catch(() => {});
  window.__lcHost = { frames: () => frames, request, saveNow, focus, store: () => store };
}

main().catch((e) => {
  console.error(e);
  $('#boot').hidden = false;
  $('#boot').classList.add('failed');
  bootStep(`The demo could not start: ${e.message}. Reload the page to try again.`);
});
