// What a whiteboard page is made of: a surface and a pattern printed on it. A page stores one word,
// such as "dots" (on white), "midnight" (plain) or "green-graph", so every combination is a valid page.
import { QUICK_COLOURS, CHALK_COLOURS, contrast, hexToHsv, hsvToHex } from './color.js';

export const SURFACES = {
  white: { label: 'White', bg: '#FFFFFF', line: '#C3CDE0', dark: false },
  cream: { label: 'Cream', bg: '#FDF7E7', line: '#DCCFAE', dark: false },
  green: { label: 'Chalk green', bg: '#133F39', line: '#3F6F67', dark: true },
  midnight: { label: 'Midnight', bg: '#061427', line: '#2C4166', dark: true },
};
export const PATTERNS = { plain: 'Plain', dots: 'Dots', squared: 'Squared', ruled: 'Ruled', graph: 'Graph, cm', isometric: 'Isometric', music: 'Music' };

// On white a page is named by its pattern alone, as it always was; elsewhere a plain page by its surface.
export const paperName = (surface, pattern) => (surface === 'white' ? pattern : pattern === 'plain' ? surface : `${surface}-${pattern}`);
export const BACKGROUNDS = [
  'dots', 'plain', 'squared', 'ruled', 'graph', 'isometric', 'music',
  ...Object.keys(SURFACES).slice(1).flatMap((s) => Object.keys(PATTERNS).map((p) => paperName(s, p))),
];

const parsed = new Map(BACKGROUNDS.map((b) => {
  const [a, c] = b.split('-');
  const surface = SURFACES[a] ? a : 'white', pattern = c || (SURFACES[a] ? 'plain' : a);
  return [b, Object.freeze({ name: b, surface, pattern, ...SURFACES[surface], ...(b === 'ruled' ? { line: '#CFDAF0' } : {}) })];
}));
// Anything unknown is plain white paper.
export const paperOf = (background) => parsed.get(background) || parsed.get('plain');

const up = (c) => String(c || '').toUpperCase();
const at = (list, c) => list.findIndex((q) => q.hex === up(c));

// Ink as it is seen on this paper. A board keeps the colour that was written; on a dark surface the
// four pens become their chalks and other dark inks are lightened until they can be read, and the
// chalks turn back into pens on white. Putting the page back brings back exactly what was there.
export function inkOn(color, dark) {
  if (!dark) { const i = at(CHALK_COLOURS, color); return i < 0 ? color : QUICK_COLOURS[i].hex; }
  const i = at(QUICK_COLOURS, color);
  if (i >= 0) return CHALK_COLOURS[i].hex;
  if ((contrast(color, SURFACES.midnight.bg) || 21) >= 5) return color;
  const { h, s } = hexToHsv(color);
  return s < 0.25 ? CHALK_COLOURS[0].hex : hsvToHex({ h, s: Math.min(s, 0.5), v: 1 });
}

// The same object as it looks on this paper: itself when nothing changes, else one lasting copy, so
// that what is drawn from it can be kept.
const copies = new WeakMap();
export function onPaper(o, dark) {
  let patch = null;
  if (o.type === 'zone') patch = dark ? { solid: true } : null; // its tint is for white paper: here it covers what is under it
  else if (!['card', 'graph', 'image'].includes(o.type)) { // those bring their own paper with them
    const color = o.color ? inkOn(o.color, dark) : o.color;
    if (color !== o.color || (dark && (o.tool === 'highlighter' || o.rich))) patch = { color, dark };
  }
  if (!patch) return o;
  let c = copies.get(o);
  if (!c) copies.set(o, (c = {}));
  return (c[dark ? 'd' : 'l'] ||= { ...o, ...patch });
}
