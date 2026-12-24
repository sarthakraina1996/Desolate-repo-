// What an object on the board is, in a few words: read out when someone moves through a board with
// the keyboard or a screen reader.
import { FORMS, isForm } from './forms.js';
const SHAPE = { line: 'Line', arrow: 'Arrow', ellipse: 'Ellipse', rect: 'Rectangle', arc: 'Arc', polygon: 'Polygon' };
const short = (s) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > 120 ? `${t.slice(0, 119)}…` : t; };

export function describeObject(o) {
  switch (o?.type) {
    case 'text': return `Text: ${short(o.text)}`;
    case 'card': return `Card: ${short(o.text) || 'empty'}${o.owner ? `, for ${o.owner}` : ''}${o.due ? `, due ${o.due}` : ''}${o.status ? `, ${o.status}` : ''}`;
    case 'zone': return `Column: ${short(o.title) || 'no title'}`;
    case 'link': return 'Connecting line';
    case 'math': return `Equation: ${short(o.src || o.tex)}`;
    case 'graph': return `Graph of ${short((o.fns || []).map((f) => f.src).join(' and ')) || 'nothing yet'}`;
    case 'image': return 'Picture';
    case 'shape': { const s = o.shape || {}; if (isForm(s.form)) return FORMS[s.form].name; if (s.dash) return 'Dashed line'; if (s.head === 'both') return 'Two-way arrow'; return s.kind === 'ellipse' && Math.abs(s.rx - s.ry) < 1 ? 'Circle' : SHAPE[s.kind] || 'Shape'; }
    case 'stroke': return o.tool === 'highlighter' ? 'Highlighting' : 'Handwriting or drawing';
    default: return 'Object';
  }
}

// ---------- what to look for ----------
const SIDES = { 3: 'Triangle', 4: 'Quadrilateral', 5: 'Pentagon', 6: 'Hexagon', 7: 'Heptagon', 8: 'Octagon' };
const near = (a, b) => Math.abs(a - b) <= 0.03 * Math.max(Math.abs(a), Math.abs(b), 1);
function shapeName(o) {
  const s = o.shape || {};
  if (s.kind === 'ellipse') return near(s.rx, s.ry) ? 'Circle' : 'Ellipse';
  if (s.kind === 'rect') return near(s.w, s.h) ? 'Square' : 'Rectangle';
  if (s.kind === 'polygon' && !isForm(s.form)) return SIDES[s.points?.length] || 'Polygon';
  return describeObject(o).split(',')[0];
}
const WORDS = { text: (o) => o.text, card: (o) => o.text, zone: (o) => o.title, math: (o) => o.src || o.tex, graph: (o) => `graph of ${(o.fns || []).map((f) => (/=/.test(f.src) ? f.src : `y = ${f.src}`)).join(' and ')}` };
// The words to search for when these objects are selected: what is written, or else the names of the
// shapes. Handwriting has no words until it is read, and a picture has none of its own.
export function searchWords(objects) {
  const list = objects.map((o) => WORDS[o.type]?.(o)).filter((t) => t && t.trim());
  const found = list.length ? list : [...new Set(objects.filter((o) => o.type === 'shape').map(shapeName))];
  return found.join(' ').replace(/\s+/g, ' ').trim();
}
