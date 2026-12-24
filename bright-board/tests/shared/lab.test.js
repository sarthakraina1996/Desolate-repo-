import test from 'node:test';
import assert from 'node:assert/strict';
import { ELEMENTS, KINDS } from '../../shared/elements.js';
import { AREAS, SIMS } from '../../shared/sims.js';
import { titrate, indicatorColour, INDICATORS, MIXES, displace, CELLS, made, EQUATIONS, atomsIn, gasAt, heated, pressure, charge } from '../../shared/lab-chemistry.js';
import { floats, pulled, lever, springAt, coilField } from '../../shared/lab-physics.js';
import { photo, cell, cross, enzyme } from '../../shared/lab-biology.js';
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);

test('the periodic table: 118 places, no two the same, and well-known facts', () => {
  assert.equal(ELEMENTS.length, 118); assert.equal(new Set(ELEMENTS.map((e) => e.symbol)).size, 118); assert.equal(new Set(ELEMENTS.map((e) => `${e.row},${e.column}`)).size, 118);
  const of = (s) => ELEMENTS.find((e) => e.symbol === s);
  for (const [s, z, group, period] of [['H', 1, 1, 1], ['He', 2, 18, 1], ['C', 6, 14, 2], ['Cl', 17, 17, 3], ['Fe', 26, 8, 4], ['Ag', 47, 11, 5], ['Ba', 56, 2, 6], ['Hf', 72, 4, 6], ['Au', 79, 11, 6], ['Pb', 82, 14, 6], ['Rn', 86, 18, 6], ['Rf', 104, 4, 7], ['Og', 118, 18, 7]]) assert.deepEqual([of(s).z, of(s).group, of(s).period], [z, group, period], s);
  for (const [s, e] of [['Na', [2, 8, 1]], ['Ca', [2, 8, 8, 2]], ['Cr', [2, 8, 13, 1]], ['Fe', [2, 8, 14, 2]], ['Cu', [2, 8, 18, 1]], ['Pd', [2, 8, 18, 18]], ['Ag', [2, 8, 18, 18, 1]], ['I', [2, 8, 18, 18, 7]], ['Ce', [2, 8, 18, 19, 9, 2]], ['Gd', [2, 8, 18, 25, 9, 2]], ['Au', [2, 8, 18, 32, 18, 1]], ['U', [2, 8, 18, 32, 21, 9, 2]], ['Og', [2, 8, 18, 32, 32, 18, 8]]]) assert.deepEqual(of(s).shells, e, s);
  for (const e of ELEMENTS) { assert.equal(e.shells.reduce((a, b) => a + b), e.z, e.name); assert.ok(KINDS[e.kind], e.kind); assert.match(e.mass, /^\(?\d+(\.\d+)?\)?$/); }
  assert.deepEqual([of('Hg').kind, of('Si').kind, of('Br').kind, of('La').kind, of('U').kind], ['Transition metal', 'Metalloid', 'Halogen', 'Lanthanide', 'Actinide']);
});

// Atoms, and charge where there are ions, are the same on both sides.
const side = (text) => { const n = { charge: 0 }; for (const term of text.split(' + ')) { if (/^\d*e⁻$/.test(term)) { n.charge -= Number(term.match(/^\d+/)?.[0] || 1); continue; } const k = Number(term.match(/^\d+/)?.[0] || 1), f = term.replace(/^\d+/, ''), c = f.match(/([²³]?)([⁺⁻])/); if (c) n.charge += k * ({ '²': 2, '³': 3 }[c[1]] || 1) * (c[2] === '⁺' ? 1 : -1); for (const [e, m] of Object.entries(atomsIn(f))) n[e] = (n[e] || 0) + k * m; } return Object.fromEntries(Object.entries(n).sort()); };
const balanced = (eq) => { const [l, r] = eq.split(' → '); assert.deepEqual(side(l), side(r), eq); };
test('every equation that is shown is balanced', () => {
  assert.deepEqual(atomsIn('Cu₂(OH)₂CO₃'), { Cu: 2, O: 5, H: 2, C: 1 }); assert.deepEqual(atomsIn('Pb(NO₃)₂'), { Pb: 1, N: 2, O: 6 });
  const all = [];
  for (const row of Object.values(MIXES)) { assert.equal(row.length, 6); for (const r of row) { if (r.eq) balanced(r.eq); else assert.ok(r.why); assert.ok(r.see); } }
  for (const c of Object.values(CELLS)) { balanced(c.minus[3]); balanced(c.plus[3]); }
  for (const m of ['magnesium', 'zinc', 'iron', 'copper', 'silver']) for (const b of ['hydrochloric acid', 'magnesium sulfate', 'zinc sulfate', 'iron(II) sulfate', 'copper(II) sulfate', 'silver nitrate']) { const r = displace(m, b); if (r.goes) { assert.ok(r.eq, `${m} ${b}`); balanced(r.eq); all.push(`${m}>${b}`); } }
  assert.ok(!all.includes('copper>hydrochloric acid') && all.includes('copper>silver nitrate') && all.includes('iron>copper(II) sulfate') && !all.includes('silver>silver nitrate'));
  for (const [name, [l, r, k]] of Object.entries(EQUATIONS)) balanced(`${l.map((f, i) => `${k[i]}${f}`).join(' + ')} → ${r.map((f, i) => `${k[l.length + i]}${f}`).join(' + ')}`, name);
});

