// Everything that can stand on a planned stall. Each piece is built round its own centre, facing +z,
// w × d metres on the floor. where: how it likes to stand. pre, back: room to leave in front and behind.
import * as T from '../vendor/three.module.min.js';
import { Part, closeUp, solid, drawn, box, rr, lift, slab, cyl, chair, table, plant, product, rng } from './stall.js';

export const SETS = [['meet', 'Meet and talk'], ['show', 'Show products'], ['screen', 'Screens'], ['green', 'Prints and plants'], ['use', 'Service and stage']];

const face = (P, w, h, mat, x, y, z, ry = 0, edges = false) => P.add(new T.PlaneGeometry(w, h), mat, { at: [x, y, z], ry, uv: 'keep', edges: edges ? undefined : false });
const plate = (P, w, x, y, z, mat = 'label', ry = 0) => face(P, w, w / 4, mat, x, y, z, ry);

function glassRoom(P, w, d) {
  const h = 2.45;
  const [X, Z] = [w / 2, d / 2];
  P.add(box(w, h, 0.07), 'white', { at: [0, h / 2, -Z + 0.035] });
  P.add(box(0.07, h, d - 0.07), 'white', { at: [-X + 0.035, h / 2, 0.035] });
  P.add(box(0.07, h, d - 0.07), 'accent', { at: [X - 0.035, h / 2, 0.035] });
  P.add(box(w, 0.26, 0.08), 'white', { at: [0, h - 0.13, Z - 0.04] });
  P.add(box(w - 0.02, 0.04, d - 0.02), 'white', { at: [0, h, 0] });
  P.add(box(w - 0.14, 0.05, 0.05), 'black', { at: [0, 0.025, Z - 0.04] });
  const n = Math.round(w);
  for (let i = 0; i <= n; i++) P.add(box(0.035, h - 0.26, 0.05), 'black', { at: [-X + 0.09 + ((w - 0.18) * i) / n, (h - 0.26) / 2, Z - 0.04], edges: false });
  P.add(box(w - 0.14, h - 0.3, 0.012), 'glass', { at: [0, (h - 0.26) / 2, Z - 0.04] });
  P.add(box(w - 0.14, 0.6, 0.016), 'frost', { at: [0, 1.1, Z - 0.04], edges: false });
  P.add(box(0.02, 0.5, 0.04), 'steel', { at: [-X + 0.09 + (w - 0.18) * 0.61, 1, Z + 0.01], edges: false });
  P.add(box(w * 0.5, 0.015, 0.05), 'led', { at: [0, h - 0.04, 0], edges: false });
  const r = w > 2.5 ? 0.45 : 0.34;
  table(P, 0, -0.08, r);
  for (const a of w > 2.5 ? [0.6, 2.2, 3.8, 5.3] : [0.8, 2.6, 4.7]) chair(P, Math.sin(a) * (r + 0.36), -0.08 + Math.cos(a) * (r + 0.2), a);
  face(P, w * 0.42, w * 0.24, 'screen', 0, 1.55, -Z + 0.075);
}
function closed(P, w, d, h, door) {
  const [X, Z] = [w / 2, d / 2];
  P.add(box(w, h, d), 'white', { at: [0, h / 2, 0] });
  P.add(box(door + 0.08, 2.14, 0.02), 'black', { at: [X - door / 2 - 0.22, 1.07, Z + 0.004], edges: false });
  P.add(box(door, 2.08, 0.03), 'oak', { at: [X - door / 2 - 0.22, 1.05, Z + 0.006] });
  P.add(box(0.02, 0.2, 0.05), 'steel', { at: [X - door - 0.12, 1.02, Z + 0.03], edges: false });
}
function stool(P, x, z, mat = 'oak') {
  P.add(cyl(0.17, 0.045, 28), mat, { at: [x, 0.72, z] });
  P.add(cyl(0.02, 0.72, 10), 'black', { at: [x, 0, z], edges: false });
  P.add(cyl(0.19, 0.015, 28), 'black', { at: [x, 0, z] });
  P.add(new T.TorusGeometry(0.13, 0.009, 8, 28), 'black', { at: [x, 0.26, z], rx: Math.PI / 2, edges: false });
}
function sofa(P, w, x, z, ry, mat = 'fabric') {
  const at = (a, y, b) => ({ at: [x + a * Math.cos(ry) + b * Math.sin(ry), y, z - a * Math.sin(ry) + b * Math.cos(ry)], ry });
  P.add(slab(w, 0.26, 0.82, 0.08, 0.02), mat, { ...at(0, 0.12, 0), edges: slab(w, 0.26, 0.82, 0.08) });
  const n = Math.round(w / 0.75);
  for (let i = 0; i < n; i++) P.add(slab((w - 0.32) / n - 0.015, 0.13, 0.6, 0.05, 0.02), mat, { ...at(-w / 2 + 0.16 + ((w - 0.32) * (i + 0.5)) / n, 0.37, 0.08), edges: i ? false : undefined });
  P.add(slab(w, 0.46, 0.2, 0.07, 0.02), mat, { ...at(0, 0.32, -0.31), edges: slab(w, 0.46, 0.2, 0.07) });
  for (const s of [-1, 1]) P.add(slab(0.16, 0.3, 0.8, 0.06, 0.02), mat, { ...at(s * (w / 2 - 0.08), 0.32, 0), edges: slab(0.16, 0.3, 0.8, 0.06) });
  for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) P.add(cyl(0.02, 0.12, 8), 'timber', { ...at(a * (w / 2 - 0.12), 0, b * 0.32), edges: false });
}
function led(P, w, h, y, d) {
  P.add(box(w + 0.1, h + 0.1, 0.1), 'black', { at: [0, y + h / 2, -d / 2 + 0.06] });
  face(P, w, h, 'screen', 0, y + h / 2, -d / 2 + 0.1125);
  P.add(box(w * 0.92, y - 0.08, d - 0.02), 'white', { at: [0, (y - 0.08) / 2, 0] });
  P.add(box(w * 0.92, 0.03, d), 'oak', { at: [0, y - 0.065, 0], edges: false });
}
// small packs and bottles for shelves
function goods(P, r, x0, x1, y, z, top) {
  for (let x = x0; x < x1 - 0.06; ) {
    const k = r();
    const w = 0.09 + r() * 0.09;
    const h = Math.min(top, 0.13 + r() * 0.18);
    const mat = ['white', 'accent', 'oak', 'dark'][Math.floor(r() * 4)];
    if (x + w > x1) break;
    if (k < 0.55) P.add(box(w, h, 0.13), mat, { at: [x + w / 2, y + h / 2, z], edges: k < 0.3 ? undefined : false });
    else {
      P.add(cyl(w * 0.42, h * 0.72, 18), mat, { at: [x + w / 2, y, z], edges: k < 0.7 ? undefined : false });
      P.add(cyl(w * 0.18, h * 0.28, 12), 'steel', { at: [x + w / 2, y + h * 0.72, z], edges: false });
    }
    x += w + 0.05 + (r() > 0.8 ? 0.12 : 0);
  }
}
const plinth = (P, x, z, h, s = 0.52) => (P.add(slab(s, h, s, 0.03), 'white', { at: [x, 0, z] }), P.add(slab(s + 0.004, 0.05, s + 0.004, 0.032), 'accent', { at: [x, h - 0.06, z], edges: false }));

