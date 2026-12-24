// On-device shape recognition for ink (works offline, no AI). A stroke is resampled, simplified,
// tested for closure, corners and fitting error, then ranked against line, arrow, circle,
// ellipse, triangle, square, rectangle, diamond and polygon models. Tolerances are normalised
// by the stroke's size, and the minimum size is measured in screen pixels so zoom does not
// change behaviour. Anything small, scribbled or ambiguous returns null: handwriting and
// equations are never converted silently.

import { FORMS, formIn, formLines, dashes } from './forms.js';

export const MIN_SCREEN_SIZE = 32;   // smaller marks are treated as writing
export const SNAP_CONFIDENCE = 0.72; // below this the ghost is not offered

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function bbox(pts) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x; if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x; if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY, diag: Math.hypot(maxX - minX, maxY - minY) };
}

export function pathLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]);
  return L;
}

// n points at equal spacing along the stroke.
export function resample(pts, n = 64) {
  const L = pathLength(pts);
  if (pts.length < 2 || L === 0) return pts.slice();
  const step = L / (n - 1);
  const out = [{ x: pts[0].x, y: pts[0].y }];
  let acc = 0;
  let prev = pts[0];
  for (let i = 1; i < pts.length; i++) {
    let cur = pts[i];
    let d = dist(prev, cur);
    while (acc + d >= step && out.length < n) {
      const t = (step - acc) / d;
      const q = { x: prev.x + t * (cur.x - prev.x), y: prev.y + t * (cur.y - prev.y) };
      out.push(q);
      prev = q;
      d = dist(prev, cur);
      acc = 0;
    }
    acc += d;
    prev = cur;
  }
  while (out.length < n) out.push({ ...pts[pts.length - 1] });
  return out;
}

function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (!l2) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

// Ramer–Douglas–Peucker simplification.
export function simplify(pts, eps) {
  if (pts.length < 3) return pts.slice();
  let max = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = segDist(pts[i], pts[0], pts[pts.length - 1]);
    if (d > max) { max = d; idx = i; }
  }
  if (max <= eps) return [pts[0], pts[pts.length - 1]];
  const left = simplify(pts.slice(0, idx + 1), eps);
  const right = simplify(pts.slice(idx), eps);
  return left.slice(0, -1).concat(right);
}

const angleAt = (a, b, c) => {
  const v1 = { x: a.x - b.x, y: a.y - b.y }, v2 = { x: c.x - b.x, y: c.y - b.y };
  const l = Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y);
  return l ? (Math.acos(Math.max(-1, Math.min(1, (v1.x * v2.x + v1.y * v2.y) / l))) * 180) / Math.PI : 180;
};

function totalTurning(pts) {
  let t = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const a1 = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
    const a2 = Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x);
    let d = a2 - a1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    t += Math.abs(d);
  }
  return t;
}

function segmentsIntersect(p1, p2, p3, p4) {
  const d = (a, b, c) => (c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x);
  const d1 = d(p3, p4, p1), d2 = d(p3, p4, p2), d3 = d(p1, p2, p3), d4 = d(p1, p2, p4);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}
function selfIntersections(poly) {
  let n = 0;
  for (let i = 0; i < poly.length - 1; i++) {
    for (let j = i + 2; j < poly.length - 1; j++) {
      if (i === 0 && j === poly.length - 2) continue;
      if (segmentsIntersect(poly[i], poly[i + 1], poly[j], poly[j + 1])) n++;
    }
  }
  return n;
}

const snapAngle = (deg, step = 45, tol = 6) => {
  const s = Math.round(deg / step) * step;
  return Math.abs(deg - s) <= tol ? s : deg;
};

