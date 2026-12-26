// The stall planner. The visitor sets size, style and contents, moves things about on the floor,
// and sends the result as a brief. The controls also work where there is no 3D.
import * as T from '../vendor/three.module.min.js';
import { Stage, lerp, damp, clamp, calm } from './stage.js';
import { buildStall, renderLooks, lineUniforms, zones, inkOn, rng, onSurface, hallFloor } from './stall.js';
import { Studio, groundMaterial, before } from './studio.js';
import { KIT, BY, SETS, piece, visitor, hangAt, lampAt } from './kit.js';
import { PLANS } from './plans.js';
import { fits, keepIn, nearest, place, refit, openFloor, standing, size, line, face, flush, tidy, single, angle, local, world, onto, base, below, riders, carry, host } from './layout.js';
import { LIGHTS, LIGHT_KEYS, LAMPS, effects, Rig, Contact } from './lights.js';
import { live, setLive, onLive, COLOURS } from './live.js';
import { $, el, press } from './ui.js';
import { ask } from './enquiry.js';
import { alike, card } from './projects.js';

const OPT = {
  kind: { custom: 'Custom', double: 'Double-decker', pavilion: 'Pavilion' },
  top: { band: 'Straight band', slim: 'Slim frame', timber: 'Beams', arch: 'Arches', ring: 'Hanging loop', open: 'No header' },
  head: { white: 'White', brand: 'Your colour', dark: 'Dark', oak: 'Wood' },
  wall: { mix: 'White and wood', white: 'White', slat: 'Wood slats', brand: 'Your colour', dark: 'Dark', moss: 'Green wall' },
  floor: { oak: 'Wood', brand: 'Carpet, your colour', grey: 'Grey carpet', stone: 'Dark tile', white: 'White', grass: 'Grass', terrazzo: 'Terrazzo' },
  hang: { none: 'None', square: 'Square', round: 'Round' },
};
const SIZES = [[3, 3], [6, 3], [6, 6], [9, 6], [12, 6], [12, 9], [15, 12]];
const LEAST = { custom: [3, 3], double: [6, 5], pavilion: [10, 6] };
const MOST = [20, 15];

/* ---------- the plan ---------- */
const copy = (o) => JSON.parse(JSON.stringify(o));
let plan = null; // set below, once clean() can be used
let logo = null; // { img, white, dark, url }
const view = { look: 2, from: 'out', people: false };
let picked = -1; // the thing in hand
let api = null;

const num = (v, lo, hi, or, step = 0.5) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, Math.round(+v / step) * step)) : or);
// anything read back from storage or a code is checked here
function clean(p) {
  const o = copy(PLANS[0].plan);
  for (const k of Object.keys(OPT)) if (Object.hasOwn(OPT[k], p?.[k])) o[k] = p[k];
  const [a, b] = LEAST[o.kind];
  o.w = num(p?.w, a, MOST[0], 9);
  o.d = num(p?.d, b, MOST[1], 6);
  o.high = Math.round(num(p?.high, 2.5, 6, 3.95, 0.05) * 100) / 100;
  o.open = num(p?.open, 1, 4, 3, 1);
  o.side = p?.side === 'left' ? 'left' : 'right';
  o.raised = !!p?.raised;
  o.tower = !!p?.tower;
  o.light = LIGHT_KEYS.includes(p?.light) ? p.light : 'white';
  const list = (Array.isArray(p?.items) ? p.items : []).filter((t) => t && Object.hasOwn(BY, t.k) && Number.isFinite(t.x) && Number.isFinite(t.z)).slice(0, 120).map((t) => ({ k: t.k, x: Math.round(t.x * 100) / 100, z: Math.round(t.z * 100) / 100, r: ((Math.round(+t.r || 0) % 4) + 4) % 4, ...(BY[t.k].free ? { q: +t.q === 1 ? 1 : 0 } : {}) }));
  const f = zones(o);
  o.items = flush(list.every((t) => fits(t, f, list)) ? list : refit(list, f, f).kept, f);
  return o;
}
// ready-made stalls start with everything in line
const ready = (p) => {
  const o = clean(p);
  o.items = tidy(o.items, zones(o)).list;
  return o;
};
plan = ready(PLANS[0].plan);

// a plan as a short code, so that somebody else can open the same stall. New things go at the end of KIT.
const LISTS = ['kind', 'top', 'head', 'wall', 'floor', 'hang'];
const b36 = (n, k) => Math.round(n).toString(36).padStart(k, '0');
const code = () => 'BX1' + (b36(plan.w * 2, 2) + b36(plan.d * 2, 2) + b36(plan.high * 100, 2) + b36(plan.open - 1 + 4 * (plan.side === 'left') + 8 * plan.raised + 16 * plan.tower, 1) + LISTS.map((k) => b36(Object.keys(OPT[k]).indexOf(plan[k]) + (k === 'hang' ? 3 * LIGHT_KEYS.indexOf(plan.light) : 0), 1)).join('') + live.colour.slice(1) + plan.items.map((t) => b36(KIT.indexOf(BY[t.k]) * 4 + t.r, 2) + b36((t.x + 12) * 100 + (t.q ? 2500 : 0), 3) + b36((t.z + 12) * 100, 3)).join('')).toUpperCase();
function open(text) {
  const c = text.replace(/\s+/g, '').toLowerCase();
  if (!/^bx1[0-9a-z]{13}[0-9a-f]{6}([0-9a-z]{8})*$/.test(c)) return null;
  let i = 3;
  const n = (k) => parseInt(c.slice(i, (i += k)), 36);
  const p = { w: n(2) / 2, d: n(2) / 2, high: n(2) / 100 };
  const bits = n(1);
  Object.assign(p, { open: (bits & 3) + 1, raised: !!(bits & 8), tower: !!(bits & 16) });
  p.side = bits & 4 ? 'left' : 'right';
  for (const k of LISTS) {
    const v = n(1);
    // the last one carries the light as well; older codes have none and stay white
    p[k] = Object.keys(OPT[k])[k === 'hang' ? v % 3 : v];
    if (k === 'hang') p.light = LIGHT_KEYS[Math.floor(v / 3)];
  }
  const colour = '#' + c.slice(i, (i += 6));
  p.items = [];
  while (i < c.length) {
    const a = n(2);
    const x = n(3); // half a quarter turn is written into the first number
    p.items.push({ k: KIT[a >> 2]?.k, r: a & 3, q: x >= 2500 ? 1 : 0, x: (x % 2500) / 100 - 12, z: n(3) / 100 - 12 });
  }
  return { p: clean(p), colour };
}

/* ---------- words ---------- */
const small = (i) => i.name.toLowerCase().replace(/\bled\b/, 'LED').replace(/\btv\b/, 'TV');
const metres = (v) => `${Math.round(v * 100) / 100} m`;
const sides = () => (plan.open === 1 ? 'front open' : plan.open === 4 ? 'open all round' : plan.open === 3 ? '3 sides open' : `corner, open on the ${plan.side}`);
const tally = () => {
  const n = {};
  for (const t of plan.items) n[t.k] = (n[t.k] || 0) + 1;
  return KIT.filter((i) => n[i.k]).map((i) => [i, n[i.k]]);
};
const free = () => Math.round(openFloor(zones(plan), plan.items));
function words() {
  const s = [`${plan.w * plan.d} m², ${sides()}`];
  if (plan.kind === 'custom') s.push(`Walls ${metres(plan.high)} high`, plan.top === 'open' ? 'No header' : `Header: ${OPT.top[plan.top].toLowerCase()}, ${OPT.head[plan.head].toLowerCase()}`);
  s.push(`Walls: ${OPT.wall[plan.wall].toLowerCase()}`, `Floor: ${OPT.floor[plan.floor].toLowerCase()}${plan.raised ? ', raised' : ', level'}`);
  if (plan.tower && plan.kind !== 'pavilion' && plan.w >= 4.5) s.push('Tower at the corner');
  if (plan.hang !== 'none' && plan.kind === 'custom') s.push(`${OPT.hang[plan.hang]} hanging sign`);
  s.push(`Light: ${LIGHTS[plan.light].words}`);
  const in_ = tally();
  if (in_.length) s.push('Inside: ' + in_.map(([i, n]) => (n > 1 ? `${n} × ` : '') + small(i)).join(', '));
  s.push(`Colour: ${COLOURS.find((c) => c[0] === live.colour)?.[1].toLowerCase() ?? live.colour}`);
  if (live.typed) s.push(`Name: ${live.brand}`);
  if (logo) s.push('I have a logo to send');
  return s.join('. ') + '.';
}

