import test from 'node:test';
import assert from 'node:assert/strict';
import { MATHS, timeWords, numberWords, fractions, triangle, roots, throwAll, THINGS } from '../../shared/lab-maths.js';
import { simParams, simById } from '../../shared/sims.js';

test('time and numbers in words', () => {
  assert.deepEqual([timeWords(3, 0), timeWords(3, 15), timeWords(12, 30), timeWords(11, 45), timeWords(12, 50), timeWords(1, 1), timeWords(4, 25)], ['Three o’clock', 'Quarter past three', 'Half past twelve', 'Quarter to twelve', '10 minutes to one', '1 minute past one', '25 minutes past four']);
  assert.deepEqual([0, 7, 13, 20, 42, 100, 105, 999, 1000, 1001, 4320, 9999].map(numberWords), ['Zero', 'Seven', 'Thirteen', 'Twenty', 'Forty-two', 'One hundred', 'One hundred and five', 'Nine hundred and ninety-nine', 'One thousand', 'One thousand and one', 'Four thousand three hundred and twenty', 'Nine thousand nine hundred and ninety-nine']);
});
test('fractions, triangles and roots', () => {
  assert.equal(fractions({ a: 1, b: 2, c: 2, d: 4 }).sign, '='); assert.equal(fractions({ a: 1, b: 3, c: 1, d: 4 }).sign, '>');
  const f = fractions({ a: 2, b: 3, c: 3, d: 5 }); assert.equal(f.l, 15); assert.equal(f.sign, '>'); assert.deepEqual(fractions({ a: 4, b: 8, c: 0, d: 5 }).first, [1, 2]);
  for (let x = 60; x <= 940; x += 40) for (let y = 60; y <= 430; y += 37) { const t = triangle({ x, y }); assert.equal(t.A + t.B + t.C, 180); assert.ok(t.A > 0 && t.B > 0 && t.C > 0); }
  assert.equal(triangle({ x: 150, y: 300 }).A, 90); { const t = triangle({ x: 500, y: 330 }); assert.equal(t.A, t.B); }
  assert.deepEqual(roots({ a: 1, b: -2, c: -3 }), [-1, 3]); assert.deepEqual(roots({ a: 1, b: -4, c: 4 }), [2]); assert.deepEqual(roots({ a: 1, b: 2, c: 5 }), []); assert.deepEqual(roots({ a: 0, b: 2, c: -4 }), [2]); assert.deepEqual(roots({ a: -1, b: 2, c: 3 }), [-1, 3]);
});
test('throws are fair, and the same try gives the same throws', () => {
  for (const what of Object.keys(THINGS)) {
    const t = THINGS[what], all = t.odds.reduce((a, b) => a + b), sum = t.faces.map(() => 0);
    for (let go = 1; go <= 100; go++) throwAll({ what, n: 2000, go }).out.forEach((v, i) => { sum[i] += v; });
    assert.equal(sum.reduce((a, b) => a + b), 200000);
    const chi = sum.reduce((s, v, i) => { const e = (200000 * t.odds[i]) / all; return s + (v - e) ** 2 / e; }, 0);
    assert.ok(chi < 35, `${what} ${chi}`);
  }
  assert.deepEqual(throwAll({ what: 'one die', n: 50, go: 4 }), throwAll({ what: 'one die', n: 50, go: 4 }));
  assert.notDeepEqual(throwAll({ what: 'one die', n: 50, go: 4 }).out, throwAll({ what: 'one die', n: 50, go: 5 }).out);
});
test('answers that the activities give', () => {
  const read = (id, p) => Object.fromEntries(simById(id).read(simParams(simById(id), p), 0));
  assert.equal(read('clock', { hour: 12, minute: 5, half: 'morning' })['24-hour clock'], '00:05'); assert.equal(read('clock', { hour: 3, minute: 15, half: 'afternoon and evening' })['24-hour clock'], '15:15');
  assert.equal(read('place', { n: 4070 })['Taken apart'], '4000 + 70'); assert.equal(read('jumps', { from: 5, step: -8, many: 1 })['Ends at'], '−3');
  assert.equal(read('array', { r: 6, c: 8, cut: 5 }).Split, '6 × 5 + 6 × 3 = 30 + 18'); assert.equal(read('area', { w: 12, h: 2 }).Perimeter, '28 cm');
  assert.equal(read('pythagoras', { a: 3, b: 4 })['Longest side c'], '5 cm'); assert.equal(read('unit-circle', { deg: 90 }).tan, 'No value'); assert.equal(read('unit-circle', { deg: 30 }).sin, '0.5');
  assert.equal(read('parabola', { a: 1, b: -4, c: 4 }).Roots, '2 (equal)'); assert.equal(read('scales', { x: 3, a: 2, b: 4 }).Equation, '2x + 4 = 10');
  const c = simById('clock'); assert.deepEqual(c.drag({ hour: 3, minute: 55 }, 330, 100), { minute: 0, hour: 4 }); assert.deepEqual(c.drag({ hour: 1, minute: 0 }, 230, 127), { minute: 55, hour: 12 });
  const k = simById('circle-angle'), p = simParams(k, {}); for (const at of [10, 50, 90]) { const h = p.arc / 2, d = ((-180 + h + (360 - p.arc) * (at / 100)) * Math.PI) / 180; assert.ok(Math.abs(k.drag(p, 400 + 235 * Math.sin(d), 290 - 235 * Math.cos(d)).at - at) < 1e-6); }
});
test('every action and question lands on settings the controls allow', () => {
  for (const s of MATHS) {
    const p = simParams(s); for (const [, f] of s.acts || []) simParams(s, { ...p, ...f(p) });
    for (const [, , set] of s.asks) for (const [k, v] of Object.entries(set)) assert.equal(simParams(s, { ...p, ...set })[k], v, `${s.id} ${k}`);
  }
});