// ---------------- open strokes: line and arrow ----------------
function fitLine(R, D) {
  const a = R[0], b = R[R.length - 1];
  const C = dist(a, b);
  if (C < 0.75 * D) return null;
  const maxDev = Math.max(...R.map((p) => segDist(p, a, b)));
  const ratio = maxDev / C;
  if (ratio > 0.075) return null;
  const ang = snapAngle((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI);
  const rad = (ang * Math.PI) / 180;
  return {
    kind: 'line', label: 'Line', confidence: 1 - (ratio / 0.075) * 0.35,
    shape: { kind: 'line', x1: a.x, y1: a.y, x2: a.x + C * Math.cos(rad), y2: a.y + C * Math.sin(rad) },
  };
}

// Single-stroke arrow: a long shaft followed by one or two short barbs at the tip.
export function fitArrow(pts, D) {
  const V = simplify(pts, 0.06 * D);
  if (V.length < 3 || V.length > 6) return null;
  const A = V[0], B = V[1];
  const shaft = dist(A, B);
  if (shaft < 0.6 * D) return null;
  // After the tip, each vertex is either a barb end or a return to the tip (redrawing the
  // second barb from the point). Everything stays near the tip.
  if (V.slice(2).some((p) => dist(p, B) > 0.5 * shaft)) return null;
  const barbEnds = V.slice(2).filter((p) => dist(p, B) > 0.08 * shaft);
  if (!barbEnds.length || barbEnds.length > 2) return null;
  const sides = new Set();
  for (const p of barbEnds) {
    const ang = angleAt(A, B, p);
    if (ang < 12 || ang > 75) return null;
    const cross = (B.x - A.x) * (p.y - A.y) - (B.y - A.y) * (p.x - A.x);
    sides.add(Math.sign(cross));
  }
  if (barbEnds.length === 2 && sides.size !== 2) return null;
  const line = fitLine(resample([A, B], 16), dist(A, B));
  const s = line?.shape || { kind: 'line', x1: A.x, y1: A.y, x2: B.x, y2: B.y };
  return { kind: 'arrow', label: 'Arrow', confidence: barbEnds.length === 2 ? 0.9 : 0.78, shape: { ...s, kind: 'arrow', head: 'end' } };
}

// ---------------- closed strokes ----------------
function trimClosed(pts) {
  const from = Math.floor(pts.length * 0.6);
  let best = pts.length - 1, bd = Infinity;
  for (let i = from; i < pts.length; i++) {
    const d = dist(pts[i], pts[0]);
    if (d < bd) { bd = d; best = i; }
  }
  return pts.slice(0, best + 1);
}

function fitEllipse(R) {
  const n = R.length;
  const cx = R.reduce((s, p) => s + p.x, 0) / n;
  const cy = R.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of R) { const dx = p.x - cx, dy = p.y - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  sxx /= n; syy /= n; sxy /= n;
  const tr = sxx + syy, det = sxx * syy - sxy * sxy;
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const l1 = tr / 2 + disc, l2 = Math.max(1e-9, tr / 2 - disc);
  const theta = Math.atan2(l1 - sxx, sxy || 1e-12);
  const rot = Math.abs(sxy) < 1e-9 ? (sxx >= syy ? 0 : Math.PI / 2) : theta;
  const a = Math.sqrt(2 * l1), b = Math.sqrt(2 * l2);
  const cos = Math.cos(rot), sin = Math.sin(rot);
  // Error: approximate distance from each point to the ellipse, relative to the mean radius,
  // so long thin ellipses are not penalised along their minor axis.
  let err = 0;
  for (const p of R) {
    const dx = p.x - cx, dy = p.y - cy;
    const u = dx * cos + dy * sin, v = -dx * sin + dy * cos;
    const r = Math.hypot(u / a, v / b);
    err += r ? (Math.abs(r - 1) * Math.hypot(u, v)) / r : Math.min(a, b);
  }
  return { cx, cy, rx: a, ry: b, rotation: (rot * 180) / Math.PI, err: err / n / ((a + b) / 2) };
}

function polygonError(R, poly, D) {
  let e = 0;
  for (const p of R) {
    let m = Infinity;
    for (let i = 0; i < poly.length; i++) m = Math.min(m, segDist(p, poly[i], poly[(i + 1) % poly.length]));
    e += m;
  }
  return e / R.length / D;
}

function corners(R, D) {
  // Start the simplification at the point farthest from the centroid (always a corner on a
  // polygon), so the seam does not hide one.
  const cx = R.reduce((s, p) => s + p.x, 0) / R.length;
  const cy = R.reduce((s, p) => s + p.y, 0) / R.length;
  let far = 0, best = -1;
  R.forEach((p, i) => { const d = Math.hypot(p.x - cx, p.y - cy); if (d > best) { best = d; far = i; } });
  const ring = R.slice(far).concat(R.slice(0, far));
  ring.push(ring[0]);
  let V = simplify(ring, 0.06 * D).slice(0, -1);
  // Merge near-duplicates and drop nearly straight vertices.
  let changed = true;
  while (changed && V.length > 2) {
    changed = false;
    for (let i = 0; i < V.length; i++) {
      const a = V[(i - 1 + V.length) % V.length], b = V[i], c = V[(i + 1) % V.length];
      if (dist(a, b) < 0.1 * D || angleAt(a, b, c) > 155) { V.splice(i, 1); changed = true; break; }
    }
  }
  return V;
}

function fitRect(V, R) {
  // Orientation from edge directions folded into 0–90°, averaged on the doubled circle.
  let sx = 0, sy = 0;
  for (let i = 0; i < 4; i++) {
    const a = V[i], b = V[(i + 1) % 4];
    const ang = Math.atan2(b.y - a.y, b.x - a.x) * 4;
    const w = dist(a, b);
    sx += Math.cos(ang) * w; sy += Math.sin(ang) * w;
  }
  let rot = (Math.atan2(sy, sx) / 4) * (180 / Math.PI);
  rot = snapAngle(rot, 90, 9);
  const r = (rot * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const p of R) {
    const u = p.x * cos + p.y * sin, v = -p.x * sin + p.y * cos;
    minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v);
  }
  // Trim the outermost overshoot so the box hugs the drawn edges, not the wobble.
  const w = maxU - minU, h = maxV - minV;
  const cu = (minU + maxU) / 2, cv = (minV + maxV) / 2;
  return { cx: cu * cos - cv * sin, cy: cu * sin + cv * cos, w, h, rotation: rot };
}