const item = (k, set, name, w, d, h, where, build, more = {}) => ({ k, set, name, w, d, h, where, build, pre: 0.5, back: 0, ...more });
export const KIT = [
  item('counter', 'meet', 'Reception counter', 1.8, 0.66, 1.1, 'front', (P) => {
    P.add(slab(1.7, 0.1, 0.5, 0.22), 'black', { edges: false });
    P.add(slab(1.76, 0.86, 0.58, 0.26, 0.006), 'white', { at: [0, 0.1, 0], edges: slab(1.76, 0.86, 0.58, 0.26) });
    P.add(slab(1.764, 0.09, 0.584, 0.262), 'accent', { at: [0, 0.1, 0], edges: false });
    P.add(slab(1.8, 0.04, 0.64, 0.29), 'oak', { at: [0, 0.96, 0] });
    plate(P, 1, 0, 0.56, 0.293);
  }, { pre: 0.6, back: 0.8, max: 3 }),
  item('curve', 'meet', 'Curved counter', 2.4, 1.2, 1.1, 'front', (P) => {
    const arc = (r, t, a) => {
      const s = new T.Shape();
      s.absarc(0, 0, r, -Math.PI / 2 - a, -Math.PI / 2 + a, false);
      s.absarc(0, 0, r - t, -Math.PI / 2 + a, -Math.PI / 2 - a, true);
      return s;
    };
    const z = -0.88; // shapes are drawn y down the page, so the bow faces +z
    P.add(lift(arc(1.4, 0.44, 1), 0.1, 0, 30), 'black', { at: [0, 0, z], edges: false });
    P.add(lift(arc(1.45, 0.52, 1), 0.86, 0, 30), 'accent', { at: [0, 0.1, z] });
    P.add(lift(arc(1.48, 0.6, 1.02), 0.045, 0, 30), 'white', { at: [0, 0.96, z] });
    P.add(lift(arc(1.462, 0.014, 0.96), 0.03, 0, 30), 'led', { at: [0, 0.86, z], edges: false });
    const g = new T.PlaneGeometry(1.2, 0.3, 24, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) (p.setZ(i, Math.cos(p.getX(i) / 1.456) * 1.456), p.setX(i, Math.sin(p.getX(i) / 1.456) * 1.456));
    P.add(g, 'labelW', { at: [0, 0.54, z], uv: 'keep', edges: false });
  }, { pre: 0.6, back: 0.7, max: 2 }),
  item('room', 'meet', 'Glass meeting room', 3, 2.4, 2.5, 'corner', (P) => glassRoom(P, 3, 2.4), { pre: 0.9, max: 3 }),
  item('roomS', 'meet', 'Small meeting room', 2, 2, 2.5, 'corner', (P) => glassRoom(P, 2, 2), { pre: 0.8, max: 4 }),
  item('roomC', 'meet', 'Closed meeting room', 3, 2.4, 2.5, 'corner', (P) => {
    closed(P, 3, 2.4, 2.5, 0.85);
    P.add(box(1.5, 1.3, 0.02), 'slat', { at: [-0.55, 1.35, 1.2] });
    plate(P, 1.1, -0.55, 1.35, 1.215, 'labelW');
  }, { pre: 0.9, max: 3 }),
  item('cafe', 'meet', 'Table with three chairs', 1.9, 1.9, 0.8, 'middle', (P) => {
    table(P, 0, 0, 0.38);
    for (let k = 0; k < 3; k++) chair(P, Math.sin(k * 2.094 + 0.4) * 0.64, Math.cos(k * 2.094 + 0.4) * 0.64, k * 2.094 + 0.4, k === 1 ? 'carpet' : 'fabric');
  }, { pre: 0.2 }),
  item('bar', 'meet', 'High table with stools', 1.5, 1.5, 1.1, 'middle', (P) => {
    table(P, 0, 0, 0.36, 1.05);
    for (let k = 0; k < 4; k++) stool(P, Math.sin(k * 1.571 + 0.78) * 0.56, Math.cos(k * 1.571 + 0.78) * 0.56, k % 2 ? 'oak' : 'carpet');
  }, { pre: 0.2 }),
  item('sofa', 'meet', 'Sofa corner', 2.5, 2.2, 0.8, 'middle', (P) => {
    P.add(slab(2.3, 0.012, 1.9, 0.02), 'grey', { at: [0, 0, 0.05] });
    sofa(P, 2, 0, -0.66, 0);
    chair(P, -0.82, 0.62, -0.6, 'carpet'), chair(P, 0.82, 0.62, 0.6, 'carpet');
    P.add(cyl(0.36, 0.03, 36), 'oak', { at: [0, 0.36, 0.22] });
    P.add(cyl(0.025, 0.36, 10), 'black', { at: [0, 0.01, 0.22], edges: false });
    P.add(cyl(0.22, 0.012, 28), 'black', { at: [0, 0.012, 0.22] });
  }, { pre: 0.3 }),
  item('duo', 'meet', 'Two armchairs', 2, 0.9, 0.8, 'middle', (P) => {
    chair(P, -0.62, 0, -1.25), chair(P, 0.62, 0, 1.25);
    P.add(cyl(0.25, 0.03, 32), 'white', { at: [0, 0.5, 0] });
    P.add(cyl(0.02, 0.5, 10), 'metal', { edges: false });
    P.add(cyl(0.17, 0.012, 28), 'metal');
  }, { pre: 0.2 }),

  item('plinth', 'show', 'Plinth with glass case', 0.56, 0.56, 1.4, 'edge', (P, n) => {
    plinth(P, 0, 0, 0.86);
    product(P, n, 0, 0.86, 0);
    P.add(box(0.46, 0.46, 0.46), 'glass', { at: [0, 1.09, 0] });
  }, { pre: 0.3, back: 0.3, vary: 3 }),
  item('steps', 'show', 'Three plinths in steps', 1.7, 0.6, 1.5, 'edge', (P) => [0.5, 0.8, 1.1].forEach((h, i) => (plinth(P, (i - 1) * 0.56, 0, h), product(P, i + 1, (i - 1) * 0.56, h, 0)))),
  item('table', 'show', 'Product table', 1.8, 0.8, 1.3, 'middle', (P) => {
    P.add(slab(1.8, 0.05, 0.8, 0.03), 'oak', { at: [0, 0.85, 0] });
    for (const s of [-1, 1]) P.add(box(0.05, 0.85, 0.7), 'white', { at: [s * 0.8, 0.425, 0] });
    P.add(box(1.56, 0.32, 0.03), 'accent', { at: [0, 0.68, 0.33] });
    plate(P, 0.9, 0, 0.68, 0.347, 'labelW');
    [-0.58, 0, 0.58].forEach((x, i) => product(P, i, x, 0.9, -0.02));
  }, { pre: 0.3, back: 0.3 }),
  item('cabinet', 'show', 'Tall glass cabinet', 1, 0.46, 2.1, 'wall', (P) => {
    P.add(slab(1, 0.36, 0.46, 0.02), 'white');
    P.add(slab(1, 0.16, 0.46, 0.02), 'white', { at: [0, 1.94, 0] });
    P.add(box(0.9, 0.01, 0.36), 'led', { at: [0, 1.935, 0], edges: false });
    P.add(box(0.98, 1.58, 0.44), 'glass', { at: [0, 1.15, 0] });
    for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) P.add(box(0.02, 1.58, 0.02), 'black', { at: [a * 0.48, 1.15, b * 0.21], edges: false });
    [0.36, 0.88, 1.4].forEach((y, j) => {
      if (j) P.add(box(0.95, 0.01, 0.4), 'frost', { at: [0, y - 0.005, 0] });
      product(P, j, -0.24, y, 0), product(P, j + 1, 0.24, y, 0);
    });
  }),
  item('shelf', 'show', 'Shelf unit', 2, 0.42, 2.3, 'wall', (P) => {
    const r = rng(71);
    P.add(box(2, 2.3, 0.04), 'slat', { at: [0, 1.15, -0.19] });
    for (const s of [-1, 0, 1]) P.add(box(0.03, 2.3, 0.38), 'white', { at: [s * 0.985, 1.15, 0.01] });
    [0.06, 0.52, 0.98, 1.44, 1.9].forEach((y) => {
      P.add(box(2, 0.03, 0.38), 'white', { at: [0, y, 0.01] });
      P.add(box(1.94, 0.008, 0.012), 'led', { at: [0, y - 0.02, 0.17], edges: false });
      goods(P, r, -0.92, -0.06, y + 0.015, 0.02, 0.36), goods(P, r, 0.08, 0.94, y + 0.015, 0.02, 0.36);
    });
  }),
  item('samples', 'show', 'Sample boards', 1.8, 0.5, 2.1, 'wall', (P) => {
    P.add(box(1.8, 2, 0.05), 'white', { at: [0, 1.05, -0.18] });
    P.add(box(1.8, 0.1, 0.48), 'black', { at: [0, 0.05, 0], edges: false });
    const mats = ['oak', 'stone', 'slat', 'accent', 'grey', 'white', 'dark', 'steel', 'timber', 'moss', 'carpet', 'fabric'];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) P.add(box(0.38, 0.52, 0.03), mats[j * 4 + i], { at: [-0.63 + i * 0.42, 0.52 + j * 0.57, -0.14] });
    for (let i = 0; i < 5; i++) P.add(box(0.3, 0.42, 0.015), mats[(i * 5) % 12], { at: [-0.68 + i * 0.34, 0.3, 0.02 + (i % 2) * 0.04], rx: -0.22 });
  }),
  item('rail', 'show', 'Clothes rail', 1.6, 0.55, 1.6, 'wall', (P) => {
    for (const s of [-1, 1]) (P.add(box(0.03, 1.55, 0.03), 'black', { at: [s * 0.77, 0.775, 0] }), P.add(box(0.04, 0.03, 0.55), 'black', { at: [s * 0.77, 0.015, 0] }));
    P.add(box(1.56, 0.03, 0.03), 'black', { at: [0, 1.55, 0] });
    P.add(box(1.5, 0.03, 0.4), 'oak', { at: [0, 0.2, 0] });
    const mats = ['accent', 'white', 'dark', 'fabric', 'accent', 'grey', 'white', 'dark', 'fabric', 'accent', 'white'];
    mats.forEach((m, i) => {
      const s = new T.Shape();
      const L = 0.72 + (i % 3) * 0.08;
      [[-0.05, 0], [-0.21, -0.08], [-0.24, -0.4], [-0.17, -0.4], [-0.18, -L], [0.18, -L], [0.17, -0.4], [0.24, -0.4], [0.21, -0.08], [0.05, 0]].forEach((p, k) => (k ? s.lineTo(...p) : s.moveTo(...p)));
      P.add(new T.ExtrudeGeometry(s, { depth: 0.045, bevelEnabled: false }), m, { at: [-0.62 + i * 0.123, 1.47, 0], ry: Math.PI / 2 - 0.12 });
      P.add(box(0.008, 0.07, 0.008), 'steel', { at: [-0.6 + i * 0.123, 1.5, 0], edges: false });
    });
  }, { back: 0.1 }),
  item('podium', 'show', 'Round display platform', 2.2, 2.2, 1.6, 'middle', (P) => {
    P.add(cyl(1.08, 0.18, 64), 'white', { edges: cyl(1.08, 0.18, 64) });
    P.add(cyl(1.02, 0.012, 64), 'dark', { at: [0, 0.18, 0] });
    P.add(new T.TorusGeometry(1.075, 0.012, 8, 72), 'led', { at: [0, 0.05, 0], rx: Math.PI / 2, edges: false });
    // a large bearing on a stand
    P.add(slab(0.8, 0.22, 0.4, 0.04), 'black', { at: [0, 0.19, 0] });
    P.add(new T.TorusGeometry(0.46, 0.12, 24, 64), 'steel', { at: [0, 0.92, 0], ry: 0.3, edges: false });
    P.add(new T.TorusGeometry(0.24, 0.07, 20, 56), 'steel', { at: [0, 0.92, 0], ry: 0.3, edges: false });
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * Math.PI * 2;
      P.add(new T.SphereGeometry(0.07, 18, 12), 'steel', { at: [Math.cos(a) * 0.34 * Math.cos(0.3), 0.92 + Math.sin(a) * 0.34, -Math.cos(a) * 0.34 * Math.sin(0.3)], edges: false });
    }
    P.add(new T.CylinderGeometry(0.58, 0.58, 0.2, 40, 1, true), 'accent', { at: [0, 0.92, 0], ry: 0.3, rx: Math.PI / 2, angle: 40 });
  }, { pre: 0.4, back: 0.4 }),
  item('machine', 'show', 'Machine on a base', 2.6, 1.4, 2, 'middle', (P) => {
    P.add(slab(2.6, 0.1, 1.4, 0.03), 'dark');
    P.add(slab(2.2, 0.7, 1, 0.04), 'white', { at: [0, 0.1, 0] });
    P.add(slab(1.5, 1.1, 0.96, 0.05), 'white', { at: [-0.33, 0.8, 0] });
    P.add(box(1.52, 0.1, 0.98), 'accent', { at: [-0.33, 1.86, 0], edges: false });
    P.add(box(1, 0.72, 0.03), 'dark', { at: [-0.4, 1.32, 0.49] });
    P.add(box(0.92, 0.64, 0.02), 'glass', { at: [-0.4, 1.32, 0.52], edges: false });
    P.add(cyl(0.12, 0.34, 24), 'steel', { at: [-0.4, 1.2, 0.3] });
    P.add(box(0.44, 0.06, 0.3), 'steel', { at: [-0.4, 1.04, 0.3], edges: false });
    P.add(box(0.03, 0.5, 0.04), 'steel', { at: [0.2, 1.32, 0.53], edges: false });
    P.add(slab(0.5, 0.5, 0.7, 0.03), 'dark', { at: [0.78, 0.8, 0] });
    P.add(box(0.05, 0.5, 0.05), 'metal', { at: [0.78, 1.5, 0.2], edges: false });
    P.add(box(0.4, 0.34, 0.06), 'black', { at: [0.78, 1.72, 0.28], ry: 0.2 });
    face(P, 0.34, 0.24, 'screen', 0.787, 1.73, 0.3125, 0.2);
    for (let i = 0; i < 4; i++) P.add(box(0.4, 0.02, 0.012), 'dark', { at: [-0.7, 0.3 + i * 0.07, 0.505], edges: false });
    P.add(cyl(0.05, 0.24, 16), 'accent', { at: [-0.95, 1.9, -0.3] });
    plate(P, 0.7, 0.42, 0.42, 0.507);
  }, { pre: 0.5, back: 0.4 }),

  item('led', 'screen', '3 m LED wall', 3.1, 0.4, 2.7, 'wall', (P) => led(P, 3, 1.7, 0.85, 0.4), { pre: 1, max: 3 }),
  item('ledL', 'screen', '5 m LED wall', 5.1, 0.45, 3.3, 'wall', (P) => led(P, 5, 2.5, 0.65, 0.45), { pre: 1.2, max: 2 }),
  item('tv', 'screen', 'TV on a stand', 1.3, 0.5, 1.8, 'wall', (P) => {
    P.add(slab(0.8, 0.03, 0.5, 0.04), 'black');
    P.add(box(0.08, 1.3, 0.05), 'black', { at: [0, 0.66, -0.05] });
    P.add(box(1.28, 0.74, 0.05), 'black', { at: [0, 1.42, 0] });
    face(P, 1.23, 0.69, 'screen', 0, 1.42, 0.0265);
  }),
  item('totem', 'screen', 'Upright screen', 0.72, 0.42, 2, 'edge', (P) => {
    P.add(slab(0.72, 0.05, 0.42, 0.04), 'black');
    P.add(slab(0.7, 1.95, 0.14, 0.03), 'black', { at: [0, 0.04, 0] });
    face(P, 0.62, 1.1, 'screenP', 0, 1.35, 0.0715);
    plate(P, 0.5, 0, 0.42, 0.0715, 'labelW');
  }),
  item('kiosk', 'screen', 'Touch screen', 0.6, 0.5, 1.2, 'edge', (P) => {
    P.add(slab(0.5, 0.03, 0.44, 0.05), 'black');
    P.add(slab(0.3, 0.98, 0.16, 0.04), 'white', { at: [0, 0.02, -0.04] });
    P.add(box(0.6, 0.38, 0.04), 'black', { at: [0, 1.08, 0.04], rx: -0.75 });
    P.add(new T.PlaneGeometry(0.55, 0.32).translate(0, 0, 0.0212), 'screen', { at: [0, 1.08, 0.04], rx: -0.75, uv: 'keep', edges: false });
  }, { pre: 0.6 }),

  item('print', 'green', 'Lit print', 2.1, 0.3, 2.6, 'wall', (P) => {
    P.add(box(2.1, 2.56, 0.12), 'metal', { at: [0, 1.3, 0] });
    for (const s of [-1, 1]) P.add(box(0.4, 0.02, 0.3), 'black', { at: [s * 0.8, 0.01, 0] });
    face(P, 1.98, 2.46, 'print', 0, 1.3, 0.0615), face(P, 1.98, 2.46, 'print', 0, 1.3, -0.0615, Math.PI);
  }),
  item('photo', 'green', 'Photo wall', 2.6, 0.4, 2.4, 'wall', (P) => {
    P.add(box(2.6, 2.4, 0.08), 'accent', { at: [0, 1.2, -0.14] });
    for (let j = 0; j < 5; j++) for (let i = 0; i < (j % 2 ? 2 : 3); i++) plate(P, 0.62, (i - (j % 2 ? 0.5 : 1)) * 0.82, 0.4 + j * 0.43, -0.098, 'labelW');
    P.add(box(2.6, 0.015, 0.4), 'carpet', { at: [0, 0.008, 0] });
  }, { pre: 1.2, max: 2 }),
  item('greenwall', 'green', 'Green wall', 2, 0.3, 2.5, 'wall', (P) => {
    P.add(box(2, 2.5, 0.16), 'moss', { at: [0, 1.25, -0.04] });
    P.add(box(2.04, 0.1, 0.24), 'white', { at: [0, 0.05, 0] });
    const r = rng(5);
    for (let i = 0; i < 150; i++) {
      const [x, y, k] = [-0.94 + r() * 1.88, 0.18 + r() * 2.24, 0.05 + r() * 0.075];
      if (Math.abs(x) < 0.82 && Math.abs(y - 1.55) < 0.36) continue; // clear of the name plate
      P.add(new T.IcosahedronGeometry(k, 0), 'moss', { at: [x, y, 0.05 + r() * 0.03], ry: r() * 6, rx: r() * 6, edges: i % 7 ? false : undefined });
    }
    P.add(box(1.36, 0.42, 0.02), 'white', { at: [0, 1.55, 0.14] });
    plate(P, 1.2, 0, 1.55, 0.152);
  }),
  item('divider', 'green', 'Wooden screen', 1.8, 0.2, 2.4, 'middle', (P) => {
    P.add(box(1.8, 0.06, 0.2), 'white', { at: [0, 0.03, 0] }), P.add(box(1.8, 0.05, 0.12), 'oak', { at: [0, 2.38, 0] });
    for (let i = 0; i < 17; i++) P.add(box(0.04, 2.3, 0.09), 'oak', { at: [-0.86 + i * 0.1075, 1.21, 0], edges: i % 2 ? false : undefined });
  }, { pre: 0.3 }),
  item('plant', 'green', 'Plant', 0.45, 0.45, 1.4, 'edge', (P, n) => plant(P, 0, 0, 1.1, 0, 3 + n * 4), { pre: 0, vary: 2 }),
  item('planter', 'green', 'Long planter', 1.6, 0.42, 1.1, 'edge', (P) => {
    P.add(slab(1.6, 0.5, 0.42, 0.04), 'white');
    P.add(slab(1.604, 0.05, 0.424, 0.042), 'accent', { at: [0, 0.06, 0], edges: false });
    const r = rng(9);
    for (let i = 0; i < 7; i++) {
      const Q = { add: (g, m, o) => (m === 'leaf' ? P.add(g, m, o) : g.dispose()) };
      plant(Q, -0.66 + i * 0.22, 0, 0.62 + r() * 0.16, 0.24, 11 + i);
    }
  }, { pre: 0 }),

  item('store', 'use', 'Storage room', 1.5, 1.2, 2.5, 'corner', (P) => closed(P, 1.5, 1.2, 2.5, 0.75), { pre: 0.8, max: 2 }),
  item('coffee', 'use', 'Coffee bar', 2.2, 0.7, 1.5, 'wall', (P) => {
    P.add(slab(2.16, 0.96, 0.62, 0.03), 'slat', { tall: false });
    P.add(slab(2.2, 0.045, 0.7, 0.04), 'stone', { at: [0, 0.96, 0] });
    P.add(box(1.9, 0.02, 0.012), 'led', { at: [0, 0.94, 0.316], edges: false });
    P.add(slab(0.56, 0.4, 0.4, 0.05), 'steel', { at: [-0.62, 1.005, -0.08] });
    P.add(box(0.5, 0.05, 0.34), 'black', { at: [-0.62, 1.43, -0.08], edges: false });
    for (const x of [-0.72, -0.52]) P.add(cyl(0.03, 0.07, 14), 'black', { at: [x, 1.16, 0.15], edges: false });
    P.add(cyl(0.09, 0.3, 20), 'glass', { at: [-0.15, 1.1, -0.1] }), P.add(cyl(0.1, 0.1, 20), 'black', { at: [-0.15, 1.005, -0.1] });
    for (let i = 0; i < 6; i++) P.add(cyl(0.032, 0.075, 16, 0.04), i % 3 ? 'white' : 'accent', { at: [0.25 + (i % 3) * 0.12, 1.005, -0.14 + Math.floor(i / 3) * 0.13] });
    plate(P, 1.1, 0.1, 0.55, 0.3145, 'labelW');
  }, { pre: 0.8, back: 0, max: 2 }),
  item('rack', 'use', 'Brochure stand', 0.5, 0.4, 1.5, 'edge', (P) => {
    P.add(slab(0.46, 0.03, 0.38, 0.04), 'black');
    P.add(box(0.42, 1.44, 0.03), 'white', { at: [0, 0.74, -0.08], rx: -0.1 });
    for (let i = 0; i < 4; i++) (P.add(box(0.4, 0.02, 0.09), 'metal', { at: [0, 0.32 + i * 0.32, 0.03 - i * 0.032] }), P.add(box(0.21, 0.29, 0.02), i % 2 ? 'white' : 'accent', { at: [0, 0.48 + i * 0.32, 0.02 - i * 0.032], rx: -0.1 }));
  }),
  item('stage', 'use', 'Small stage', 3, 2, 1.4, 'middle', (P) => {
    P.add(slab(3, 0.25, 2, 0.03), 'dark');
    P.add(slab(2.94, 0.012, 1.94, 0.02), 'oak', { at: [0, 0.25, 0], edges: false });
    P.add(box(2.96, 0.02, 0.012), 'led', { at: [0, 0.2, 1.004], edges: false });
    P.add(slab(0.6, 1.02, 0.4, 0.04), 'accent', { at: [0.9, 0.262, 0.2] });
    P.add(box(0.66, 0.04, 0.46), 'white', { at: [0.9, 1.3, 0.2], rx: 0.18 });
    plate(P, 0.48, 0.9, 0.86, 0.404, 'labelW');
    P.add(slab(0.9, 0.12, 0.34, 0.03), 'dark', { at: [-0.4, 0, 1.18 - 0.17 - 0.02], edges: false });
  }, { pre: 1.2, max: 2 }),
  item('seats', 'use', 'Six seats for talks', 2.2, 1.7, 0.8, 'middle', (P) => {
    for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) chair(P, (i - 1) * 0.72, -0.42 + j * 0.86, 0, j ? 'fabric' : 'carpet');
  }, { pre: 0.2 }),
  item('water', 'use', 'Water stand', 0.4, 0.4, 1.3, 'wall', (P) => {
    P.add(slab(0.36, 0.96, 0.36, 0.05), 'white');
    P.add(box(0.26, 0.3, 0.02), 'dark', { at: [0, 0.72, 0.181], edges: false });
    P.add(cyl(0.13, 0.34, 26), 'glass', { at: [0, 0.98, 0] });
    P.add(cyl(0.05, 0.06, 16), 'accent', { at: [0, 0.94, 0], edges: false });
    for (const x of [-0.05, 0.05]) P.add(box(0.03, 0.04, 0.04), x > 0 ? 'accent' : 'metal', { at: [x, 0.8, 0.2], edges: false });
  }, { max: 2 }),
];
export const BY = Object.fromEntries(KIT.map((i) => [i.k, i]));

