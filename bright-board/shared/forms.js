// The shapes a teacher can choose and draw: what each is called, its proportions, and its lines
// inside a box. Straight-sided ones, circles and boxes become the board's ordinary shapes, so the
// ruler and compass snap to them; the others are kept by name and drawn from here.
const { PI, cos, sin, min, max, abs, hypot } = Math;
const RAD = PI / 180;

// ---------- lines ----------
const arc = (cx, cy, rx, ry, from, to, n = Math.ceil(abs(to - from) / 3)) => Array.from({ length: n + 1 }, (_, i) => { const t = (from + ((to - from) * i) / n) * RAD; return [cx + rx * cos(t), cy + ry * sin(t)]; });
const curve = (a, b, c, d, n = 28) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [0, 1].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]); });
const close = (pts) => [...pts, pts[0]];
// A line cut into dashes, for edges that are hidden behind a solid.
export function dashes(pts, on = 11, off = 9) {
  const out = [];
  let now = [pts[0]], left = on, ink = true;
  for (let i = 1; i < pts.length; i++) {
    let [x, y] = pts[i - 1];
    const [X, Y] = pts[i];
    let d = hypot(X - x, Y - y);
    while (d > left) {
      x += ((X - x) * left) / d; y += ((Y - y) * left) / d; d -= left;
      if (ink) out.push([...now, [x, y]]); else now = [[x, y]];
      ink = !ink; left = ink ? on : off;
    }
    left -= d;
    if (ink) now.push([X, Y]);
  }
  if (ink && now.length > 1) out.push(now);
  return out;
}
// Stretched to touch all four sides of its box.
const fill = (pts) => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x = min(...xs), y = min(...ys), w = max(...xs) - x, h = max(...ys) - y; return pts.map(([a, b]) => [(a - x) / w, (b - y) / h]); };
const at = (w, h) => (pts) => pts.map(([x, y]) => [x * w, y * h]);
const hide = (list) => (dash) => list.flatMap((l) => dashes(l, dash * 1.25, dash));

// ---------- straight-sided shapes, in a box of 1 by 1 ----------
function regular(n, inner = 0, turn = -90) {
  const raw = Array.from({ length: inner ? n * 2 : n }, (_, i) => { const a = (turn + (i * 360) / (inner ? n * 2 : n)) * RAD, r = inner && i % 2 ? inner : 1; return [r * cos(a), r * sin(a)]; });
  const xs = raw.map((p) => p[0]), ys = raw.map((p) => p[1]), x = min(...xs), y = min(...ys), w = max(...xs) - x, h = max(...ys) - y;
  return { poly: raw.map(([a, b]) => [(a - x) / w, (b - y) / h]), ratio: w / h };
}
const ARROW = [[0, 0.28], [0.58, 0.28], [0.58, 0], [1, 0.5], [0.58, 1], [0.58, 0.72], [0, 0.72]];
const turned = (pts) => pts.map(([x, y]) => [y, x]);

// ---------- solids: what is seen, then what is hidden ----------
function box(w, h) {
  const d = 0.29 * min(w, h), W = w - d;
  return { seen: [close([[0, d], [W, d], [W, h], [0, h]]), [[0, d], [d, 0], [w, 0], [W, d]], [[w, 0], [w, h - d], [W, h]]], hidden: [[[d, 0], [d, h - d], [w, h - d]], [[d, h - d], [0, h]]] };
}
const base = (w, h, k = 0.16) => min(h * k, w * 0.2);
const solid = (seen, hidden) => ({ w, h, dash }) => [...seen.map(at(w, h)), ...hide(hidden.map(at(w, h)))(dash)];

