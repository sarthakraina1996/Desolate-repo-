// Draws typeset maths and graphs as SVG text, for the board, the audience view and exports alike.
// The maths engine and the typesetter are large, so they load the first time a board needs them
// and are kept by the service worker for offline use.
import { useSyncExternalStore } from 'react';
import { uid } from '@shared/board-model.js';

let engine = null, typesetter = null, loading = null;
const listeners = new Set();
export function ensureMaths() {
  loading ||= Promise.all([import('@shared/maths.js'), import('./typeset.js')]).then(([e, t]) => {
    engine = e; typesetter = t;
    listeners.forEach((f) => f());
    return { engine, typesetter };
  }).catch((e) => { loading = null; throw e; });
  return loading;
}
export const mathsEngine = () => engine;
export function useMaths() {
  const ready = useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => engine);
  if (!ready) ensureMaths().catch(() => {});
  return ready;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const n = (v) => Math.round(v * 100) / 100;
export const RED = '#C92026';
const GREEN = '#11786F';
const cache = new WeakMap();

// The size in board units of TeX set at a font size, or an error the person can act on.
export function measure(tex, size) {
  const t = typesetter.typeset(tex);
  if (t.error) return { error: t.error };
  return { w: Math.max(4, (t.box[2] / 1000) * size), h: Math.max(4, (t.box[3] / 1000) * size) };
}
export function mathObject({ src, tex, size = 36, color = '#223F86', x = 0, y = 0, mark }) {
  const m = measure(tex, size);
  if (m.error) throw new Error(m.error);
  return { id: uid('m'), type: 'math', x: n(x), y: n(y), w: n(m.w), h: n(m.h), size, color, src, tex, ...(mark ? { mark } : {}) };
}
function texSvg(tex, { x, y, size, color }) {
  const t = typesetter.typeset(tex);
  const w = (t.box[2] / 1000) * size, h = (t.box[3] / 1000) * size;
  return { w, h, svg: `<svg x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" viewBox="${t.box.join(' ')}" color="${color}" overflow="visible">${t.inner}</svg>` };
}

export function mathsSvg(o) {
  let s = cache.get(o);
  if (s) return s;
  if (!engine) return null;
  s = o.type === 'math' ? equationSvg(o) : graphSvg(o);
  cache.set(o, s);
  return s;
}