// people, only to show the scale
function person(P, n) {
  const h = [1.72, 1.64, 1.8, 1.69][n % 4] / 1.75;
  const limb = (x, y, z, r, L, rx = 0, rz = 0) => P.add(new T.CapsuleGeometry(r * h, L * h, 6, 14), 'figure', { at: [x * h, y * h, z * h], rx, rz, edges: false });
  const s = n % 2 ? 1 : -1;
  limb(-0.09, 0.44, 0.03 * s, 0.07, 0.72, 0.05 * s, 0.02), limb(0.09, 0.44, -0.03 * s, 0.07, 0.72, -0.05 * s, -0.02);
  P.add(new T.LatheGeometry([[0, 0.8], [0.15, 0.82], [0.165, 0.95], [0.15, 1.12], [0.19, 1.34], [0.17, 1.44], [0.07, 1.49], [0.055, 1.55], [0, 1.55]].map((p) => new T.Vector2(p[0] * h, p[1] * h)), 28).scale(1.1, 1, 0.72), 'figure', { angle: 80 });
  P.add(new T.SphereGeometry(0.1 * h, 24, 18).scale(0.92, 1.18, 1), 'figure', { at: [0, 1.65 * h, 0.01], edges: false });
  const up = n % 3 === 0;
  limb(-0.215, 1.2, 0, 0.048, 0.24, 0, 0.1), limb(-0.24, 0.95, 0.04, 0.04, 0.24, -0.25, 0.02);
  limb(0.215, 1.2, 0.02, 0.048, 0.24, up ? -0.3 : 0, -0.1), up ? limb(0.2, 1.1, 0.2, 0.04, 0.22, -1.7, 0.15) : limb(0.24, 0.95, 0.04, 0.04, 0.24, -0.2, -0.02);
}

// built once, then shared by every copy
const made = new Map();
function geometry(key, build) {
  if (!made.has(key)) {
    const P = new Part(key, key, 'furniture');
    closeUp(true);
    build(P);
    closeUp(false);
    made.set(key, { solids: P.joined(), lines: P.lines.length ? drawn(P.lines, made.size + 40) : null });
  }
  return made.get(key);
}
function group(key, build, mats) {
  const m = geometry(key, build);
  const g = new T.Group();
  for (const [name, geo] of m.solids) g.add(solid(name, geo, mats, key));
  if (m.lines) g.add(m.lines.clone());
  return g;
}
export const piece = (k, mats, n = 0) => {
  const i = BY[k];
  const v = i.vary ? n % i.vary : 0;
  return group(`${k}-${v}`, (P) => i.build(P, v), mats);
};
export const visitor = (mats, n) => group(`person-${n % 4}`, (P) => person(P, n % 4), mats);