test('titration follows the charge balance', () => {
  const HCl = 'hydrochloric acid', HAc = 'ethanoic acid';
  near(titrate({ acid: HCl, ca: 0.1, v: 0 }).pH, 1, 1e-3); near(titrate({ acid: HCl, ca: 0.1, v: 25 }).pH, 7, 1e-3);
  near(titrate({ acid: HCl, ca: 0.1, v: 50 }).pH, 14 + Math.log10(2.5 / 75), 1e-3); near(titrate({ acid: HCl, ca: 0.1, v: 24.95 }).pH, 4, 0.01);
  near(titrate({ acid: HAc, ca: 0.1, v: 0 }).pH, 2.88, 0.01); near(titrate({ acid: HAc, ca: 0.1, v: 12.5 }).pH, 4.757, 0.01); near(titrate({ acid: HAc, ca: 0.1, v: 25 }).pH, 8.73, 0.01);
  assert.equal(titrate({ acid: HCl, ca: 0.2, v: 0 }).end, 50);
  assert.equal(indicatorColour('phenolphthalein', 7), INDICATORS.phenolphthalein.low); assert.equal(indicatorColour('phenolphthalein', 11), INDICATORS.phenolphthalein.high); assert.equal(indicatorColour('methyl orange', 2), INDICATORS['methyl orange'].low);
});

test('electrolysis, reaction speed, heating and gases', () => {
  const w = CELLS['water with a little acid']; near(made(w.minus, 1, 60).mL, (3600 / 96485 / 2) * 24470, 1e-6); near(made(w.minus, 1, 60).mL / made(w.plus, 1, 60).mL, 2);
  near(made(CELLS['copper sulfate, copper rods'].minus, 1, 60).g, 1.1855, 1e-3); near(made(CELLS['copper sulfate, copper rods'].plus, 1, 60).g, -1.1855, 1e-3);
  const g = { conc: 1, temp: 25, size: 'chips' }; near(gasAt(g, 1e6).mL, 49); near(gasAt({ ...g, conc: 2 }, 1).k / gasAt(g, 1).k, 2); near(gasAt({ ...g, temp: 35 }, 1).k / gasAt(g, 1).k, 1.925, 0.01); near((0.2 / 100.09) * 24470, 49, 0.2);
  assert.deepEqual(heated(4200, 100), { state: 'Ice, warming', temp: 0, part: 1 }); assert.equal(heated(4200 + 16700, 100).state, 'Melting'); near(heated(4200 + 33400 + 20900, 100).temp, 50, 1e-9); assert.equal(heated(4200 + 33400 + 41800 + 100, 100).state, 'Boiling');
  near(pressure({ n: 1, temp: 273.15, vol: 22.414 }), 101.32, 0.02); near(pressure({ n: 0.2, temp: 300, vol: 2.5 }), 2 * pressure({ n: 0.2, temp: 300, vol: 5 }));
  assert.deepEqual([charge(0), charge(1), charge(-2), charge(12)], ['', '⁺', '²⁻', '¹²⁺']);
});

