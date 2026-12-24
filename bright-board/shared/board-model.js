// Board data model and edit operations. The same operations drive undo/redo, the local journal
// (replayed after an interruption) and, later, collaborative sync.
//
// Board:  { id, title, workspace, createdAt, updatedAt, seq, layout, panes[] }
// Pane:   board    { id, type:'board', title, page, pages:[{ id, background, objects[] }] }
//         pdf      { id, type:'pdf', title, source, page, pageCount, annotations:{ [page]: objects[] } }
//         image    { id, type:'image', title, source, annotations:{ 0: objects[] } }
//         workbook { id, type:'workbook', title, source, sheet, selection }
// Object: stroke { id, type:'stroke', tool, color, width, opacity, points:[[x,y,pressure,t]] }
//         shape  { id, type:'shape', shape, color, width, raw? }   raw = the original stroke
//         text   { id, type:'text', x, y, text, size, color, font, rich? }   rich: see rich.js
//         image  { id, type:'image', x, y, w, h, media }
//         math   { id, type:'math', x, y, w, h, size, color, src, tex, mark? }  typeset maths; src is
//                the plain text it came from, mark 'ok'|'bad' is a check of the working
//         graph  { id, type:'graph', x, y, w, h, fns:[{ src, color }], params:{ a:1 }, view, angle, points }
//         card, zone, link: see cards.js

import { arcPoints } from './shapes.js';
import { FORMS, isForm } from './forms.js';
import { isBlock, cleanBlock, blockBounds, moveBlock } from './cards.js';

export { BACKGROUNDS } from './paper.js';
import { cleanRich, plain, richBounds, FONTS } from './rich.js';
export const TOOLS = ['pen', 'pencil', 'fountain', 'marker', 'highlighter'];
export const PANE_TYPES = ['board', 'pdf', 'image', 'workbook', 'document', 'slides', 'drawing', 'model', 'sim', 'game', 'empty'];
const INKED = ['pdf', 'image', 'document', 'slides', 'drawing']; // files with a layer of notes over them

