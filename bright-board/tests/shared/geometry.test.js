import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../../shared/geometry.js';

const line = (x1, y1, x2, y2) => ({ type: 'shape', shape: { kind: 'line', x1, y1, x2, y2 } });
const arc = (cx, cy, r, start = 0, sweep = 360) => ({ type: 'shape', shape: { kind: 'arc', cx, cy, r, start, sweep } });
const near = (p, x, y, tol = 1e-6) => assert.ok(p && Math.abs(p.x - x) < tol && Math.abs(p.y - y) < tol, JSON.stringify(p));

test('a perpendicular bisector: the compass arcs cross where the ruler can catch them', () => {
  const objs = [line(0, 0, 200, 0), arc(0, 0, 150, -90, 180), arc(200, 0, 150, 90, 180)];
  const h = Math.sqrt(150 ** 2 - 100 ** 2);
  near(G.snapPoint(objs, { x: 104, y: h + 5 }, 12), 100, h);
  near(G.snapPoint(objs, { x: 97, y: -h - 4 }, 12), 100, -h);
  const r = { x: 100, y: -h, angle: 90, len: 600 };
  const end = G.rulerSnap(r, { x: 103, y: h + 3 }, G.primitives(objs), 12);
  assert.ok(end.snapped);
  near(end, 100, h);
});

test('points off the drawn part of an arc or line are not offered', () => {
  const objs = [line(0, 0, 50, 0), line(100, -50, 100, -10), arc(0, 0, 100, 0, -90)];
  assert.equal(G.snapPoint(objs, { x: 100, y: 60 }, 8), null);
  near(G.snapPoint(objs, { x: 52, y: 3 }, 8), 50, 0);
  assert.equal(G.snapPoint([arc(0, 0, 100, 10, 20), line(0, -120, 0, 120)], { x: 0, y: 99 }, 6), null);
});

test('the ruler reads millimetres and catches right angles', () => {
  const r = { x: 0, y: 0, angle: 0, len: 600 };
  assert.ok(G.nearRulerEdge(r, { x: 50, y: -10 }, 20));
  assert.ok(!G.nearRulerEdge(r, { x: 50, y: 40 }, 20));
  const p = G.rulerSnap(r, { x: 121.4, y: -4 }, G.primitives([]), 12);
  assert.equal(G.cmText(p.t), '3.0 cm');
  const tilted = G.primitives([line(0, 0, 100, 37)]);
  const base = G.screenAngle(0, 0, 100, 37);
  const sq = G.stickyAngle(base + 91, tilted, { x: 50, y: 18 }, 30);
  assert.equal(sq.why, 'right angle');
  assert.ok(Math.abs(sq.angle - base - 90) < 1e-9);
  assert.equal(G.stickyAngle(43.6, null, { x: 0, y: 0 }, 30).angle, 45);
  assert.equal(G.stickyAngle(52.4, null, { x: 0, y: 0 }, 30).angle, 52);
  assert.equal(G.readAngle(-30), 30);
});

test('the protractor reads anticlockwise from its base and the compass closes a circle', () => {
  const pr = { x: 0, y: 0, angle: 0, r: 200 };
  assert.equal(Math.round(G.protractorAngle(pr, { x: 100, y: -100 })), 45);
  assert.equal(Math.round(G.protractorAngle({ ...pr, angle: -30 }, { x: 0, y: -100 })), 60);
  let s = 0, last = 0;
  for (let a = 10; a <= 400; a += 10) { s = G.sweepStep(s, last, a % 360); last = a % 360; }
  assert.equal(s, 360);
  assert.equal(G.crossCircles({ x: 0, y: 0, r: 5 }, { x: 20, y: 0, r: 5 }).length, 0);
});