// A checked line carries its mark: a green tick, or the short red line under what went wrong.
function equationSvg(o) {
  let out = texSvg(o.tex, o).svg;
  const k = o.size;
  if (o.mark === 'ok') {
    const x = o.x + o.w + k * 0.45, y = o.y + o.h / 2;
    out += `<path d="M${n(x)} ${n(y)}l${n(k * 0.22)} ${n(k * 0.24)}l${n(k * 0.42)} ${n(-k * 0.52)}" fill="none" stroke="${GREEN}" stroke-width="${n(k * 0.09)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  } else if (o.mark === 'bad') {
    const y = o.y + o.h + k * 0.24, w = Math.min(o.w, k * 1.6);
    out += `<path d="M${n(o.x)} ${n(y)}h${n(w)}" stroke="${RED}" stroke-width="${n(k * 0.13)}" stroke-linecap="round"/>`;
  }
  return out;
}

const text = (x, y, s, { size = 13, color = '#586781', anchor = 'middle', weight = 600, halo = true } = {}) =>
  `<text x="${n(x)}" y="${n(y)}" font-family="Manrope, Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}"${halo ? ' stroke="#fff" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke"' : ''}>${esc(s)}</text>`;

const TRIG = /sin|cos|tan|sec|csc|cot/;
// Ticks people expect: multiples of π for trigonometry in radians, 30/45/90 for degrees.
function xTicks(o) {
  const { x0, x1 } = o.view, span = x1 - x0;
  const trig = o.fns.some((f) => TRIG.test(f.src));
  if (trig && o.angle === 'rad' && span >= 3 && span <= 80) {
    const k = [0.5, 1, 2, 4].find((v) => span / (v * Math.PI) <= 9) || 8;
    return { step: k * Math.PI, label: (i) => { const t = i * k; if (t === 0) return '0'; const s = t < 0 ? '−' : ''; const a = Math.abs(t); return Number.isInteger(a) ? `${s}${a === 1 ? '' : a}π` : `${s}${a * 2 === 1 ? '' : a * 2}π/2`; } };
  }
  if (trig && o.angle === 'deg' && span >= 60) { const step = [15, 30, 45, 90, 180, 360, 720].find((v) => span / v <= 9) || engine.niceStep(span, 8); return { step, label: (i) => `${minus(i * step)}°` }; }
  const step = engine.niceStep(span, Math.max(4, o.w / 70));
  return { step, label: (i) => minus(engine.formatNumber(i * step, 6)) };
}
const minus = (s) => String(s).replace(/^-/, '−');

export const graphLabel = (x, y) => `(${minus(engine.formatNumber(x, 4))}, ${minus(engine.formatNumber(y, 4))})`;

function graphSvg(o) {
  const { w, h } = o;
  const { x0, x1, y0, y1 } = o.view;
  const X = (x) => ((x - x0) / (x1 - x0)) * w, Y = (y) => h - ((y - y0) / (y1 - y0)) * h;
  const p = [`<rect x="0.75" y="0.75" width="${n(w - 1.5)}" height="${n(h - 1.5)}" rx="14" fill="#fff" fill-opacity="0.94" stroke="#CED7E7" stroke-width="1.5"/>`];
  const xt = xTicks(o);
  const ys = engine.niceStep(y1 - y0, Math.max(4, h / 60));
  const ax = Math.min(h - 6, Math.max(6, Y(0))), ay = Math.min(w - 6, Math.max(6, X(0)));
  let grid = '';
  const labels = [];
  for (let i = Math.ceil(x0 / xt.step); i <= Math.floor(x1 / xt.step); i++) {
    const px = X(i * xt.step);
    grid += `M${n(px)} 2V${n(h - 2)}`;
    if (i !== 0 && px > 16 && px < w - 16) labels.push(text(px, ax + 18 > h - 4 ? ax - 8 : ax + 18, xt.label(i)));
  }
  for (let i = Math.ceil(y0 / ys); i <= Math.floor(y1 / ys); i++) {
    const py = Y(i * ys);
    grid += `M2 ${n(py)}H${n(w - 2)}`;
    if (i !== 0 && py > 14 && py < h - 14) labels.push(ay < 40 ? text(ay + 8, py + 4.5, minus(engine.formatNumber(i * ys, 6)), { anchor: 'start' }) : text(ay - 8, py + 4.5, minus(engine.formatNumber(i * ys, 6)), { anchor: 'end' }));
  }
  p.push(`<path d="${grid}" stroke="#E4EAF4" stroke-width="1" fill="none"/>`);
  if (y0 <= 0 && y1 >= 0) p.push(`<path d="M6 ${n(ax)}H${n(w - 8)}m-9 -5l9 5l-9 5" stroke="#182742" stroke-width="1.75" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`, text(w - 14, ax - 10, 'x', { size: 15, color: '#182742', weight: 700 }));
  if (x0 <= 0 && x1 >= 0) p.push(`<path d="M${n(ay)} ${n(h - 6)}V8m-5 9l5 -9l5 9" stroke="#182742" stroke-width="1.75" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`, text(ay + 14, 20, 'y', { size: 15, color: '#182742', weight: 700 }));
  const legend = [], dots = [];
  for (const fn of o.fns) {
    let g;
    try { g = engine.graphFunction(fn.src, { angle: o.angle, params: o.params }); } catch (e) { legend.push({ error: e.message, src: fn.src }); continue; }
    legend.push({ tex: g.tex, color: fn.color });
    const line = `fill="none" stroke="${fn.color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"`;
    if (g.kind === 'vline') { if (Number.isFinite(g.at)) p.push(`<path d="M${n(X(g.at))} 2V${n(h - 2)}" ${line}/>`); continue; }
    const d = engine.sampleGraph(g.f, o.view, Math.min(900, Math.max(240, Math.round(w)))).map((pl) => pl.map(([x, y], i) => `${i ? 'L' : 'M'}${n(X(x))} ${n(Math.max(-h, Math.min(2 * h, Y(y))))}`).join('')).join('');
    if (d) p.push(`<path d="${d}" ${line}/>`);
    if (o.points && o.fns.length <= 2) for (const pt of engine.graphFeatures(g.f, o.view)) dots.push(pt);
  }
  p.push(...labels);
  // Key points in the red detail colour, with their coordinates; labels that would collide are left out.
  const placed = [{ x: w - 14, y: ax - 10, w: 14 }, { x: ay + 14, y: 20, w: 14 }]; // the axis names
  for (const d of dots) {
    const cx = X(d.x), cy = Y(d.y);
    p.push(`<circle cx="${n(cx)}" cy="${n(cy)}" r="5" fill="${RED}" stroke="#fff" stroke-width="2"/>`);
    const lab = graphLabel(d.x, d.y), lw = lab.length * 7.4;
    const below = d.kind === 'min' ? cy + 24 < h - 6 : false;
    const lx = Math.min(w - lw / 2 - 8, Math.max(lw / 2 + 8, cx + ((d.kind === 'max' || d.kind === 'min') && Math.abs(cx - ay) > lw / 2 + 6 ? 0 : lw / 2 + 6))), ly = below ? cy + 24 : cy - 13;
    if (ly < 14 || placed.some((q) => Math.abs(q.x - lx) < (q.w + lw) / 2 + 4 && Math.abs(q.y - ly) < 16)) continue;
    placed.push({ x: lx, y: ly, w: lw });
    p.push(text(lx, ly, lab, { color: RED, weight: 700 }));
  }
  // Formulas top left on a quiet plate, then the current value of each letter.
  let ly = 14;
  const plate = [];
  let wide = 0;
  for (const l of legend) {
    if (l.error) { plate.push(text(16, ly + 14, `${l.src}: ${l.error}`, { anchor: 'start', color: RED, halo: false })); ly += 24; wide = Math.max(wide, 260); continue; }
    const t = texSvg(l.tex, { x: 16, y: ly, size: 21, color: l.color });
    plate.push(t.svg); ly += t.h + 9; wide = Math.max(wide, t.w);
  }
  const letters = Object.entries(o.params || {});
  if (letters.length) {
    const s = letters.map(([k, v]) => `${k} = ${minus(engine.formatNumber(v, 4))}`).join(',  ');
    plate.push(text(16, ly + 11, s, { anchor: 'start', halo: false, size: 14, color: '#182742', weight: 700 }));
    ly += 22; wide = Math.max(wide, s.length * 7.8);
  }
  if (plate.length) p.push(`<rect x="8" y="7" width="${n(wide + 18)}" height="${n(ly - 4)}" rx="9" fill="#fff" fill-opacity="0.88"/>`, ...plate);
  return `<svg x="${n(o.x)}" y="${n(o.y)}" width="${n(w)}" height="${n(h)}" viewBox="0 0 ${n(w)} ${n(h)}">${p.join('')}</svg>`;
}

// A view that suits what is being plotted.
export function defaultView(srcs, angle) {
  if (srcs.some((s) => TRIG.test(s))) return angle === 'deg' ? { x0: -360, x1: 360, y0: -3, y1: 3 } : { x0: -2 * Math.PI, x1: 2 * Math.PI, y0: -3, y1: 3 };
  return { x0: -10, x1: 10, y0: -7.5, y1: 7.5 };
}
export function graphObject({ srcs, angle = 'rad', params, x = 0, y = 0, w = 560, h = 420, view, colors = ['#223F86', '#C92026', '#11786F', '#6B3FA0', '#B25B00', '#182742'] }) {
  const letters = {};
  for (const s of srcs) for (const l of engine.graphFunction(s, { angle, params }).letters) letters[l] = Number.isFinite(params?.[l]) ? params[l] : 1;
  return { id: uid('g'), type: 'graph', x: n(x), y: n(y), w, h, fns: srcs.map((src, i) => ({ src, color: colors[i % colors.length] })), params: letters, view: view || defaultView(srcs, angle), angle, points: true };
}
