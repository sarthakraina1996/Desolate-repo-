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
const round = (v) => Math.round((v + 1e-7) * 100) / 100; // whole centimetres; halves always go the same way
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
/* ---------- keeping it neat ---------- */
// the walls of this stall and the way a thing faces with its back to them
const walls = (f) => [!f.island && [0, 'z', f.z0, 1], !f.left && [1, 'x', f.x0, 1], !f.right && [3, 'x', f.x1, -1]].filter(Boolean);
// things that belong against a wall turn their back to it when they come close
export function face(t, f, reach = 0.45) {
  const i = BY[t.k];
  if (i.where !== 'wall') return t;
  const [best] = walls(f).map(([r, k, at, s]) => [(t[k] - at) * s - i.d / 2, r]).sort((a, b) => a[0] - b[0]);
  return best && best[0] < reach ? { ...t, r: best[1] } : t;
}
// lines a thing up with walls, neighbours and the middle of the stall; says which lines it follows
export function line(t, f, others, reach = 0.14) {
  const n = { ...t };
  const marks = [];
  for (const [k, q] of [['x', 0], ['z', 1]]) {
    const half = size(t)[q] / 2;
    const [lo, hi] = [f[k + 0] + half, f[k + 1] - half];
    if (lo > hi) continue;
    const c = [[lo, null, 0.05], [hi, null, 0.05], [0, 0, 0]]; // where to, the line it follows, a head start
    const far = k === 'x' ? 'z' : 'x';
    const row = [];
    for (const o of others) {
      const [oh, od] = [size(o)[q] / 2, size(o)[1 - q] / 2];
      c.push([o[k], o[k], o.k === t.k ? 0.07 : 0.03, o], [o[k] - oh + half, o[k] - oh, 0, o], [o[k] + oh - half, o[k] + oh, 0, o]);
      const beside = Math.abs(o[far] - t[far]) < od + size(t)[1 - q] / 2 - 0.05;
      if (beside) c.push([o[k] + oh + half, null, 0], [o[k] - oh - half, null, 0]);
      if (Math.abs(o[far] - t[far]) < 0.2) row.push([o[k] - oh, o[k] + oh]);
    }
    // the same gap as the neighbours have
    row.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < row.length; i++) {
      const gap = row[i][0] - row[i - 1][1];
      if (gap > 0.02 && gap < 2.5) c.push([row[i][1] + gap + half, null, 0.03], [row[i - 1][0] - gap - half, null, 0.03]);
      if (gap > half * 2) c.push([(row[i][0] + row[i - 1][1]) / 2, null, 0.03]);
    }
    const good = c.filter(([v]) => v >= lo - 1e-6 && v <= hi + 1e-6 && Math.abs(v - t[k]) < reach).sort((a, b) => Math.abs(a[0] - t[k]) - a[2] - Math.abs(b[0] - t[k]) + b[2])[0];
    if (good) {
      n[k] = round(good[0]);
      if (good[1] !== null) marks.push({ k, at: good[1], o: good[3] });
    }
  }
  return { t: n, marks };
}
// what nearly touches a wall or an edge goes right up to it
export function flush(list, f, reach = 0.08) {
  const out = list.map((t) => ({ ...t }));
  out.forEach((t, i) => {
    for (const [k, q] of [['x', 0], ['z', 1]]) {
      const half = size(t)[q] / 2;
      for (const v of [f[k + 0] + half, f[k + 1] - half]) {
        const n = { ...t, [k]: round(v) };
        const pull = ['front', 'middle'].includes(BY[t.k].where) ? Math.min(reach, 0.12) : reach; // counters keep their distance
        if (Math.abs(n[k] - t[k]) < pull && n[k] !== t[k] && fits(n, f, out.filter((_, j) => j !== i))) Object.assign(t, n);
      }
    }
  });
  return out;
}
// the whole stall: backs to the wall, straight rows, even gaps, pairs either side of the middle
export function tidy(list, f) {
  const out = flush(list, f, 0.3);
  const put = (i, n) => {
    n = keepIn({ ...out[i], ...n }, f);
    n.x = round(n.x), n.z = round(n.z);
    return fits(n, f, out.filter((_, j) => j !== i)) && (Object.assign(out[i], n), true);
  };
  const held = out.map(() => ({ x: false, z: false }));
  out.forEach((t, i) => {
    const n = face(t, f, 0.6);
    const w = BY[t.k].where === 'wall' && walls(f).find(([r]) => r === n.r);
    if (w) {
      const [, k, at, s] = w;
      if ((t[k] - at) * s - BY[t.k].d / 2 < 0.6) put(i, { r: n.r, [k]: at + (s * BY[t.k].d) / 2 });
    }
    for (const [k, q] of [['x', 0], ['z', 1]]) held[i][k] = [f[k + 0] + size(t)[q] / 2, f[k + 1] - size(t)[q] / 2].some((v) => Math.abs(v - t[k]) < 0.02);
  });
  for (let pass = 0; pass < 5; pass++) {
    const was = JSON.stringify(out);
    // near the middle: exactly in the middle; two of a kind: the same distance from it
    out.forEach((t, i) => {
      if (!held[i].x && Math.abs(t.x) < 0.2) put(i, { x: 0 });
      const j = out.findIndex((o, m) => m > i && o.k === t.k && Math.abs(o.x + t.x) < 0.35 && Math.abs(o.x - t.x) > 1 && Math.abs(o.z - t.z) < 0.35);
      if (j > 0 && !held[i].x && !held[j].x) {
        const [a, z] = [(Math.abs(t.x) + Math.abs(out[j].x)) / 2, (t.z + out[j].z) / 2];
        const [p, q] = [{ ...t }, { ...out[j] }];
        if (!(put(i, { x: Math.sign(t.x) * a, z: held[i].z ? t.z : z }) && put(j, { x: Math.sign(q.x) * a, z: held[j].z ? q.z : z }))) Object.assign(out[i], p), Object.assign(out[j], q);
      }
    });
    for (const k of ['x', 'z']) {
      // rows: things whose centres nearly line up
      const order = out.map((t, i) => i).sort((a, b) => out[a][k] - out[b][k]);
      for (let a = 0; a < order.length; ) {
        let b = a + 1;
        while (b < order.length && out[order[b]][k] - out[order[a]][k] < 0.32) b++;
        const set = order.slice(a, b);
        if (set.length > 1) {
          const fixed = set.filter((i) => held[i][k] || (k === 'x' && Math.abs(out[i].x) < 0.005));
          const v = fixed.length ? out[fixed[0]][k] : set.reduce((s, i) => s + out[i][k], 0) / set.length;
          for (const i of set) if (!held[i][k]) put(i, { [k]: v });
        }
        a = b;
      }
      // even gaps along each row
      const [across, q] = k === 'x' ? ['z', 1] : ['x', 0];
      const seen = new Set();
      out.forEach((t, i) => {
        if (seen.has(i)) return;
        const set = out.map((o, j) => j).filter((j) => Math.abs(out[j][k] - t[k]) < 0.015).sort((a, b) => out[a][across] - out[b][across]);
        set.forEach((j) => seen.add(j));
        const half = (j) => size(out[j])[q] / 2;
        for (let s = 0; s + 2 < set.length; s++) {
          const [a, b, c] = [set[s], set[s + 1], set[s + 2]];
          const [g1, g2] = [out[b][across] - half(b) - out[a][across] - half(a), out[c][across] - half(c) - out[b][across] - half(b)];
          if (!held[b][across] && Math.abs(g1 - g2) > 0.015 && Math.abs(g1 - g2) < 0.7 && Math.max(g1, g2) < 2.5) put(b, { [across]: out[b][across] + (g2 - g1) / 2 });
        }
      });
    }
    if (JSON.stringify(out) === was) break;
  }
  return { list: out, moved: out.filter((t, i) => Math.hypot(t.x - list[i].x, t.z - list[i].z) > 0.015 || t.r !== list[i].r).length };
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
