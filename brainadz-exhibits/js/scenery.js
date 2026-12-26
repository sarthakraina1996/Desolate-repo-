// Everything around the stall in the scroll story: the empty plot, the truck and the hall (the CNC router is in router.js).
import * as T from '../vendor/three.module.min.js';
import { drawn, lineUniforms, textures } from './stall.js';

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const tex = (c) => Object.assign(new T.CanvasTexture(c), { colorSpace: T.SRGBColorSpace, anisotropy: 8 });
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
let blob;
function ground(w, d, o = 0.4) {
  if (!blob) {
    const c = canvas(256, 256);
    const x = c.getContext('2d');
    x.filter = 'blur(22px)';
    x.fillStyle = '#000';
    x.fillRect(48, 48, 160, 160);
    blob = tex(c);
  }
  const m = new T.Mesh(new T.PlaneGeometry(w * 1.6, d * 1.6), new T.MeshBasicMaterial({ map: blob, transparent: true, opacity: o, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.004;
  return m;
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

/* ---------- 3. the truck ---------- */
export const CRATES = ['Platform', 'Frame', 'Panels', 'Header', 'Graphics', 'Lights', 'Furniture'];
export function truck(logoUrl) {
  const g = new Fade();
  const white = std('#f4f5f7', 0.32);
  const navy = std('#193175', 0.35);
  const dark = std('#23262d', 0.5, 0.3);
  const glass = std('#1c2733', 0.08, 0.2);
  const rubber = std('#17181b', 0.9);
  const hub = std('#c9ced6', 0.3, 0.8);
  const B = (w, h, d) => new T.BoxGeometry(w, h, d);
  const add = (geo, mat, x, y, z, p = g) => {
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z);
    p.add(m);
    return m;
  };
  const [L, H, D, F] = [6.6, 2.55, 2.4, 1.05];
  add(B(L, 0.12, D), dark, 0, F - 0.06, 0);
  add(B(L, H, 0.05), white, 0, F + H / 2, -D / 2 + 0.025);
  add(B(L, 0.05, D), white, 0, F + H, 0);
  add(B(0.05, H, D), white, -L / 2 + 0.025, F + H / 2, 0);
  add(B(0.05, H, D), white, L / 2 - 0.025, F + H / 2, 0);
  add(B(L + 0.9, 0.16, 0.8), dark, 0.4, F - 0.2, 0);
  // near side: slides shut over the load
  const c = canvas(1320, 510);
  const map = tex(c);
  const x = c.getContext('2d');
  x.fillStyle = '#f4f5f7';
  x.fillRect(0, 0, 1320, 510);
  x.fillStyle = '#c82026';
  x.fillRect(0, 462, 1320, 48);
  const im = new Image();
  im.onload = () => {
    const w = 560;
    x.drawImage(im, 90, 60, w, (w * im.height) / im.width);
    x.fillStyle = '#193175';
    x.font = '550 50px "Inter Variable",Arial,sans-serif';
    x.fillText('Exhibition stalls,', 740, 210);
    x.fillText('designed and built', 740, 272);
    map.needsUpdate = true;
  };
  im.src = logoUrl;
  const side = add(B(L, H, 0.05), [white, white, white, white, new T.MeshStandardMaterial({ map, roughness: 0.35 }), white], 0, F + H / 2, D / 2 - 0.025);
  // cab
  const s = new T.Shape();
  [[0, 0], [1.75, 0], [1.75, 0.95], [1.5, 1.95], [1.3, 2.1], [0, 2.1]].forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b)));
  const cab = new T.ExtrudeGeometry(s, { depth: 2.16, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 3 }).translate(L / 2 + 0.25, 0.62, -1.08);
  add(cab, navy, 0, 0, 0);
  const wind = add(B(0.03, 0.86, 1.9), glass, L / 2 + 1.96, 2.1, 0);
  wind.rotation.z = 0.245;
  const w2 = new T.Shape();
  [[0.5, 1.12], [1.56, 1.12], [1.42, 1.78], [0.5, 1.78]].forEach(([a, b], i) => (i ? w2.lineTo(a, b) : w2.moveTo(a, b)));
  add(new T.ExtrudeGeometry(w2, { depth: 2.31, bevelEnabled: false }).translate(L / 2 + 0.25, 0.62, -1.155), glass, 0, 0, 0);
  add(B(0.08, 0.16, 0.34), std('#fff6df', 0.3), L / 2 + 2.05, 0.95, 0.78);
  add(B(0.14, 0.24, 2.2), dark, L / 2 + 2.02, 0.62, 0);
  const wheels = [];
  for (const wx of [-2.35, -1.35, L / 2 + 0.95]) {
    for (const z of [-0.98, 0.98]) {
      const q = new T.Group();
      add(new T.CylinderGeometry(0.5, 0.5, 0.3, 32).rotateX(Math.PI / 2), rubber, 0, 0, 0, q);
      add(new T.CylinderGeometry(0.27, 0.27, 0.32, 24).rotateX(Math.PI / 2), hub, 0, 0, 0, q);
      for (let i = 0; i < 6; i++) add(new T.CylinderGeometry(0.035, 0.035, 0.34, 8).rotateX(Math.PI / 2), dark, Math.cos(i * 1.047) * 0.17, Math.sin(i * 1.047) * 0.17, 0, q);
      q.position.set(wx, 0.5, z);
      g.add(q);
      wheels.push(q);
    }
  }
  const sh = ground(L + 2, 2.6, 0.5);
  sh.position.x = 0.9;
  g.add(sh);
  // crates, one for each group of parts
  const crates = CRATES.map((name, i) => {
    const t = canvas(512, 256);
    const k = t.getContext('2d');
    k.drawImage(textures().ply.image, 0, 0, 512, 256);
    k.strokeStyle = 'rgba(80,48,18,.75)';
    k.lineWidth = 16;
    k.strokeRect(8, 8, 496, 240);
    k.fillStyle = '#1d1a16';
    k.font = '650 72px "Inter Variable",Arial,sans-serif';
    k.textAlign = 'center';
    k.fillText(name, 256, 152);
    const m = std('#d8b684', 0.8);
    const f = new T.MeshStandardMaterial({ map: tex(t), roughness: 0.8 });
    const row = i < 4 ? 0 : 1;
    const w = row ? 1.98 : 1.48;
    const q = add(B(w - 0.06, 1.1, 1.9), [m, m, m, m, f, m], 0, 0, 0);
    q.position.set(row ? -2.05 + (i - 4) * 2.05 : -2.3 + i * 1.53, F + 0.57 + row * 1.16, 0);
    q.home = q.position.clone();
    return q;
  });
  g.load = (k, shut) => {
    crates.forEach((q, i) => {
      const u = Math.min(1, Math.max(0, k * 1.6 - i * 0.1));
      const e = 1 - Math.pow(1 - u, 3);
      q.visible = u > 0.02;
      q.scale.setScalar(0.3 + 0.7 * e);
      q.position.set(q.home.x, q.home.y + (1 - e) * 0.4, q.home.z + (1 - e) * 2.4);
    });
    side.visible = shut > 0.01;
    side.scale.x = Math.max(0.01, shut);
    side.position.x = (-L / 2) * (1 - shut);
  };
  g.drive = (x) => {
    g.position.x = g.start + x;
    wheels.forEach((q) => (q.rotation.z = -x / 0.5));
  };
  g.start = 0;
  g.crates = crates;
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