// ---------- the list ----------
// ratio: width to height, kept while it is drawn. tap: the proportions of one placed by a tap.
// way: drawn towards the left, it faces the other way.
const F = (id, name, group, rest) => [id, { id, name, group, ...rest }];
export const GROUPS = [['lines', 'Lines and arrows'], ['flat', 'Flat shapes'], ['solid', 'Solid shapes'], ['signs', 'Signs and symbols']];
export const FORMS = Object.fromEntries([
  F('line', 'Line', 'lines', { line: { kind: 'line' } }),
  F('dashed', 'Dashed line', 'lines', { line: { kind: 'line', dash: true } }),
  F('arrow', 'Arrow', 'lines', { line: { kind: 'arrow', head: 'end' } }),
  F('arrow2', 'Two-way arrow', 'lines', { line: { kind: 'arrow', head: 'both' } }),
  F('right', 'Block arrow, right', 'lines', { poly: ARROW, tap: 1.7 }),
  F('left', 'Block arrow, left', 'lines', { poly: ARROW.map(([x, y]) => [1 - x, y]), tap: 1.7 }),
  F('up', 'Block arrow, up', 'lines', { poly: turned(ARROW).map(([x, y]) => [x, 1 - y]), tap: 0.6 }),
  F('down', 'Block arrow, down', 'lines', { poly: turned(ARROW), tap: 0.6 }),
  F('both', 'Block arrow, both ways', 'lines', { poly: [[0, 0.5], [0.27, 0], [0.27, 0.28], [0.73, 0.28], [0.73, 0], [1, 0.5], [0.73, 1], [0.73, 0.72], [0.27, 0.72], [0.27, 1]], tap: 1.9 }),

  F('circle', 'Circle', 'flat', { oval: true, ratio: 1 }),
  F('oval', 'Oval', 'flat', { oval: true, tap: 1.6 }),
  F('square', 'Square', 'flat', { rect: true, ratio: 1 }),
  F('rectangle', 'Rectangle', 'flat', { rect: true, tap: 1.6 }),
  F('rounded', 'Rounded rectangle', 'flat', { tap: 1.6, draw: ({ w, h }) => { const r = min(w, h) * 0.18; return [round(w, h, r)]; } }),
  F('pill', 'Pill', 'flat', { tap: 2.2, draw: ({ w, h }) => [round(w, h, min(w, h) / 2)] }),
  F('triangle', 'Triangle', 'flat', { poly: [[0.5, 0], [1, 1], [0, 1]], tap: 0.8 }),
  F('equilateral', 'Equilateral triangle', 'flat', regular(3)),
  F('rightangled', 'Right-angled triangle', 'flat', { poly: [[0, 0], [1, 1], [0, 1]], tap: 1.2, way: true }),
  F('scalene', 'Scalene triangle', 'flat', { poly: [[0.72, 0], [1, 1], [0, 1]], tap: 1.6, way: true }),
  F('diamond', 'Diamond', 'flat', { poly: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]], tap: 1.1 }),
  F('kite', 'Kite', 'flat', { poly: [[0.5, 0], [1, 0.34], [0.5, 1], [0, 0.34]], tap: 0.75 }),
  F('parallelogram', 'Parallelogram', 'flat', { poly: [[0.24, 0], [1, 0], [0.76, 1], [0, 1]], tap: 1.7, way: true }),
  F('trapezium', 'Trapezium', 'flat', { poly: [[0.22, 0], [0.78, 0], [1, 1], [0, 1]], tap: 1.6 }),
  F('pentagon', 'Pentagon', 'flat', regular(5)),
  F('hexagon', 'Hexagon', 'flat', regular(6, 0, 0)),
  F('heptagon', 'Heptagon', 'flat', regular(7)),
  F('octagon', 'Octagon', 'flat', regular(8, 0, 22.5)),
  F('semicircle', 'Semicircle', 'flat', { ratio: 2, draw: ({ w, h }) => [close(arc(w / 2, h, w / 2, h, 180, 360))] }),
  F('quarter', 'Quarter circle', 'flat', { ratio: 1, draw: ({ w, h }) => [close([[0, h], ...arc(0, h, w, h, 270, 360)])] }),
  F('sector', 'Circle with a slice out', 'flat', { ratio: 1, draw: ({ w, h }) => [close([[w / 2, h / 2], ...arc(w / 2, h / 2, w / 2, h / 2, 0, 270)])] }),
  F('ring', 'Ring', 'flat', { ratio: 1, draw: ({ w, h }) => [arc(w / 2, h / 2, w / 2, h / 2, 0, 360), arc(w / 2, h / 2, w * 0.29, h * 0.29, 0, 360)] }),

  F('cube', 'Cube', 'solid', { ratio: 1, draw: ({ w, h, dash }) => { const b = box(w, h); return [...b.seen, ...hide(b.hidden)(dash)]; } }),
  F('cuboid', 'Cuboid', 'solid', { tap: 1.7, draw: ({ w, h, dash }) => { const b = box(w, h); return [...b.seen, ...hide(b.hidden)(dash)]; } }),
  F('cylinder', 'Cylinder', 'solid', { tap: 0.75, draw: ({ w, h, dash }) => { const r = base(w, h); return [[...arc(w / 2, r, w / 2, r, 180, 360), [w, h - r], ...arc(w / 2, h - r, w / 2, r, 0, 180), [0, r]], arc(w / 2, r, w / 2, r, 0, 180), ...hide([arc(w / 2, h - r, w / 2, r, 180, 360)])(dash)]; } }),
  F('cone', 'Cone', 'solid', { tap: 0.85, draw: ({ w, h, dash }) => { const r = base(w, h); return [close([[w / 2, 0], ...arc(w / 2, h - r, w / 2, r, 0, 180)]), ...hide([arc(w / 2, h - r, w / 2, r, 180, 360)])(dash)]; } }),
  F('sphere', 'Sphere', 'solid', { ratio: 1, draw: ({ w, h, dash }) => [arc(w / 2, h / 2, w / 2, h / 2, 0, 360), arc(w / 2, h / 2, w / 2, h * 0.14, 0, 180), ...hide([arc(w / 2, h / 2, w / 2, h * 0.14, 180, 360)])(dash)] }),
  F('hemisphere', 'Hemisphere', 'solid', { ratio: 2 / 1.28, draw: ({ w, h, dash }) => { const r = (h * 0.28) / 1.28; return [close([...arc(w / 2, h - r, w / 2, h - r, 180, 360), ...arc(w / 2, h - r, w / 2, r, 0, 180)]), ...hide([arc(w / 2, h - r, w / 2, r, 180, 360)])(dash)]; } }),
  F('pyramid', 'Square pyramid', 'solid', { tap: 1.1, draw: solid([[[0.5, 0], [0, 1], [0.7, 1], [1, 0.74], [0.5, 0]], [[0.5, 0], [0.7, 1]]], [[[0, 1], [0.3, 0.74], [1, 0.74]], [[0.3, 0.74], [0.5, 0]]]) }),
  F('tetrahedron', 'Triangular pyramid', 'solid', { tap: 1.1, draw: solid([[[0.48, 0], [0, 0.8], [0.6, 1], [1, 0.72], [0.48, 0]], [[0.48, 0], [0.6, 1]]], [[[0, 0.8], [1, 0.72]]]) }),
  F('prism', 'Triangular prism', 'solid', { tap: 1.5, draw: solid([[[0, 1], [0.27, 0.26], [0.73, 0], [1, 0.74], [0.54, 1], [0, 1]], [[0.27, 0.26], [0.54, 1]]], [[[0, 1], [0.46, 0.74], [1, 0.74]], [[0.46, 0.74], [0.73, 0]]]) }),

  F('star', 'Star', 'signs', regular(5, 0.4)),
  F('star6', 'Six-pointed star', 'signs', regular(6, 0.577)),
  F('heart', 'Heart', 'signs', { ratio: 1.1, draw: ({ w, h }) => [at(w, h)(fill([...curve([0.5, 1], [0.32, 0.84], [0, 0.6], [0, 0.29]), ...curve([0, 0.29], [0, -0.09], [0.4, -0.1], [0.5, 0.21]), ...curve([0.5, 0.21], [0.6, -0.1], [1, -0.09], [1, 0.29]), ...curve([1, 0.29], [1, 0.6], [0.68, 0.84], [0.5, 1])]))] }),
  F('cross', 'Cross', 'signs', { ratio: 1, poly: [[0.34, 0], [0.66, 0], [0.66, 0.34], [1, 0.34], [1, 0.66], [0.66, 0.66], [0.66, 1], [0.34, 1], [0.34, 0.66], [0, 0.66], [0, 0.34], [0.34, 0.34]] }),
  F('lightning', 'Lightning', 'signs', { tap: 0.65, poly: [[0.62, 0], [0, 0.57], [0.4, 0.57], [0.26, 1], [1, 0.38], [0.56, 0.38], [0.86, 0]] }),
  F('moon', 'Moon', 'signs', { ratio: 0.72, draw: ({ w, h }) => [at(w, h)(fill([...curve([1, 0.94], [0.45, 1.13], [0, 0.85], [0, 0.5]), ...curve([0, 0.5], [0, 0.15], [0.45, -0.13], [1, 0.06]), ...curve([1, 0.06], [0.42, 0.24], [0.42, 0.76], [1, 0.94])]))] }),
  F('drop', 'Drop', 'signs', { ratio: 0.72, draw: ({ w, h }) => [at(w, h)([...curve([0.5, 0], [0.6, 0.2], [1, 0.42], [1, 0.66]), ...arc(0.5, 0.66, 0.5, 0.34, 0, 180), ...curve([0, 0.66], [0, 0.42], [0.4, 0.2], [0.5, 0])])] }),
  F('cloud', 'Cloud', 'signs', { tap: 1.6, draw: ({ w, h }) => [at(w, h)(cloud())] }),
  F('speech', 'Speech bubble', 'signs', { tap: 1.5, draw: ({ w, h }) => { const H = h * 0.76, r = min(w, H) * 0.22, p = round(w, H, r), i = p.findIndex(([x, y]) => y >= H - 1e-6 && x <= w * 0.5); return [[...p.slice(0, i), [max(r, w * 0.42), H], [w * 0.16, h], [max(r, w * 0.2), H], ...p.slice(i).filter(([x, y]) => y < H - 1e-6 || x <= max(r, w * 0.2))]]; } }),
  F('thought', 'Thought bubble', 'signs', { tap: 1.4, draw: ({ w, h }) => { const r = min(w, h); return [at(w, h * 0.74)(cloud()), arc(w * 0.26, h * 0.83, r * 0.075, r * 0.075, 0, 360), arc(w * 0.14, h * 0.955, r * 0.045, r * 0.045, 0, 360)]; } }),
  F('openbrace', 'Curly bracket, opening', 'signs', { tap: 0.3, draw: ({ w, h }) => [at(w, h)(BRACE)] }),
  F('closebrace', 'Curly bracket, closing', 'signs', { tap: 0.3, draw: ({ w, h }) => [at(w, h)(BRACE.map(([x, y]) => [1 - x, y]))] }),
]);
export const FORM_LIST = Object.values(FORMS);