/* ---------- changes, undo, keeping ---------- */
const past = [];
let last = '';
let note = '';
let flash = ''; // a short message over the 3D view
let flashing;
const say = (text) => {
  flash = text;
  clearTimeout(flashing);
  flashing = setTimeout(() => ((flash = ''), read()), 4500);
  read();
};
const keep = () => {
  try { sessionStorage.setItem('bx-plan', JSON.stringify({ plan, view: { look: view.look, people: view.people } })); } catch {}
};
function done() {
  const now = JSON.stringify(plan);
  if (last && now !== last) past.push(last), past.length > 60 && past.shift();
  last = now;
  keep();
  read();
  nearby();
  api?.shots();
}
function undo() {
  if (!past.length) return;
  plan = JSON.parse((last = past.pop()));
  picked = -1;
  note = '';
  keep(), read(), nearby(), api?.shell();
  api?.shots();
}
// the shape of the stall changed: everything on it finds its place again
function reshape(change, from = plan, items = plan.items) {
  const before = zones(from);
  Object.assign(plan, change);
  const [a, b] = LEAST[plan.kind];
  plan.w = Math.max(a, plan.w);
  plan.d = Math.max(b, plan.d);
  const { kept, lost } = refit(items, before, zones(plan));
  plan.items = kept;
  picked = -1;
  const names = [...new Set(lost.map((t) => small(BY[t.k])))];
  note = names.length ? `Taken out, because there is no room here: ${names.join(', ')}. Undo brings ${lost.length > 1 ? 'them' : 'it'} back.` : '';
  api?.shell();
}
function load(p) {
  plan = clean(p);
  picked = -1;
  note = '';
  done();
  api?.shell();
}
function add(k, near = plan.items[picked]) {
  const f = zones(plan);
  const t = place(k, f, plan.items, near);
  if (!t) return (note = `No free place for this one: ${small(BY[k])}. Move or remove something, or make the stall larger.`), read();
  note = '';
  const n = single(t) ? t : line(t, f, plan.items, 0.3).t;
  plan.items.push(fits(n, f, plan.items) ? n : t);
  picked = plan.items.length - 1;
  done();
  api?.things();
  const i = BY[k];
  if (i.lamp && plan.items.filter((o) => BY[o.k].lamp).length > LAMPS) say(`The picture shows the light of ${LAMPS} lamps. All of them are in your plan.`);
  else if (i.hang) say('Drag it over what you want to light.');
  else if (i.on) say('Drag it onto a table, a counter, a plinth or the floor.');
  if (i.free) api?.close(); // small things cannot be seen from outside
}
// everything but this thing and what goes along with it
const around = (t) => ((on) => plan.items.filter((o) => o !== t && !on.includes(o)))(riders(t, plan.items));
// a thing goes somewhere else, and what stands on it or hangs over it goes along
function shift(t, n, was = { ...t }, on = riders(t, plan.items)) {
  const with_ = carry(was, n, on);
  if (single(t)) plan.items = [...plan.items.filter((o) => o !== t && !on.includes(o)), t, ...on]; // things on others come later in the list
  Object.assign(t, n);
  on.forEach((o, i) => Object.assign(o, with_[i]));
  picked = plan.items.indexOf(t);
}
// what came along and no longer has room looks for the closest place
function seat(t) {
  const f = zones(plan);
  for (const o of riders(t, plan.items)) if (!fits(o, f, plan.items)) Object.assign(o, nearest(o, f, around(o)) || {});
}
function drop(i) {
  const t = plan.items[i];
  if (!t) return;
  const on = riders(t, plan.items).filter((o) => !BY[o.k].hang);
  plan.items = plan.items.filter((o) => o !== t && !on.includes(o));
  picked = -1;
  note = on.length ? `Taken out with it: ${[...new Set(on.map((o) => small(BY[o.k])))].join(', ')}. Undo brings everything back.` : '';
  done();
  api?.things();
}
function turn() {
  const t = plan.items[picked];
  const others = around(t);
  const n = single(t) ? 8 : 4;
  // the next turn that fits close by: a quarter, or half of that for single items
  for (let k = 1; k < n; k++) {
    const e = (t.r * 2 + (t.q || 0) + k) % 8;
    const to = nearest(n === 8 ? { ...t, r: e >> 1, q: e & 1 } : { ...t, r: (t.r + k) % 4 }, zones(plan), others);
    if (to && Math.hypot(to.x - t.x, to.z - t.z) < (n === 8 ? 0.4 : 1.6)) return shift(t, to), seat(t), done(), api?.things();
  }
  note = 'There is no room to turn it here.';
  read();
}
function twin() {
  const t = plan.items[picked];
  const step = BY[t.k].w + (single(t) ? 0.04 : 0.2);
  const [x, z] = single(t) ? world(t, step, 0) : [t.x + size(t)[0] + 0.2, t.z];
  const n = nearest({ ...t, x, z }, zones(plan), plan.items);
  if (!n) return (note = 'There is no room for another one.'), read();
  plan.items.push(n);
  picked = plan.items.length - 1;
  done();
  api?.things();
}
function straighten() {
  const { list, moved } = tidy(plan.items, zones(plan));
  if (!moved) return say('Everything already lines up.');
  plan.items.forEach((t, i) => Object.assign(t, list[i]));
  note = '';
  done();
  api?.things();
  say(`Lined up ${moved} ${moved > 1 ? 'things' : 'thing'}. Undo puts ${moved > 1 ? 'them' : 'it'} back.`);
}
function lamp(k) {
  if (plan.light === k) return;
  plan.light = k;
  done();
  api?.light(true);
}
function nudge(x, z) {
  const t = plan.items[picked];
  const by = single(t) ? 0.02 : 0.1;
  const n = keepIn({ ...t, x: t.x + x * by, z: t.z + z * by }, zones(plan));
  n.x = Math.round(n.x * 100) / 100, n.z = Math.round(n.z * 100) / 100;
  if (fits(n, zones(plan), around(t))) shift(t, n), seat(t), done(), api?.things();
}
// a thing that no lamp points at yet
const unlit = (t) => t && !BY[t.k].lamp && !BY[t.k].flat && !plan.items.some((o) => BY[o.k].hang && host(o, plan.items) === t);

