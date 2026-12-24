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