function round(w, h, r) {
  return close([...arc(w - r, r, r, r, -90, 0), ...arc(w - r, h - r, r, r, 0, 90), ...arc(r, h - r, r, r, 90, 180), ...arc(r, r, r, r, 180, 270)]);
}
// Puffs round an oval; the outline is stretched to fill the box exactly.
function cloud() {
  const puffs = [[0.2, 0.62, 0.2, 0.3], [0.36, 0.33, 0.2, 0.31], [0.63, 0.29, 0.21, 0.29], [0.82, 0.56, 0.18, 0.29], [0.66, 0.76, 0.19, 0.24], [0.4, 0.77, 0.2, 0.23]];
  const out = Array.from({ length: 181 }, (_, i) => {
    const a = i * 2 * RAD, dx = cos(a), dy = sin(a);
    let far = 0;
    for (const [x, y, p, q] of puffs) {
      const X = (0.5 - x) / p, Y = (0.52 - y) / q, u = dx / p, v = dy / q, A = u * u + v * v, B = X * u + Y * v, C = X * X + Y * Y - 1, disc = B * B - A * C;
      if (disc >= 0) far = max(far, (-B + Math.sqrt(disc)) / A);
    }
    return [0.5 + far * dx, 0.52 + far * dy];
  });
  return fill(out);
}
const BRACE = [...curve([1, 0], [0.3, 0], [0.55, 0.1], [0.5, 0.36]), ...curve([0.5, 0.36], [0.5, 0.45], [0.35, 0.5], [0, 0.5]), ...curve([0, 0.5], [0.35, 0.5], [0.5, 0.55], [0.5, 0.64]), ...curve([0.5, 0.64], [0.55, 0.9], [0.3, 1], [1, 1])];

