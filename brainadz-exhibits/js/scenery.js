// Around the stall in the scroll story: the empty plot and the hall (the CNC router is in router.js, the truck in truck.js).
import * as T from '../vendor/three.module.min.js';
import { drawn, lineUniforms } from './stall.js';

const std = (color, roughness = 0.5, metalness = 0, x = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...x });

// lines with their own colour, drawn the same way as the stall's
function inkMat(color, width) {
  const base = drawn([new Float32Array(6)]).material;
  const m = base.clone();
  m.uniforms = { res: lineUniforms.res, width: { value: width }, reveal: { value: 1 }, plane: { value: new T.Vector4(0, 0, 0, -1) }, ink: { value: new T.Color(color) }, alpha: { value: 1 } };
  return m;
}
const edges = (g, M) => {
  const e = new T.EdgesGeometry(g, 25);
  if (M) e.applyMatrix4(M);
  return e.attributes.position.array;
};
const rect = (x0, z0, x1, z1, y = 0.01) => new Float32Array([x0, y, z0, x1, y, z0, x1, y, z0, x1, y, z1, x1, y, z1, x0, y, z1, x0, y, z1, x0, y, z0]);
const seg = (...p) => new Float32Array(p);

// a group whose surfaces and lines can fade together
export class Fade extends T.Group {
  constructor() {
    super();
    this.k = -1;
  }
  fade(k) {
    k = Math.min(1, Math.max(0, k));
    if (Math.abs(k - this.k) < 0.002) return;
    this.k = k;
    this.visible = k > 0.01;
    this.traverse((o) => {
      if (!o.material) return;
      for (const m of [o.material].flat()) {
        if (m.userData.keep) continue;
        if (m.uniforms) m.uniforms.alpha.value = k;
        else {
          m.userData.o ??= m.opacity;
          m.userData.t ??= m.transparent;
          m.transparent = m.userData.t || k < 0.99;
          m.opacity = m.userData.o * k;
        }
      }
    });
  }
}

/* ---------- 1. the empty plot ---------- */
export function plot(w, d) {
  const g = new Fade();
  const [X, Z] = [w / 2, d / 2];
  const red = inkMat('#c82026', 3);
  g.add(drawn([rect(-X, -Z, X, Z)], 3, red));
  const grey = inkMat('#9aa3b5', 1.3);
  const L = [];
  // one-metre grid inside the plot
  for (let x = -X + 1; x < X - 0.01; x++) L.push(seg(x, 0.005, -Z, x, 0.005, Z));
  for (let z = -Z + 1; z < Z - 0.01; z++) L.push(seg(-X, 0.005, z, X, 0.005, z));
  g.add(drawn(L, 4, inkMat('#c9d0de', 1)));
  // dimension lines
  const D = [];
  const a = 0.18;
  const [zz, xx] = [Z + 0.8, X + 0.8];
  D.push(seg(-X, 0.01, zz, X, 0.01, zz), seg(-X, 0.01, zz - a, -X, 0.01, zz + a), seg(X, 0.01, zz - a, X, 0.01, zz + a));
  D.push(seg(xx, 0.01, -Z, xx, 0.01, Z), seg(xx - a, 0.01, -Z, xx + a, 0.01, -Z), seg(xx - a, 0.01, Z, xx + a, 0.01, Z));
  g.add(drawn(D, 5, inkMat('#193175', 1.6)));
  // the stalls around it
  const N = [];
  const out = (x0, z0, x1, z1) => N.push(rect(x0, z0, x1, z1), seg(x0, 0.01, z0, x1, 0.01, z1), seg(x1, 0.01, z0, x0, 0.01, z1));
  out(-X, -Z - 6, X, -Z - 0.05);
  out(-X - 12, -Z - 6, -X - 3, Z);
  out(X + 3, -Z - 6, X + 12, Z);
  out(-X - 12, Z + 3, -X + 1, Z + 9);
  out(X - 5, Z + 3, X + 12, Z + 9);
  g.add(drawn(N, 6, grey));
  g.marks = { w: [0, 0, zz + 0.55], d: [xx + 0.7, 0, 0], a1: [0, 0, Z + 2.2], a2: [-X - 1.5, 0, 0], a3: [X + 1.9, 0, -Z + 0.6], back: [0, 0, -Z - 1.6] };
  return g;
}

/* ---------- 4. the hall ---------- */
export function hall(w, d) {
  const g = new Fade();
  const [X, Z] = [w / 2, d / 2];
  const pale = std('#dfe3ea', 0.9);
  const mid = std('#cfd5df', 0.9);
  const L = [];
  const block = (bw, bh, bd, x, y, z, m = pale) => {
    const geo = new T.BoxGeometry(bw, bh, bd);
    const q = new T.Mesh(geo, m);
    q.position.set(x, y + bh / 2, z);
    g.add(q);
    L.push(edges(geo, new T.Matrix4().makeTranslation(x, y + bh / 2, z)));
  };
  // quiet, unfinished shapes of the neighbours
  const stall = (cx, cz, sw, sd, h, face = 1) => {
    block(sw, 0.1, sd, cx, 0, cz, mid);
    block(sw, h, 0.12, cx, 0.1, cz - face * (sd / 2 - 0.06));
    block(sw, 0.6, sd - 0.2, cx, h - 0.5, cz);
    block(0.24, h - 0.6, 0.24, cx - sw / 2 + 0.3, 0.1, cz + face * (sd / 2 - 0.4), mid);
    block(0.24, h - 0.6, 0.24, cx + sw / 2 - 0.3, 0.1, cz + face * (sd / 2 - 0.4), mid);
    block(sw * 0.24, 0.95, 0.6, cx, 0.1, cz + face * (sd / 2 - 1), mid);
  };
  stall(-X - 8.5, -1.5, 9, 6, 3.6);
  stall(X + 9, -2, 10, 6, 4.1);
  stall(-3, -Z - 3.4, 6, 6, 3.4, -1);
  stall(6.5, -Z - 3.4, 6, 6, 3.4, -1);
  stall(-X - 7, -Z - 11, 10, 6, 4.6);
  stall(4, -Z - 13, 14, 7, 4.2);
  stall(X + 13, -Z - 12, 9, 7, 5);
  // roof trusses
  const R = [];
  for (const z of [-20, -10, 0]) {
    for (const y of [9.4, 10.6]) R.push(seg(-42, y, z, 42, y, z));
    for (let x = -42; x < 42; x += 3) R.push(seg(x, 10.6, z, x + 1.5, 9.4, z), seg(x + 1.5, 9.4, z, x + 3, 10.6, z));
  }
  g.add(drawn(L, 8, inkMat('#b4bccb', 1)));
  g.add(drawn(R, 9, inkMat('#c3cad6', 1)));
  return g;
}
