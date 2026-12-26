// Everything that can stand on a planned stall. Each piece is built round its own centre, facing +z,
// w × d metres on the floor. where: how it likes to stand. pre, back: room to leave in front and behind.
// Single items are placed freely (free) and turn by 45°. Some may stand on others (on), some hang from
// above (hang), rugs lie under everything (flat). tops: where things can be put down on a piece, in its own
// metres. bodies: what really fills the space, [x, z, w, d, from, to]; without it the whole box counts.
import * as T from '../vendor/three.module.min.js';
import { Part, closeUp, solid, drawn, box, rr, lift, slab, cyl, softCyl, rng, turned, battens, roundTable as table, seat as chair } from './stall.js';
import { put } from './pieces.js';

export const SETS = [['meet', 'Meet and talk'], ['show', 'Show products'], ['one', 'Single items'], ['desk', 'On a table'], ['lamp', 'Single lights'], ['screen', 'Screens'], ['green', 'Prints and plants'], ['use', 'Service and stage']];

const face = (P, w, h, mat, x, y, z, ry = 0, edges = false, rx = 0) => P.add(new T.PlaneGeometry(w, h), mat, { at: [x, y, z], ry, rx, uv: 'keep', edges: edges ? undefined : false });
const plate = (P, w, x, y, z, mat = 'label', ry = 0) => face(P, w, w / 4, mat, x, y, z, ry);
const product = (P, i, x, y, z) => put(P, ['gear', 'valve', 'bearing'][i % 3], { at: [x, y, z] });
const seatAt = (x, z, h = 0.8, s = 0.5) => [x, z, s, s, 0, h];
const around = (n, r, from, s, h) => Array.from({ length: n }, (_, k) => seatAt(Math.sin((k * Math.PI * 2) / n + from) * r, Math.cos((k * Math.PI * 2) / n + from) * r, h, s));