export function detectShape(points, { scale = 1, minScreenSize = MIN_SCREEN_SIZE } = {}) {
  const pts = [];
  for (const p of points) if (!pts.length || dist(p, pts[pts.length - 1]) > 0.01) pts.push({ x: p.x, y: p.y });
  if (pts.length < 4) return null;
  const box = bbox(pts);
  const D = box.diag;
  if (D * scale < minScreenSize) return null; // small: letters, digits, punctuation
  const L = pathLength(pts);
  const gap = dist(pts[0], pts[pts.length - 1]);
  const closed = gap < 0.2 * D && L > 1.9 * D;
  // A closed stroke usually overshoots its start; cut it where it passes closest to the start
  // so the extra arc does not skew the fit.
  const R = resample(closed ? trimClosed(pts) : pts, 72);

  if (!closed) {
    const line = fitLine(R, D);
    if (line) return line;
    const arrow = fitArrow(pts, D);
    if (arrow) return arrow;
    return null;
  }

  // Closed: reject scribbles (many crossings or far too much turning for one loop).
  const coarse = simplify(R, 0.03 * D);
  if (selfIntersections(coarse) > 1) return null;
  if (totalTurning(simplify(R, 0.02 * D)) > 3 * Math.PI) return null;

  const ell = fitEllipse(R);
  const V = corners(R, D);
  const poly = V.length >= 3 && V.length <= 6 ? V : null;
  const errP = poly ? polygonError(R, poly, D) : Infinity;
  const scoreE = ell.err / 0.085;
  const scoreP = poly ? errP / (V.length === 3 ? 0.04 : 0.032) : Infinity;

  if (scoreE < 1 && (scoreE * 0.9 <= scoreP || V.length > 4)) {
    const ratio = ell.rx / ell.ry;
    const confidence = 1 - scoreE * 0.4;
    if (ratio < 1.2) {
      const r = (ell.rx + ell.ry) / 2;
      return { kind: 'circle', label: 'Circle', confidence, shape: { kind: 'ellipse', cx: ell.cx, cy: ell.cy, rx: r, ry: r, rotation: 0 } };
    }
    return { kind: 'ellipse', label: 'Ellipse', confidence, shape: { kind: 'ellipse', cx: ell.cx, cy: ell.cy, rx: ell.rx, ry: ell.ry, rotation: snapAngle(ell.rotation, 90, 8) } };
  }
  if (!poly || scoreP >= 1) return null;
  const confidence = 1 - scoreP * 0.4;
  const asPoints = (vs) => vs.map((p) => [p.x, p.y]);
  if (V.length === 3) return { kind: 'triangle', label: 'Triangle', confidence, shape: { kind: 'polygon', points: asPoints(V) } };
  if (V.length === 4) {
    const angles = V.map((b, i) => angleAt(V[(i + 3) % 4], b, V[(i + 1) % 4]));
    if (angles.every((a) => Math.abs(a - 90) < 20)) {
      const rect = fitRect(V, R);
      const rot = ((rect.rotation % 90) + 90) % 90;
      if (Math.abs(rot - 45) < 12) {
        return { kind: 'diamond', label: 'Diamond', confidence, shape: { kind: 'polygon', points: asPoints(V) } };
      }
      const aspect = rect.w / rect.h;
      if (aspect > 0.86 && aspect < 1.16) {
        const s = (rect.w + rect.h) / 2;
        return { kind: 'square', label: 'Square', confidence, shape: { kind: 'rect', ...rect, w: s, h: s } };
      }
      return { kind: 'rectangle', label: 'Rectangle', confidence, shape: { kind: 'rect', ...rect } };
    }
    return { kind: 'quadrilateral', label: 'Quadrilateral', confidence: confidence * 0.95, shape: { kind: 'polygon', points: asPoints(V) } };
  }
  return { kind: 'polygon', label: `${V.length}-sided polygon`, confidence: confidence * 0.9, shape: { kind: 'polygon', points: asPoints(V) } };
}

