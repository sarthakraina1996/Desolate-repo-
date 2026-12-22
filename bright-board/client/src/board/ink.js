// Ink geometry for rendering and hit-testing. Strokes are stored as raw samples
// [x, y, pressure, t] in pane (world) coordinates and drawn as filled outlines.
import { getStroke } from 'perfect-freehand';
import { shapeOutline, shapePath } from '@shared/shapes.js';
import { objectBounds } from '@shared/board-model.js';
import { paperOf } from '@shared/paper.js';
import { isBlock, blockHit } from '@shared/cards.js';

export const TOOL_STYLE = {
  pen: { thinning: 0.55, smoothing: 0.55, streamline: 0.45 },
  pencil: { thinning: 0.2, smoothing: 0.4, streamline: 0.3 },
  fountain: { thinning: 0.75, smoothing: 0.6, streamline: 0.5 },
  marker: { thinning: 0, smoothing: 0.5, streamline: 0.4 },
  highlighter: { thinning: 0, smoothing: 0.6, streamline: 0.55 },
};

const cache = new WeakMap();

// Pressure from a mouse is constant 0.5; simulate it from speed instead.
export function strokeOutline(o, { last = true } = {}) {
  const real = o.points.some((p) => p[2] !== 0.5 && p[2] > 0);
  return getStroke(o.points, {
    size: o.width,
    ...(TOOL_STYLE[o.tool] || TOOL_STYLE.pen),
    simulatePressure: !real,
    last,
    start: { taper: 0, cap: true },
    end: { taper: 0, cap: true },
  });
}

export function outlineToPath(outline) {
  if (!outline.length) return '';
  const r = (v) => Math.round(v * 100) / 100;
  let d = `M${r(outline[0][0])} ${r(outline[0][1])}Q`;
  for (let i = 0; i < outline.length; i++) {
    const [x0, y0] = outline[i];
    const [x1, y1] = outline[(i + 1) % outline.length];
    d += `${r(x0)} ${r(y0)} ${r((x0 + x1) / 2)} ${r((y0 + y1) / 2)} `;
  }
  return d + 'Z';
}

export function strokePath(o) {
  let d = cache.get(o);
  if (!d) {
    if (o.points.length === 1) {
      const [x, y] = o.points[0];
      const r = o.width / 2;
      d = `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
    } else d = outlineToPath(strokeOutline(o));
    cache.set(o, d);
  }
  return d;
}

export function shapeSvg(o) {
  let s = cache.get(o);
  if (!s) { s = shapePath(o.shape, o.width); cache.set(o, s); }
  return s;
}

// ---------- hit testing ----------
const segDist = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay;
  const l = dx * dx + dy * dy;
  let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

function polylineOf(o) {
  if (o.type === 'stroke') return o.points;
  if (o.type === 'shape') return shapeOutline(o.shape, 48).map((p) => [p.x, p.y]);
  return null;
}

// Does a circle of radius r at (x, y) touch the object?
export function hits(o, x, y, r) {
  const b = objectBounds(o);
  if (o.type === 'link') return blockHit(o, x, y, r);
  if (x < b.x - r || y < b.y - r || x > b.x + b.w + r || y > b.y + b.h + r) return false;
  if (isBlock(o)) return blockHit(o, x, y, r);
  if (o.type !== 'stroke' && o.type !== 'shape') return true;
  const pl = polylineOf(o);
  const tol = r + (o.width || 2) / 2;
  if (pl.length === 1) return Math.hypot(pl[0][0] - x, pl[0][1] - y) <= tol;
  for (let i = 1; i < pl.length; i++) if (segDist(x, y, pl[i - 1][0], pl[i - 1][1], pl[i][0], pl[i][1]) <= tol) return true;
  return false;
}

export function inRect(o, r) {
  const b = objectBounds(o);
  return b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h;
}

export function unionBounds(objs) {
  if (!objs.length) return null;
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const o of objs) {
    const r = objectBounds(o);
    a = Math.min(a, r.x); b = Math.min(b, r.y); c = Math.max(c, r.x + r.w); d = Math.max(d, r.y + r.h);
  }
  return { x: a, y: b, w: c - a, h: d - b };
}

// Board paper patterns in world units so they scale with zoom.
export const PAPER = {
  dots: { size: 24, el: (c) => `<circle cx="12" cy="12" r="1.1" fill="${c}"/>` },
  squared: { size: 32, el: (c) => `<path d="M32 0H0V32" fill="none" stroke="${c}" stroke-width="0.8"/>` },
  ruled: { size: 36, el: (c) => `<path d="M0 35.5H36" stroke="${c}" stroke-width="0.9"/>` },
  // One board centimetre is 40 units; the ruler and compass measure in the same centimetres.
  graph: { size: 40, el: (c) => `<path d="M8 0V40M16 0V40M24 0V40M32 0V40M0 8H40M0 16H40M0 24H40M0 32H40" fill="none" stroke="${c}" stroke-width="0.35"/><path d="M40 0H0V40" fill="none" stroke="${c}" stroke-width="1.1"/>` },
  isometric: { size: 34.641, h: 20, el: (c) => `<path d="M0 0L34.641 20M0 20L34.641 0M0 0V20M17.3205 0V20" fill="none" stroke="${c}" stroke-width="0.7"/>` },
  // Five lines and the room between two staves.
  music: { size: 48, h: 132, el: (c) => `<path d="M0 36H48M0 50H48M0 64H48M0 78H48M0 92H48" stroke="${c}" stroke-width="1"/>` },
  plain: null,
};
// The page itself, for anything that draws one: its colour, whether it is dark, and its pattern.
export function paperArt(background) {
  const p = paperOf(background), pat = PAPER[p.pattern];
  return { ...p, pat: pat && { size: pat.size, h: pat.h || pat.size, svg: pat.el(p.line) } };
}
