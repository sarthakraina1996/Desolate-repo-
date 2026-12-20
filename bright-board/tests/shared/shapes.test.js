// Shape recognition against generated hand-drawn samples with seeded wobble, at several sizes,
// rotations and zoom levels; plus handwriting and scribbles that must never convert.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectShape, detectArrowHead, SNAP_CONFIDENCE, anchors, shapePath } from '../../shared/shapes.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
// Adds low-frequency wobble and high-frequency jitter like a real hand, then samples densely.
function humanise(path, { seed = 1, wobble = 0.02, jitter = 0.004, size = 200 } = {}) {
  const r = rng(seed);
  const ph1 = r() * 6, ph2 = r() * 6;
  const out = [];
  const total = path.length;
  path.forEach((p, i) => {
    const t = i / total;
    out.push({
      x: p.x + size * (wobble * Math.sin(t * 7 + ph1) + jitter * (r() - 0.5)),
      y: p.y + size * (wobble * Math.cos(t * 5 + ph2) + jitter * (r() - 0.5)),
    });
  });
  return out;
}
function polyline(vs, per = 30) {
  const out = [];
  for (let i = 0; i < vs.length - 1; i++) {
    for (let k = 0; k < per; k++) {
      const t = k / per;
      out.push({ x: vs[i][0] + (vs[i + 1][0] - vs[i][0]) * t, y: vs[i][1] + (vs[i + 1][1] - vs[i][1]) * t });
    }
  }
  out.push({ x: vs.at(-1)[0], y: vs.at(-1)[1] });
  return out;
}
const rotate = (pts, deg, c = { x: 0, y: 0 }) => {
  const r = (deg * Math.PI) / 180;
  return pts.map((p) => ({ x: c.x + (p.x - c.x) * Math.cos(r) - (p.y - c.y) * Math.sin(r), y: c.y + (p.x - c.x) * Math.sin(r) + (p.y - c.y) * Math.cos(r) }));
};
const ellipse = (cx, cy, rx, ry, overshoot = 0.06, n = 160) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = -Math.PI / 2 + (i / n) * 2 * Math.PI * (1 + overshoot);
    return { x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) };
  });

const kindOf = (pts, opts) => detectShape(pts, opts)?.kind ?? null;

test('circles of several sizes, with overshoot and wobble', () => {
  for (const [i, r] of [60, 120, 300].entries()) {
    const pts = humanise(ellipse(400, 300, r, r * 1.04), { seed: i + 3, size: r * 2 });
    const res = detectShape(pts);
    assert.equal(res?.kind, 'circle', `r=${r}`);
    assert.ok(res.confidence >= SNAP_CONFIDENCE);
    assert.ok(Math.abs(res.shape.rx - r) / r < 0.12);
  }
});

test('ellipses, including rotated ones', () => {
  assert.equal(kindOf(humanise(ellipse(0, 0, 220, 110), { seed: 9, size: 400 })), 'ellipse');
  const rot = rotate(humanise(ellipse(0, 0, 200, 90), { seed: 4, size: 400 }), 30);
  const res = detectShape(rot);
  assert.equal(res.kind, 'ellipse');
  assert.ok(Math.abs(((res.shape.rotation % 180) + 180) % 180 - 30) < 8, `rotation ${res.shape.rotation}`);
});

test('rectangles, squares and rotated rectangles', () => {
  const rect = humanise(polyline([[0, 0], [320, 0], [320, 180], [0, 180], [4, 6]]), { seed: 2, wobble: 0.006, size: 320 });
  const r = detectShape(rect);
  assert.equal(r.kind, 'rectangle');
  assert.equal(r.shape.rotation, 0);
  assert.ok(Math.abs(r.shape.w - 320) < 25 && Math.abs(r.shape.h - 180) < 25);
  const sq = humanise(polyline([[0, 0], [200, 0], [200, 205], [0, 200], [2, -3]]), { seed: 5, wobble: 0.006, size: 200 });
  assert.equal(kindOf(sq), 'square');
  const tilted = rotate(humanise(polyline([[0, 0], [300, 0], [300, 160], [0, 160], [0, 4]]), { seed: 8, wobble: 0.005, size: 300 }), 20);
  const t = detectShape(tilted);
  assert.equal(t.kind, 'rectangle');
  assert.ok(Math.abs(t.shape.rotation - 20) < 6, `rotation ${t.shape.rotation}`);
});

