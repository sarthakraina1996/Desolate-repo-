// Unpacks the Blender shapes of pieces-mesh.js and puts them into a Part (stall.js).
import * as T from '../vendor/three.module.min.js';
import { inflate } from './inflate.js';

let parts, raw;
// the shapes are heavy: they are fetched when the planner is, not with the page
export const ready = async () => {
  const m = await import('./pieces-mesh.js');
  raw = inflate(Uint8Array.from(atob(m.bytes), (c) => c.charCodeAt(0)), m.size);
  parts = m.parts;
};
// every number is stored as the difference to the one before; two-byte numbers with their low bytes first
function column(at, n, wide, sign) {
  const out = sign ? new Int8Array(n) : wide ? new Uint16Array(n) : new Uint8Array(n);
  for (let i = 0, v = 0; i < n; i++) out[i] = v += raw[at + i] | (wide ? raw[at + n + i] << 8 : 0);
  return out;
}
// n points: x, y and z one after the other
function triple(at, n, sign) {
  const size = sign ? 1 : 2;
  const c = [0, 1, 2].map((k) => {
    const out = sign ? new Int8Array(n) : new Uint16Array(n);
    for (let i = 0, v = 0; i < n; i++) out[i] = v += raw[at + k * n + i] | (sign ? 0 : raw[at + (3 + k) * n + i] << 8);
    return out;
  });
  return [c, at + 3 * n * size];
}
const cache = new Map();
// one thing as plain triangles: { surfaces: [[material, geometry]], lines }
export function shape(name) {
  if (cache.has(name)) return cache.get(name);
  const m = parts[name];
  const k = m.hi.map((v, i) => (v - m.lo[i]) / 65535);
  const place = (q, i, out, o) => { for (let c = 0; c < 3; c++) out[o + c] = m.lo[c] + q[c][i] * k[c]; };
  const surfaces = Object.entries(m.m).map(([mat, [start, verts, count]]) => {
    let at = start;
    let p, n;
    [p, at] = triple(at, verts);
    [n, at] = triple(at, verts, true);
    const d = column(at, verts);
    at += verts;
    const [P, N, D] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count)];
    for (let i = 0, top = 0; i < count; i++) {
      const v = top - (raw[at + i] | (raw[at + count + i] << 8)); // how far back from the newest point
      if (v === top) top++;
      place(p, v, P, i * 3);
      for (let c = 0; c < 3; c++) N[i * 3 + c] = n[c][v] / 127;
      D[i] = d[v] / 255;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(P, 3));
    g.setAttribute('normal', new T.BufferAttribute(N, 3));
    g.setAttribute('dark', new T.BufferAttribute(D, 1));
    return [mat, g];
  });
  const [l] = triple(...m.l);
  const lines = new Float32Array(m.l[1] * 3);
  for (let i = 0; i < m.l[1]; i++) place(l, i, lines, i * 3);
  const s = { surfaces, lines };
  cache.set(name, s);
  return s;
}
// as: other materials for some of its surfaces; s: scale
export function put(P, name, { at = [0, 0, 0], ry = 0, rx = 0, rz = 0, s = 1, as = {}, lines = true } = {}) {
  const { surfaces, lines: l } = shape(name);
  const M = new T.Matrix4().compose(new T.Vector3(...at), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3(s, s, s));
  for (const [mat, g] of surfaces) P.raws(g, as[mat] || mat, M);
  if (lines && l.length) {
    const out = new Float32Array(l.length);
    const v = new T.Vector3();
    for (let i = 0; i < l.length; i += 3) v.fromArray(l, i).applyMatrix4(M).toArray(out, i);
    P.lines.push(out);
  }
  return P;
}
