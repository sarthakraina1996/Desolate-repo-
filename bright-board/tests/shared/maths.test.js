import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../shared/maths.js';

const calc = (s, o) => M.calculate(s, o).text;

test('calculator: exact fractions, decimals, degrees and radians', () => {
  assert.equal(calc('1/3 + 1/6'), '1/3 + 1/6 = 1/2 = 0.5');
  assert.equal(calc('0.1+0.2'), '0.1 + 0.2 = 0.3');
  assert.equal(calc('1/7'), '1/7 = 1/7 ≈ 0.1428571429');
  assert.equal(calc('sin 30', { angle: 'deg' }), 'sin(30) = 0.5');
  assert.equal(calc('sin(30°)', { angle: 'rad' }), 'sin(30°) = 0.5');
  assert.equal(M.calculate('sin(180)', { angle: 'deg' }).value, 0);
  assert.equal(M.calculate('sin(pi)').value, 0);
  assert.equal(calc('log(1000) + ln(e)'), 'log(1000) + ln(e) = 4');
  assert.equal(calc('√2 × 3'), 'sqrt(2) * 3 ≈ 4.242640687');
  assert.equal(M.calculate('5² − 3²').value, 16);
  assert.equal(M.calculate('nCr(5,2) + 4!').exact, '34');
  assert.equal(M.calculate('Ans + 1', { ans: 4 }).value, 5);
});

test('calculator: undefined, unreal and unknown values are refused with a reason', () => {
  assert.throws(() => M.calculate('1/0'), /Division by zero|undefined/);
  assert.throws(() => M.calculate('sqrt(-4)'), /not a real number/);
  assert.throws(() => M.calculate('tan(90)', { angle: 'deg' }), /tan of 90/);
  assert.throws(() => M.calculate('2x'), /x has no value/);
  assert.throws(() => M.calculate('9^64^3'), /too large/);
  assert.throws(() => M.calculate('sin'), /needs a value/);
});

test('only arithmetic can run: no code, assignment, objects or property access', () => {
  for (const bad of ['import("fs")', 'a = 2; a', 'x.constructor', '[1,2]', '"hi"', '{a:1}', 'f(x) = x', 'createUnit("z")', 'evaluate("1")', 'cos.constructor("return 1")()', '1:5', 'x ? 1 : 2'])
    assert.throws(() => M.calculate(bad), M.MathError, bad);
  const t = Date.now();
  assert.throws(() => M.expand('(a+b+c+d+f+g)^12'), /too many terms/);
  assert.throws(() => M.expand('(((x+1)^12)^12)^12'), /too high/);
  assert.ok(Date.now() - t < 2000);
});

test('solve: linear, quadratic, surds, repeated and missing roots', () => {
  const s = (t, o) => M.solve(t, o);
  assert.equal(s('2x+3=7').text, 'x = 2');
  const q = s('x^2 - 5x + 6 = 0');
  assert.equal(q.text, 'x = 2 or x = 3');
  assert.ok(q.verified && q.solutions.every((r) => r.check.method === 'exact'));
  assert.match(q.steps.map((x) => x.text).join('\n'), /D = b² - 4ac = 1/);
  const g = s('x^2 = x + 1');
  assert.equal(g.text, 'x = (1 - √5)/2 or x = (1 + √5)/2');
  assert.ok(g.solutions.every((r) => r.check.ok && r.check.method === 'exact'));
  assert.equal(s('x^2-4x+4=0').text, 'x = 2');
  assert.equal(s('x^2+1=0').status, 'no-real');
  assert.equal(s('2x+1=2x+3').status, 'none');
  assert.equal(s('2(x+1)=2x+2').status, 'all');
  assert.equal(s('x^3-6x^2+11x-6=0').text, 'x = 1 or x = 2 or x = 3');
  const c = s('x^3 = 2');
  assert.equal(c.method, 'numeric');
  assert.match(c.text, /≈ 1\.25992105/);
});

test('solve: fractions with letters underneath leave out impossible answers', () => {
  assert.equal(M.solve('1/x + 1/(x+1) = 3/2').text, 'x = -2/3 or x = 1');
  const r = M.solve('(x^2-1)/(x-1) = 2');
  assert.equal(r.solutions.length, 0);
  assert.match(r.notes.join(' '), /makes a denominator zero/);
});

test('solve: rearranging formulas, checked by putting values back', () => {
  assert.equal(M.solve('v = u + a t', { variable: 'a' }).text, 'a = (v - u)/t');
  const lens = M.solve('1/f = 1/v - 1/u', { variable: 'f' });
  assert.equal(lens.text, 'f = uv/(u - v)');
  assert.ok(lens.verified);
  assert.throws(() => M.solve('y = a x^2 + b x', { variable: 'x' }), /first power/);
});