/* ---------- controls ---------- */
const tiles = new Map();
const pressAll = (id, on) => press($(id), (b) => on(b.dataset.v));
// a row that scrolls sideways on phones shows the button that is pressed
const intoView = (row) => ((b) => b && row.scrollWidth > row.clientWidth && (row.scrollLeft = b.offsetLeft - row.offsetLeft - (row.clientWidth - b.offsetWidth) / 2))(row.querySelector('[aria-pressed=true]'));
function read() {
  $('pw').min = LEAST[plan.kind][0], $('pd').min = LEAST[plan.kind][1];
  $('pw').value = plan.w, $('pd').value = plan.d, $('ph').value = plan.high;
  $('pwo').textContent = metres(plan.w), $('pdo').textContent = metres(plan.d), $('pho').textContent = metres(plan.high);
  $('parea').textContent = plan.w * plan.d + ' m²';
  $('psides').textContent = `${free()} m² of floor free`;
  pressAll('popen', (v) => +v === plan.open);
  pressAll('pside', (v) => v === plan.side);
  $('psidebox').hidden = plan.open !== 2;
  pressAll('psizes', (v) => v === `${plan.w}×${plan.d}`);
  for (const k of Object.keys(OPT)) pressAll('p-' + k, (v) => v === plan[k]);
  const custom = plan.kind === 'custom';
  for (const i of ['pheads', 'phighbox', 'phangs']) $(i).hidden = !custom;
  $('ptowerbox').hidden = plan.kind === 'pavilion' || plan.w < 4.5;
  $('p-headbox').hidden = plan.top === 'open';
  $('ptower').checked = plan.tower, $('praised').checked = plan.raised;
  pressAll('plook', (v) => +v === view.look);
  pressAll('pfrom', (v) => v === view.from);
  $('ppeople').setAttribute('aria-pressed', view.people);
  pressAll('plight', (v) => v === plan.light), pressAll('plights', (v) => v === plan.light);
  $('pview').style.background = LIGHTS[plan.light].paper;
  $('peffect').replaceChildren(...effects(plan.light, plan, live.colour).flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b })]));
  $('peffecth').textContent = `What ${LIGHTS[plan.light].name.toLowerCase()} light does here`;
  $('ptidy').disabled = plan.items.length < 1;
  $('pundo').disabled = !past.length;
  const n = Object.fromEntries(tally().map(([i, c]) => [i.k, c]));
  for (const [k, t] of tiles) {
    t.classList.toggle('on', !!n[k]);
    t.querySelector('output').textContent = n[k] || 0;
    t.querySelector('.cnt').hidden = !n[k];
  }
  $('pempty').hidden = !plan.items.length;
  const t = plan.items[picked];
  $('psel').hidden = !t;
  if (t) {
    const on = riders(t, plan.items).filter((o) => !BY[o.k].hang).length;
    $('pselname').textContent = BY[t.k].name + (on ? `, with ${on} ${on > 1 ? 'things' : 'thing'} on it` : '');
    $('pshine').hidden = !unlit(t);
    $('pnear').hidden = view.from === 'near' && view.at === t;
  }
  $('phint').hidden = !!t && !flash;
  $('phint').textContent = flash ? flash : view.from === 'near' ? 'Drag to turn. Press Outside to step back.' : view.from === 'in' ? 'Drag to look round. Press the floor to walk there.' : view.from === 'up' ? 'Press a thing, then drag it where you want it.' : 'Drag to turn. Press a thing to move it.';
  $('pnote').textContent = note;
  $('pform').style.setProperty('--k', live.colour), $('pform').style.setProperty('--ink', inkOn(live.colour));
}
let timer;
function nearby() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const list = alike(plan.w * plan.d, 3);
    $('nearh').textContent = `Real stalls close to ${plan.w * plan.d} m²`;
    $('nearbox').replaceChildren(...list.map((p) => card(p, () => list)));
  }, 250);
}
const button = (v, label, on) => {
  const b = el('button', { type: 'button', onclick: () => on(v) }, label);
  b.dataset.v = v;
  return b;
};
const HEADS = { band: 'M4 26V7h40v19M4 12h40', slim: 'M5 26V8h38v18', timber: 'M6 26V9M42 26V9M3 9h42M10 9V6M17 9V6M24 9V6M31 9V6M38 9V6', arch: 'M5 26V13a7 7 0 0 1 7-7h24a7 7 0 0 1 7 7v13M10 26V15a4 4 0 0 1 4-4h20a4 4 0 0 1 4 4v11', ring: 'M8 10a16 4.5 0 1 0 32 0a16 4.5 0 1 0-32 0M8 10v5a16 4.5 0 0 0 32 0v-5M14 6V1M34 6V1', open: 'M5 26V9h27v17' };
const icon = (d) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 48 28');
  s.setAttribute('aria-hidden', 'true');
  s.append(Object.assign(document.createElementNS('http://www.w3.org/2000/svg', 'path')));
  s.firstChild.setAttribute('d', d);
  return s;
};
const picture = (file) => new Promise((ok, no) => {
  const r = new FileReader();
  r.onerror = no;
  r.onload = () => Object.assign(new Image(), { onload() { ok(this); }, onerror: no, src: r.result });
  r.readAsDataURL(file);
});
// one logo in three versions: cut from its plain background, all white, all dark
function prepare(i) {
  const [iw, ih] = [i.naturalWidth || 600, i.naturalHeight || 300];
  const k = Math.min(1, 640 / Math.max(iw, ih)) * (iw < 300 && i.src.startsWith('data:image/svg') ? 2 : 1);
  const make = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
  const c = make(iw * k, ih * k);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(i, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height);
  const p = d.data;
  const at = (a, b) => (b * c.width + a) * 4;
  const corners = [at(0, 0), at(c.width - 1, 0), at(0, c.height - 1), at(c.width - 1, c.height - 1)];
  const bg = [0, 1, 2].map((j) => p[corners[0] + j]);
  if (corners.every((q) => p[q + 3] > 250 && bg.every((v, j) => Math.abs(p[q + j] - v) < 14))) {
    for (let q = 0; q < p.length; q += 4) {
      const off = Math.max(Math.abs(p[q] - bg[0]), Math.abs(p[q + 1] - bg[1]), Math.abs(p[q + 2] - bg[2]));
      p[q + 3] = Math.min(255, Math.max(0, (off - 12) * 6));
    }
  }
  // trim the empty edge
  let [l, t, r, b] = [c.width, c.height, 0, 0];
  for (let y = 0; y < c.height; y++) for (let u = 0; u < c.width; u++) if (p[at(u, y) + 3] > 20) (l = Math.min(l, u)), (r = Math.max(r, u)), (t = Math.min(t, y)), (b = Math.max(b, y));
  if (r < l) return null;
  x.putImageData(d, 0, 0);
  const img = make(r - l + 1, b - t + 1);
  img.getContext('2d').drawImage(c, -l, -t);
  const tint = (hex) => {
    const o = make(img.width, img.height);
    const q = o.getContext('2d');
    q.drawImage(img, 0, 0);
    q.globalCompositeOperation = 'source-in';
    q.fillStyle = hex;
    q.fillRect(0, 0, o.width, o.height);
    return o;
  };
  return { img, white: tint('#ffffff'), dark: tint('#16181d'), url: img.toDataURL('image/png') };
}
function setLogo(l) {
  logo = l;
  $('plogobox').hidden = !l;
  if (l) $('plogoimg').src = l.url;
  $('plogolab').textContent = l ? 'Change the logo' : 'Add your logo';
  try { l ? sessionStorage.setItem('bx-logo', l.url) : sessionStorage.removeItem('bx-logo'); } catch {}
  api?.logo();
}
const saved = () => {
  try {
    const v = JSON.parse(localStorage.getItem('bx-plans') || '[]');
    return Array.isArray(v) ? v.slice(0, 12) : [];
  } catch { return []; }
};
function shelf() {
  const list = saved();
  $('psavedbox').hidden = !list.length;
  $('psaved').replaceChildren(...list.map((s, i) => el('li', {}, el('button', { type: 'button', onclick: () => (load(s.plan), setLive({ colour: s.colour })) }, el('b', { textContent: String(s.name) }), el('span', { textContent: String(s.note) })), el('button', { type: 'button', textContent: 'Delete', onclick: () => (store(list.filter((_, k) => k !== i)), shelf()) }))));
}
const store = (list) => {
  try { return localStorage.setItem('bx-plans', JSON.stringify(list)), true; } catch { return false; }
};
function tab(k) {
  for (const b of $('ptabs').children) b.setAttribute('aria-selected', String(b.dataset.v === k));
  for (const p of document.querySelectorAll('#pform .pane')) p.hidden = p.dataset.tab !== k;
  $('ppanes').scrollTop = 0;
  if (k === 'light') api?.shots();
}

