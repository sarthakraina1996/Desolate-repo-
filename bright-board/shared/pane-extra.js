// What a pane remembers beyond its file and notes: hidden layers or parts, a measured scale, pinned
// comments on a model, and which built-in model or simulation it shows. Everything is checked, as
// boards arrive from other people.
import { cleanGame, missing } from './games.js';
export const LENGTH_UNITS = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };
const num = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e9;
const SLUG = /^[a-z][a-z0-9-]{0,29}$/;

export function cleanExtra(p) {
  const o = {};
  if (Array.isArray(p.hidden)) { const h = p.hidden.filter((x) => typeof x === 'string').map((x) => x.slice(0, 200)).slice(0, 5000); if (h.length) o.hidden = h; }
  if (p.scale && num(p.scale.k) && p.scale.k > 0 && LENGTH_UNITS[p.scale.unit]) o.scale = { k: p.scale.k, unit: p.scale.unit, ...(Number.isInteger(p.scale.page) && p.scale.page > 0 ? { page: p.scale.page } : {}) };
  if (Array.isArray(p.pins)) {
    const pins = p.pins.filter((x) => x && num(x.x) && num(x.y) && num(x.z)).slice(0, 200).map((x, i) => ({ id: /^[A-Za-z0-9_-]{1,64}$/.test(x.id) ? x.id : `pin${i}`, x: x.x, y: x.y, z: x.z, text: String(x.text || '').slice(0, 500) }));
    if (pins.length) o.pins = pins;
  }
  if (p.upright === true) o.upright = true;
  if (SLUG.test(p.builtin || '')) o.builtin = p.builtin;
  if (SLUG.test(p.sim || '')) o.sim = p.sim;
  if (p.game) { const g = cleanGame(p.game); if (g && !missing(g)) o.game = g; }
  if (p.params && typeof p.params === 'object' && !Array.isArray(p.params)) {
    o.params = {};
    for (const [k, v] of Object.entries(p.params).slice(0, 30)) if (/^[a-z][A-Za-z0-9]{0,24}$/.test(k) && k !== 'constructor' && (num(v) || typeof v === 'boolean' || (typeof v === 'string' && v.length <= 40))) o.params[k] = v;
  }
  return o;
}