// ---------- the shapes with a name ----------
// With Shapes in the hand a drawing is meant to be a shape, so it is also held against the stars,
// hearts, crosses and arrows of shared/forms.js: both are fitted to a box, and the mean distance
// from each to the other decides.
const NAMED = ['star', 'star6', 'heart', 'cross', 'moon', 'drop', 'semicircle', 'lightning', 'right', 'left', 'up', 'down', 'pentagon', 'hexagon'];
const STAR_IN_ONE = [0, 4, 8, 2, 6, 0].map((i) => FORMS.star.poly[i]); // drawn without lifting, through the middle
const unit = (id) => shapeOutline(formIn(id, { x: 0, y: 0, w: FORMS[id].ratio || FORMS[id].tap, h: 1 })).map((p) => ({ x: p.x / (FORMS[id].ratio || FORMS[id].tap), y: p.y }));
let models = null;
const away = (A, B) => A.reduce((s, p) => { let m = Infinity; for (let i = 1; i < B.length; i++) m = Math.min(m, segDist(p, B[i - 1], B[i])); return s + m; }, 0) / A.length;
export function detectNamed(points, opts = {}) {
  const plain = detectShape(points, opts);
  const pts = points.map((p) => ({ x: p.x, y: p.y })), box = bbox(pts), D = box.diag;
  if (pts.length < 4 || D * (opts.scale || 1) < (opts.minScreenSize || MIN_SCREEN_SIZE) || box.width < 0.2 * D || box.height < 0.2 * D) return plain;
  if (dist(pts[0], pts[pts.length - 1]) > 0.2 * D || pathLength(pts) < 1.9 * D) return plain;
  const fit = (l) => l.map((p) => ({ x: (p.x - box.minX) / box.width, y: (p.y - box.minY) / box.height })), mine = fit(resample(pts, 96));
  models ||= [...NAMED.map((id) => [id, unit(id)]), ['star', STAR_IN_ONE.map(([x, y]) => ({ x, y }))]].map(([id, l]) => ({ id, line: l, even: resample(l, 96) }));
  const apart = (line, even) => (away(mine, line) + away(even, [...mine, mine[0]])) / 2;
  let best = null;
  for (const m of models) { const e = apart(m.line, m.even); if (!best || e < best.e) best = { id: m.id, e }; }
  if (best.e > 0.045) return plain;
  if (plain) {
    const l = fit(shapeOutline(plain.shape)), e = apart(l, resample(l, 96)), sides = { pentagon: 5, hexagon: 6 }[best.id];
    // Five or six sides that are nearly even become even; anything else has to fit well, and clearly better.
    if (!(sides && plain.shape.points?.length === sides) && (best.e > 0.022 || best.e > e * 0.6)) return plain;
  }
  const f = FORMS[best.id], r = f.ratio;
  let { width: w, height: h } = box;
  if (r && Math.abs(Math.log(w / h / r)) < 0.3) { const k = Math.sqrt((w * h) / r); w = k * r; h = k; }
  return { kind: best.id, label: f.name, confidence: 1 - (best.e / 0.045) * 0.2, tidy: 'tidied', shape: formIn(best.id, { x: (box.minX + box.maxX - w) / 2, y: (box.minY + box.maxY - h) / 2, w, h }) };
}