test('diamond (flowchart decision) and triangles', () => {
  const dia = humanise(polyline([[150, 0], [300, 150], [150, 300], [0, 150], [148, 4]]), { seed: 6, wobble: 0.006, size: 300 });
  assert.equal(kindOf(dia), 'diamond');
  const tri = humanise(polyline([[150, 0], [300, 260], [0, 260], [146, 6]]), { seed: 7, wobble: 0.006, size: 300 });
  assert.equal(kindOf(tri), 'triangle');
  // The prism from the optics lesson, drawn quickly and slightly open.
  const prism = humanise(polyline([[200, 40], [330, 260], [70, 262], [190, 58]]), { seed: 12, wobble: 0.008, size: 260 });
  assert.equal(kindOf(prism), 'triangle');
});

test('straight lines snap to 0/45/90 degrees within a few degrees', () => {
  const l = humanise(polyline([[0, 0], [400, 12]], 60), { seed: 3, wobble: 0.004, size: 400 });
  const r = detectShape(l);
  assert.equal(r.kind, 'line');
  assert.ok(Math.abs(r.shape.y2 - r.shape.y1) < 2, 'snapped horizontal');
  const diag = humanise(polyline([[0, 0], [300, 280]], 60), { seed: 4, wobble: 0.004, size: 400 });
  assert.equal(kindOf(diag), 'line');
});

test('single-stroke arrows', () => {
  const arrow = polyline([[0, 100], [300, 100], [255, 70], [300, 100], [255, 130]], 25);
  const r = detectShape(humanise(arrow, { seed: 4, wobble: 0.003, size: 300 }));
  assert.equal(r?.kind, 'arrow');
  assert.equal(r.shape.head, 'end');
  const half = polyline([[0, 0], [260, 140], [225, 150]], 25);
  assert.equal(kindOf(humanise(half, { seed: 5, wobble: 0.003, size: 300 })), 'arrow');
});

test('two-stroke arrow: a V at the end of a line becomes its head', () => {
  const line = { id: 'l1', kind: 'line', x1: 0, y1: 0, x2: 300, y2: 0 };
  const v = polyline([[270, -25], [302, 1], [268, 27]], 12);
  assert.deepEqual(detectArrowHead(v, [line]), { lineId: 'l1', end: 'end' });
  const vStart = polyline([[30, -25], [-2, 0], [30, 25]], 12);
  assert.deepEqual(detectArrowHead(vStart, [line]), { lineId: 'l1', end: 'start' });
  // A V far away, or opening the wrong way, is left alone.
  assert.equal(detectArrowHead(polyline([[500, -25], [530, 0], [500, 25]], 12), [line]), null);
  assert.equal(detectArrowHead(polyline([[330, -25], [300, 0], [330, 25]], 12), [line]), null);
});

test('small letters and digits are never converted, at any zoom', () => {
  const o = humanise(ellipse(0, 0, 9, 11), { seed: 1, size: 20 });
  assert.equal(kindOf(o), null, 'small o at 100%');
  // Zoomed out the same letter is even smaller on screen.
  assert.equal(kindOf(o, { scale: 0.5 }), null);
  // Zoomed in 4×, a big drawn circle in world units still converts.
  assert.equal(kindOf(humanise(ellipse(0, 0, 30, 30), { seed: 2, size: 60 }), { scale: 4 }), 'circle');
  const one = polyline([[0, 0], [0, 24]], 8);
  assert.equal(kindOf(one), null);
});

