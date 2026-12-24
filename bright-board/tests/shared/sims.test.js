import test from 'node:test';
import assert from 'node:assert/strict';
import { SIMS, simById, simParams, simText, thinImage, snell, throughPrism, indexOf, pendulumPeriod, pendulumAt, flight, waveAt, circuit, GRAVITY } from '../../shared/sims.js';
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
const R = Math.PI / 180;

test('lenses and mirrors: textbook cases with Cartesian signs', () => {
  const im = (kind, u, f, h = 5) => thinImage({ kind, u, f, h });
  let r = im('convex lens', 30, 10); near(r.v, 15); near(r.m, -0.5); assert.equal(r.real, true);
  r = im('convex lens', 20, 10); near(r.v, 20); near(r.m, -1);
  r = im('convex lens', 5, 10); near(r.v, -10); near(r.m, 2); assert.equal(r.real, false);
  assert.equal(im('convex lens', 10, 10).v, Infinity);
  r = im('concave lens', 30, 15); near(r.v, -10); near(r.m, 1 / 3); assert.equal(r.real, false);
  r = im('concave mirror', 25, 15, 4); near(r.v, -37.5); near(r.m, -1.5); near(r.height, -6); assert.equal(r.real, true); // NCERT Class 10, example 9.2
  r = im('convex mirror', 5, 1.5); near(r.v, 1.1538, 1e-3); near(r.m, 0.23, 1e-2); assert.equal(r.real, false); // NCERT Class 10, example 9.1
});

test('refraction: Snell, critical angle and reflected light', () => {
  near(snell({ from: 'air', to: 'glass', angle: 45 }).out, 27.73, 0.02);
  near(snell({ from: 'water', to: 'air', angle: 30 }).critical, 48.63, 0.05);
  assert.equal(snell({ from: 'glass', to: 'air', angle: 42 }).out, null);
  near(snell({ from: 'air', to: 'glass', angle: 0 }).reflect, 0.0426, 5e-4);
  assert.equal(snell({ from: 'glass', to: 'glass', angle: 60 }).out.toFixed(6), '60.000000');
});

test('prism: deviation is i + e − A, least at the symmetric angle, and violet bends most', () => {
  near(indexOf('crown', 0.5876), 1.5168, 1e-3); near(indexOf('flint', 0.5876), 1.72825, 1e-3); near(indexOf('flint', 0.4861) - indexOf('flint', 0.6563), 0.02563, 1e-4); // catalogue values for BK7 and SF10
  const p = { apex: 60, angle: 55, glass: 'crown' }, r = throughPrism(p, 0.5893), n = r.n;
  const r1 = Math.asin(Math.sin(55 * R) / n), e = Math.asin(n * Math.sin(60 * R - r1)) / R;
  near(r.deviation, 55 + e - 60, 1e-9);
  const least = 2 * Math.asin(n * 0.5) / R - 60; let best = Infinity;
  for (let i = 30; i < 85; i += 0.25) best = Math.min(best, throughPrism({ ...p, angle: i }, 0.5893).deviation ?? Infinity);
  near(best, least, 1e-3);
  assert.ok(throughPrism(p, 0.41).deviation > throughPrism(p, 0.656).deviation);
  assert.equal(throughPrism({ apex: 75, angle: 25, glass: 'flint' }, 0.5893).out, null);
});

test('pendulum: exact period, and energy is kept through the swing', () => {
  const p = { length: 1, start: 60, place: 'Earth' }, T = pendulumPeriod(p);
  near(T.small, 2.00607, 1e-4); near(T.exact / T.small, 1.07318, 1e-4);
  near(pendulumAt(p, T.exact / 4).angle, 0, 1e-4); near(pendulumAt(p, T.exact / 2).angle, -60 * R, 1e-4);
  const E = (s) => s.speed ** 2 / 2 + GRAVITY.Earth * (1 - Math.cos(s.angle));
  for (const t of [0.1, 0.4, 0.9, 1.7]) near(E(pendulumAt(p, t)), GRAVITY.Earth * 0.5, 1e-6);
});

test('projectile, waves and circuits', () => {
  const f = flight({ speed: 20, angle: 45, height: 0, place: 'Earth' }); near(f.range, 400 / 9.81, 1e-9); near(f.top, 200 / 19.62, 1e-9);
  near(flight({ speed: 20, angle: 30, height: 0, place: 'Earth' }).range, flight({ speed: 20, angle: 60, height: 0, place: 'Earth' }).range, 1e-9);
  near(flight({ speed: 5, angle: 0, height: 20, place: 'Earth' }).time, Math.sqrt(40 / 9.81), 1e-9);
  const w = { a1: 0.8, a2: 0.8, l1: 2, l2: 2, phase: 180, way: 'same' };
  for (const x of [0.1, 1.3, 4.4]) { const v = waveAt(w, x, 0.37); near(v[0] + v[1], 0, 1e-9); }
  for (const t of [0, 0.3, 0.9]) { const v = waveAt({ ...w, phase: 0, way: 'opposite' }, 1, t); near(v[0] + v[1], 0, 1e-9); } // a node of the standing wave
  assert.deepEqual(Object.values(circuit({ volts: 12, r1: 10, r2: 20, way: 'series' })).map((x) => +x.toFixed(4)), [30, 0.4, 0.4, 0.4, 4, 8, 4.8]);
  const c = circuit({ volts: 12, r1: 10, r2: 20, way: 'parallel' }); near(c.total, 20 / 3); near(c.I, c.i1 + c.i2);
});

test('every simulation draws clean SVG at the ends of every control, and refuses bad settings', () => {
  for (const s of SIMS) { // sodium nitrate is written NaNO₃
    assert.equal(simById(s.id), s);
    const base = simParams(s);
    const sets = [base, ...s.asks.map((a) => ({ ...base, ...a[2] })), ...s.params.flatMap((c) => (c.options || [c.min, c.max]).map((v) => ({ ...base, [c.key]: v })))];
    for (const p of sets) for (const t of [0, 1.234]) {
      const svg = s.draw(p, t);
      assert.ok(!/NaN(?!O)|Infinity|undefined/.test(svg), `${s.id} ${JSON.stringify(p)}`);
      assert.ok(s.read(p, t).every(([a, b]) => a && b && !/NaN(?!O)|undefined/.test(b)));
    }
    for (const a of s.asks) assert.deepEqual(simParams(s, a[2]), { ...base, ...a[2] }, `${s.id} question values fit the controls`);
    assert.deepEqual(simParams(s, Object.fromEntries(s.params.map((c) => [c.key, '<script>']))), base);
    assert.match(simText(s, base), /^Simulation: /);
  }
  assert.equal(simParams(simById('optics'), { u: 1e9 }).u, 60);
});