// Second stroke of a two-stroke arrow: a small "V" whose point sits at one end of a line and
// opens back along it. Returns which line end gets the head.
export function detectArrowHead(points, lines, { scale = 1 } = {}) {
  const pts = points.map((p) => ({ x: p.x, y: p.y }));
  if (pts.length < 3) return null;
  const D = bbox(pts).diag;
  if (D * scale < 10) return null;
  const V = simplify(pts, 0.12 * D);
  if (V.length !== 3) return null;
  const [P0, P1, P2] = V;
  const apex = angleAt(P0, P1, P2);
  if (apex < 20 || apex > 120) return null;
  const legs = [dist(P0, P1), dist(P2, P1)];
  if (Math.min(...legs) / Math.max(...legs) < 0.35) return null;
  for (const line of lines) {
    const ends = [{ end: 'end', at: { x: line.x2, y: line.y2 }, from: { x: line.x1, y: line.y1 } }, { end: 'start', at: { x: line.x1, y: line.y1 }, from: { x: line.x2, y: line.y2 } }];
    const len = Math.hypot(line.x2 - line.x1, line.y2 - line.y1);
    for (const e of ends) {
      if (dist(P1, e.at) > Math.max(0.25 * len, 14 / scale)) continue;
      // The V's bisector must point back toward the shaft.
      const bis = { x: (P0.x + P2.x) / 2 - P1.x, y: (P0.y + P2.y) / 2 - P1.y };
      const back = { x: e.from.x - e.at.x, y: e.from.y - e.at.y };
      const cos = (bis.x * back.x + bis.y * back.y) / (Math.hypot(bis.x, bis.y) * Math.hypot(back.x, back.y) || 1);
      if (cos > Math.cos((50 * Math.PI) / 180)) return { lineId: line.id, end: e.end };
    }
  }
  return null;
}

