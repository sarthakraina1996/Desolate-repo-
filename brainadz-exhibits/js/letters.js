// Turns any brand name into real cut-out shapes: the outline is traced from the drawn text,
// so the router can follow it and the finished letters can be mounted on the stall.
import * as T from '../vendor/three.module.min.js';

const H = 220; // pixels for the letter height while tracing
const FONT = `700 ${H}px "Inter Variable","Helvetica Neue",Arial,sans-serif`;
const memo = new Map();

const area = (p) => {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]);
  return a / 2;
};
const inside = ([x, y], p) => {
  let on = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) on = !on;
  }
  return on;
};
// drop points that lie on a straight line
function thin(p, e) {
  if (p.length < 8) return p;
  const keep = new Uint8Array(p.length);
  let far = 0;
  p.forEach((q, i) => Math.hypot(q[0] - p[0][0], q[1] - p[0][1]) > Math.hypot(p[far][0] - p[0][0], p[far][1] - p[0][1]) && (far = i));
  keep[0] = keep[far] = 1;
  const run = (a, b) => {
    const A = p[a];
    const B = p[b % p.length];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
    let m = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((B[0] - A[0]) * (A[1] - p[i][1]) - (A[0] - p[i][0]) * (B[1] - A[1])) / L;
      if (d > m) (m = d), (at = i);
    }
    if (m > e) (keep[at] = 1), run(a, at), run(at, b);
  };
  run(0, far);
  run(far, p.length);
  return p.filter((_, i) => keep[i]);
}

// → {w, loops: [[ [x,y]… ]…], shapes: T.Shape[]}; letter height is 1, the origin is bottom left
export function trace(text) {
  text = text || ' ';
  if (memo.has(text)) return memo.get(text);
  const c = document.createElement('canvas');
  let x = c.getContext('2d', { willReadFrequently: true });
  x.font = FONT;
  x.letterSpacing = '-4px';
  const w = Math.ceil(x.measureText(text).width) + 12;
  const h = Math.round(H * 1.36);
  c.width = w;
  c.height = h;
  x = c.getContext('2d', { willReadFrequently: true });
  x.font = FONT;
  x.letterSpacing = '-4px';
  x.fillText(text, 6, H);
  const d = x.getImageData(0, 0, w, h).data;
  const v = (i, j) => (i < 0 || j < 0 || i >= w || j >= h ? 0 : d[(j * w + i) * 4 + 3]) - 127.5;
  // marching squares: every cell gives up to two directed pieces, joined end to end afterwards
  const next = new Map();
  const key = (i, j, e) => (j * (w + 2) + i) * 2 + e; // e 0: top edge of the cell, 1: left edge
  const pts = new Map();
  const cut = (a, b) => a / (a - b);
  for (let j = -1; j < h; j++) {
    for (let i = -1; i < w; i++) {
      const a = v(i, j), b = v(i + 1, j), f = v(i + 1, j + 1), g = v(i, j + 1);
      const m = (a > 0) | ((b > 0) << 1) | ((f > 0) << 2) | ((g > 0) << 3);
      if (!m || m === 15) continue;
      const t = () => { const k = key(i + 1, j + 1, 0); pts.set(k, [i + cut(a, b), j]); return k; };
      const r = () => { const k = key(i + 2, j + 1, 1); pts.set(k, [i + 1, j + cut(b, f)]); return k; };
      const o = () => { const k = key(i + 1, j + 2, 0); pts.set(k, [i + cut(g, f), j + 1]); return k; };
      const l = () => { const k = key(i + 1, j + 1, 1); pts.set(k, [i, j + cut(a, g)]); return k; };
      const s = (p, q) => next.set(p, q);
      if (m === 1) s(l(), t());
      else if (m === 2) s(t(), r());
      else if (m === 3) s(l(), r());
      else if (m === 4) s(r(), o());
      else if (m === 5) s(l(), t()), s(r(), o());
      else if (m === 6) s(t(), o());
      else if (m === 7) s(l(), o());
      else if (m === 8) s(o(), l());
      else if (m === 9) s(o(), t());
      else if (m === 10) s(t(), r()), s(o(), l());
      else if (m === 11) s(o(), r());
      else if (m === 12) s(r(), l());
      else if (m === 13) s(r(), t());
      else if (m === 14) s(t(), l());
    }
  }
  const loops = [];
  while (next.size) {
    const first = next.keys().next().value;
    let k = first;
    const p = [];
    while (next.has(k)) {
      p.push(pts.get(k));
      const n = next.get(k);
      next.delete(k);
      k = n;
    }
    if (p.length > 6) loops.push(thin(p, 0.32).map(([a, b]) => [(a - 6) / H, (H - b) / H]));
  }
  // outer rings and the holes inside them
  const big = loops.filter((p) => Math.abs(area(p)) > 0.0004);
  const depth = big.map((p, i) => big.reduce((n, q, j) => n + (i !== j && inside(p[0], q) ? 1 : 0), 0));
  const shapes = [];
  big.forEach((p, i) => {
    if (depth[i] % 2) return;
    const s = new T.Shape(p.map(([a, b]) => new T.Vector2(a, b)));
    big.forEach((q, j) => depth[j] === depth[i] + 1 && inside(q[0], p) && s.holes.push(new T.Path(q.map(([a, b]) => new T.Vector2(a, b)))));
    shapes.push(s);
  });
  // cut left to right
  big.sort((p, q) => Math.min(...p.map((a) => a[0])) - Math.min(...q.map((a) => a[0])));
  const out = { w: (w - 12) / H, loops: big, shapes };
  if (memo.size > 24) memo.delete(memo.keys().next().value);
  memo.set(text, out);
  return out;
}

// size that fits a name into a sign: returns the letter height in metres
export const fit = (text, w, h) => Math.min(h, w / Math.max(0.4, trace(text).w));

// mounted letters, centred on x, standing on y = 0, the back at z = 0
export function letterGeometry(text, w, h, deep) {
  const t = trace(text);
  const s = fit(text, w, h);
  const g = new T.ExtrudeGeometry(t.shapes, { depth: deep / s, bevelEnabled: false, curveSegments: 1 });
  g.scale(s, s, s);
  g.translate((-t.w * s) / 2, 0, 0);
  g.userData.size = s;
  return g;
}
