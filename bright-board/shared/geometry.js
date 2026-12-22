// Plane geometry for the ruler, protractor and compass: which points a construction can catch on
// (ends, centres, corners and crossings) and how the instruments measure. Board units; angles in
// degrees, anticlockwise from the right as in a school protractor, unless a name says "screen".
import { CM } from './units.js';

export const toCm = (units) => units / CM;
export const cmText = (units) => `${(Math.round(toCm(units) * 10) / 10).toFixed(1)} cm`;
const RAD = Math.PI / 180;
export const polar = (x, y, r, screenDeg) => ({ x: x + r * Math.cos(screenDeg * RAD), y: y + r * Math.sin(screenDeg * RAD) });
export const screenAngle = (x1, y1, x2, y2) => Math.atan2(y2 - y1, x2 - x1) / RAD;
export const norm360 = (d) => ((d % 360) + 360) % 360;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Straight edges and circles in a list of board objects.
export function primitives(objects) {
  const lines = [], circles = [], points = [];
  for (const o of objects || []) {
    if (o.type !== 'shape') continue;
    const s = o.shape;
    if (s.kind === 'line' || s.kind === 'arrow') { lines.push([{ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }]); }
    else if (s.kind === 'polygon') s.points.forEach(([x, y], i) => { const [x2, y2] = s.points[(i + 1) % s.points.length]; lines.push([{ x, y }, { x: x2, y: y2 }]); });
    else if (s.kind === 'rect') {
      const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const u = (a * s.w) / 2, v = (b * s.h) / 2, r = (s.rotation || 0) * RAD; return { x: s.cx + u * Math.cos(r) - v * Math.sin(r), y: s.cy + u * Math.sin(r) + v * Math.cos(r) }; });
      c.forEach((p, i) => lines.push([p, c[(i + 1) % 4]]));
    } else if (s.kind === 'ellipse') {
      points.push({ x: s.cx, y: s.cy, kind: 'centre' });
      if (Math.abs(s.rx - s.ry) <= 0.02 * Math.max(s.rx, s.ry)) circles.push({ x: s.cx, y: s.cy, r: (s.rx + s.ry) / 2 });
    } else if (s.kind === 'arc') {
      points.push({ x: s.cx, y: s.cy, kind: 'centre' });
      circles.push({ x: s.cx, y: s.cy, r: s.r, start: s.start, sweep: s.sweep });
      if (Math.abs(s.sweep) < 359) for (const a of [s.start, s.start + s.sweep]) points.push({ ...polar(s.cx, s.cy, s.r, a), kind: 'end' });
    }
  }
  for (const [a, b] of lines) points.push({ ...a, kind: 'end' }, { ...b, kind: 'end' });
  return { lines, circles, points };
}

const onArc = (c, p) => {
  if (c.sweep === undefined || Math.abs(c.sweep) >= 359.9) return true;
  const from = c.sweep > 0 ? c.start : c.start + c.sweep;
  const a = norm360(screenAngle(c.x, c.y, p.x, p.y) - from);
  return a <= Math.abs(c.sweep) + 0.5 || a >= 359.5;
};
const onSegment = ([a, b], p, tol) => {
  const l = dist(a, b) || 1;
  const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (l * l);
  return t >= -tol / l && t <= 1 + tol / l;
};
export function crossLines([a, b], [c, d]) {
  const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
  if (Math.abs(den) < 1e-9 * dist(a, b) * dist(c, d)) return [];
  const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den;
  return [{ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }];
}
export function crossLineCircle([a, b], c) {
  const l = dist(a, b);
  if (!l) return [];
  const ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
  const t = (c.x - a.x) * ux + (c.y - a.y) * uy;
  const h = Math.hypot(a.x + t * ux - c.x, a.y + t * uy - c.y);
  if (h > c.r) return [];
  const k = Math.sqrt(c.r * c.r - h * h);
  return (k < 1e-6 ? [t] : [t - k, t + k]).map((q) => ({ x: a.x + q * ux, y: a.y + q * uy }));
}
export function crossCircles(p, q) {
  const d = dist(p, q);
  if (d < 1e-9 || d > p.r + q.r || d < Math.abs(p.r - q.r)) return [];
  const a = (p.r * p.r - q.r * q.r + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, p.r * p.r - a * a));
  const mx = p.x + (a * (q.x - p.x)) / d, my = p.y + (a * (q.y - p.y)) / d;
  const ox = (-(q.y - p.y) * h) / d, oy = ((q.x - p.x) * h) / d;
  return h < 1e-6 ? [{ x: mx, y: my }] : [{ x: mx + ox, y: my + oy }, { x: mx - ox, y: my - oy }];
}