function glassRoom(P, w, d) {
  const h = 2.45;
  const [X, Z] = [w / 2, d / 2];
  P.add(box(w, h, 0.07), 'white', { at: [0, h / 2, -Z + 0.035] });
  P.add(box(0.07, h, d - 0.07), 'white', { at: [-X + 0.035, h / 2, 0.035] });
  P.add(box(0.07, h, d - 0.07), 'accent', { at: [X - 0.035, h / 2, 0.035] });
  battens(P, w - 0.16, h - 0.08, 0, 0.03, -Z + 0.076, { step: 0.07 });
  P.add(box(w - 0.14, 0.2, 0.09), 'white', { at: [0, h - 0.1, Z - 0.045] });
  P.add(box(w - 0.02, 0.04, d - 0.02), 'white', { at: [0, h, 0] });
  for (const y of [0.02, h - 0.215]) P.add(box(w - 0.14, 0.035, 0.05), 'black', { at: [0, y, Z - 0.045] });
  const n = Math.round(w);
  for (let i = 0; i <= n; i++) P.add(box(0.03, h - 0.2, 0.05), 'black', { at: [-X + 0.09 + ((w - 0.18) * i) / n, (h - 0.2) / 2, Z - 0.045], edges: false });
  P.add(box(w - 0.14, h - 0.24, 0.01), 'glass', { at: [0, (h - 0.2) / 2, Z - 0.045] });
  P.add(new T.PlaneGeometry(w - 0.18, 0.5), 'frost', { at: [0, 1.12, Z - 0.0385], edges: false });
  P.add(box(0.022, 0.6, 0.022), 'steel', { at: [-X + 0.09 + (w - 0.18) * 0.61, 1.05, Z + 0.012], edges: false });
  for (const y of [0.8, 1.3]) P.add(box(0.014, 0.014, 0.05), 'steel', { at: [-X + 0.09 + (w - 0.18) * 0.61, y, Z - 0.01], edges: false });
  P.add(box(w - 0.2, 0.012, 0.03), 'led', { at: [0, h - 0.03, -Z + 0.13], edges: false });
  P.add(box(w * 0.5, 0.05, 0.05), 'black', { at: [0, h - 0.07, 0.05], edges: false }), P.add(box(w * 0.48, 0.006, 0.036), 'led', { at: [0, h - 0.0965, 0.05], edges: false });
  const r = w > 2.5 ? 0.45 : 0.34;
  table(P, 0, -0.08, r);
  for (const a of w > 2.5 ? [0.6, 2.2, 3.8, 5.3] : [0.8, 2.6, 4.7]) chair(P, Math.sin(a) * (r + 0.36), -0.08 + Math.cos(a) * (r + 0.2), a);
  P.add(box(w * 0.42 + 0.03, w * 0.24 + 0.03, 0.03), 'black', { at: [0, 1.55, -Z + 0.115], edges: false });
  face(P, w * 0.42, w * 0.24, 'screen', 0, 1.55, -Z + 0.1315);
}
const roomBodies = (w, d) => [[0, -d / 2 + 0.05, w, 0.12, 0, 2.5], [-w / 2 + 0.04, 0, 0.08, d, 0, 2.5], [w / 2 - 0.04, 0, 0.08, d, 0, 2.5], [0, d / 2 - 0.04, w, 0.1, 0, 2.5], ...(w > 2.5 ? [0.6, 2.2, 3.8, 5.3] : [0.8, 2.6, 4.7]).map((a) => seatAt(Math.sin(a) * ((w > 2.5 ? 0.45 : 0.34) + 0.36), -0.08 + Math.cos(a) * ((w > 2.5 ? 0.45 : 0.34) + 0.2)))];
function closed(P, w, d, h, door) {
  const [X, Z] = [w / 2, d / 2];
  P.add(box(w, h, d), 'white', { at: [0, h / 2, 0] });
  P.add(box(door + 0.05, 2.12, 0.012), 'black', { at: [X - door / 2 - 0.22, 1.06, Z + 0.003], edges: false });
  P.add(box(door, 2.08, 0.024), 'oak', { at: [X - door / 2 - 0.22, 1.05, Z + 0.008], tall: true });
  P.add(box(0.018, 0.16, 0.018), 'steel', { at: [X - door - 0.14, 1.02, Z + 0.055], edges: false }), P.add(box(0.012, 0.012, 0.045), 'steel', { at: [X - door - 0.14, 1.02, Z + 0.036], edges: false });
  P.add(box(w + 0.004, 0.06, d + 0.004), 'dark', { at: [0, 0.03, 0], edges: false });
}
function led(P, w, h, y, d) {
  P.add(box(w + 0.08, h + 0.08, 0.1), 'black', { at: [0, y + h / 2, -d / 2 + 0.06] });
  face(P, w, h, 'screen', 0, y + h / 2, -d / 2 + 0.1125);
  P.add(box(w * 0.9, 0.07, d - 0.1), 'black', { at: [0, 0.035, -0.03], edges: false });
  P.add(box(w * 0.92, y - 0.15, d - 0.02), 'white', { at: [0, 0.07 + (y - 0.15) / 2, 0] });
  const n = Math.round(w / 1);
  for (let i = 1; i < n; i++) P.add(box(0.004, y - 0.16, 0.004), 'black', { at: [-w * 0.46 + (w * 0.92 * i) / n, 0.07 + (y - 0.15) / 2, d / 2 - 0.0105], edges: false }); // doors
  P.add(box(w * 0.92 + 0.02, 0.03, d), 'oak', { at: [0, y - 0.065, 0], edges: undefined });
  P.add(box(w * 0.9, 0.008, 0.01), 'led', { at: [0, y - 0.087, d / 2 - 0.006], edges: false });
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
const plinth = (P, x, z, h, s = 0.52) => {
  P.add(slab(s - 0.05, 0.05, s - 0.05, 0.02), 'black', { at: [x, 0, z], edges: false });
  P.add(slab(s, h - 0.05, s, 0.014), 'white', { at: [x, 0.05, z] });
  P.add(slab(s + 0.003, 0.035, s + 0.003, 0.016), 'accent', { at: [x, 0.05, z], edges: false });
};

const one = (k, name, w, d, h, build, more) => item(k, 'one', name, w, d, h, 'middle', build, { free: true, pre: 0, ...more });
const top = (k, name, w, d, h, build, more) => item(k, 'desk', name, w, d, h, 'middle', build, { free: true, on: true, pre: 0, ...more });
const lamp = (k, name, w, d, h, build, more) => item(k, 'lamp', name, w, d, h, 'middle', build, { free: true, pre: 0, ...more });
const item = (k, set, name, w, d, h, where, build, more = {}) => ({ k, set, name, w, d, h, where, build, pre: 0.5, back: 0, ...more });
export const KIT = [
  item('counter', 'meet', 'Reception counter', 1.8, 0.66, 1.1, 'front', (P) => {
    P.add(slab(1.66, 0.1, 0.46, 0.2), 'black', { edges: false });
    P.add(slab(1.76, 0.86, 0.58, 0.26, 0.005), 'white', { at: [0, 0.1, 0], edges: slab(1.76, 0.86, 0.58, 0.26) });
    P.add(slab(1.763, 0.07, 0.583, 0.262), 'accent', { at: [0, 0.1, 0], edges: false });
    P.add(slab(1.72, 0.02, 0.55, 0.24), 'black', { at: [0, 0.958, 0], edges: false });
    P.add(slab(1.735, 0.007, 0.565, 0.25), 'led', { at: [0, 0.959, 0], edges: false });
    P.add(slab(1.8, 0.04, 0.64, 0.29), 'oak', { at: [0, 0.976, 0] });
    plate(P, 1, 0, 0.56, 0.293);
  }, { pre: 0.6, back: 0.8, max: 3, tops: [{ x: 0, z: 0, w: 1.62, d: 0.6, y: 1.017 }] }),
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
  }, { pre: 0.6, back: 0.7, max: 2, tops: [{ x: 0, z: -0.88, arc: [0.92, 1.46, 0.98], y: 1.006 }], bodies: [-0.82, -0.42, 0, 0.42, 0.82].map((a) => [Math.sin(a) * 1.19, -0.88 + Math.cos(a) * 1.19, 0.62, 0.62, 0, 1]) }),
  item('room', 'meet', 'Glass meeting room', 3, 2.4, 2.5, 'corner', (P) => glassRoom(P, 3, 2.4), { roof: true, pre: 0.9, max: 3, tops: [{ x: 0, z: -0.08, r: 0.44, y: 0.743 }], bodies: roomBodies(3, 2.4) }),
  item('roomS', 'meet', 'Small meeting room', 2, 2, 2.5, 'corner', (P) => glassRoom(P, 2, 2), { roof: true, pre: 0.8, max: 4, tops: [{ x: 0, z: -0.08, r: 0.33, y: 0.743 }], bodies: roomBodies(2, 2) }),
  item('roomC', 'meet', 'Closed meeting room', 3, 2.4, 2.5, 'corner', (P) => {
    closed(P, 3, 2.4, 2.5, 0.85);
    battens(P, 1.9, 2.36, -0.5, 0.08, 1.206);
    P.add(box(1.3, 0.42, 0.02), 'accent', { at: [-0.5, 1.5, 1.246] });
    plate(P, 1.1, -0.5, 1.5, 1.2575, 'labelW');
  }, { roof: true, pre: 0.9, max: 3 }),
  item('cafe', 'meet', 'Table with three chairs', 1.9, 1.9, 0.8, 'middle', (P) => {
    table(P, 0, 0, 0.38);
    for (let k = 0; k < 3; k++) chair(P, Math.sin(k * 2.094 + 0.4) * 0.64, Math.cos(k * 2.094 + 0.4) * 0.64, k * 2.094 + 0.4, k === 1 ? 'felt' : 'fabric');
  }, { pre: 0.2, tops: [{ x: 0, z: 0, r: 0.37, y: 0.743 }], bodies: [[0, 0, 0.4, 0.4, 0, 0.72], ...around(3, 0.64, 0.4, 0.5, 0.8)] }),
  item('bar', 'meet', 'High table with stools', 1.5, 1.5, 1.1, 'middle', (P) => {
    table(P, 0, 0, 0.36, 1.05, 0, 'oak');
    for (let k = 0; k < 4; k++) { const a = k * 1.571 + 0.78; put(P, 'stool', { at: [Math.sin(a) * 0.55, 0, Math.cos(a) * 0.55], ry: a + Math.PI, as: k % 2 ? { felt: 'fabric' } : {} }); }
  }, { pre: 0.2, tops: [{ x: 0, z: 0, r: 0.35, y: 1.073 }], bodies: [[0, 0, 0.4, 0.4, 0, 1.05], ...around(4, 0.55, 0.78, 0.42, 0.96)] }),
  item('sofa', 'meet', 'Sofa corner', 2.5, 2.2, 0.8, 'middle', (P) => {
    P.add(slab(2.4, 0.012, 2, 0.02), 'grey', { at: [0, 0, 0.05] });
    put(P, 'sofa', { at: [0, 0.01, -0.66] });
    put(P, 'lounge', { at: [-0.8, 0.01, 0.62], ry: Math.PI - 0.62 }), put(P, 'lounge', { at: [0.8, 0.01, 0.62], ry: Math.PI + 0.62 });
    table(P, 0, 0.16, 0.36, 0.36, 0.01, 'oak');
  }, { pre: 0.3, tops: [{ x: 0, z: 0.16, r: 0.35, y: 0.393 }, { x: 0, z: -0.58, w: 1.6, d: 0.5, y: 0.48, seat: true }], bodies: [[0, -0.66, 2, 0.84, 0, 0.45], [0, -0.98, 2, 0.2, 0, 0.7], [0, 0.16, 0.4, 0.4, 0, 0.36], seatAt(-0.8, 0.62, 0.7, 0.8), seatAt(0.8, 0.62, 0.7, 0.8)] }),
  item('duo', 'meet', 'Two armchairs', 2, 0.9, 0.8, 'middle', (P) => {
    put(P, 'lounge', { at: [-0.62, 0, 0], ry: 1.25 }), put(P, 'lounge', { at: [0.62, 0, 0], ry: -1.25, as: { fabric: 'felt' } });
    table(P, 0, 0, 0.23, 0.5);
  }, { pre: 0.2, tops: [{ x: 0, z: 0, r: 0.22, y: 0.523 }], bodies: [[0, 0, 0.3, 0.3, 0, 0.5], seatAt(-0.62, 0, 0.7, 0.76), seatAt(0.62, 0, 0.7, 0.76)] }),

  item('plinth', 'show', 'Plinth with glass case', 0.56, 0.56, 1.4, 'edge', (P, n) => {
    plinth(P, 0, 0, 0.86);
    product(P, n, 0, 0.86, 0);
    P.add(box(0.46, 0.46, 0.46), 'glass', { at: [0, 1.09, 0] });
    P.add(box(0.48, 0.01, 0.48), 'black', { at: [0, 0.863, 0], edges: false });
  }, { pre: 0.3, back: 0.3, vary: 3 }),
  item('steps', 'show', 'Three plinths in steps', 1.7, 0.6, 1.5, 'edge', (P) => [0.5, 0.8, 1.1].forEach((h, i) => (plinth(P, (i - 1) * 0.56, 0, h), product(P, i + 1, (i - 1) * 0.56, h, 0)))),
  item('table', 'show', 'Product table', 1.8, 0.8, 1.3, 'middle', (P) => {
    P.add(slab(1.8, 0.04, 0.8, 0.02), 'oak', { at: [0, 0.86, 0] });
    for (const s of [-1, 1]) (P.add(box(0.04, 0.86, 0.72), 'white', { at: [s * 0.8, 0.43, 0] }), P.add(box(0.05, 0.02, 0.73), 'black', { at: [s * 0.8, 0.01, 0], edges: false }));
    P.add(box(1.56, 0.32, 0.024), 'accent', { at: [0, 0.69, 0.33] });
    P.add(box(1.54, 0.008, 0.01), 'led', { at: [0, 0.855, 0.35], edges: false });
    plate(P, 0.9, 0, 0.69, 0.3435, 'labelW');
    [-0.58, 0, 0.58].forEach((x, i) => product(P, i, x, 0.9, -0.04));
  }, { pre: 0.3, back: 0.3, tops: [{ x: 0, z: 0, w: 1.76, d: 0.76, y: 0.901 }], bodies: [[0, 0, 1.8, 0.8, 0.5, 0.88], [-0.8, 0, 0.08, 0.74, 0, 0.88], [0.8, 0, 0.08, 0.74, 0, 0.88], ...[-0.58, 0, 0.58].map((x) => [x, -0.04, 0.34, 0.28, 0.9, 1.3])] }),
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
    battens(P, 1.96, 2.28, 0, 0.01, -0.196);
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
  }, { pre: 0.4, back: 0.4, tops: [{ x: 0, z: 0, r: 1, y: 0.193 }], bodies: [[0, 0, 2.1, 2.1, 0, 0.18], [0, 0, 1.25, 0.66, 0.19, 1.6]] }),
  item('machine', 'show', 'Machine on a base', 2.6, 1.4, 2, 'middle', (P) => {
    P.add(slab(2.6, 0.1, 1.4, 0.03), 'dark');
    P.add(box(2.42, 0.012, 0.012), 'led', { at: [0, 0.094, 0.703], edges: false });
    put(P, 'mill', { at: [0, 0.1, -0.06] });
    for (const [x, z, w] of [[-0.505, 0.425, 0.49], [0.045, 0.457, 0.49]]) P.add(box(w, 0.73, 0.006), 'glass', { at: [x, 1.27, z], edges: false });
    P.add(box(0.9, 0.02, 0.03), 'led', { at: [-0.23, 1.68, 0.3], edges: false }); // light inside
    face(P, 0.34, 0.225, 'screen', 0.74, 1.4695, 0.5297, 0, false, -0.16);
    plate(P, 0.68, 0, 0.53, 0.4442);
  }, { pre: 0.5, back: 0.4 }),

  item('led', 'screen', '3 m LED wall', 3.1, 0.4, 2.7, 'wall', (P) => led(P, 3, 1.7, 0.85, 0.4), { pre: 1, max: 3, tops: [{ x: 0, z: 0.055, w: 2.7, d: 0.28, y: 0.801 }], bodies: [[0, 0, 2.8, 0.4, 0, 0.79], [0, -0.14, 3.1, 0.12, 0.8, 2.6]] }),
  item('ledL', 'screen', '5 m LED wall', 5.1, 0.45, 3.3, 'wall', (P) => led(P, 5, 2.5, 0.65, 0.45), { pre: 1.2, max: 2, tops: [{ x: 0, z: 0.06, w: 4.5, d: 0.32, y: 0.601 }], bodies: [[0, 0, 4.7, 0.45, 0, 0.59], [0, -0.165, 5.1, 0.12, 0.6, 3.2]] }),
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
  item('plant', 'green', 'Plant', 0.45, 0.45, 1.4, 'edge', (P, n) => put(P, ['ficus', 'palm', 'snake'][n], { s: n === 2 ? 1.12 : 1 }), { pre: 0, vary: 3 }),
  item('planter', 'green', 'Long planter', 1.6, 0.42, 1.1, 'edge', (P) => {
    P.add(slab(1.54, 0.04, 0.36, 0.02), 'black', { edges: false });
    P.add(slab(1.6, 0.46, 0.42, 0.03), 'white', { at: [0, 0.04, 0] });
    P.add(slab(1.603, 0.04, 0.423, 0.031), 'accent', { at: [0, 0.04, 0], edges: false });
    P.add(slab(1.52, 0.012, 0.34, 0.02), 'soil', { at: [0, 0.492, 0], edges: false });
    for (let i = 0; i < 6; i++) put(P, 'hedge', { at: [-0.64 + i * 0.256, 0.49, (i % 2 ? 1 : -1) * 0.03], ry: i * 1.9, s: 0.95 + (i % 3) * 0.08 });
  }, { pre: 0 }),

  item('store', 'use', 'Storage room', 1.5, 1.2, 2.5, 'corner', (P) => closed(P, 1.5, 1.2, 2.5, 0.75), { roof: true, pre: 0.8, max: 2 }),
  item('coffee', 'use', 'Coffee bar', 2.2, 0.7, 1.5, 'wall', (P) => {
    P.add(slab(2.1, 0.08, 0.56, 0.02), 'black', { edges: false }), P.add(slab(2.14, 0.88, 0.58, 0.02), 'dark', { at: [0, 0.08, 0] });
    battens(P, 2.14, 0.87, 0, 0.085, 0.291);
    for (const s of [-1, 1]) battens(P, 0.58, 0.87, s * 1.071, 0.085, 0, { ry: (s * Math.PI) / 2 });
    P.add(slab(2.2, 0.045, 0.7, 0.04), 'stone', { at: [0, 0.96, 0] });
    P.add(box(2.1, 0.01, 0.012), 'led', { at: [0, 0.953, 0.33], edges: false });
    put(P, 'espresso', { at: [-0.62, 1.005, -0.09] });
    for (let i = 0; i < 6; i++) P.add(cyl(0.032, 0.075, 16, 0.04), i % 3 ? 'white' : 'accent', { at: [0.25 + (i % 3) * 0.12, 1.005, -0.14 + Math.floor(i / 3) * 0.13] });
    P.add(box(1.3, 0.38, 0.016), 'accent', { at: [0.1, 0.55, 0.328] });
    plate(P, 1.1, 0.1, 0.55, 0.3375, 'labelW');
  }, { pre: 0.8, back: 0, max: 2, tops: [{ x: 0, z: 0, w: 2.16, d: 0.66, y: 1.006 }], bodies: [[0, 0, 2.2, 0.7, 0, 1], [-0.62, -0.08, 0.6, 0.46, 1, 1.5], [-0.15, -0.1, 0.24, 0.24, 1, 1.45], [0.37, -0.08, 0.36, 0.26, 1, 1.1]] }),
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
  }, { pre: 1.2, max: 2, tops: [{ x: 0, z: 0, w: 2.9, d: 1.9, y: 0.263 }], bodies: [[0, 0, 3, 2, 0, 0.25], [0.9, 0.2, 0.68, 0.48, 0.26, 1.4]] }),
  item('seats', 'use', 'Six seats for talks', 2.2, 1.7, 0.8, 'middle', (P) => {
    for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) chair(P, (i - 1) * 0.72, -0.42 + j * 0.86, Math.PI, j ? 'fabric' : 'felt');
  }, { pre: 0.2, bodies: [0, 1, 2, 3, 4, 5].map((k) => seatAt(((k % 3) - 1) * 0.72, k > 2 ? 0.44 : -0.42)) }),
  item('water', 'use', 'Water stand', 0.4, 0.4, 1.3, 'wall', (P) => {
    P.add(slab(0.36, 0.96, 0.36, 0.05), 'white');
    P.add(box(0.26, 0.3, 0.02), 'dark', { at: [0, 0.72, 0.181], edges: false });
    P.add(cyl(0.13, 0.34, 26), 'glass', { at: [0, 0.98, 0] });
    P.add(cyl(0.05, 0.06, 16), 'accent', { at: [0, 0.94, 0], edges: false });
    for (const x of [-0.05, 0.05]) P.add(box(0.03, 0.04, 0.04), x > 0 ? 'accent' : 'metal', { at: [x, 0.8, 0.2], edges: false });
  }, { max: 2 }),

  /* single items, placed freely */
  one('chair1', 'Chair', 0.5, 0.52, 0.8, (P) => put(P, 'chair')),
  one('arm1', 'Armchair', 0.78, 0.74, 0.65, (P) => put(P, 'lounge'), { tops: [{ x: 0, z: 0.05, w: 0.4, d: 0.46, y: 0.485, seat: true }] }),
  one('stool1', 'Bar stool', 0.44, 0.44, 0.96, (P) => put(P, 'stool')),
  one('side1', 'Side table', 0.5, 0.5, 0.52, (P) => table(P, 0, 0, 0.24, 0.5, 0, 'oak'), { tops: [{ x: 0, z: 0, r: 0.23, y: 0.523 }] }),
  one('table1', 'Round table', 0.76, 0.76, 0.75, (P) => table(P, 0, 0, 0.38), { tops: [{ x: 0, z: 0, r: 0.37, y: 0.743 }], bodies: [[0, 0, 0.42, 0.42, 0, 0.7], [0, 0, 0.72, 0.72, 0.69, 0.74]] }),
  one('high1', 'High table', 0.72, 0.72, 1.08, (P) => table(P, 0, 0, 0.36, 1.05, 0, 'oak'), { tops: [{ x: 0, z: 0, r: 0.35, y: 1.073 }], bodies: [[0, 0, 0.42, 0.42, 0, 1], [0, 0, 0.7, 0.7, 1, 1.07]] }),
  one('desk1', 'Desk', 1.4, 0.7, 0.75, (P) => {
    P.add(slab(1.4, 0.032, 0.7, 0.02), 'oak', { at: [0, 0.718, 0] });
    for (const q of [-1, 1]) {
      for (const z of [-0.29, 0.29]) P.add(box(0.035, 0.7, 0.035), 'black', { at: [q * 0.64, 0.35, z], edges: false });
      for (const y of [0.0175, 0.7]) P.add(box(0.035, 0.035, 0.6), 'black', { at: [q * 0.64, y, 0] });
    }
    P.add(box(1.24, 0.035, 0.035), 'black', { at: [0, 0.7, -0.29], edges: false });
    P.add(box(1.24, 0.36, 0.016), 'white', { at: [0, 0.5, 0.27] });
    plate(P, 0.7, 0, 0.5, 0.2795);
  }, { tops: [{ x: 0, z: 0, w: 1.38, d: 0.68, y: 0.751 }], bodies: [[0, 0, 1.4, 0.7, 0.68, 0.75], [-0.64, 0, 0.06, 0.64, 0, 0.7], [0.64, 0, 0.06, 0.64, 0, 0.7], [0, 0.27, 1.24, 0.04, 0.3, 0.7]] }),
  one('stand1', 'Plain plinth', 0.45, 0.45, 0.95, (P) => plinth(P, 0, 0, 0.95, 0.44), { tops: [{ x: 0, z: 0, w: 0.43, d: 0.43, y: 0.951 }] }),
  one('low1', 'Low plinth', 0.6, 0.6, 0.4, (P) => plinth(P, 0, 0, 0.4, 0.58), { tops: [{ x: 0, z: 0, w: 0.57, d: 0.57, y: 0.401 }] }),
  one('ficus1', 'Fig tree', 0.42, 0.42, 1.3, (P) => put(P, 'ficus'), {}),
  one('snake1', 'Tall leaves', 0.36, 0.36, 1.1, (P) => put(P, 'snake', { as: { white: 'clay' } })),
  one('banner1', 'Roll-up banner', 0.88, 0.34, 2.08, (P) => {
    P.add(slab(0.88, 0.075, 0.16, 0.03), 'metal', { at: [0, 0.02, 0] });
    for (const q of [-1, 1]) P.add(box(0.05, 0.02, 0.34), 'metal', { at: [q * 0.26, 0.012, 0], edges: false });
    P.add(box(0.86, 0.025, 0.02), 'metal', { at: [0, 2.06, 0] });
    P.add(new T.PlaneGeometry(0.85, 1.965), 'paper', { at: [0, 1.075, -0.002], ry: Math.PI, uv: 'keep', edges: false });
    face(P, 0.85, 1.965, 'print', 0, 1.075, 0.002, 0, true);
  }),
  one('posts1', 'Queue posts with rope', 1.5, 0.32, 1, (P) => {
    for (const q of [-1, 1]) turned(P, [[0, 0], [0.155, 0], [0.158, 0.008], [0.15, 0.018], [0.05, 0.032], [0.022, 0.05], [0.02, 0.07], [0.02, 0.9], [0.032, 0.905], [0.034, 0.92], [0.024, 0.955], [0, 0.965]], 'steel', { at: [q * 0.58, 0, 0], rings: [[0.155, 0], [0.032, 0.905]] });
    for (const y of [0.45, 0.93]) for (const q of [-1, 1]) if (y > 0.5) P.add(cyl(0.02, 0.02, 20), 'black', { at: [q * 0.58, 0.945, 0], edges: false });
    const c = new T.CatmullRomCurve3([-0.56, -0.3, 0, 0.3, 0.56].map((x) => new T.Vector3(x, 0.62 + 0.25 * (x / 0.56) ** 2, 0)));
    P.add(new T.TubeGeometry(c, 40, 0.017, 12), 'felt', { edges: false });
    P.lines.push(new Float32Array(c.getPoints(24).flatMap((p, i, a) => (i ? [...a[i - 1].toArray(), ...p.toArray()] : []))));
  }, { bodies: [[-0.58, 0, 0.32, 0.32, 0, 0.96], [0.58, 0, 0.32, 0.32, 0, 0.96]] }),
  one('bin1', 'Waste bin', 0.3, 0.3, 0.42, (P) => turned(P, [[0, 0], [0.12, 0], [0.124, 0.004], [0.142, 0.414], [0.138, 0.42], [0.134, 0.414], [0.13, 0.36], [0, 0.36]], 'dark', { rings: [[0.122, 0], [0.142, 0.416]] })),
  one('rug1', 'Round rug', 1.8, 1.8, 0.02, (P) => (P.add(cyl(0.9, 0.012, 72), 'smoke'), P.add(new T.RingGeometry(0.78, 0.8, 72).rotateX(-Math.PI / 2), 'felt', { at: [0, 0.0128, 0], edges: false })), { flat: true }),
  one('rug2', 'Long rug', 2.4, 1.6, 0.02, (P) => { P.add(slab(2.4, 0.012, 1.6, 0.01), 'smoke'); for (const q of [-1, 1]) P.add(new T.PlaneGeometry(2.4, 0.03).rotateX(-Math.PI / 2), 'felt', { at: [0, 0.0128, q * 0.7], edges: false }); }, { flat: true }),

  /* small things for a table, a counter or a plinth; they stand on the floor as well */
  top('gear1', 'Gear', 0.32, 0.26, 0.36, (P) => put(P, 'gear')),
  top('valve1', 'Valve', 0.2, 0.28, 0.36, (P) => put(P, 'valve')),
  top('bearing1', 'Bearing', 0.3, 0.24, 0.34, (P) => put(P, 'bearing')),
  top('phones1', 'Headphones', 0.24, 0.16, 0.28, (P) => put(P, 'phones')),
  top('bottles1', 'Three bottles', 0.26, 0.12, 0.21, (P) => put(P, 'bottles')),
  top('boxes1', 'Product boxes', 0.34, 0.24, 0.3, (P) => {
    P.add(box(0.2, 0.14, 0.15), 'accent', { at: [-0.05, 0.07, -0.03], ry: 0.12 }), P.add(box(0.15, 0.1, 0.12), 'paper', { at: [-0.055, 0.19, -0.03], ry: -0.16 });
    P.add(box(0.1, 0.17, 0.09), 'paper', { at: [0.11, 0.085, 0.03], ry: -0.3 }), P.add(box(0.101, 0.035, 0.091), 'accent', { at: [0.11, 0.06, 0.03], ry: -0.3, edges: false });
    P.add(new T.PlaneGeometry(0.14, 0.035), 'labelW', { at: [-0.05 + Math.sin(0.12) * 0.0762, 0.07, -0.03 + Math.cos(0.12) * 0.0762], ry: 0.12, uv: 'keep', edges: false });
  }),
  top('riser1', 'Display block', 0.24, 0.24, 0.16, (P) => P.add(slab(0.23, 0.16, 0.23, 0.008), 'white'), { tops: [{ x: 0, z: 0, w: 0.22, d: 0.22, y: 0.161 }] }),
  top('case1', 'Glass dome', 0.32, 0.32, 0.42, (P) => {
    P.add(cyl(0.155, 0.022, 48), 'oak');
    turned(P, [[0.14, 0], [0.14, 0.25], [0.132, 0.3], [0.108, 0.345], [0.07, 0.374], [0.02, 0.385], [0, 0.386]], 'glass', { at: [0, 0.022, 0], rings: [[0.14, 0], [0.14, 0.25]] });
    turned(P, [[0, 0], [0.006, 0.004], [0.012, 0.016], [0.008, 0.026], [0, 0.028]], 'brass', { at: [0, 0.408, 0], n: 20 });
  }, { tops: [{ x: 0, z: 0, r: 0.13, y: 0.0225 }], bodies: [[0, 0, 0.02, 0.02, 0, 0.02]] }),
  top('laptop1', 'Laptop', 0.34, 0.32, 0.23, (P) => (put(P, 'laptop'), P.add(new T.PlaneGeometry(0.3, 0.188).translate(0, 0.105, 0.0039).rotateX(-0.28), 'screen', { at: [0, 0.013, -0.108], uv: 'keep', edges: false }))),
  top('tablet1', 'Tablet on a stand', 0.26, 0.18, 0.24, (P) => {
    P.add(slab(0.14, 0.008, 0.12, 0.02), 'metal', { at: [0, 0, -0.02] }), P.add(box(0.03, 0.14, 0.008), 'metal', { at: [0, 0.075, -0.035], rx: -0.2, edges: false });
    P.add(box(0.25, 0.18, 0.008), 'black', { at: [0, 0.135, 0], rx: -0.3 });
    P.add(new T.PlaneGeometry(0.236, 0.166).translate(0, 0, 0.0046), 'screen', { at: [0, 0.135, 0], rx: -0.3, uv: 'keep', edges: false });
  }),
  top('cups1', 'Coffee cups', 0.28, 0.18, 0.08, (P) => put(P, 'cups')),
  top('water1', 'Water and glasses', 0.38, 0.22, 0.3, (P) => put(P, 'carafe')),
  top('bowl1', 'Bowl of sweets', 0.28, 0.28, 0.1, (P) => put(P, 'bowl')),
  top('pampas1', 'Vase with dried grass', 0.3, 0.3, 0.72, (P) => (put(P, 'vase'), put(P, 'pampas', { at: [0, 0.14, 0], s: 0.95 }))),
  top('vase1', 'Vase with green branches', 0.3, 0.3, 0.6, (P) => (put(P, 'vase', { as: { clay: 'white' } }), put(P, 'eucalypt', { at: [0, 0.15, 0] }))),
  top('leaves1', 'Small plant', 0.2, 0.2, 0.55, (P) => put(P, 'snake', { s: 0.5 })),
  top('leaflets1', 'Brochures', 0.3, 0.24, 0.16, (P) => {
    for (let i = 0; i < 9; i++) P.add(box(0.105, 0.0035, 0.21), i % 3 ? 'paper' : 'accent', { at: [-0.08 + Math.sin(i * 5) * 0.002, 0.002 + i * 0.0036, Math.sin(i * 3) * 0.002], ry: Math.sin(i * 7) * 0.02, edges: i % 8 ? false : undefined });
    P.add(new T.PlaneGeometry(0.09, 0.0225).rotateX(-Math.PI / 2), 'labelW', { at: [-0.08, 0.0332, -0.05], uv: 'keep', edges: false });
    P.add(box(0.11, 0.12, 0.003), 'glass', { at: [0.075, 0.07, -0.03], rx: -0.2, edges: undefined }), P.add(box(0.11, 0.004, 0.09), 'glass', { at: [0.075, 0.006, 0.005], edges: false });
    for (let i = 0; i < 4; i++) P.add(box(0.1, 0.14, 0.0025), i ? 'paper' : 'accent', { at: [0.075, 0.083, -0.018 + i * -0.003], rx: -0.2, edges: i ? false : undefined });
  }),
  top('sign1', 'Name sign', 0.44, 0.14, 0.16, (P) => {
    P.add(slab(0.42, 0.022, 0.1, 0.01), 'oak'), P.add(box(0.42, 0.125, 0.008), 'accent', { at: [0, 0.083, 0], edges: undefined });
    plate(P, 0.36, 0, 0.083, 0.0046, 'labelW'), plate(P, 0.36, 0, 0.083, -0.0046, 'labelW', Math.PI);
  }),
  top('cushion1', 'Cushion', 0.44, 0.24, 0.4, (P) => put(P, 'cushion'), { likes: 'seat' }),

  /* single lights; lamp: where it is, where it points, how wide, how strong */
  lamp('beam1', 'Spotlight from above', 0.3, 0.3, 0.6, (P) => put(P, 'track'), { hang: true, high: 2.5, out: 0.6, lamp: { wide: 0.3, power: 1.9, cast: true, cone: true } }),
  lamp('pend1', 'Hanging lamp', 0.42, 0.42, 0.6, (P) => put(P, 'dome'), { hang: true, high: 1.75, out: 0, lamp: { wide: 0.95, power: 0.38, soft: 1 } }),
  lamp('arm2', 'Small product lamp', 0.12, 0.42, 0.55, (P) => put(P, 'picture'), { on: true, bodies: [[0, -0.17, 0.1, 0.1, 0, 0.5]], lamp: { at: [0, 0.49, 0.004], to: [0, 0, 0.02], wide: 0.62, power: 0.12, cast: true } }),
  lamp('table2', 'Table lamp', 0.28, 0.28, 0.36, (P) => put(P, 'mushroom'), { on: true, bodies: [[0, 0, 0.15, 0.15, 0, 0.2], [0, 0, 0.26, 0.26, 0.22, 0.36]], lamp: { at: [0, 0.27, 0], to: [0, 0, 0], wide: 1.12, power: 0.09, soft: 1 } }),
  lamp('floor2', 'Bow lamp', 0.32, 1.32, 1.95, (P) => put(P, 'arc'), { bodies: [[0, -0.45, 0.32, 0.32, 0, 1.6]], lamp: { at: [0, 1.62, 0.55], to: [0, 0, 0.55], wide: 0.98, power: 0.45, soft: 1 } }),
  lamp('up2', 'Floor lamp shining up', 0.16, 0.16, 0.13, (P) => put(P, 'puck'), { lamp: { at: [0, 0.14, 0], to: [0, 2.6, -0.42], wide: 0.62, power: 1.1, soft: 1 } }),
];
export const BY = Object.fromEntries(KIT.map((i) => [i.k, i]));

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
// what a hanging lamp hangs from: a thin rod, stretched to the length needed
const rod = new T.CylinderGeometry(0.0055, 0.0055, 1, 10).translate(0, 0.5, 0);
const rose = softCyl(0.045, 0.045, 0.02, 24);
export const piece = (k, mats, n = 0) => {
  const i = BY[k];
  const v = i.vary ? n % i.vary : 0;
  const g = group(`${k}-${v}`, (P) => i.build(P, v), mats);
  if (!i.hang) return g;
  const all = new T.Group();
  g.name = 'head';
  const [line, cap] = [solid('black', rod, mats, k), solid('black', rose, mats, k)];
  line.name = 'rod', cap.name = 'cap';
  if (i.lamp.cone) {
    const c = new T.Mesh(coneShape, mats.cone);
    c.layers.set(2), (c.renderOrder = 3), (c.name = 'cone');
    all.add(c);
  }
  all.add(g, line, cap);
  hangAt(all, k, 1.5, 0);
  return all;
};
const coneShape = new T.CylinderGeometry(0.03, 1, 1, 48, 1, true).translate(0, -0.5, 0);
// ceiling: how high the rod goes; y: the surface it lights. Both from the floor of the stall
export function hangAt(g, k, ceiling, y, out) {
  const i = BY[k];
  const head = g.getObjectByName('head');
  const at = lampAt(k, y, ceiling, out);
  head.position.set(...at.at);
  const h = at.at[1] - at.to[1];
  out = at.at[2];
  head.rotation.x = Math.atan2(out, h);
  const from = at.at[1] + (i.out ? 0.1 : 0.21);
  const up = Math.max(0.05, ceiling - from);
  for (const n of ['rod', 'cap']) g.getObjectByName(n).position.set(0, n === 'rod' ? from : from + up - 0.02, out);
  g.getObjectByName('rod').scale.y = up;
  const c = g.getObjectByName('cone');
  if (c) {
    const L = Math.hypot(h, out);
    c.position.set(...at.at), (c.rotation.x = head.rotation.x);
    c.scale.set(Math.tan(i.lamp.wide * 0.86) * L, L, Math.tan(i.lamp.wide * 0.86) * L);
  }
}
// where the light of a lamp starts and what it points at, in the lamp's own metres
export function lampAt(k, y = 0, ceiling = 9, out = BY[k].out) {
  const i = BY[k];
  const l = i.lamp;
  if (!i.hang) return { at: [l.at[0], y + l.at[1], l.at[2]], to: [l.to[0], y + l.to[1], l.to[2]] };
  const high = Math.max(y + (i.out ? 0.9 : 0.75), Math.min(i.high, ceiling - 0.25));
  return { at: [0, high, out], to: [0, y + (i.out ? 0.08 : 0), 0] };
}
export const visitor = (mats, n) => group(`person-${n % 4}`, (P) => put(P, ['man1', 'woman1', 'man2', 'woman2'][n % 4]), mats);
