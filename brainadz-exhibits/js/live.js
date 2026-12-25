// The visitor's own brand name and colour, shared by every picture on the site.
export const COLOURS = [['#c82026', 'Red'], ['#193175', 'Navy'], ['#1f5f4a', 'Green'], ['#b0692a', 'Copper'], ['#2b2e35', 'Graphite'], ['#6a2f62', 'Plum']];
export const live = { brand: 'Your Brand', colour: '#c82026', typed: '' };
const subs = new Set();
export const onLive = (fn) => (subs.add(fn), fn);
export function setLive(o) {
  if ('typed' in o) o.brand = o.typed.trim().slice(0, 22) || 'Your Brand';
  const same = Object.keys(o).every((k) => live[k] === o[k]);
  if (same) return;
  Object.assign(live, o);
  try { sessionStorage.setItem('bx-live', JSON.stringify({ typed: live.typed, colour: live.colour })); } catch {}
  subs.forEach((f) => f(live));
}
try {
  const v = JSON.parse(sessionStorage.getItem('bx-live') || 'null');
  if (v && COLOURS.some((c) => c[0] === v.colour)) Object.assign(live, { typed: String(v.typed || ''), colour: v.colour, brand: String(v.typed || '').trim().slice(0, 22) || 'Your Brand' });
} catch {}