export const uid = (p = 'o') => `${p}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;

export function newPage(background = 'plain') {
  return { id: uid('pg'), background, objects: [] };
}
export function newBoardPane(title = 'Whiteboard') {
  return { id: uid('pane'), type: 'board', title, page: 0, pages: [newPage()] };
}

export function newBoard({ title = 'Untitled board', workspace = 'education', layout = 'single', owner } = {}) {
  const now = new Date().toISOString();
  const panes = [newBoardPane()];
  return {
    id: uid('bb'), title, workspace, owner, createdAt: now, updatedAt: now, seq: 0,
    layout: { kind: layout, ratio: 0.5, active: panes[0].id, maximised: null, order: panes.map((p) => p.id) },
    panes,
  };
}

// Where a pane keeps the objects for its current page.
export function layerOf(pane, page = pane.page) {
  if (pane.type === 'board') return pane.pages[page]?.objects;
  if (INKED.includes(pane.type)) {
    pane.annotations ||= {};
    return (pane.annotations[page] ||= []);
  }
  return null;
}

// ---------- operations ----------
// { kind:'add', pane, page, objects }
// { kind:'batch', pane, ops }  several edits to different objects as one step
// { kind:'remove', pane, page, ids }  (stores removed objects + positions for undo)
// { kind:'replace', pane, page, remove:[ids], add:[objects] }
// { kind:'update', pane, page, before:[objects], after:[objects] }
// { kind:'page.add', pane, index, page } / { kind:'page.remove', pane, index, page }
// { kind:'page.background', pane, index, before, after }
export function apply(board, op) {
  const pane = board.panes.find((p) => p.id === op.pane);
  if (!pane) return board;
  switch (op.kind) {
    case 'add': {
      const layer = layerOf(pane, op.page);
      if (layer) layer.splice(op.at ?? layer.length, 0, ...op.objects.map(clone));
      break;
    }
    case 'remove': {
      const layer = layerOf(pane, op.page);
      if (layer) removeIds(layer, op.ids);
      break;
    }
    case 'replace': {
      const layer = layerOf(pane, op.page);
      if (!layer) break;
      const at = layer.findIndex((o) => op.remove.includes(o.id));
      removeIds(layer, op.remove);
      layer.splice(at < 0 ? layer.length : at, 0, ...op.add.map(clone));
      break;
    }
    case 'update': {
      const layer = layerOf(pane, op.page);
      if (!layer) break;
      for (const o of op.after) {
        const i = layer.findIndex((x) => x.id === o.id);
        if (i >= 0) layer[i] = clone(o);
      }
      break;
    }
    case 'page.add':
      pane.pages.splice(op.index, 0, clone(op.page));
      pane.page = op.index;
      break;
    case 'page.remove':
      pane.pages.splice(op.index, 1);
      pane.page = Math.min(pane.page, pane.pages.length - 1);
      break;
    case 'page.background':
      pane.pages[op.index].background = op.after;
      break;
    case 'page.move': {
      const [pg] = pane.pages.splice(op.from, 1);
      pane.pages.splice(op.to, 0, pg);
      pane.page = op.to;
      break;
    }
    default:
      break;
  }
  return board;
}

// The operation that undoes op (computed against the board before op is applied).
export function inverse(board, op) {
  const pane = board.panes.find((p) => p.id === op.pane);
  switch (op.kind) {
    case 'batch': return { kind: 'batch', pane: op.pane, page: op.page, ops: op.ops.map((o) => inverse(board, o)).reverse() };
    case 'add': return { kind: 'remove', pane: op.pane, page: op.page, ids: op.objects.map((o) => o.id) };
    case 'remove': {
      const layer = layerOf(pane, op.page) || [];
      return { kind: 'restore', pane: op.pane, page: op.page, items: layer.map((o, i) => [i, o]).filter(([, o]) => op.ids.includes(o.id)).map(([i, o]) => ({ index: i, object: clone(o) })) };
    }
    case 'replace': {
      const layer = layerOf(pane, op.page) || [];
      return { kind: 'replace', pane: op.pane, page: op.page, remove: op.add.map((o) => o.id), add: layer.filter((o) => op.remove.includes(o.id)).map(clone) };
    }
    case 'update': return { kind: 'update', pane: op.pane, page: op.page, before: op.after, after: op.before };
    case 'page.add': return { kind: 'page.remove', pane: op.pane, index: op.index };
    case 'page.remove': return { kind: 'page.add', pane: op.pane, index: op.index, page: clone(pane.pages[op.index]) };
    case 'page.background': return { ...op, before: op.after, after: op.before };
    case 'page.move': return { kind: 'page.move', pane: op.pane, from: op.to, to: op.from };
    case 'restore': return { kind: 'remove', pane: op.pane, page: op.page, ids: op.items.map((x) => x.object.id) };
    default: return null;
  }
}

// 'restore' puts removed objects back at their original stacking positions.
const baseApply = apply;
export function applyOp(board, op) {
  if (op.kind === 'batch') { for (const o of op.ops) applyOp(board, o); return board; }
  if (op.kind === 'restore') {
    const pane = board.panes.find((p) => p.id === op.pane);
    const layer = pane && layerOf(pane, op.page);
    if (layer) for (const { index, object } of [...op.items].sort((a, b) => a.index - b.index)) layer.splice(Math.min(index, layer.length), 0, clone(object));
    return board;
  }
  return baseApply(board, op);
}

function removeIds(layer, ids) {
  const set = new Set(ids);
  for (let i = layer.length - 1; i >= 0; i--) if (set.has(layer[i].id)) layer.splice(i, 1);
}
export const clone = (o) => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

// ---------- validation of untrusted data (imports) ----------
const COLOR = /^#[0-9a-f]{6}$/i;
const num = (v, min = -1e7, max = 1e7) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const id = (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : uid());

export function cleanObject(o) {
  if (!o || typeof o !== 'object') return null;
  const color = COLOR.test(o.color) ? o.color.toUpperCase() : '#223F86';
  if (o.type === 'stroke') {
    if (!Array.isArray(o.points) || o.points.length > 200000) return null;
    const points = [];
    for (const p of o.points) {
      if (!Array.isArray(p)) continue;
      const x = num(p[0]), y = num(p[1]);
      if (x === null || y === null) continue;
      points.push([x, y, num(p[2], 0, 1) ?? 0.5, num(p[3], 0, 1e12) ?? 0]);
    }
    if (!points.length) return null;
    return {
      id: id(o.id), type: 'stroke', tool: TOOLS.includes(o.tool) ? o.tool : 'pen', color,
      width: num(o.width, 0.5, 200) ?? 4, opacity: num(o.opacity, 0.05, 1) ?? 1, points,
    };
  }
  if (o.type === 'shape') {
    const s = cleanShape(o.shape);
    if (!s) return null;
    return { id: id(o.id), type: 'shape', shape: s, color, width: num(o.width, 0.5, 200) ?? 4, raw: o.raw ? cleanObject(o.raw) : undefined };
  }
  if (o.type === 'text') {
    const x = num(o.x), y = num(o.y);
    if (x === null || y === null) return null;
    const rich = cleanRich(o.rich);
    return { id: id(o.id), type: 'text', x, y, text: rich ? plain(rich.paras) : str(o.text, 5000), size: num(o.size, 6, 400) ?? 28, color, font: Object.hasOwn(FONTS, o.font) ? o.font : 'hand', ...(rich ? { rich } : {}) };
  }
  if (o.type === 'image') {
    const vals = ['x', 'y', 'w', 'h'].map((k) => num(o[k]));
    if (vals.some((v) => v === null) || !/^[a-f0-9]{64}$/.test(o.media || '')) return null;
    const [x, y, w, h] = vals;
    return { id: id(o.id), type: 'image', x, y, w, h, media: o.media };
  }
  if (o.type === 'math' || o.type === 'graph') return cleanMaths(o, id(o.id), color);
  if (isBlock(o)) return cleanBlock(o, id(o.id));
  return null;
}

// Maths and graphs, shared by imports and the live scene: numbers in range, text cut to length.
// The text is only ever read by the maths engine's allow-list and by the typesetter.
export function cleanMaths(o, objectId, color) {
  const [x, y, w, h] = ['x', 'y', 'w', 'h'].map((k) => num(o[k]));
  if ([x, y, w, h].some((v) => v === null) || w <= 0 || h <= 0) return null;
  if (o.type === 'math') {
    const tex = str(o.tex, 4000);
    if (!tex.trim()) return null;
    const out = { id: objectId, type: 'math', x, y, w, h, size: num(o.size, 6, 400) ?? 36, color, src: str(o.src, 1200), tex };
    if (o.mark === 'ok' || o.mark === 'bad') out.mark = o.mark;
    return out;
  }
  const v = o.view || {};
  const view = { x0: num(v.x0, -1e6, 1e6) ?? -10, x1: num(v.x1, -1e6, 1e6) ?? 10, y0: num(v.y0, -1e6, 1e6) ?? -10, y1: num(v.y1, -1e6, 1e6) ?? 10 };
  if (!(view.x1 - view.x0 > 1e-6) || !(view.y1 - view.y0 > 1e-6)) return null;
  const fns = (Array.isArray(o.fns) ? o.fns : []).slice(0, 6).map((f) => ({ src: str(f?.src, 300), color: COLOR.test(f?.color) ? f.color.toUpperCase() : '#223F86' })).filter((f) => f.src.trim());
  const params = {};
  for (const [k, p] of Object.entries(o.params && typeof o.params === 'object' ? o.params : {}).slice(0, 12)) if (/^[A-Za-z]{1,8}$/.test(k) && num(p, -1e6, 1e6) !== null) params[k] = p;
  return { id: objectId, type: 'graph', x, y, w, h, fns, params, view, angle: o.angle === 'deg' ? 'deg' : 'rad', points: o.points !== false };
}

function cleanShape(s) {
  if (!s || typeof s !== 'object') return null;
  if (s.kind === 'line' || s.kind === 'arrow') {
    const v = ['x1', 'y1', 'x2', 'y2'].map((k) => num(s[k]));
    if (v.some((x) => x === null)) return null;
    return { kind: s.kind, x1: v[0], y1: v[1], x2: v[2], y2: v[3], head: ['start', 'end', 'both'].includes(s.head) ? s.head : s.kind === 'arrow' ? 'end' : undefined, ...(s.dash === true && s.kind === 'line' ? { dash: true } : {}) };
  }
  if (s.kind === 'ellipse') {
    const v = ['cx', 'cy', 'rx', 'ry'].map((k) => num(s[k]));
    if (v.some((x) => x === null)) return null;
    return { kind: 'ellipse', cx: v[0], cy: v[1], rx: Math.abs(v[2]), ry: Math.abs(v[3]), rotation: num(s.rotation, -360, 360) ?? 0 };
  }
  if (s.kind === 'rect') {
    const v = ['cx', 'cy', 'w', 'h'].map((k) => num(s[k]));
    if (v.some((x) => x === null)) return null;
    return { kind: 'rect', cx: v[0], cy: v[1], w: Math.abs(v[2]), h: Math.abs(v[3]), rotation: num(s.rotation, -360, 360) ?? 0 };
  }
  if (s.kind === 'arc') {
    const v = ['cx', 'cy', 'r', 'start', 'sweep'].map((k) => num(s[k]));
    if (v.some((x) => x === null) || !(v[2] > 0)) return null;
    return { kind: 'arc', cx: v[0], cy: v[1], r: v[2], start: v[3] % 360, sweep: Math.max(-360, Math.min(360, v[4])) };
  }
  if (s.kind === 'form') {
    const v = ['x', 'y', 'w', 'h'].map((k) => num(s[k]));
    if (v.some((x) => x === null) || !isForm(s.form) || !FORMS[s.form].draw) return null;
    return { kind: 'form', form: s.form, x: v[0], y: v[1], w: Math.max(1, Math.abs(v[2])), h: Math.max(1, Math.abs(v[3])) };
  }
  if (s.kind === 'polygon' && Array.isArray(s.points) && s.points.length >= 3 && s.points.length <= 64) {
    const pts = s.points.map((p) => [num(p?.[0]), num(p?.[1])]);
    if (pts.some(([x, y]) => x === null || y === null)) return null;
    return { kind: 'polygon', points: pts, ...(isForm(s.form) && FORMS[s.form].poly ? { form: s.form } : {}) };
  }
  return null;
}

export function objectBounds(o) {
  if (isBlock(o)) return blockBounds(o);
  if (o.type === 'stroke') {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const [x, y] of o.points) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; }
    const pad = o.width / 2;
    return { x: a - pad, y: b - pad, w: c - a + 2 * pad, h: d - b + 2 * pad };
  }
  if (o.type === 'text' && o.rich) return richBounds(o);
  if (o.type === 'text') {
    const lines = String(o.text).split('\n');
    const w = Math.max(...lines.map((l) => l.length)) * o.size * 0.5;
    return { x: o.x, y: o.y - o.size, w, h: lines.length * o.size * 1.2 };
  }
  if (o.type === 'image' || o.type === 'math' || o.type === 'graph') return { x: o.x, y: o.y, w: o.w, h: o.h };
  if (o.type === 'shape') {
    const s = o.shape;
    if (s.kind === 'line' || s.kind === 'arrow') return { x: Math.min(s.x1, s.x2), y: Math.min(s.y1, s.y2), w: Math.abs(s.x2 - s.x1), h: Math.abs(s.y2 - s.y1) };
    const a = ((s.rotation || 0) * Math.PI) / 180, c = Math.abs(Math.cos(a)), z = Math.abs(Math.sin(a));
    if (s.kind === 'ellipse') { const p = Math.hypot(s.rx * c, s.ry * z), q = Math.hypot(s.rx * z, s.ry * c); return { x: s.cx - p, y: s.cy - q, w: 2 * p, h: 2 * q }; }
    if (s.kind === 'rect') { const w = s.w * c + s.h * z, h = s.w * z + s.h * c; return { x: s.cx - w / 2, y: s.cy - h / 2, w, h }; }
    if (s.kind === 'arc') {
      const pts = arcPoints(s, 72);
      const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
      return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    }
    if (s.kind === 'form') return { x: s.x, y: s.y, w: s.w, h: s.h };
    if (s.kind === 'polygon') {
      const xs = s.points.map((p) => p[0]), ys = s.points.map((p) => p[1]);
      return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    }
  }
  return { x: 0, y: 0, w: 0, h: 0 };
}

// Moves or scales an object; used by the selection handles.
export function transformObject(o, { dx = 0, dy = 0, sx = 1, sy = 1, ox = 0, oy = 0 }) {
  const X = (x) => ox + (x - ox) * sx + dx;
  const Y = (y) => oy + (y - oy) * sy + dy;
  if (isBlock(o)) return moveBlock(o, X, Y, sx, sy);
  const c = clone(o);
  if (c.type === 'stroke') c.points = c.points.map(([x, y, p, t]) => [X(x), Y(y), p, t]);
  else if (c.type === 'text') { c.x = X(c.x); c.y = Y(c.y); c.size = Math.max(6, c.size * Math.sqrt(Math.abs(sx * sy))); }
  else if (c.type === 'math') { const k = Math.max(0.05, Math.min(Math.abs(sx), Math.abs(sy))); c.x = X(c.x); c.y = Y(c.y); c.size *= k; c.w *= k; c.h *= k; }
  else if (c.type === 'graph') { c.x = X(c.x); c.y = Y(c.y); c.w = Math.max(80, c.w * Math.abs(sx)); c.h = Math.max(80, c.h * Math.abs(sy)); }
  else if (c.type === 'image') { c.x = X(c.x); c.y = Y(c.y); c.w *= sx; c.h *= sy; }
  else if (c.type === 'shape') {
    const s = c.shape;
    if (s.kind === 'line' || s.kind === 'arrow') { s.x1 = X(s.x1); s.y1 = Y(s.y1); s.x2 = X(s.x2); s.y2 = Y(s.y2); }
    else if (s.kind === 'ellipse') { s.cx = X(s.cx); s.cy = Y(s.cy); s.rx *= Math.abs(sx); s.ry *= Math.abs(sy); }
    else if (s.kind === 'rect') { s.cx = X(s.cx); s.cy = Y(s.cy); s.w *= Math.abs(sx); s.h *= Math.abs(sy); }
    else if (s.kind === 'arc') { s.cx = X(s.cx); s.cy = Y(s.cy); s.r *= Math.sqrt(Math.abs(sx * sy)); }
    else if (s.kind === 'form') { s.x = X(s.x); s.y = Y(s.y); s.w = Math.max(1, s.w * Math.abs(sx)); s.h = Math.max(1, s.h * Math.abs(sy)); }
    else if (s.kind === 'polygon') s.points = s.points.map(([x, y]) => [X(x), Y(y)]);
    if (c.raw) c.raw = transformObject(c.raw, { dx, dy, sx, sy, ox, oy });
  }
  return c;
}