// ---------- making one ----------
export const isForm = (id) => typeof id === 'string' && Object.hasOwn(FORMS, id);
// The shape called `id` in a box.
export function formIn(id, { x, y, w, h }, mirrored = false) {
  const f = FORMS[id];
  if (f.line) return { ...f.line, x1: x, y1: y + h, x2: x + w, y2: y };
  if (f.oval) return { kind: 'ellipse', cx: x + w / 2, cy: y + h / 2, rx: w / 2, ry: h / 2, rotation: 0 };
  if (f.rect) return { kind: 'rect', cx: x + w / 2, cy: y + h / 2, w, h, rotation: 0 };
  if (f.poly) return { kind: 'polygon', form: id, points: f.poly.map(([a, b]) => [x + (mirrored && f.way ? 1 - a : a) * w, y + b * h]) };
  return { kind: 'form', form: id, x, y, w, h };
}
// The shape as it is while it is drawn from one point to another. `free` lets go of the proportions
// it keeps, or gives equal sides to one that has none.
export function formFrom(id, a, b, free = false) {
  const f = FORMS[id];
  let dx = b.x - a.x, dy = b.y - a.y;
  if (f.line) {
    // Nearly level, upright or halfway between is meant to be exactly that.
    const l = hypot(dx, dy), deg = Math.atan2(dy, dx) / RAD, to = Math.round(deg / 45) * 45;
    if (!free && abs(deg - to) < 3.5) { dx = l * cos(to * RAD); dy = l * sin(to * RAD); }
    return { ...f.line, x1: a.x, y1: a.y, x2: a.x + dx, y2: a.y + dy };
  }
  const ratio = f.ratio ? (free ? 0 : f.ratio) : free ? 1 : 0;
  let w = abs(dx), h = abs(dy);
  if (ratio) { w = max(w, h * ratio); h = w / ratio; }
  w = max(w, 1); h = max(h, 1);
  return formIn(id, { x: dx < 0 ? a.x - w : a.x, y: dy < 0 ? a.y - h : a.y, w, h }, dx < 0);
}
// Placed by a tap: a good size, with its middle at the point.
export function formAt(id, p, size) {
  const f = FORMS[id];
  if (f.line) return { ...f.line, x1: p.x - size * 0.7, y1: p.y, x2: p.x + size * 0.7, y2: p.y };
  const r = f.ratio || f.tap || 1, w = r >= 1 ? size * Math.sqrt(r) : size * Math.sqrt(r) * 1.1, h = w / r;
  return formIn(id, { x: p.x - w / 2, y: p.y - h / 2, w, h });
}
// Every line of a shape kept by name.
export const formLines = (s, dash = 9) => FORMS[s.form].draw({ w: s.w, h: s.h, dash }).map((l) => l.map(([x, y]) => [s.x + x, s.y + y]));