// The construction point nearest to p within reach. Crossings are worked out only for what
// passes close to p, so this stays quick on a full page.
export function snapPoint(objects, p, reach) {
  const { lines, circles, points } = Array.isArray(objects) ? primitives(objects) : objects;
  const nl = lines.filter(([a, b]) => { const l = dist(a, b) || 1; const d = Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / l; return d <= reach && onSegment([a, b], p, reach); }).slice(0, 24);
  const nc = circles.filter((c) => Math.abs(dist(c, p) - c.r) <= reach).slice(0, 24);
  const cand = [...points];
  for (let i = 0; i < nl.length; i++) {
    for (let j = i + 1; j < nl.length; j++) cand.push(...crossLines(nl[i], nl[j]).filter((q) => onSegment(nl[i], q, 1) && onSegment(nl[j], q, 1)).map((q) => ({ ...q, kind: 'crossing' })));
    for (const c of nc) cand.push(...crossLineCircle(nl[i], c).filter((q) => onSegment(nl[i], q, 1) && onArc(c, q)).map((q) => ({ ...q, kind: 'crossing' })));
  }
  for (let i = 0; i < nc.length; i++) for (let j = i + 1; j < nc.length; j++) cand.push(...crossCircles(nc[i], nc[j]).filter((q) => onArc(nc[i], q) && onArc(nc[j], q)).map((q) => ({ ...q, kind: 'crossing' })));
  let best = null, bd = reach;
  for (const c of cand) { const d = dist(c, p); if (d <= bd - (c.kind === 'crossing' ? 0 : 1e-6)) { bd = d; best = c; } }
  return best;
}

// ---------- ruler: { x, y, angle (screen), len }, zero mark at (x, y), body below the edge ----------
export const RULER_DEPTH = 64;
// Distance of p from the measuring edge (negative = outside the body) and position along it.
export function alongRuler(r, p) {
  const c = Math.cos(r.angle * RAD), s = Math.sin(r.angle * RAD);
  const dx = p.x - r.x, dy = p.y - r.y;
  return { t: dx * c + dy * s, off: -dx * s + dy * c };
}
export const rulerPoint = (r, t) => ({ x: r.x + t * Math.cos(r.angle * RAD), y: r.y + t * Math.sin(r.angle * RAD) });
export function nearRulerEdge(r, p, reach) {
  const { t, off } = alongRuler(r, p);
  return t >= -reach && t <= r.len + reach && off >= -reach && off <= reach * 0.5;
}
// Where on the edge a point lands: on a nearby construction point if one touches the edge, else
// on the nearest millimetre measured from `from` (or from the zero mark).
export function rulerSnap(r, p, prims, reach, from = 0) {
  const t = Math.max(0, Math.min(r.len, alongRuler(r, p).t));
  const at = rulerPoint(r, t);
  const hit = snapPoint(prims, at, reach);
  if (hit) { const a = alongRuler(r, hit); if (Math.abs(a.off) <= reach * 0.35 && a.t >= -1 && a.t <= r.len + 1) return { t: a.t, x: hit.x, y: hit.y, snapped: true }; }
  const mm = CM / 10;
  const q = Math.max(0, Math.min(r.len, from + Math.round((t - from) / mm) * mm));
  return { t: q, ...rulerPoint(r, q), snapped: false };
}
// Turning the ruler: whole degrees, catching on multiples of 15° and on lines it lies near
// (parallel or at right angles), which is what a set square is for.
export function stickyAngle(deg, prims, origin, reach) {
  const targets = [];
  for (let a = 0; a < 360; a += 15) targets.push({ a, why: a % 90 === 0 ? 'level' : '' });
  for (const [p, q] of prims?.lines || []) {
    const l = dist(p, q);
    if (l < 20) continue;
    const d = Math.abs((q.x - p.x) * (p.y - origin.y) - (p.x - origin.x) * (q.y - p.y)) / l;
    if (d > reach) continue;
    const base = screenAngle(p.x, p.y, q.x, q.y);
    for (const [k, why] of [[0, 'parallel'], [180, 'parallel'], [90, 'right angle'], [270, 'right angle']]) targets.unshift({ a: norm360(base + k), why });
  }
  let best = null, bd = 2.2;
  for (const t of targets) { const d = Math.abs(((deg - t.a + 540) % 360) - 180); if (d < bd) { bd = d; best = t; } }
  return best ? { angle: best.a, why: best.why } : { angle: Math.round(norm360(deg)), why: '' };
}
// What a person reads: 0–180°, anticlockwise.
export const readAngle = (screenDeg) => { const a = norm360(-screenDeg); return Math.round((a > 180 ? a - 180 : a) * 10) / 10; };

// ---------- protractor: { x, y, angle (screen), r } ----------
// The angle from its base line, 0–360 anticlockwise.
export const protractorAngle = (pr, p) => norm360(pr.angle - screenAngle(pr.x, pr.y, p.x, p.y));

// Follows a pencil round the compass pin, so an arc can pass 180° and close into a circle.
export function sweepStep(sweep, lastDeg, nextDeg) {
  const d = ((nextDeg - lastDeg + 540) % 360) - 180;
  return Math.max(-360, Math.min(360, sweep + d));
}
