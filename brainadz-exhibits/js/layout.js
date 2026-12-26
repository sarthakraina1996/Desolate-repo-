// Where things fit on a planned stall. Plain rectangles and heights, no 3D.
// A thing is { k, x, z, r, q }: what it is, its centre in metres, how many quarter turns it has made and,
// for single items, half a quarter more (q: 1). Large things keep to the floor and never overlap. Single
// items go anywhere there is room, also on top of a table; lamps hang over whatever is below them.
import { BY } from './kit.js';

const TURN = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // which way the front faces after r quarter turns
export const single = (t) => !!BY[t.k].free;
export const large = (t) => !BY[t.k].free;
export const angle = (t) => ((t.r + (t.q ? 0.5 : 0)) * Math.PI) / 2;
export const size = (t) => {
  const i = BY[t.k];
  if (t.q) return Array(2).fill((i.w + i.d) * Math.SQRT1_2);
  return t.r % 2 ? [i.d, i.w] : [i.w, i.d];
};
// between the stall's metres and a thing's own
export const local = (t, x, z) => {
  const [c, s] = [Math.cos(angle(t)), Math.sin(angle(t))];
  return [(x - t.x) * c - (z - t.z) * s, (x - t.x) * s + (z - t.z) * c];
};
export const world = (t, x, z) => {
  const [c, s] = [Math.cos(angle(t)), Math.sin(angle(t))];
  return [t.x + x * c + z * s, t.z - x * s + z * c];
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
  if (single(t)) return room(t, floor, others);
  const q = rect(t);
  if (!within(q, floor) || floor.blocks.some((b) => hit(q, solid(b)))) return false;
  return !others.some((o) => {
    if (o === t) return false;
    if (large(o)) return hit(q, rect(o));
    // a single item on the floor may stand between the chairs, but not inside one
    return !BY[o.k].hang && !BY[o.k].flat && !rest(o, others).on && meet(t, 0, o, rest(o, others).y);
  });
}
/* ---------- single items: what they stand on, and what is in their way ---------- */
// the parts of a thing that really fill space, as upright boxes above the floor it stands on
export function bodies(t) {
  const i = BY[t.k];
  return (i.bodies || [[0, 0, i.w, i.d, 0, i.tops ? Math.max(...i.tops.map((s) => s.y)) - 0.002 : i.h]]).map(([x, z, w, d, y0, y1]) => {
    const [cx, cz] = world(t, x, z);
    const [a, b] = t.q ? Array(2).fill((w + d) * Math.SQRT1_2) : t.r % 2 ? [d, w] : [w, d];
    return { a: cx - a / 2, b: cx + a / 2, c: cz - b / 2, d: cz + b / 2, y0, y1, x: cx, z: cz, w, l: d, turn: angle(t), q: t.q };
  });
}
// do two bodies overlap on the floor plan? Boxes at 45° are compared along the sides of both
function clash(m, n) {
  if (!hit(m, n, -0.004)) return false;
  if (!m.q && !n.q) return true;
  const span = (b, x, z) => ((c, s) => (Math.abs(c * x - s * z) * b.w + Math.abs(s * x + c * z) * b.l) / 2)(Math.cos(b.turn), Math.sin(b.turn));
  for (const { turn } of [m, n]) for (const a of [turn, turn + Math.PI / 2]) {
    const [x, z] = [Math.cos(a), -Math.sin(a)];
    if (Math.abs((m.x - n.x) * x + (m.z - n.z) * z) >= span(m, x, z) + span(n, x, z) - 0.004) return false;
  }
  return true;
}
// is this point on a table top (or the like)? m: how far inside its edge
function over(s, x, z, m = 0) {
  if (s.arc) {
    const [r, a] = [Math.hypot(x - s.x, z - s.z), Math.atan2(x - s.x, z - s.z)];
    return r > s.arc[0] + m && r < s.arc[1] - m && Math.abs(a) < s.arc[2] - m / r;
  }
  if (s.r) return Math.hypot(x - s.x, z - s.z) < s.r - m;
  return Math.abs(x - s.x) < s.w / 2 - m && Math.abs(z - s.z) < s.d / 2 - m;
}
// the closest point of a top, m inside its edge
export function onto(s, x, z, m = 0) {
  if (s.arc) {
    const a = Math.max(-s.arc[2] + 0.08, Math.min(s.arc[2] - 0.08, Math.atan2(x - s.x, z - s.z)));
    const [lo, hi] = [s.arc[0] + m, s.arc[1] - m];
    const q = lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, Math.hypot(x - s.x, z - s.z)));
    return [s.x + Math.sin(a) * q, s.z + Math.cos(a) * q];
  }
  if (s.r) {
    const d = Math.hypot(x - s.x, z - s.z);
    const k = d > s.r - m ? Math.max(0, s.r - m) / d : 1;
    return [s.x + (x - s.x) * k, s.z + (z - s.z) * k];
  }
  const into = (v, c, h) => (h <= 0 ? c : Math.min(c + h, Math.max(c - h, v)));
  return [into(x, s.x, s.w / 2 - m), into(z, s.z, s.d / 2 - m)];
}
// what a thing stands on: the highest top under its middle. A single item only stands on one that is
// earlier in the list, so nothing ever carries itself
export function rest(t, items) {
  const me = BY[t.k];
  if (!me.free || me.hang || me.flat) return { y: 0, on: null };
  // a rug lifts what stands on it by its own thickness
  const rug = items.some((o) => BY[o.k].flat && ((q) => t.x > q.a && t.x < q.b && t.z > q.c && t.z < q.d)(rect(o)));
  let best = { y: rug ? 0.0125 : 0, on: null };
  if (!me.on) return best;
  const n = items.indexOf(t);
  items.forEach((o, j) => {
    const i = BY[o.k];
    if (o === t || !i.tops || (i.free && n >= 0 && j > n)) return;
    const [x, z] = local(o, t.x, t.z);
    for (const s of i.tops) {
      if (!over(s, x, z)) continue;
      const y = (i.free ? rest(o, items).y : 0) + s.y;
      if (y > best.y) best = { y, on: o, s };
    }
  });
  return best;
}
// the thing a lamp hangs over: the smallest one below it. aim: the height it lights
export function below(t, items) {
  let best = { on: null, y: 0 };
  let area = Infinity;
  items.forEach((o) => {
    const i = BY[o.k];
    if (o === t || i.hang || i.flat) return;
    const q = rect(o);
    if (t.x < q.a || t.x > q.b || t.z < q.c || t.z > q.d || i.w * i.d >= area) return;
    area = i.w * i.d;
    const [x, z] = local(o, t.x, t.z);
    const y0 = rest(o, items).y;
    const tops = i.roof ? [i.h] : (i.tops || []).filter((s) => over(s, x, z)).map((s) => s.y);
    best = { on: o, y: y0 + (tops.length ? Math.max(...tops) : i.set === 'show' ? Math.min(1.1, i.h * 0.62) : i.on ? i.h * 0.3 : Math.min(0.8, i.h * 0.5)) };
  });
  return best;
}
export const host = (t, items) => (BY[t.k].hang ? below(t, items).on : rest(t, items).on);
export const base = (t, items) => (BY[t.k].hang ? below(t, items).y : rest(t, items).y);
// everything that stands on a thing, on something on it, or hangs over it
export function riders(t, items) {
  const out = [];
  const up = new Map(items.map((o) => [o, single(o) ? host(o, items) : null]));
  for (let more = true; more; ) {
    more = false;
    for (const [o, h] of up) if (h && o !== t && !out.includes(o) && (h === t || out.includes(h))) out.push(o), (more = true);
  }
  return out;
}
// a thing went from one place to another: what was on it comes along, turned the same way
export function carry(was, now, list) {
  const by = (now.r + (now.q || 0) / 2 - was.r - (was.q || 0) / 2 + 8) % 4;
  return list.map((o) => {
    const [x, z] = world(now, ...local(was, o.x, o.z));
    const e = Math.round((o.r + (o.q || 0) / 2 + by) * 2) % 8;
    return { ...o, x: round(x), z: round(z), r: e >> 1, q: e & 1 };
  });
}
function room(t, floor, others) {
  const i = BY[t.k];
  const q = rect(t);
  if (!within(q, floor)) return false;
  // a lamp hangs from the stall's own ceiling, so not over a room that has its own roof
  if (i.hang) return !others.some((o) => o !== t && (BY[o.k].hang ? Math.hypot(o.x - t.x, o.z - t.z) < 0.28 : BY[o.k].roof && hit(q, rect(o))));
  if (i.flat) return !others.some((o) => o !== t && BY[o.k].flat && hit(q, rect(o)));
  const { y, on, s } = rest(t, others);
  if (on) {
    // the foot stays on the top; a little may hang over
    const [a, b] = [i.w / 2, i.d / 2].map((v) => Math.max(0, v - 0.05));
    const feet = BY[t.k].lamp && i.bodies ? [[0, i.bodies[0][1]]] : [[-a, -b], [a, -b], [a, b], [-a, b]].map(([x, z]) => [x * 0.8, z * 0.8]);
    if (!s.seat && feet.some(([x, z]) => !over(s, ...local(on, ...world(t, x, z)), -0.012))) return false;
  } else if (floor.blocks.some((b) => hit(q, solid(b)))) return false;
  return !others.some((o) => o !== t && !BY[o.k].hang && !BY[o.k].flat && meet(t, y, o, single(o) ? rest(o, others).y : 0));
}
// two things at their heights: are they inside each other? Touching is fine
function meet(t, y, o, h) {
  const list = bodies(o);
  return bodies(t).some((m) => list.some((b) => Math.min(y + m.y1, h + b.y1) - Math.max(y + m.y0, h + b.y0) > 0.008 && clash(m, b)));
}
// the free place closest to where a single item was let go
function closest(t, floor, others, reach) {
  if (fits(t, floor, others)) return t;
  for (let g = 0.04; g < reach; g += g < 0.4 ? 0.04 : 0.1) {
    const n = Math.max(8, Math.round((g * 6.3) / 0.08));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const c = keepIn({ ...t, x: t.x + Math.sin(a) * g, z: t.z + Math.cos(a) * g }, floor);
      c.x = round(c.x), c.z = round(c.z);
      if (fits(c, floor, others)) return c;
    }
  }
  return null;
}
// a good place for a new single item. near: the thing in hand, if there is one
function put(k, floor, others, near) {
  const i = BY[k];
  const free = (t) => fits(t, floor, others);
  const turn = (o) => ({ r: o ? o.r : 0, q: (o && o.q) || 0 });
  if (i.hang) {
    // over the thing in hand, else over a product or a counter that has no lamp yet
    const lit = others.filter((o) => BY[o.k].hang);
    const list = near && !BY[near.k].hang && !BY[near.k].flat ? [near] : [...others].filter((o) => !BY[o.k].hang && !BY[o.k].flat && ['show', 'desk', 'meet', 'one'].includes(BY[o.k].set)).sort((a, b) => ['show', 'desk'].includes(BY[b.k].set) - ['show', 'desk'].includes(BY[a.k].set));
    for (const o of list) {
      const spots = k === 'pend1' && BY[o.k].tops ? BY[o.k].tops.filter((s) => !s.seat).map((s) => (s.arc ? world(o, s.x, s.z + (s.arc[0] + s.arc[1]) / 2) : world(o, s.x, s.z))) : [[o.x, o.z]];
      for (const [x, z] of spots) {
        const t = { k, x: round(x), z: round(z), ...turn(o) };
        if (free(t) && (near || !lit.some((l) => Math.hypot(l.x - x, l.z - z) < 0.5))) return t;
      }
    }
  } else if (i.on) {
    const good = (o) => (near === o ? 0 : 1) + (i.likes ? 0 : ['counter', 'curve', 'desk1', 'stand1', 'table1', 'coffee'].includes(o.k) ? 1 : ['room', 'roomS', 'stage', 'podium', 'riser1', 'case1'].includes(o.k) ? 9 : ['led', 'ledL'].includes(o.k) ? 5 : 3);
    const list = others.filter((o) => BY[o.k].tops && !BY[o.k].hang && (!near || near === o || !BY[near.k].tops)).sort((a, b) => good(a) - good(b));
    for (const o of list) {
      if (near && near !== o && host(near, others) !== o) continue;
      const tries = [];
      for (const s of BY[o.k].tops) {
        if (!!s.seat !== (i.likes === 'seat')) continue;
        const m = Math.min(i.w, i.d) / 2 - 0.03;
        const [mx, mz] = s.arc ? [s.x, s.z + (s.arc[0] + s.arc[1]) / 2] : [s.x, s.z];
        const half = s.arc ? [s.arc[1], 0.3] : s.r ? [s.r, s.r] : [s.w / 2, s.d / 2];
        for (let a = -Math.ceil(half[0] / 0.06); a <= half[0] / 0.06; a++) for (let b = -Math.ceil(half[1] / 0.06); b <= half[1] / 0.06; b++) {
          const p = [mx + a * 0.06, mz + b * 0.06];
          if (over(s, ...p, m)) tries.push([Math.hypot(p[0] - mx, (p[1] - mz) * 1.6), p]);
        }
      }
      tries.sort((a, b) => a[0] - b[0]);
      for (const [, [x, z]] of tries) {
        const [wx, wz] = world(o, x, z);
        const t = { k, x: round(wx), z: round(wz), ...turn(o) };
        if (free(t) && rest(t, others).on === o) return t;
      }
    }
  }
  // on the floor: beside the thing in hand, else near the front
  const at = near || { x: 0, z: floor.z1 - 1.2, r: 0 };
  const [w, d] = near ? size(near) : [0, 0];
  const mine = Math.max(i.w, i.d) / 2;
  const f = [[w / 2 + mine + 0.12, 0], [-w / 2 - mine - 0.12, 0], [0, d / 2 + mine + 0.12], [0, -d / 2 - mine - 0.12]];
  for (const [x, z] of near ? f : [[0, 0]]) {
    const t = keepIn({ k, x: round(at.x + x), z: round(at.z + z), r: 0, q: 0 }, floor);
    if (free(t) && !rest(t, others).on) return t;
  }
  const seek = { k, x: round(at.x), z: round(at.z), r: 0, q: 0 };
  return closest(keepIn(seek, floor), floor, others, Math.hypot(floor.x1 - floor.x0, floor.z1 - floor.z0));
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
  if (single(t)) return closest(t, floor, others, 4);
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
  others = others.filter(large);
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
    if (single(t)) return;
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
export function tidy(all, f) {
  const big = all.filter(large);
  const { list: out, moved } = rows(big, f);
  const now = follow(all, big, out);
  // lamps right over what they light, single items back in line with what they stand on
  now.forEach((t, i) => {
    if (large(t)) return;
    const on = riders(t, now);
    const others = now.filter((o) => o !== t && !on.includes(o));
    const o = host(t, now);
    let n = t;
    if (o) {
      let [x, z] = local(o, t.x, t.z);
      const reach = BY[t.k].hang ? 0.3 : 0.07;
      const mid = BY[t.k].hang || BY[o.k].tops?.some((s) => !s.arc && !s.x && !s.z);
      if (mid && Math.abs(x) < reach) x = 0;
      if (mid && Math.abs(z) < reach) z = 0;
      const [a, b] = world(o, x, z);
      n = { ...t, x: round(a), z: round(b) };
    }
    if (!(fits(n, f, others) && host(n, others) === o)) n = nearest(t, f, others) || t;
    if (n.x === t.x && n.z === t.z) return;
    // what stands on it comes along
    carry(t, n, on).forEach((q, j) => Object.assign(on[j], q));
    Object.assign(t, n);
  });
  // anything a moved table now stands in the way of steps aside
  now.forEach((t) => single(t) && !fits(t, f, now) && Object.assign(t, nearest(t, f, now.filter((o) => o !== t)) || {}));
  const list = now;
  return { list, moved: Math.max(moved, list.filter((t, i) => Math.hypot(t.x - all[i].x, t.z - all[i].z) > 0.015 || t.r !== all[i].r).length) };
}
// large things went from before to after; what stands on them goes with them
function follow(all, before, after) {
  const out = all.map((t) => ({ ...t }));
  before.forEach((t, i) => {
    const on = riders(t, all);
    Object.assign(out[all.indexOf(t)], after[i]);
    if (on.length) carry(t, after[i], on).forEach((n, j) => Object.assign(out[all.indexOf(on[j])], n));
  });
  return out;
}
function rows(list, f) {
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
export function place(k, floor, others, near) {
  const i = BY[k];
  if (i.free) return put(k, floor, others, near);
  const all = others;
  others = others.filter(large);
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
        if (c >= low || !fits(t, f, all)) continue;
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
  const move = (t) => ({ ...t, x: along(t.x, from.x0, from.x1, to.x0, to.x1), z: along(t.z, from.z0, from.z1, to.z0, to.z1) });
  const kept = [];
  const lost = [];
  const gone = new Map(); // where each large thing went
  for (const t of list.filter(large).sort((a, b) => BY[b.k].w * BY[b.k].d - BY[a.k].w * BY[a.k].d)) {
    const p = nearest(move(t), to, kept);
    gone.set(t, p);
    p ? kept.push(p) : lost.push(t);
  }
  for (const t of list.filter(single)) {
    // what stands on a table goes where the table goes, or goes with it
    let o = host(t, list);
    while (o && single(o)) o = host(o, list);
    const p = o ? gone.get(o) && nearest(carry(o, gone.get(o), [t])[0], to, kept) : nearest(move(t), to, kept);
    p ? kept.push(p) : lost.push(t);
  }
  return { kept, lost };
}
// square metres nothing stands on
export function openFloor(floor, list) {
  const n = 0.1;
  const all = [...floor.blocks.map(solid), ...list.filter((t) => large(t) || (!BY[t.k].hang && !BY[t.k].flat && !rest(t, list).on)).map((t) => rect(t))];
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
    if (floor.blocks.some((b) => hit(q, solid(b))) || list.some((o) => !BY[o.k].hang && !BY[o.k].flat && hit(q, rect(o))) || out.some((p) => Math.hypot(p[0] - x, p[1] - z) < 0.8)) continue;
    // face the nearest thing
    const near = [...list].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
    out.push([x, z, near ? Math.atan2(near.x - x, near.z - z) : 0]);
  }
  return out;
}
