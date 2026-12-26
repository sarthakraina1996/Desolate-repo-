// Shapes with properly rounded edges and smooth shading: sheet metal, tube, glass, screws.
import * as T from '../vendor/three.module.min.js';

const TAU = Math.PI * 2;
/* An outline is a list of [x, y, nx, ny]: points counter-clockwise with the direction the edge faces. */
// corners given as [x, y, r]; each one is rounded by its own r
export function outline(pts, seg = 7) {
  const out = [];
  const n = pts.length;
  pts.forEach(([x, y, r = 0], i) => {
    const [ax, ay] = pts[(i + n - 1) % n];
    const [bx, by] = pts[(i + 1) % n];
    const la = Math.hypot(ax - x, ay - y);
    const lb = Math.hypot(bx - x, by - y);
    const u = [(ax - x) / la, (ay - y) / la];
    const v = [(bx - x) / lb, (by - y) / lb];
    const na = [-u[1], u[0]]; // outward side of the edge arriving here
    const nb = [v[1], -v[0]];
    if (la < 1e-9 || lb < 1e-9) return;
    const half = Math.acos(Math.min(1, Math.max(-1, u[0] * v[0] + u[1] * v[1]))) / 2;
    if (r < 1e-6 || Math.abs(half - Math.PI / 2) < 1e-4) {
      out.push([x, y, ...na], [x, y, ...nb]);
      return;
    }
    const cut = Math.min(r / Math.tan(half), la * 0.49, lb * 0.49);
    const R = cut * Math.tan(half);
    const turn = u[0] * v[1] - u[1] * v[0] < 0 ? 1 : -1; // convex or concave
    const cx = x + u[0] * cut - na[0] * R * turn;
    const cy = y + u[1] * cut - na[1] * R * turn;
    const a0 = Math.atan2(na[1] * turn, na[0] * turn);
    let da = Math.atan2(nb[1] * turn, nb[0] * turn) - a0;
    if (da > Math.PI) da -= TAU;
    if (da < -Math.PI) da += TAU;
    for (let k = 0; k <= seg; k++) {
      const a = a0 + (da * k) / seg;
      const c = Math.cos(a);
      const s = Math.sin(a);
      out.push([cx + c * R, cy + s * R, c * turn, s * turn]);
    }
  });
  return out;
}
// r: one radius, or [bottom, top]
export const rr = (w, h, r, seg, cx = 0, cy = 0) => {
  const [lo, hi] = Array.isArray(r) ? r : [r, r];
  const x = w / 2;
  const y = h / 2;
  return outline([[cx - x, cy - y, lo], [cx + x, cy - y, lo], [cx + x, cy + y, hi], [cx - x, cy + y, hi]], seg);
};
export const ring = (r, seg = 28, cx = 0, cy = 0) => Array.from({ length: seg }, (_, i) => {
  const a = (i / seg) * TAU;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, Math.cos(a), Math.sin(a)];
});
const turned = (o) => o.map(([x, y, a, b]) => [x, y, -a, -b]).reverse();

// a solid of thickness d, centred on z, with its outer edge rounded by b and the edge of each hole by hb
export function solid(shape, d, { b = 0.001, hb = Math.min(b, 0.0006), holes = [], steps = 3, back = b } = {}) {
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  const rows = [];
  const arc = (bev, side) => {
    const list = [];
    for (let k = 0; k <= steps; k++) {
      const a = (k / steps) * (Math.PI / 2);
      list.push([bev * (1 - Math.sin(a)), side * (d / 2 - bev * (1 - Math.cos(a))), Math.sin(a), side * Math.cos(a)]);
    }
    return list;
  };
  rows.push(...arc(b, 1), ...arc(back, -1).reverse());
  const loops = [shape, ...holes.map(turned)];
  loops.forEach((loop, l) => {
    const n = loop.length;
    const at = pos.length / 3;
    rows.forEach(([full, z, k, nz]) => {
      const inset = l ? (full * hb) / (b || 1) : full;
      let len = 0;
      for (let j = 0; j <= n; j++) {
        const p = loop[j % n];
        if (j) len += Math.hypot(p[0] - loop[j - 1][0], p[1] - loop[j - 1][1]);
        pos.push(p[0] - p[2] * inset, p[1] - p[3] * inset, z);
        nor.push(p[2] * k, p[3] * k, nz);
        uv.push(len, z);
      }
    });
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 0; j < n; j++) {
        const a = at + i * (n + 1) + j;
        const c = a + n + 1;
        idx.push(a, c, c + 1, a, c + 1, a + 1);
      }
  });
  // the two flat faces
  for (const [side, bev] of [[1, b], [-1, back]]) {
    const at = pos.length / 3;
    const flat = loops.map((loop, l) => loop.map((p) => new T.Vector2(p[0] - p[2] * (l ? (bev * hb) / (b || 1) : bev), p[1] - p[3] * (l ? (bev * hb) / (b || 1) : bev))));
    const tri = T.ShapeUtils.triangulateShape(flat[0], flat.slice(1));
    flat.flat().forEach((p) => {
      pos.push(p.x, p.y, (side * d) / 2);
      nor.push(0, 0, side);
      uv.push(p.x, p.y);
    });
    for (const [p, q, r] of tri) side > 0 ? idx.push(at + p, at + q, at + r) : idx.push(at + p, at + r, at + q);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
export function mesh(g, m, cast = true) {
  const o = new T.Mesh(g, m);
  o.castShadow = o.receiveShadow = cast;
  return o;
}
// several shapes of one material as one mesh: [geometry, x, y, z, rx, ry, rz]
export function join(list, m, cast = true) {
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  const M4 = new T.Matrix4();
  const q = new T.Quaternion();
  const one = new T.Vector3(1, 1, 1);
  for (const [g0, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0] of list) {
    const g = g0.clone().applyMatrix4(M4.compose(new T.Vector3(x, y, z), q.setFromEuler(new T.Euler(rx, ry, rz)), one));
    const at = pos.length / 3;
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    uv.push(...g.attributes.uv.array);
    if (g.index) for (const i of g.index.array) idx.push(at + i);
    else for (let i = 0; i < g.attributes.position.count; i++) idx.push(at + i);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return mesh(g, m, cast);
}
// flat shape without thickness, facing +z
export function sheet(shape, m) {
  const pts = shape.map((p) => new T.Vector2(p[0], p[1]));
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pts.flatMap((p) => [p.x, p.y, 0]), 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(pts.flatMap(() => [0, 0, 1]), 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(pts.flatMap((p) => [p.x, p.y]), 2));
  g.setIndex(T.ShapeUtils.triangulateShape(pts, []).flat());
  return new T.Mesh(g, m);
}