// ---------------- geometry for rendering and hit-testing ----------------
// Points along a compass arc; angles in degrees, clockwise on screen (y grows downwards).
export function arcPoints(a, steps = 64) {
  const n = Math.max(2, Math.ceil((steps * Math.abs(a.sweep)) / 360));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = ((a.start + (a.sweep * i) / n) * Math.PI) / 180;
    return { x: a.cx + a.r * Math.cos(t), y: a.cy + a.r * Math.sin(t) };
  });
}
export function shapeOutline(shape, steps = 64) {
  if (shape.kind === 'line' || shape.kind === 'arrow') return [{ x: shape.x1, y: shape.y1 }, { x: shape.x2, y: shape.y2 }];
  if (shape.kind === 'ellipse') {
    const r = ((shape.rotation || 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
    return Array.from({ length: steps + 1 }, (_, i) => {
      const t = (i / steps) * 2 * Math.PI;
      const u = shape.rx * Math.cos(t), v = shape.ry * Math.sin(t);
      return { x: shape.cx + u * c - v * s, y: shape.cy + u * s + v * c };
    });
  }
  if (shape.kind === 'rect') {
    const r = ((shape.rotation || 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
    const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([a, b]) => {
      const u = (a * shape.w) / 2, v = (b * shape.h) / 2;
      return { x: shape.cx + u * c - v * s, y: shape.cy + u * s + v * c };
    });
    return pts;
  }
  if (shape.kind === 'arc') return arcPoints(shape, steps);
  if (shape.kind === 'form') return formLines(shape)[0].map(([x, y]) => ({ x, y }));
  if (shape.kind === 'polygon') return [...shape.points, shape.points[0]].map(([x, y]) => ({ x, y }));
  return [];
}

// Every line of a shape, for what has to know more than its outline: touching it, and drawing it live.
export function shapeLines(shape, width = 4) {
  if (shape.kind === 'form') return formLines(shape, dashOf(width));
  const line = shapeOutline(shape, 72).map((p) => [p.x, p.y]);
  return shape.kind === 'arrow' ? [line, ...arrowHead(shape, Math.max(14, width * 4.5))] : shape.dash ? dashes(line, dashOf(width) * 1.25, dashOf(width)) : [line];
}
const dashOf = (width) => 6 + width * 1.6;
export const linesPath = (lines) => lines.map((l) => l.map(([x, y], i) => `${i ? 'L' : 'M'}${round(x)} ${round(y)}`).join('')).join('');

export function arrowHead(shape, size) {
  const ang = Math.atan2(shape.y2 - shape.y1, shape.x2 - shape.x1);
  const len = Math.hypot(shape.x2 - shape.x1, shape.y2 - shape.y1);
  const s = Math.min(size, len * 0.4);
  const at = (end) => {
    const [x, y, a] = end === 'start' ? [shape.x1, shape.y1, ang + Math.PI] : [shape.x2, shape.y2, ang];
    return [[x - s * Math.cos(a - 0.45), y - s * Math.sin(a - 0.45)], [x, y], [x - s * Math.cos(a + 0.45), y - s * Math.sin(a + 0.45)]];
  };
  const heads = [];
  if (shape.head === 'end' || shape.head === 'both') heads.push(at('end'));
  if (shape.head === 'start' || shape.head === 'both') heads.push(at('start'));
  return heads;
}

export function shapePath(shape, width = 4) {
  if (shape.kind === 'ellipse') {
    const r = shape.rotation || 0;
    return { ellipse: { cx: shape.cx, cy: shape.cy, rx: shape.rx, ry: shape.ry, transform: r ? `rotate(${r} ${shape.cx} ${shape.cy})` : undefined } };
  }
  if (shape.kind === 'arc') {
    if (Math.abs(shape.sweep) >= 359.99) return { ellipse: { cx: shape.cx, cy: shape.cy, rx: shape.r, ry: shape.r } };
    const at = (deg) => `${round(shape.cx + shape.r * Math.cos((deg * Math.PI) / 180))} ${round(shape.cy + shape.r * Math.sin((deg * Math.PI) / 180))}`;
    return { d: `M${at(shape.start)}A${round(shape.r)} ${round(shape.r)} 0 ${Math.abs(shape.sweep) > 180 ? 1 : 0} ${shape.sweep > 0 ? 1 : 0} ${at(shape.start + shape.sweep)}` };
  }
  if (shape.kind === 'form' || shape.dash) return { d: linesPath(shapeLines(shape, width)) };
  const pts = shapeOutline(shape);
  let d = pts.map((p, i) => `${i ? 'L' : 'M'}${round(p.x)} ${round(p.y)}`).join('');
  if (shape.kind === 'rect' || shape.kind === 'polygon') d += 'Z';
  if (shape.kind === 'arrow' || shape.head) {
    for (const h of arrowHead(shape, Math.max(14, width * 4.5))) d += `M${round(h[0][0])} ${round(h[0][1])}L${round(h[1][0])} ${round(h[1][1])}L${round(h[2][0])} ${round(h[2][1])}`;
  }
  return { d };
}

// Connector anchors: edge midpoints and ends that connectors can attach to.
export function anchors(shape) {
  if (shape.kind === 'line' || shape.kind === 'arrow') return [{ x: shape.x1, y: shape.y1 }, { x: shape.x2, y: shape.y2 }];
  const o = shapeOutline(shape, 4);
  if (shape.kind === 'ellipse') return o.slice(0, 4);
  return o.slice(0, -1).map((p, i, a) => ({ x: (p.x + a[(i + 1) % a.length].x) / 2, y: (p.y + a[(i + 1) % a.length].y) / 2 }));
}

const round = (v) => Math.round(v * 100) / 100;
