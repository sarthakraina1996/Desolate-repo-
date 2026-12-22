import test from 'node:test';
import assert from 'node:assert/strict';
import { handReach, hasWritten, secondTouch, placeAt, restingTouch } from '../../shared/touch.js';

const hd = { width: 1920, height: 1080 };
const sized = (diagonal, more) => ({ diagonal: String(diagonal), confirmed: true, ...more });

test('a hand covers fewer pixels the bigger the panel is', () => {
  const r = [32, 55, 75, 98].map((d) => handReach(sized(d), hd).hand);
  for (let i = 1; i < r.length; i++) assert.ok(r[i] < r[i - 1]);
  assert.ok(Math.abs(handReach(sized(75), hd).hand - 293.7) < 1);
  assert.equal(handReach(sized('custom', { customInches: '75' }), hd).hand, handReach(sized(75), hd).hand);
  // Twice the pixels on the same panel is the same hand.
  assert.ok(Math.abs(handReach(sized(75), { width: 3840, height: 2160 }).hand / handReach(sized(75), hd).hand - 2) < 1e-9);
});

test('two people on a panel write; one hand pinches; on a tablet far fingers still pinch', () => {
  const panel = handReach(sized(75), hd), tablet = handReach(sized('tablet'), { width: 1280, height: 800 });
  const fresh = { written: false, writers: 1 };
  assert.equal(secondTouch({ ...fresh, distance: 900, reach: panel }), 'write');
  assert.equal(secondTouch({ ...fresh, distance: 150, reach: panel }), 'pinch');
  assert.equal(secondTouch({ ...fresh, distance: 600, reach: tablet }), 'pinch');
});

test('a stroke that has begun is never given up to a second touch', () => {
  const reach = handReach(sized(75), hd);
  assert.equal(secondTouch({ written: true, writers: 1, distance: 120, reach }), 'ignore');
  assert.equal(secondTouch({ written: true, writers: 1, distance: 900, reach }), 'write');
  assert.equal(secondTouch({ written: false, writers: 2, distance: 120, reach }), 'ignore');
  assert.equal(hasWritten(20, 200), false); assert.equal(hasWritten(400, 3), false); assert.equal(hasWritten(400, 40), true);
});

test('a size nobody confirmed, or one that makes no sense, still gives a usable reach', () => {
  for (const p of [null, {}, { diagonal: 'unknown' }, { diagonal: 'custom', customInches: 'abc', confirmed: true }, { diagonal: 'laptop' }]) {
    const r = handReach(p, hd);
    assert.ok(r.hand > 0 && Number.isFinite(r.hand) && r.palm > 0 && r.palm <= 1920 * 0.35, JSON.stringify([p, r]));
  }
  assert.ok(handReach(sized(24), null).hand > 0);
});

test('every point belongs to one place, the edges included', () => {
  assert.deepEqual([-5, 0, 499, 500, 999, 1000, 1200].map((x) => placeAt(x, 1000, 2)), [0, 0, 0, 1, 1, 1, 1]);
  assert.deepEqual([0, 260, 510, 760].map((x) => placeAt(x, 1000, 4)), [0, 1, 2, 3]);
  assert.equal(placeAt(10, 0, 3), 2);
});

test('in a shared place a palm is told from a hand that wants to write', () => {
  const reach = handReach(sized(75), hd);
  assert.equal(restingTouch({ reach }), false);
  assert.equal(restingTouch({ reach, taken: true }), true);
  assert.equal(restingTouch({ reach, penPlace: true }), true);
  assert.equal(restingTouch({ reach, pen: 150 }), true);
  assert.equal(restingTouch({ reach, pen: 500 }), false);
  assert.equal(restingTouch({ reach, finger: 60 }), true, 'a palm across the line');
  assert.equal(restingTouch({ reach, finger: 160 }), false, 'a neighbour close by still writes');
});