test('floating, force, levers, springs and coils', () => {
  near(floats({ solid: 'ice', liquid: 'sea water', size: 5 }).under, 0.8946, 1e-3); assert.equal(floats({ solid: 'iron', liquid: 'mercury', size: 5 }).sinks, false); assert.equal(floats({ solid: 'gold', liquid: 'mercury', size: 5 }).sinks, true);
  const f = floats({ solid: 'pine', liquid: 'water', size: 10 }); near(f.weight, 4.905, 1e-9); near(f.up, f.weight);
  const s = pulled({ pull: 10, mass: 5, mu: 0.4 }); assert.equal(s.still, true); assert.equal(s.net, 0); near(pulled({ pull: 30, mass: 4, mu: 0 }).a, 7.5); near(pulled({ pull: 30, mass: 4, mu: 0.2 }).a, (30 - 0.2 * 4 * 9.81) / 4);
  assert.equal(lever({ m1: 4, d1: 1, m2: 2, d2: 2 }).turns, 'level'); assert.equal(lever({ m1: 4, d1: 1, m2: 2, d2: 1.9 }).turns, 'left'); near(lever({ m1: 4, d1: 1, m2: 2, d2: 1 }).need, 2);
  const p = { mass: 0.5, k: 40, pull: 0.05 }, r = springAt(p, 0); near(r.rest, 0.122625, 1e-9); near(r.period, 0.70248, 1e-4); near(springAt(p, r.period).x, r.x, 1e-9);
  const E = (t) => { const q = springAt(p, t); return 0.5 * 0.5 * q.v ** 2 + 0.5 * 40 * (q.x - r.rest) ** 2; }; near(E(0.1), E(0.33), 1e-12);
  near(coilField({ amps: 2, turns: 200, core: 'air' }), 2.5133e-3, 1e-6);
});

test('biology: limits, water, genes and enzymes', () => {
  assert.equal(photo({ light: 10, co2: 0.2, temp: 30 }).limit, 'light'); assert.equal(photo({ light: 100, co2: 0.02, temp: 30 }).limit, 'carbon dioxide'); assert.equal(photo({ light: 100, co2: 0.2, temp: 10 }).limit, 'temperature'); assert.equal(photo({ light: 0, co2: 0.2, temp: 30 }).rate, 0); assert.equal(photo({ light: 100, co2: 0.2, temp: 45 }).rate, 0);
  assert.equal(cell({ kind: 'plant', out: 0 }).way, 'in'); assert.equal(cell({ kind: 'plant', out: 0.3 }).way, 'none'); assert.match(cell({ kind: 'plant', out: 0.9 }).state, /plasmolysed/); assert.match(cell({ kind: 'red blood', out: 0 }).state, /burst/);
  assert.deepEqual(cross('Tt', 'Tt'), { boxes: ['TT', 'Tt', 'Tt', 'tt'], n: { TT: 1, Tt: 2, tt: 1 }, shows: 3 }); assert.equal(cross('TT', 'tt').shows, 4); assert.equal(cross('Tt', 'tt').shows, 2); assert.equal(cross('tt', 'Tt').boxes[0], 'Tt');
  near(enzyme({ temp: 37, ph: 6.8 }), 1, 1e-9); assert.ok(enzyme({ temp: 65, ph: 6.8 }) < 0.01 && enzyme({ temp: 27, ph: 6.8 }) < 0.55 && enzyme({ temp: 37, ph: 3 }) < 0.01);
});

test('the shelf: every experiment once, each with a question whose settings are real', () => {
  assert.deepEqual(Object.keys(AREAS), ['Chemistry', 'Physics', 'Biology', 'Maths']); assert.equal(new Set(SIMS.map((s) => s.id)).size, SIMS.length); assert.equal(SIMS.length, 44);
  for (const s of SIMS) {
    assert.ok(s.asks.length >= 2 && s.note && s.subject, s.id);
    for (const [, , set] of s.asks) for (const [k, v] of Object.entries(set)) { const c = s.params.find((x) => x.key === k); assert.ok(c, `${s.id}.${k}`); if (c.options) assert.ok(c.options.includes(v), `${s.id}.${k} ${v}`); else assert.ok(v >= c.min && v <= c.max, `${s.id}.${k} ${v}`); }
  }
});
