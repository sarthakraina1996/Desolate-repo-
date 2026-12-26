// Where things fit on the floor of a planned stall. Plain rectangles, no 3D.
// A thing is { k, x, z, r }: what it is, its centre in metres, and how many quarter turns it has made.
import { BY } from './kit.js';

const TURN = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // which way the front faces after r quarter turns
export const size = (t) => {
  const i = BY[t.k];
  return t.r % 2 ? [i.d, i.w] : [i.w, i.d];
};
// the floor a thing takes; clear adds the room to stand in front of it and behind it
function rect(t, clear) {
  const [w, d] = size(t);
  const q = { a: t.x - w / 2, b: t.x + w / 2, c: t.z - d / 2, d: t.z + d / 2 };
  if (clear) {
    const [fx, fz] = TURN[t.r];
    for (const [k, by] of [[1, BY[t.k].pre], [-1, BY[t.k].back]]) {
      const [x, z] = [fx * k * by, fz * k * by];
      x > 0 ? (q.b += x) : (q.a += x);
      z > 0 ? (q.d += z) : (q.c += z);
    }
  }
  return q;
}
const E = 0.02;
const hit = (p, q, g = 0) => p.a < q.b + g - E && p.b > q.a - g + E && p.c < q.d + g - E && p.d > q.c - g + E;
const solid = (b) => ({ a: b.x - b.w / 2, b: b.x + b.w / 2, c: b.z - b.d / 2, d: b.z + b.d / 2 });
const within = (q, f) => q.a > f.x0 - E && q.b < f.x1 + E && q.c > f.z0 - E && q.d < f.z1 + E;