export function planControls() {
  try {
    const v = JSON.parse(sessionStorage.getItem('bx-plan') || 'null');
    if (v?.plan) plan = clean(v.plan);
    if (v?.view) Object.assign(view, { look: [0, 1, 2].includes(v.view.look) ? v.view.look : 2, people: !!v.view.people });
  } catch {}
  /* start */
  $('pstarts').append(...PLANS.map((p) => el('button', { type: 'button', className: 'start', onclick: () => load(ready(p.plan)) }, el('img', { src: `img/plans/${p.id}.webp`, alt: '', width: 320, height: 200, loading: 'lazy' }), el('b', { textContent: p.name }), el('span', { textContent: p.note }), el('i', { textContent: `${p.plan.w} × ${p.plan.d} m` }))));
  $('popencode').onclick = () => {
    const o = open($('pcode').value);
    note = o ? '' : 'That is not a plan code. It starts with BX1.';
    if (!o) return read();
    load(o.p), setLive({ colour: o.colour }), ($('pcode').value = '');
  };
  /* size */
  $('psizes').append(...SIZES.map(([w, d]) => button(`${w}×${d}`, `${w} × ${d}`, () => (reshape({ w, d }), done()))));
  let hold = null; // the stall as it was when the slider was taken
  for (const [i, k] of [['pw', 'w'], ['pd', 'd'], ['ph', 'high']]) {
    $(i).addEventListener('input', () => {
      hold ??= copy(plan);
      reshape({ [k]: +$(i).value }, hold, copy(hold.items));
      read();
    });
    $(i).addEventListener('change', () => ((hold = null), done()));
  }
  $('popen').onclick = (e) => e.target.dataset.v && (reshape({ open: +e.target.dataset.v }), done());
  $('pside').onclick = (e) => e.target.dataset.v && (reshape({ side: e.target.dataset.v }), done());
  /* style */
  for (const [k, list] of Object.entries(OPT)) {
    $('p-' + k).append(...Object.entries(list).map(([v, name]) => {
      const b = button(v, name, () => (reshape({ [k]: v }), done()));
      if (k === 'top') b.prepend(icon(HEADS[v]));
      if (['head', 'wall', 'floor'].includes(k)) b.prepend(el('i', { className: `sw ${v}` }));
      return b;
    }));
  }
  $('ptower').onchange = () => (reshape({ tower: $('ptower').checked }), done());
  $('praised').onchange = () => (reshape({ raised: $('praised').checked }), done());
  /* inside */
  for (const i of KIT) {
    const n = el('output', { textContent: '0' });
    const less = () => drop(plan.items.findLastIndex((t) => t.k === i.k));
    const t = el('div', { className: 'thing' }, el('button', { type: 'button', className: 'put', onclick: () => add(i.k) }, el('img', { src: `img/kit/${i.k}.webp`, alt: '', width: 240, height: 168, loading: 'lazy' }), el('b', { textContent: i.name }), el('span', { textContent: i.hang ? 'Hangs from above' : i.free && i.w < 0.5 ? `${Math.round(i.w * 100)} × ${Math.round(i.d * 100)} cm` : `${i.w} × ${i.d} m` })), el('div', { className: 'cnt' }, el('button', { type: 'button', ariaLabel: `Remove one: ${i.name}`, textContent: '−', onclick: less }), n, el('button', { type: 'button', ariaLabel: `Add one: ${i.name}`, textContent: '+', onclick: () => add(i.k) })));
    t.dataset.set = i.set;
    tiles.set(i.k, t);
  }
  $('pthings').append(...tiles.values());
  const show = (s) => (pressAll('psets', (v) => v === s), tiles.forEach((t) => (t.hidden = t.dataset.set !== s)), intoView($('psets')));
  $('psets').append(...SETS.map(([k, n]) => button(k, n, show)));
  show('meet');
  $('pempty').onclick = () => ((plan.items = []), (picked = -1), (note = ''), done(), api?.things());
  /* light */
  $('plights').append(...['warm', 'white', 'dim'].map((k) => {
    const b = el('button', { type: 'button', onclick: () => lamp(k) }, el('canvas', { width: 480, height: 300, hidden: true }), el('b', { textContent: LIGHTS[k].name }), el('span', { textContent: LIGHTS[k].note }));
    b.dataset.v = k;
    b.firstChild.setAttribute('aria-hidden', 'true');
    return b;
  }));
  /* brand */
  $('pcolour').value = live.colour;
  $('pcolour').addEventListener('input', () => setLive({ colour: $('pcolour').value }));
  const given = () => $('pmix').classList.toggle('on', !COLOURS.some((c) => c[0] === live.colour));
  onLive(() => (($('pcolour').value = live.colour), given(), read()));
  given();
  $('plogo').addEventListener('change', async () => {
    const f = $('plogo').files[0];
    $('plogo').value = '';
    if (!f) return;
    note = '';
    try {
      const l = prepare(await picture(f));
      if (!l) throw new Error('empty');
      setLogo(l);
    } catch { note = 'That file could not be read as a picture. A PNG, JPG or SVG works.'; }
    read();
  });
  $('plogooff').onclick = () => setLogo(null);
  try {
    const u = sessionStorage.getItem('bx-logo');
    if (u?.startsWith('data:image/')) Object.assign(new Image(), { onload() { setLogo(prepare(this)); }, src: u });
  } catch {}
  /* view */
  $('plook').onclick = (e) => e.target.dataset.v && ((view.look = +e.target.dataset.v), keep(), read());
  $('pfrom').onclick = (e) => e.target.dataset.v && ((view.from = e.target.dataset.v), (picked = view.from === 'in' ? -1 : picked), read(), api?.from());
  $('ppeople').onclick = () => ((view.people = !view.people), keep(), read(), api?.things());
  $('plight').onclick = (e) => e.target.dataset.v && lamp(e.target.dataset.v);
  $('ptidy').onclick = straighten;
  $('pundo').onclick = undo;
  $('pturn').onclick = turn;
  $('ptwin').onclick = twin;
  $('pshine').onclick = () => add('beam1');
  $('pnear').onclick = () => api?.close(true);
  $('pdrop').onclick = () => drop(picked);
  $('pok').onclick = () => ((picked = -1), read(), api?.mark());
  /* tabs */
  $('ptabs').onclick = (e) => e.target.dataset.v && tab(e.target.dataset.v);
  $('ptabs').addEventListener('keydown', (e) => {
    const go = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!go) return;
    const all = [...$('ptabs').children];
    const b = all[(all.indexOf(document.activeElement) + go + all.length) % all.length];
    b.focus(), tab(b.dataset.v);
  });
  tab('start');
  $('pform').addEventListener('submit', (e) => e.preventDefault());
  $('psave').onclick = () => {
    const ok = store([{ name: `${live.typed ? live.brand + ', ' : ''}${plan.w} × ${plan.d} m`, note: `${OPT.kind[plan.kind]}, ${plan.items.length} things`, colour: live.colour, plan: copy(plan) }, ...saved()].slice(0, 12));
    note = ok ? 'Saved in this browser. You find it under Start.' : 'This browser does not allow saving here. Send the plan instead.';
    shelf(), read();
  };
  $('psend').onclick = () => ask({ title: `${OPT.kind[plan.kind]}${plan.kind === 'pavilion' ? '' : ' stall'}, ${plan.w} × ${plan.d} m`, text: words(), more: `Plan code: ${code()}`, size: `${plan.w} × ${plan.d} m` });
  shelf();
  last = JSON.stringify(plan);
  read();
  nearby();
}

