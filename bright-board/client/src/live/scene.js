// The audience scene: the one board page a host presents, as plain data. It is built from the
// board model, never from the screen, so tools, panels, chat, people, notes and notifications
// cannot end up in it. Every field is copied from an allow-list, and the receiving side cleans
// it again before drawing.
import { FORMS, isForm } from '../../../shared/forms.js';
import { cleanRich, FONTS } from '../../../shared/rich.js';
import { BACKGROUNDS, cleanMaths } from '../../../shared/board-model.js';
import { isBlock, cleanBlock } from '../../../shared/cards.js';

const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const COLOR = /^#[0-9a-f]{3,8}$/i;
const color = (c) => (typeof c === 'string' && COLOR.test(c) ? c : '#223F86');
const n = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const STROKE_TOOLS = ['pen', 'pencil', 'marker', 'brush', 'highlighter'];
const SHAPE_KINDS = ['line', 'arrow', 'rect', 'ellipse', 'triangle', 'polygon', 'arc', 'form'];
export { BACKGROUNDS };

function points(list, max = 6000) {
  const out = [];
  for (const p of (Array.isArray(list) ? list : []).slice(0, max)) {
    if (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) out.push([r1(p[0]), r1(p[1]), r2(n(p[2], 0.5))]);
  }
  return out;
}

function cleanShape(sh) {
  if (!sh || typeof sh !== 'object' || !SHAPE_KINDS.includes(sh.kind)) return null;
  if (sh.kind === 'form' && !(isForm(sh.form) && FORMS[sh.form].draw && [sh.x, sh.y, sh.w, sh.h].every(Number.isFinite))) return null;
  const out = { kind: sh.kind, ...(isForm(sh.form) ? { form: sh.form } : {}), ...(sh.dash === true ? { dash: true } : {}) };
  for (const [k, v] of Object.entries(sh)) {
    if (k === 'kind') continue;
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = r1(v);
    else if (typeof v === 'string' && /^(start|end|both|none)$/.test(v)) out[k] = v;
    else if (Array.isArray(v)) out[k] = v.slice(0, 64).map((q) => (Array.isArray(q) ? [r1(n(q[0])), r1(n(q[1]))] : q && typeof q === 'object' ? { x: r1(n(q.x)), y: r1(n(q.y)) } : null)).filter(Boolean);
    else if (v && typeof v === 'object' && Number.isFinite(v.x) && Number.isFinite(v.y)) out[k] = { x: r1(v.x), y: r1(v.y) };
  }
  return out;
}

// One object, reduced to what drawing needs. Unknown types are dropped.
export function cleanObject(o) {
  if (!o || typeof o !== 'object' || typeof o.id !== 'string') return null;
  const id = o.id.slice(0, 64);
  if (o.type === 'stroke') {
    return { id, type: 'stroke', tool: STROKE_TOOLS.includes(o.tool) ? o.tool : 'pen', color: color(o.color), width: Math.min(200, Math.max(0.5, n(o.width, 4))), opacity: Math.min(1, Math.max(0.05, n(o.opacity, 1))), points: points(o.points) };
  }
  if (o.type === 'shape') {
    const shape = cleanShape(o.shape);
    return shape && { id, type: 'shape', shape, color: color(o.color), width: Math.min(200, Math.max(0.5, n(o.width, 4))) };
  }
  if (o.type === 'text') {
    const rich = cleanRich(o.rich);
    return { id, type: 'text', x: r1(n(o.x)), y: r1(n(o.y)), text: String(o.text ?? '').slice(0, 5000), size: Math.min(400, Math.max(4, n(o.size, 32))), color: color(o.color), font: Object.hasOwn(FONTS, o.font) ? o.font : 'hand', ...(rich ? { rich } : {}) };
  }
  if (o.type === 'image' && typeof o.media === 'string') {
    return { id, type: 'image', media: o.media.slice(0, 128), x: r1(n(o.x)), y: r1(n(o.y)), w: r1(Math.max(1, n(o.w, 1))), h: r1(Math.max(1, n(o.h, 1))) };
  }
  if (o.type === 'math' || o.type === 'graph') return cleanMaths(o, id, color(o.color));
  // Where a quotation is from is shown to everyone; its address stays with the board.
  if (isBlock(o)) { const b = cleanBlock(o, id); if (b) delete b.url; return b; }
  return null;
}

// The area of the page the presenter is looking at, in page units.
export function frameOf(view, size) {
  const z = view?.zoom || 1;
  return { x: r1(-(view?.x || 0) / z), y: r1(-(view?.y || 0) / z), w: r1(Math.max(1, size.width) / z), h: r1(Math.max(1, size.height) / z) };
}

export function cleanFrame(f) {
  return f && [f.x, f.y, f.w, f.h].every(Number.isFinite) && f.w > 0 && f.h > 0 ? { x: f.x, y: f.y, w: f.w, h: f.h } : null;
}

// Only whiteboard panes are presented in this build.
export function buildScene(pane) {
  if (!pane || pane.type !== 'board') return null;
  const page = pane.pages[pane.page];
  return {
    v: 1,
    pane: { id: pane.id, title: String(pane.title || 'Whiteboard').slice(0, 120) },
    page: { id: page.id, index: pane.page, count: pane.pages.length, background: BACKGROUNDS.includes(page.background) ? page.background : 'plain' },
    objects: page.objects.map(cleanObject).filter(Boolean),
  };
}

// The receiving side: anything from the network is cleaned before it is drawn.
export function cleanScene(sc) {
  if (!sc || typeof sc !== 'object' || !Array.isArray(sc.objects)) return null;
  return {
    pane: { title: String(sc.pane?.title || 'Whiteboard').slice(0, 120) },
    page: { index: Math.max(0, n(sc.page?.index)), count: Math.max(1, n(sc.page?.count, 1)), background: BACKGROUNDS.includes(sc.page?.background) ? sc.page.background : 'plain' },
    objects: sc.objects.slice(0, 20000).map(cleanObject).filter(Boolean),
  };
}

export const mediaHashes = (scene) => [...new Set((scene?.objects || []).filter((o) => o.type === 'image').map((o) => o.media))];