export function fits(t, floor, others) {
  const q = rect(t);
  return within(q, floor) && !floor.blocks.some((b) => hit(q, solid(b))) && !others.some((o) => o !== t && hit(q, rect(o)));
}
export const keepIn = (t, f) => {
  const [w, d] = size(t);
  const into = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
  return { ...t, x: into(t.x, f.x0 + w / 2, f.x1 - w / 2), z: into(t.z, f.z0 + d / 2, f.z1 - d / 2) };
};
const round = (v) => Math.round(v * 100) / 100;
// every place worth trying: a grid, plus tight against each edge
function* spots(t, f, step) {
  const [w, d] = size(t);
  const [xa, xb, za, zb] = [f.x0 + w / 2, f.x1 - w / 2, f.z0 + d / 2, f.z1 - d / 2];
  if (xa > xb + E || za > zb + E) return;
  for (let z = za; ; z = Math.min(zb, z + step)) {
    for (let x = xa; ; x = Math.min(xb, x + step)) {
      yield [round(x), round(z)];
      if (x >= xb - 1e-6) break;
    }
    if (z >= zb - 1e-6) break;
  }
}
// the free place closest to where it was dropped
export function nearest(t, floor, others) {
  t = keepIn(t, floor);
  t = { ...t, x: round(t.x), z: round(t.z) };
  if (fits(t, floor, others)) return t;
  let best = null;
  let far = Infinity;
  for (const [x, z] of spots(t, floor, (floor.x1 - floor.x0) * (floor.z1 - floor.z0) > 90 ? 0.2 : 0.1)) {
    const g = Math.hypot(x - t.x, z - t.z);
    if (g < far && fits({ ...t, x, z }, floor, others)) (far = g), (best = { ...t, x, z });
  }
  return best;
}
// a sensible place for something new
export function place(k, floor, others) {
  const i = BY[k];
  const f = floor;
  const back = !f.island;
  const turns = { wall: [back && 0, !f.left && 1, !f.right && 3], corner: [0], front: [0], middle: [0], edge: [f.right ? 1 : 0, f.left ? 3 : 0, 0] }[i.where].filter((r) => r !== false);
  if (!turns.length) turns.push(0);
  const [cx, cz] = [(f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2];
  const cost = (x, z, r, d) => {
    const toBack = z - d / 2 - f.z0;
    const side = Math.min(x - f.x0, f.x1 - x);
    switch (i.where) {
      case 'wall': return r === 0 ? (back ? toBack * 9 : Math.abs(z - cz)) + Math.abs(x - cx) * 0.4 : 3 + (r === 1 ? x - f.x0 : f.x1 - x) * 9 + Math.abs(z - cz) * 0.4;
      case 'corner': return (back ? toBack * 9 : Math.abs(z - cz) * 2) + (f.island ? Math.abs(x - cx) : (f.left && !f.right ? f.x1 - x : x - f.x0) * 1.2);
      case 'front': return Math.abs(f.z1 - 0.6 - z - d / 2) * 3 + Math.abs(x - cx - 0.3);
      case 'edge': return side * 3 + Math.abs(z - cz) * 0.5 + (r === 1 && x < cx) * 9 + (r === 3 && x > cx) * 9 + (r === 0) * 2;
      default: return Math.hypot(x - cx, (z - cz) * 1.2);
    }
  };
  // first with room to walk round it, then closer, then anywhere
  for (const [gap, clear] of [[0.5, true], [0.25, true], [0.1, false], [0, false]]) {
    let best = null;
    let low = Infinity;
    for (const r of clear || gap ? turns : [0, 1]) {
      const t = { k, x: 0, z: 0, r };
      const d = size(t)[1];
      for ([t.x, t.z] of spots(t, f, 0.25)) {
        const c = cost(t.x, t.z, r, d);
        if (c >= low || !fits(t, f, others)) continue;
        const q = rect(t, clear);
        if (gap && (f.blocks.some((b) => hit(q, solid(b), gap * 0.4)) || others.some((o) => hit(q, rect(o, clear), gap * (i.where === 'wall' || i.where === 'corner' ? 0.3 : 1))))) continue;
        (low = c), (best = { ...t });
      }
    }
    if (best) return best;
  }
  return null;
}
// the floor changed: things near an edge stay with that edge, the rest spread out in proportion
export function refit(list, from, to) {
  const along = (v, a0, a1, b0, b1) => (v - a0 < 1.6 && v - a0 <= a1 - v ? b0 + (v - a0) : a1 - v < 1.6 ? b1 - (a1 - v) : b0 + ((v - a0) / (a1 - a0)) * (b1 - b0));
  const kept = [];
  const lost = [];
  for (const t of [...list].sort((a, b) => BY[b.k].w * BY[b.k].d - BY[a.k].w * BY[a.k].d)) {
    const p = nearest({ ...t, x: along(t.x, from.x0, from.x1, to.x0, to.x1), z: along(t.z, from.z0, from.z1, to.z0, to.z1) }, to, kept);
    p ? kept.push(p) : lost.push(t);
  }
  return { kept, lost };
}
// square metres nothing stands on
export function openFloor(floor, list) {
  const n = 0.1;
  const all = [...floor.blocks.map(solid), ...list.map((t) => rect(t))];
  let free = 0;
  let sum = 0;
  for (let x = -floor.X + n / 2; x < floor.X; x += n) for (let z = -floor.Z + n / 2; z < floor.Z; z += n) (sum++, all.some((q) => x > q.a && x < q.b && z > q.c && z < q.d) || free++);
  return (free / sum) * floor.X * floor.Z * 4;
}
// some free places for people to stand
export function standing(floor, list, count, r) {
  const out = [];
  for (let i = 0; i < 400 && out.length < count; i++) {
    const [x, z] = [floor.x0 + 0.3 + r() * (floor.x1 - floor.x0 - 0.6), floor.z0 + 0.3 + r() * (floor.z1 - floor.z0 - 0.6)];
    const q = { a: x - 0.3, b: x + 0.3, c: z - 0.3, d: z + 0.3 };
    if (floor.blocks.some((b) => hit(q, solid(b))) || list.some((o) => hit(q, rect(o))) || out.some((p) => Math.hypot(p[0] - x, p[1] - z) < 0.8)) continue;
    // face the nearest thing
    const near = [...list].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
    out.push([x, z, near ? Math.atan2(near.x - x, near.z - z) : 0]);
  }
  return out;
}