/* ---------- 3D ---------- */
export function planner() {
  const st = new Stage($('c-plan'), { fov: 26, floor: 0.24, dpr: 1.6, fine: 1.5 });
  st.key.position.set(-6, 12, 9);
  st.steady = st.moved = true;
  const cv = $('c-plan');
  st.floor.material = groundMaterial(hallFloor());
  if (Studio.ok(st.renderer)) st.studio = new Studio(st);
  // a slow device gives up the mirror first, then the resolution, then the soft light
  st.onslow = () => {
    const s = st.studio;
    if (!s?.level) return false;
    if (s.level === 2 || st.maxDpr <= 1) return s.level--, (st.eased = true), (fresh = true);
    return true;
  };
  const rig = new Rig(st);
  const contact = new Contact(st);
  let S = null; // walls, floor, header
  let floor = null;
  let list = []; // { t, g }: one per thing
  const kit = new T.Group();
  const folk = new T.Group();
  const guide = new T.Group(); // metre lines, only from above
  const follow = new T.Group(); // the lines a thing in hand lines up with
  // the frame round the thing in hand
  const ring = new T.Group();
  const blue = new T.MeshBasicMaterial({ color: '#2458d6', depthTest: false, transparent: true, opacity: 0.95 });
  const bars = [0, 1, 2, 3].map(() => new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), blue));
  const nose = new T.Mesh(new T.CircleGeometry(0.13, 3, Math.PI / 6).rotateX(-Math.PI / 2).rotateY(Math.PI), blue);
  ring.add(...bars, nose);
  ring.traverse((m) => m.layers.set(2));
  ring.renderOrder = 9;
  for (const m of [...bars, nose]) m.renderOrder = 9;
  const thread = new T.MeshBasicMaterial({ color: '#d11f27', depthTest: false, transparent: true, opacity: 0.9, toneMapped: false });
  st.scene.add(kit, folk, guide, follow, ring);

  let size3 = { w: 9, d: 6, h: 5 };
  const cam = { yaw: 0.55, pitch: 0.24, r: 26, x: 0, y: 2, z: 0 };
  const want = { ...cam };
  const eye = { x: 0, z: 0, yaw: Math.PI, pitch: 0 };
  let cut = view.look / 2;
  let idle = 0;
  let fresh = true;
  let drag = null;
  let mixIn = 0; // 0 outside, 1 at eye level
  const walk = new T.Vector3(0, 1.7, 5);
  const plane = new T.Plane(new T.Vector3(1, 0, 0), 0);
  let clock = 0;
  let sig = '';

  // the side to look from: towards the open corner
  const home = () => (plan.open === 1 ? 0.2 : plan.open === 2 && plan.side === 'left' ? -0.55 : 0.55);
  let faced = '';
  let was = '';
  const frame = () => {
    if (view.from === 'near') return;
    want.x = want.z = 0;
    const across = Math.hypot(size3.w, size3.d) * 0.96 + 1.4;
    const f = Math.tan((13 * Math.PI) / 180) * 2;
    const ratio = st.w / st.h;
    if (view.from === 'up') {
      want.r = Math.max((size3.w + 2.6) / (f * ratio), (size3.d + 3.6) / f) + 1;
      want.y = 0;
    } else {
      want.r = Math.max(across / (f * ratio), (size3.h + size3.d * 0.35 + 2) / f) + size3.d * 0.3;
      want.y = size3.h * 0.35;
    }
  };
  st.onresize = frame;
  const shown = () => !st.raf && st.visible && st.render();
  const wake = () => (fresh = true);

  // how high things stand, and what lamps hang from
  const rails = new T.Group();
  st.scene.add(rails);
  const bar = new T.BoxGeometry(1, 1, 1);
  // the run a rail can take from front to back at this place, under the beams of the header
  function carrier(x) {
    const { D, ringY, ringH } = S.size;
    const Z = plan.d / 2;
    const top = plan.kind === 'custom' ? plan.top : 'band';
    if (top === 'arch') return { y: ringY + ringH - 0.235, z0: Math.min(...floor.arches), z1: Math.max(...floor.arches) };
    if (top === 'open' || top === 'ring') return { y: ringY + (top === 'ring' ? 0.1 : -0.25), free: true };
    const y = top === 'band' ? (plan.kind === 'double' ? 2.9 : ringY + ringH * 0.42 - 0.08) : top === 'slim' ? ringY - 0.012 : ringY + 0.035;
    return { y, z0: -Z + 0.24, z1: Z - 0.24 };
  }
  // where a hanging lamp is and what it points at
  function hung(t) {
    const i = BY[t.k];
    const m = 0.2;
    let out = i.out;
    // its head stays inside the stall
    for (; out > 0; out -= 0.05) {
      const [x, z] = world(t, 0, out);
      if (Math.abs(x) < plan.w / 2 - m && Math.abs(z) < plan.d / 2 - m - 0.1) break;
    }
    const [x, z] = world(t, 0, Math.max(0, out));
    const c = carrier(x);
    return { x, z, c, y: base(t, plan.items), high: c.y - S.size.D, out: Math.max(0, out) };
  }
  function levels() {
    const need = new Map();
    for (const o of list) {
      const i = BY[o.t.k];
      if (!i.free) continue;
      if (!i.hang) { o.y = base(o.t, plan.items); continue; }
      const h = hung(o.t);
      o.y = 0;
      const now = [h.high, h.y, h.out].map((v) => v.toFixed(3)).join();
      if (now !== o.hung) (o.hung = now), hangAt(o.g, o.t.k, h.high, h.y, h.out), (st.moved = true);
      const key = Math.round(h.x / 0.04);
      const r = need.get(key) || need.get(key - 1) || need.get(key + 1);
      r ? r.z.push(h.z) : need.set(key, { x: h.x, z: [h.z], c: h.c });
    }
    // one rail for all lamps in a line; without a header it hangs from the roof of the hall
    const parts = [];
    for (const { x, z, c } of need.values()) {
      const [a, b] = c.free ? [Math.min(...z) - 0.35, Math.max(...z) + 0.35] : [c.z0, c.z1];
      parts.push([0.035, 0.03, b - a, x, c.y + 0.005, (a + b) / 2]);
      if (c.free) for (const q of [a + 0.06, b - 0.06]) parts.push([0.008, 3, 0.008, x, c.y + 1.5, q]);
    }
    while (rails.children.length > parts.length) rails.remove(rails.children[rails.children.length - 1]);
    parts.forEach(([w, h, d, x, y, z], n) => {
      const m = rails.children[n] || rails.add(new T.Mesh(bar, S.mats.black)).children[n];
      m.material = S.mats.black;
      m.castShadow = true;
      m.scale.set(w, h, d), m.position.set(x, y, z);
    });
  }
  const lampsOf = () => plan.items.filter((t) => BY[t.k].lamp).map((t) => {
    const i = BY[t.k];
    const h = i.hang ? hung(t) : null;
    const l = lampAt(t.k, h ? h.y : base(t, plan.items), h?.high, h?.out);
    const at = ([x, y, z]) => ((p) => [p[0], S.size.D + y, p[1]])(world(t, x, z));
    return { t, i, from: at(l.at), to: at(l.to) };
  });
  // things on the floor: reuse what is there, build what is new
  function things() {
    for (const o of list) if (!plan.items.includes(o.t)) kit.remove(o.g);
    const n = {};
    list = plan.items.map((t) => {
      n[t.k] = (n[t.k] ?? -1) + 1;
      const old = list.find((o) => o.t === t);
      if (old) return old;
      const i = BY[t.k];
      const g = piece(t.k, S.mats, n[t.k]);
      if (!i.hang && !i.flat && base(t, plan.items) < 0.05) g.add(contact.under(t.k, () => piece(t.k, S.mats)));
      g.position.set(t.x, S.size.D + (i.free && !i.hang ? base(t, plan.items) : 0), t.z);
      g.rotation.y = angle(t);
      kit.add(g);
      return { t, g, y: 0 };
    });
    levels();
    for (const o of list) o.g.traverse((m) => m.name === 'contact' && (m.visible = o.y < 0.05));
    folk.clear();
    if (view.people) standing(floor, plan.items, Math.max(3, Math.min(14, Math.round((plan.w * plan.d) / 9))), rng(23)).forEach(([x, z, ry], i) => {
      const p = visitor(S.mats, i);
      p.position.set(x, S.size.D, z);
      p.rotation.y = ry;
      folk.add(p);
    });
    st.moved = true;
    rig.aim(plan, S, lampsOf()), rig.set(plan.light, S);
    mark();
    wake();
    if (calm) settle(1), shown();
  }
  // thin lines on the floor from the thing in hand to what it lines up with
  function threads(t, marks = []) {
    follow.traverse((m) => m.geometry?.dispose());
    follow.clear();
    for (const { k, at, o } of marks) {
      const q = k === 'x' ? 1 : 0;
      const far = q ? 'z' : 'x';
      const [lo, hi] = o ? [Math.min(t[far] - size(t)[q] / 2, o[far] - size(o)[q] / 2), Math.max(t[far] + size(t)[q] / 2, o[far] + size(o)[q] / 2)] : [-plan[q ? 'd' : 'w'] / 2, plan[q ? 'd' : 'w'] / 2];
      const m = new T.Mesh(new T.PlaneGeometry(q ? 0.025 : hi - lo, q ? hi - lo : 0.025).rotateX(-Math.PI / 2), thread);
      m.position.set(q ? at : (lo + hi) / 2, S.size.D + 0.022, q ? (lo + hi) / 2 : at);
      m.layers.set(2);
      m.renderOrder = 8;
      follow.add(m);
    }
  }
  function mark(bad) {
    const t = plan.items[picked];
    ring.visible = !!t;
    blue.color.set(bad ? '#d11f27' : '#2458d6');
    if (t) {
      const i = BY[t.k];
      const few = i.free && i.w < 0.5;
      const [w, d] = [i.w, i.d].map((v) => v + (few ? 0.05 : 0.12));
      const b = few ? 0.02 : 0.045;
      [[0, d / 2, w + b, b], [0, -d / 2, w + b, b], [w / 2, 0, b, d + b], [-w / 2, 0, b, d + b]].forEach(([x, z, a, c], i) => (bars[i].position.set(x, 0, z), bars[i].scale.set(a, 1, c)));
      nose.position.set(0, 0, d / 2 + (few ? 0.08 : 0.17));
      nose.scale.setScalar(few ? 0.5 : 1);
      ring.rotation.y = angle(t);
      ring.position.set(t.x, S.size.D + 0.02 + (i.free ? base(t, plan.items) : 0), t.z);
    }
    wake();
    if (calm) shown();
  }
  function lines() {
    guide.traverse((m) => m.geometry?.dispose());
    guide.clear();
    const [X, Z] = [plan.w / 2, plan.d / 2];
    const p = [];
    for (let x = -Math.floor(X); x <= X; x++) p.push(x, 0, -Z, x, 0, Z);
    for (let z = -Math.floor(Z); z <= Z; z++) p.push(-X, 0, z, X, 0, z);
    const m = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(p, 3)), new T.LineBasicMaterial({ color: '#193175', transparent: true, opacity: 0.22, depthWrite: false }));
    m.position.y = S.size.D + 0.012;
    m.layers.set(2);
    guide.add(m);
    // measurements outside the front and the left edge
    const tag = (text, x, z, ry) => {
      const c = Object.assign(document.createElement('canvas'), { width: 256, height: 96 });
      const q = c.getContext('2d');
      q.font = '550 62px "Inter Variable",Arial,sans-serif';
      q.textAlign = 'center';
      q.textBaseline = 'middle';
      q.fillStyle = plan.light === 'dim' ? '#dfe5f5' : '#193175';
      q.fillText(text, 128, 50);
      const t = new T.CanvasTexture(c);
      t.colorSpace = T.SRGBColorSpace;
      const s = Math.max(0.9, Math.max(plan.w, plan.d) * 0.13);
      const o = new T.Mesh(new T.PlaneGeometry(s, s * 0.375).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
      o.position.set(x, 0.03, z);
      o.rotation.y = ry;
      o.layers.set(2);
      guide.add(o);
    };
    const off = 0.35 + Math.max(plan.w, plan.d) * 0.025;
    tag(metres(plan.w), 0, Z + off, 0);
    tag(metres(plan.d), -X - off, 0, Math.PI / 2);
  }
  const ROOF = ['frame', 'ring', 'halo', 'spots', 'hang', 'letters', 'upper', 'loungeUp', 'glow'];
  function roof() {
    const off = want.pitch > 0.9;
    for (const p of S.parts) if (ROOF.includes(p.key) && p.group.visible === off) (p.group.visible = !off), (st.moved = true);
    rails.visible = !off;
    guide.visible = view.from === 'up';
  }
  // soft: the old picture fades out over the new one
  function light(soft) {
    if (soft && !calm && S && st.visible) {
      const c = $('pfade');
      st.render();
      c.width = cv.width, c.height = cv.height;
      c.getContext('2d').drawImage(cv, 0, 0);
      c.getAnimations().forEach((a) => a.cancel());
      c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, easing: 'ease-in-out' });
    }
    rig.aim(plan, S, lampsOf()), rig.set(plan.light, S);
    lines();
    roof();
    wake();
    if (calm || soft) shown();
  }
  function shell() {
    S?.dispose();
    S = buildStall({ ...plan, kit: true, brand: live.brand, colour: live.colour, logo });
    floor = zones(plan);
    contact.edge.value.set(plan.w / 2, plan.d / 2);
    const area = `${plan.w}×${plan.d}`;
    if (view.from === 'near' && area !== was) (view.from = 'out'), (want.pitch = 0.24), (want.yaw = home()), read();
    st.scene.add(S.root);
    const top = S.size.ringY + S.size.ringH;
    size3 = { w: plan.w, d: plan.d, h: Math.max(S.size.wallH, floor.totem ? S.size.th : 0, top + (S.part('hang') ? 2.2 : plan.top === 'ring' ? 0.4 : 0)) };
    st.shadowBox(Math.max(plan.w, plan.d) * 0.85 + 2);
    st.key.shadow.camera.far = 60;
    st.key.shadow.camera.updateProjectionMatrix();
    st.studio?.sky.fit(plan, floor, S.size.D, S.size.wallH);
    if (st.studio) st.studio.mirrorY = S.size.D;
    st.floor.material.userData.u.stall.value.set(plan.w / 2, plan.d / 2);
    st.floor.material.userData.u.reach.value = Math.max(plan.w, plan.d) * 0.62 + 9;
    list = [];
    kit.clear();
    rails.clear();
    things();
    light();
    frame();
    if (view.from === 'in' && area !== was) door();
    was = area;
    const f = plan.open + plan.side;
    if (f !== faced && view.from === 'out') want.yaw = home();
    faced = f;
    if (calm) settle(1), shown();
  }
  // eye level: stand on a free place on the floor
  function step(x, z) {
    const [a, b] = [plan.w / 2 + 1.5, plan.d / 2 + 2.5];
    x = Math.min(a, Math.max(-a, x)), z = Math.min(b, Math.max(-b, z));
    if (plan.items.some((t) => !BY[t.k].hang && !BY[t.k].flat && !host(t, plan.items) && ((s) => Math.abs(x - t.x) < s[0] / 2 + 0.15 && Math.abs(z - t.z) < s[1] / 2 + 0.15)(size(t))) || floor.blocks.some((q) => Math.abs(x - q.x) < q.w / 2 + 0.15 && Math.abs(z - q.z) < q.d / 2 + 0.15)) return;
    eye.x = x, eye.z = z;
  }
  const door = () => ((eye.x = plan.w * 0.2), (eye.z = plan.d / 2 + 2.4));
  function from() {
    if (view.from === 'up') (want.pitch = 1.5), (want.yaw = Math.round(want.yaw / (Math.PI * 2)) * Math.PI * 2);
    else if (view.from === 'out') (want.pitch = 0.24), (want.yaw = home());
    else {
      want.pitch = 0.24, want.yaw = home();
      eye.yaw = Math.PI + 0.22, eye.pitch = 0;
      door();
    }
    picked = view.from === 'in' ? -1 : picked;
    frame(), roof(), mark(), read();
    if (calm) settle(1), shown();
  }
  /* the same stall in each light, small, and one thing seen close */
  // a place to stand from which nothing is in the way
  function pose(what) {
    const near = (t) => {
      const i = BY[t.k];
      const big = Math.max(Math.hypot(i.w, i.d) * 0.72, i.h * 0.82, 0.95);
      const y = i.free ? base(t, plan.items) : 0;
      const aim = { x: t.x, y: S.size.D + y + Math.min(i.h * 0.52, 1.25), z: t.z, r: big * 3.1 };
      const front = angle(t);
      const from = new T.Vector3(aim.x, aim.y, aim.z);
      const blocks = [...around(t).filter((o) => !BY[o.k].hang && !BY[o.k].flat && host(t, plan.items) !== o).map((o) => [o.x, o.z, ...size(o), BY[o.k].h + (BY[o.k].free ? base(o, plan.items) : 0)]), ...floor.blocks.map((b) => [b.x, b.z, b.w, b.d, 4])].map(([x, z, w, d, h]) => new T.Box3(new T.Vector3(x - w / 2, 0, z - d / 2), new T.Vector3(x + w / 2, S.size.D + h, z + d / 2)));
      let best = null;
      for (const pitch of [0.2, 0.42]) for (const a of [0.55, -0.55, 0.2, -0.2, 0.95, -0.95]) {
        const yaw = front + a;
        const way = new T.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
        const at = from.clone().addScaledVector(way, aim.r);
        const behind = (!floor.island && at.z < -plan.d / 2 + 0.2) || (!floor.left && at.x < -plan.w / 2 + 0.2) || (!floor.right && at.x > plan.w / 2 - 0.2);
        const ray = new T.Ray(from, way);
        const bad = blocks.filter((b) => ray.intersectBox(b, v3) && v3.distanceTo(from) < aim.r).length + behind * 5;
        if (!best || bad < best.bad) best = { ...aim, yaw, pitch, bad };
      }
      return best;
    };
    if (what.k) return near(what);
    const of = (f) => plan.items.find((t) => f(BY[t.k], t));
    if (what === 'show') return ((t) => t && near(t))(of((i) => i.set === 'show' && ['podium', 'machine'].includes(i.k)) || of((i) => i.set === 'show'));
    if (what === 'screen') return ((t) => t && near(t))(of((i) => i.set === 'screen'));
    if (what === 'seat') return ((t) => t && near(t))(of((i) => ['sofa', 'cafe', 'duo', 'bar', 'counter', 'curve'].includes(i.k)));
    // walls and floor: the corner of the stall that shows both
    const s = floor.left && !floor.right ? 1 : -1;
    return { x: s * plan.w * 0.3, y: 1.1, z: -plan.d * 0.3, r: Math.min(9, plan.w * 0.5 + 3.4), yaw: -s * 0.5, pitch: 0.2 };
  }
  function walkUp({ x, y, z, r, yaw, pitch }) {
    view.from = 'near';
    const st2 = Math.max(1, 1.25 / Math.max(0.6, st.w / st.h)); // narrow screens stand back a little
    // in a low picture the buttons below cover more than those above: a little higher and further off
    const low = st.w < 560 ? 0.03 : st.h < 440 ? 0.06 : 0;
    if (low > 0.03) r *= 1.2;
    y -= r * st2 * low;
    Object.assign(want, { x, y, z, r: r * st2, pitch, yaw: yaw + Math.round((want.yaw - yaw) / (Math.PI * 2)) * Math.PI * 2 });
    read(), roof(), mark();
    if (calm) settle(1), shown();
  }
  // go up to the thing in hand; from above only when asked to
  function closer(asked) {
    const t = plan.items[picked];
    if (!t || (!asked && !['out', 'near'].includes(view.from))) return;
    const up = BY[t.k].hang;
    const p = pose((up && below(t, plan.items).on) || t);
    if (up) (p.y = S.size.D + 1.45), (p.r = 5.8), (p.pitch = 0.16); // the lamp and what it shines on
    if (!asked && view.from === 'near' && Math.hypot(p.x - want.x, p.z - want.z) < want.r * 0.22) return; // it can be seen from here
    view.at = t;
    walkUp(p);
  }
  // two fingers, or the wheel with Ctrl: k below 1 comes closer, towards the point e
  function zoom(k, e) {
    if (view.from === 'in' || view.from === 'up') return;
    const far = { ...want };
    const from = view.from;
    view.from = 'out', frame();
    const most = want.r;
    Object.assign(want, far);
    const r = Math.min(most, Math.max(2, far.r * k));
    if (r > most * 0.97) return void (from === 'near' && (frame(), read()));
    view.from = 'near', view.at = null;
    const p = k < 1 && e && ground(e, S.size.D + 0.8);
    if (p) {
      const s = 1 - r / far.r;
      want.x = clamp(lerp(far.x, p.x, s), -plan.w / 2, plan.w / 2), want.z = clamp(lerp(far.z, p.z, s), -plan.d / 2, plan.d / 2);
      want.y = lerp(far.y, S.size.D + 1, s);
    }
    want.r = r;
    if (from !== 'near') read();
    if (calm) settle(1), shown();
  }
  const LOOK = { show: 'Products', screen: 'Screens', seat: 'Seating', wall: 'Walls and floor' };
  let close = 'show';
  const quick = new T.PerspectiveCamera(26, 1.6, 0.4, 220);
  function photo(canvas, light, p) {
    const R = st.renderer;
    const px = R.getPixelRatio();
    const W = Math.min(canvas.width, cv.width);
    const H = Math.round((W * canvas.height) / canvas.width);
    const main = st.camera;
    const C = Math.cos(p.pitch);
    quick.aspect = canvas.width / canvas.height;
    quick.near = p.r < 16 ? 0.4 : 3;
    quick.position.set(p.x + Math.sin(p.yaw) * C * p.r, p.y + Math.sin(p.pitch) * p.r, p.z + Math.cos(p.yaw) * C * p.r);
    quick.lookAt(p.x, p.y, p.z);
    quick.updateProjectionMatrix();
    const hide = [guide.visible, ring.visible];
    guide.visible = ring.visible = false;
    if (want.pitch > 0.9) st.moved = true;
    for (const q of S.parts) if (ROOF.includes(q.key)) q.group.visible = true;
    rig.set(light, S);
    st.camera = quick;
    air(light, 1);
    if (st.studio) st.studio.size = [W, H];
    R.setViewport(0, 0, W / px, H / px);
    renderLooks(st, { plane: new T.Plane(new T.Vector3(1, 0, 0), 99), other: null });
    if (st.studio) st.studio.size = null;
    const x = canvas.getContext('2d');
    x.fillStyle = LIGHTS[light].paper;
    x.fillRect(0, 0, canvas.width, canvas.height);
    x.drawImage(cv, 0, cv.height - H, W, H, 0, 0, canvas.width, canvas.height);
    canvas.hidden = false;
    // and everything back as it was
    R.setViewport(0, 0, st.w, st.h);
    st.camera = main;
    [guide.visible, ring.visible] = hide;
    rig.set(plan.light, S);
    roof();
    st.render();
  }
  let turnOf = 0;
  function shots() {
    if (!$('ptabs').querySelector('[data-v=light][aria-selected=true]')) return;
    const id = ++turnOf;
    setTimeout(() => {
      if (id !== turnOf) return;
      const can = Object.keys(LOOK).filter((k) => pose(k));
      if (!can.includes(close)) close = can[0];
      $('pclosebox').hidden = false;
      $('plook2').replaceChildren(...can.map((k) => {
        const b = el('button', { type: 'button', textContent: LOOK[k], onclick: () => ((close = k), shots()) });
        b.dataset.v = k;
        b.setAttribute('aria-pressed', String(k === close));
        return b;
      }));
      const f = Math.tan((13 * Math.PI) / 180) * 2;
      const whole = { x: 0, y: size3.h * 0.42, z: 0, yaw: home(), pitch: 0.24, r: Math.max((Math.hypot(size3.w, size3.d) * 0.98 + 0.8) / (f * 1.6), (size3.h + size3.d * 0.35 + 0.8) / f) + size3.d * 0.3 };
      const near = pose(close);
      const jobs = [...[...$('plights').children].map((b) => [b.firstChild, b.dataset.v, whole]), ...[...$('pclose').children].map((b) => [b.firstChild, b.dataset.v, near])];
      // one a frame, so that nothing stutters
      const go = () => {
        if (id !== turnOf || !jobs.length) return;
        photo(...jobs.shift());
        setTimeout(go, 30);
      };
      go();
    }, 160);
  }
  $('pclose').append(...['warm', 'white', 'dim'].map((k) => {
    const b = el('button', { type: 'button', onclick: () => {
      lamp(k);
      picked = -1, view.at = null;
      walkUp(pose(close));
    } }, el('canvas', { width: 300, height: 240, hidden: true }), LIGHTS[k].name);
    b.dataset.v = k;
    b.ariaLabel = `See this closely in ${LIGHTS[k].name.toLowerCase()} light`;
    return b;
  }));
  let wait;
  api = {
    close: closer,
    shell: () => (clearTimeout(wait), (wait = setTimeout(shell, 40))),
    things, mark, light, from, shots,
    logo: () => S.setLogo(logo) || (wake(), calm && shown()),
  };
  shell();
  Object.assign(cam, want);
  onLive((v) => (S.setBrand(v.brand), S.setColour(v.colour), light(), shots()));

  function settle(k) {
    for (const o of list) {
      const { t, g } = o;
      g.position.x = lerp(g.position.x, t.x, k), g.position.z = lerp(g.position.z, t.z, k);
      if (BY[t.k].free) g.position.y = lerp(g.position.y, S.size.D + o.y, k);
      let a = angle(t) - g.rotation.y;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      g.rotation.y += a * k;
    }
    const t = plan.items[picked];
    if (t && !drag?.t) ring.position.x = lerp(ring.position.x, t.x, k), ring.position.z = lerp(ring.position.z, t.z, k);
    for (const i of ['yaw', 'pitch', 'r', 'x', 'y', 'z']) cam[i] = lerp(cam[i], want[i], k);
    mixIn = lerp(mixIn, view.from === 'in' ? 1 : 0, k);
    if (Math.abs(mixIn - (view.from === 'in')) < 0.002) mixIn = +(view.from === 'in');
    cut = lerp(cut, view.look / 2, k);
    const C = Math.cos(cam.pitch);
    const out = new T.Vector3(cam.x + Math.sin(cam.yaw) * C * cam.r, cam.y + Math.sin(cam.pitch) * cam.r, cam.z + Math.cos(cam.yaw) * C * cam.r);
    const aim = new T.Vector3(cam.x, cam.y, cam.z);
    if (cam.pitch > 1.1) (out.z += size3.d * 0.07 * clamp((cam.pitch - 1.1) * 3)), (aim.z = size3.d * 0.07 * clamp((cam.pitch - 1.1) * 3)); // room for the buttons below
    if (mixIn) {
      const e = new T.Vector3(eye.x, S.size.D + 1.62, eye.z);
      const l = new T.Vector3(e.x + Math.sin(eye.yaw) * Math.cos(eye.pitch) * 3, e.y + Math.sin(eye.pitch) * 3, e.z + Math.cos(eye.yaw) * Math.cos(eye.pitch) * 3);
      walk.lerp(e, mixIn === 1 ? k * 0.6 : 1);
      if (calm || mixIn < 0.5) walk.copy(e);
      out.lerp(walk, mixIn), aim.lerp(l.add(walk).sub(e), mixIn);
    }
    st.camera.up.set(0, 1, 0);
    if (cam.pitch > 1.4 && mixIn < 0.2) st.camera.up.set(-Math.sin(cam.yaw), 0.001, -Math.cos(cam.yaw));
    st.camera.position.copy(out);
    st.camera.lookAt(aim);
    const fov = lerp(26, st.w < st.h ? 74 : 56, mixIn);
    // far away the near plane moves out, which keeps thin walls crisp
    const near = mixIn > 0.01 ? 0.15 : cam.r < 16 ? 0.4 : 3;
    if (Math.abs(st.camera.fov - fov) > 0.01 || st.camera.near !== near) (st.camera.fov = fov), (st.camera.near = near), st.camera.updateProjectionMatrix();
    // the line between drawing and stall runs away from the viewer
    const reach = Math.hypot(size3.w, size3.d) / 2 + 0.6;
    plane.normal.set(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw));
    plane.constant = cut < 0.004 ? -99 : cut > 0.997 ? 99 : lerp(-reach, reach, clamp(cut));
  }
  st.frame = (dt, t) => {
    idle += dt;
    if (!drag && !calm && idle > 4 && view.from === 'out' && picked < 0) want.yaw += Math.sin(t * 0.16) * dt * 0.035;
    settle(calm ? 1 : damp(dt, 8));
    clock += dt;
    if (clock > 0.12 && cut > 0.05 && !calm) (clock = 0), S.paint(t), (fresh = true);
    if (st.studio && !st.moved && !st.studio.sky.step(st.scene, calm ? 28 : 5)) fresh = fresh || calm;
    else if (st.studio && skyOld !== st.studio.sky.live) (skyOld = st.studio.sky.live), (fresh = true);
    const now = [st.camera.position.x, st.camera.position.y, st.camera.position.z, st.camera.rotation.x, st.camera.rotation.y, st.camera.fov, cut, ring.position.x, ring.position.z].map((v) => v.toFixed(4)).join() + list.map((o) => o.g.position.x.toFixed(3) + o.g.position.y.toFixed(3) + o.g.position.z.toFixed(3) + o.g.rotation.y.toFixed(3) + (o.hung || '')).join();
    if (!fresh && now === sig) return false;
    fresh = false;
    sig = now;
  };
  onSurface(() => (wake(), calm && shown()));
  // the hall round the stall, and paper round a drawing
  const paper = new T.Color('#fbfbf9');
  function air(light = plan.light, k = cut) {
    const L = LIGHTS[light];
    const u = st.floor.material.userData.u;
    const [top, low] = [new T.Color(L.hall[0]), new T.Color(L.hall[1])];
    u.paper.value.copy(before(L.hall[2], L.exposure));
    u.spill.value.set(L.lamp).multiplyScalar(L.spill);
    if (!st.studio) return;
    const o = st.studio.look;
    k = clamp(k * 1.6);
    o.top.copy(paper).lerp(top, k), o.low.copy(paper).lerp(low, k);
    Object.assign(o, { exposure: L.exposure, bloom: L.bloom, punch: 0.14 * k });
  }
  let skyOld = null;
  let stood = '';
  st.render = () => {
    const now = list.map((o) => o.g.position.x.toFixed(3) + o.g.position.y.toFixed(3) + o.g.position.z.toFixed(3) + o.g.rotation.y.toFixed(3)).join();
    if (now !== stood) (stood = now), (st.moved = true);
    lineUniforms.reveal.value = 1;
    lineUniforms.width.value = 1.5;
    lineUniforms.alpha.value = 1;
    air();
    renderLooks(st, { plane, other: cut > 0.997 ? null : 'draw', outline: view.from === 'up' && cut > 0.997 ? (plan.light === 'dim' ? 0.2 : 0.4) : 0 });
  };

  /* hands: turn the stall, pick things up, walk */
  const aimAt = (e) => {
    const r = cv.getBoundingClientRect();
    st.ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), st.camera);
    return st.ray.ray;
  };
  const b3 = new T.Box3();
  const v3 = new T.Vector3();
  function under(e) {
    const ray = aimAt(e);
    const hits = [];
    plan.items.forEach((t, i) => {
      const it = BY[t.k];
      let [x, z, y0, y1] = [t.x, t.z, 0, it.h];
      let [w, d] = size(t);
      if (it.hang) {
        const h = hung(t);
        const y = lampAt(t.k, h.y, h.high, h.out).at[1];
        (x = h.x), (z = h.z), (y0 = y - 0.14), (y1 = y + 0.26), (w = d = Math.max(0.3, it.w));
      } else if (it.free) {
        y0 = base(t, plan.items), y1 = y0 + it.h;
        w = Math.max(w, 0.24), d = Math.max(d, 0.24); // small things are easier to take hold of
      }
      b3.min.set(x - w / 2, S.size.D + y0, z - d / 2), b3.max.set(x + w / 2, S.size.D + y1, z + d / 2);
      const p = ray.intersectBox(b3, v3);
      if (p) hits.push({ i, t, at: p.clone(), far: p.distanceTo(ray.origin) });
    });
    hits.sort((a, b) => a.far - b.far);
    let [best] = hits;
    // what stands on a thing comes before the thing itself
    for (let on = best; on; ) (on = hits.find((h) => BY[h.t.k].free && !BY[h.t.k].hang && host(h.t, plan.items) === best.t)), on && (best = on);
    return best || null;
  }
  // where a single item goes while it is being dragged: onto the first surface under the pointer, else the floor
  function loose(e, t, others) {
    const i = BY[t.k];
    const cm = (v) => Math.round(v * 100) / 100;
    const at = (y) => ((p) => p && [p.x + drag.off[0], p.z + drag.off[1], p.distanceTo(st.camera.position)])(ground(e, y));
    if (i.on) {
      let best = null;
      for (const o of others) for (const s of BY[o.k].tops || []) {
        const p = at(S.size.D + (BY[o.k].free ? base(o, plan.items) : 0) + s.y);
        if (!p || (best && p[2] > best.far)) continue;
        const [x, z] = local(o, p[0], p[1]);
        const [a, b] = onto(s, x, z);
        if (Math.hypot(a - x, b - z) > 0.05) continue;
        const m = i.lamp && i.bodies ? 0.02 : Math.max(0, Math.min(i.w, i.d) / 2 - 0.02);
        let [u, v] = onto(s, x, z, m);
        // the middle of a plinth or a round table holds on to it a little
        if (!s.arc && Math.hypot(u - s.x, v - s.z) < 0.035) (u = s.x), (v = s.z);
        const [wx, wz] = world(o, u, v);
        best = { far: p[2], n: { ...t, x: cm(wx), z: cm(wz) } };
      }
      if (best) return best.n;
    }
    const p = at(i.on ? S.size.D : drag.high);
    if (!p) return null;
    let n = keepIn({ ...t, x: cm(p[0]), z: cm(p[1]) }, floor);
    if (i.hang) {
      // a lamp finds the middle of what is below it
      const o = below(n, others).on;
      const [x, z] = o ? local(o, n.x, n.z) : [9, 9];
      if (Math.hypot(x, z) < 0.12) n = { ...n, x: o.x, z: o.z };
    }
    return n;
  }
  const ground = (e, y) => aimAt(e).intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -y), new T.Vector3());
  // a finger scrolls the page, unless it is on the thing already in hand
  let grip = 0; // how far two fingers are apart
  const span = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  cv.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 2 || !grip) return;
    e.preventDefault();
    const [a, b] = e.touches;
    const now = span(e.touches);
    zoom(grip / now, { clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 });
    grip = now;
  }, { passive: false });
  cv.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return; // the wheel alone scrolls the page
    e.preventDefault();
    zoom(Math.exp(clamp(e.deltaY, -60, 60) * 0.008), e);
  }, { passive: false });
  cv.addEventListener('touchstart', (e) => {
    grip = e.touches.length === 2 ? span(e.touches) : 0;
    if (grip) return e.preventDefault(), up({ type: 'pointercancel' });
    const h = view.from !== 'in' && picked >= 0 && e.touches.length === 1 && under(e.touches[0]);
    if (h && h.i === picked) e.preventDefault();
  }, { passive: false });
  cv.addEventListener('pointerdown', (e) => {
    if (e.button || (e.pointerType === 'touch' && !e.isPrimary)) return;
    const h = view.from === 'in' ? null : under(e);
    drag = { x: e.clientX, y: e.clientY, yaw: view.from === 'in' ? eye.yaw : want.yaw, pitch: view.from === 'in' ? eye.pitch : want.pitch, hit: h, far: false, mouse: e.pointerType === 'mouse' };
    if (h && (drag.mouse || h.i === picked)) {
      const t = plan.items[h.i];
      drag.t = t;
      drag.start = { ...t };
      drag.on = riders(t, plan.items);
      drag.was = drag.on.map((o) => ({ ...o }));
      drag.others = around(t);
      const i = BY[t.k];
      // single items follow the surface they are over; everything else keeps the height it was taken at
      drag.high = i.on ? S.size.D + base(t, plan.items) : h.at.y;
      const p = i.on ? ground(e, drag.high) || h.at : h.at;
      drag.off = [t.x - p.x, t.z - p.z];
      if (h.i !== picked) (picked = h.i), (note = ''), mark(), read();
    }
    try { cv.setPointerCapture(e.pointerId); } catch {}
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) {
      if (e.pointerType === 'mouse') cv.style.cursor = view.from !== 'in' && under(e) ? 'move' : '';
      return;
    }
    const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
    if (!drag.far && Math.hypot(dx, dy) < 6) return;
    drag.far = true;
    idle = 0;
    if (drag.t) {
      const t = drag.t;
      const others = drag.others;
      let n = null;
      if (single(t)) n = loose(e, t, others);
      else {
        const p = ground(e, drag.high);
        if (!p) return;
        // it turns its back to a wall, and lines up with walls and neighbours
        const free = keepIn(face({ ...t, x: Math.round((p.x + drag.off[0]) * 20) / 20, z: Math.round((p.z + drag.off[1]) * 20) / 20 }, floor), floor);
        const s = line(free, floor, others);
        n = fits(s.t, floor, others) || !fits(free, floor, others) ? s.t : free;
        threads(n, n === free ? [] : s.marks);
      }
      if (!n) return;
      flash = '';
      drag.on.forEach((o, i) => Object.assign(o, carry(drag.start, n, [drag.was[i]])[0]));
      t.x = n.x, t.z = n.z, t.r = n.r;
      levels();
      mark(!fits(t, floor, others));
      if (calm) settle(1);
    } else if (view.from === 'in') {
      eye.yaw = drag.yaw + dx * 0.005;
      if (drag.mouse) eye.pitch = clamp(drag.pitch + dy * 0.003, -0.7, 0.7);
      wake();
    } else if (view.from !== 'up') {
      want.yaw = drag.yaw - dx * 0.008;
      if (drag.mouse) want.pitch = clamp(drag.pitch + dy * 0.005, 0.03, 1.1), roof();
    }
  });
  const up = (e) => {
    const g = drag;
    drag = null;
    if (!g) return;
    if (g.t && g.far) {
      threads();
      const n = (e.type === 'pointerup' && nearest(g.t, floor, g.others)) || g.start;
      g.on.forEach((o, i) => Object.assign(o, g.was[i]));
      shift(g.t, n, g.start, g.on);
      if (n !== g.start) seat(g.t);
      done(), things();
    } else if (!g.far && e.type === 'pointerup') {
      if (view.from === 'in') {
        const p = ground(e, S.size.D);
        if (p) step(p.x, p.z), wake(), calm && (settle(1), shown());
      } else if (!g.t || !g.hit) (picked = g.hit ? g.hit.i : -1), (note = ''), mark(), read();
    }
  };
  for (const e of ['pointerup', 'pointercancel']) cv.addEventListener(e, up);
  cv.addEventListener('keydown', (e) => {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (picked < 0) {
      if (e.key === '+' || e.key === '=' || e.key === '-') zoom(e.key === '-' ? 1.2 : 1 / 1.2), e.preventDefault();
      if (way && way[0]) (want.yaw += way[0] * 0.2), (eye.yaw -= way[0] * 0.2), wake(), e.preventDefault(), calm && (settle(1), shown());
      return;
    }
    if (e.key === '+' || e.key === '=' || e.key === '-') zoom(e.key === '-' ? 1.2 : 1 / 1.2);
    else if (way) nudge(...way);
    else if (e.key === 'r' || e.key === 'R') turn();
    else if (e.key === 'Delete' || e.key === 'Backspace') drop(picked);
    else if (e.key === 'Escape') (picked = -1), mark(), read();
    else return;
    e.preventDefault();
  });
  return st;
}