test('handwriting, scribbles and wavy marks are not converted', () => {
  // Cursive-like word: a long sine with loops.
  const cursive = Array.from({ length: 200 }, (_, i) => ({ x: i * 3, y: 40 * Math.sin(i / 6) + (i % 25 < 12 ? 10 : -10) }));
  assert.equal(kindOf(cursive), null, 'cursive');
  const S = Array.from({ length: 120 }, (_, i) => { const t = (i / 119) * 2 * Math.PI; return { x: 60 * Math.sin(t), y: -100 + (200 * i) / 119 }; });
  assert.equal(kindOf(S), null, 'S');
  const zigzag = polyline([[0, 0], [60, 80], [120, 0], [180, 80], [240, 0], [300, 80]], 15);
  assert.equal(kindOf(zigzag), null, 'zigzag');
  const scribble = Array.from({ length: 300 }, (_, i) => ({ x: 100 + 80 * Math.cos(i / 4) + i / 3, y: 100 + 60 * Math.sin(i / 3.1) }));
  assert.equal(kindOf(scribble), null, 'scribble');
  // Underline with a flourish is still a line only if straight enough; a curve is not.
  const arc = Array.from({ length: 80 }, (_, i) => ({ x: i * 5, y: 0.006 * (i * 5 - 200) ** 2 }));
  assert.equal(kindOf(arc), null, 'arc');
});

test('fast strokes with few samples still work', () => {
  const sparse = ellipse(0, 0, 150, 150, 0.04, 18);
  assert.equal(kindOf(sparse), 'circle');
  const sparseRect = polyline([[0, 0], [300, 0], [300, 200], [0, 200], [0, 5]], 3);
  assert.equal(kindOf(sparseRect), 'rectangle');
});

test('every recognised shape renders and exposes connector anchors', () => {
  const r = detectShape(humanise(polyline([[0, 0], [320, 0], [320, 180], [0, 180], [4, 6]]), { seed: 2, wobble: 0.006, size: 320 }));
  assert.match(shapePath(r.shape).d, /^M.+Z$/);
  assert.equal(anchors(r.shape).length, 4);
  const c = detectShape(humanise(ellipse(0, 0, 100, 100), { seed: 1, size: 200 }));
  assert.ok(shapePath(c.shape).ellipse);
  assert.equal(anchors(c.shape).length, 4);
});

// Precision/recall summary over a seeded batch, so tuning changes show up as numbers.
test('batch precision and recall', () => {
  let tp = 0, fn = 0, fp = 0, tn = 0;
  for (let s = 1; s <= 40; s++) {
    const r = rng(s);
    const size = 120 + r() * 300;
    const positives = [
      ['circle', humanise(ellipse(0, 0, size / 2, size / 2 * (1 + r() * 0.1)), { seed: s, size })],
      ['rectangle', humanise(polyline([[0, 0], [size, 0], [size, size * 0.55], [0, size * 0.55], [2, 3]]), { seed: s, wobble: 0.006, size })],
      ['triangle', humanise(polyline([[size / 2, 0], [size, size * 0.85], [0, size * 0.85], [size / 2 - 3, 4]]), { seed: s, wobble: 0.006, size })],
      ['line', humanise(polyline([[0, 0], [size, size * r() * 0.6]], 50), { seed: s, wobble: 0.003, size })],
    ];
    for (const [want, pts] of positives) (kindOf(pts) === want ? tp++ : fn++);
    const negatives = [
      Array.from({ length: 150 }, (_, i) => ({ x: i * 2.5, y: 30 * Math.sin(i / (4 + r() * 3)) })),
      polyline([[0, 0], [50, 70], [100, 0], [150, 70], [200, 0]], 12),
      humanise(ellipse(0, 0, 8, 10), { seed: s, size: 18 }),
    ];
    for (const pts of negatives) (kindOf(pts) === null ? tn++ : fp++);
  }
  const precision = tp / (tp + fp), recall = tp / (tp + fn);
  console.log(`# shape batch: precision ${(precision * 100).toFixed(1)}%  recall ${(recall * 100).toFixed(1)}%  (tp ${tp}, fn ${fn}, fp ${fp}, tn ${tn})`);
  assert.ok(precision >= 0.97, `precision ${precision}`);
  assert.ok(recall >= 0.9, `recall ${recall}`);
});