test('solve: numerical search is labelled as one', () => {
  const r = M.solve('sin(x) = 0.5', { angle: 'deg' });
  assert.deepEqual(r.solutions.map((x) => Math.round(x.value)), [-330, -210, 30, 150]);
  assert.equal(r.method, 'numeric');
  assert.match(r.notes.join(' '), /there may be other solutions/);
  assert.equal(M.solve('2^x = 8').text, 'x = 3');
  assert.equal(M.solve('tan(x) = 1000000', { angle: 'rad' }).solutions.every((s) => s.check.ok), true);
});

test('solve: pairs of linear equations', () => {
  const r = M.solve('2x + y = 5, x - y = 1');
  assert.equal(r.text, 'x = 2, y = 1');
  assert.ok(r.verified);
  assert.equal(M.solve('x+y=2; x+y=3').status, 'none');
  assert.equal(M.solve('x+y=2; 2x+2y=4').status, 'many');
  assert.equal(M.solve('x+y+z=6; x-y=0; z=2').text, 'x = 2, y = 2, z = 2');
  assert.throws(() => M.solve('x y = 2; x = 1'), /linear/);
});

test('verify: proofs, tests and counterexamples are told apart', () => {
  const v = (t, o) => M.verify(t, o);
  assert.deepEqual([v('(a+b)^2 = a^2+2ab+b^2').verdict, v('(a+b)^2 = a^2+2ab+b^2').method], ['true', 'exact']);
  const f = v('(a+b)^2 = a^2+b^2');
  assert.equal(f.verdict, 'false');
  assert.match(f.checks[0].detail, /differ by 2ab.*at a = 1, b = 1/);
  assert.equal(v('2/3+1/6 = 5/6').method, 'exact');
  const t = v('sin(x)^2 + cos(x)^2 = 1');
  assert.deepEqual([t.verdict, t.method], ['true', 'numeric']);
  assert.match(t.checks[0].detail, /not a proof/);
  assert.equal(v('(a^2-b^2)/(a-b) = a+b').verdict, 'true');
  assert.equal(v('sqrt(x^2) = x').verdict, 'false');
  assert.equal(v('2x+3 = 7 when x = 2').verdict, 'true');
  assert.equal(v('3x = 1 when x = 1/3').method, 'exact');
  assert.equal(v('3 < 2').verdict, 'false');
});

test('verify: working is marked line by line', () => {
  assert.equal(M.verify('2x+3=7\n2x=4\nx=2').verdict, 'true');
  const r = M.verify('2x+3=7\n2x=10\nx=5');
  assert.deepEqual(r.checks.map((c) => c.verdict), ['true', 'false', 'false']);
  assert.deepEqual(r.checks.map((c) => !!c.carried), [false, false, true]);
  assert.equal(r.summary, 'Line 2 changes the answer.');
  // Dividing by x loses the solution x = 0.
  assert.equal(M.verify('x^2 = 3x\nx = 3').verdict, 'false');
});

test('expand, factorise and differentiate, each checked', () => {
  assert.equal(M.expand('(x+2)^3').result, 'x^3 + 6x^2 + 12x + 8');
  assert.equal(M.factorise('6x^2-5x+1').result, '(2x - 1)(3x - 1)');
  assert.equal(M.factorise('x^3-2x^2+x').result, 'x(x - 1)^2');
  assert.equal(M.factorise('x^3-1').result, '(x - 1)(x^2 + x + 1)');
  assert.throws(() => M.factorise('x^2+1'), /no rational factors/);
  assert.equal(M.differentiate('x^3+2x').result, '3x^2 + 2');
  assert.equal(M.differentiate('ln(x)').result, '1/x');
  assert.throws(() => M.differentiate('sin(x)', { angle: 'deg' }), /radians/);
});

test('graphs: letters, breaks and key points', () => {
  const view = { x0: -10, x1: 10, y0: -10, y1: 10 };
  const g = M.graphFunction('y = a x^2 + b', { params: { a: 2, b: -8 } });
  assert.deepEqual(g.letters, ['a', 'b']);
  assert.equal(g.f(3), 10);
  assert.deepEqual(M.graphFeatures(g.f, view), [{ kind: 'min', x: 0, y: -8 }, { kind: 'root', x: -2, y: 0 }, { kind: 'root', x: 2, y: 0 }]);
  assert.equal(M.sampleGraph(M.graphFunction('1/x').f, view).length, 2);
  assert.equal(M.graphFeatures(M.graphFunction('1/x').f, view).length, 0);
  assert.equal(M.graphFunction('x = 3').at, 3);
  assert.throws(() => M.graphFunction('x^2 + y^2 = 1'), /function of x/);
});

test('TeX for what people type', () => {
  assert.equal(M.toTex('x^2 - 5x + 6 = 0').replace(/\s+/g, ''), '{x}^{2}-5x+6=0');
  assert.equal(M.toTex('y = b^2 + m² + (a+b)/t').replace(/\s+/g, ''), 'y={b}^{2}+{m}^{2}+\\frac{a+b}{t}');
  assert.equal(M.calculate('|3 - 5| + 1').value, 3);
  assert.match(M.toTex('sqrt(b^2-4a c)/(2a)'), /\\frac\{\\sqrt/);
});
