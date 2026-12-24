// The shapes that can be chosen, how they are drawn, and the ones a drawing is corrected to.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMS, FORM_LIST, GROUPS, formIn, formFrom, formAt, dashes } from '../../shared/forms.js';
import { detectNamed, detectShape, shapeLines, shapePath, shapeOutline } from '../../shared/shapes.js';
import { cleanObject, objectBounds, transformObject } from '../../shared/board-model.js';
import { cleanObject as cleanLive } from '../../client/src/live/scene.js';
import { describeObject, searchWords } from '../../shared/describe.js';

const obj = (shape) => ({ id: 's1', type: 'shape', shape, color: '#223F86', width: 4 });
const span = (lines) => { const p = lines.flat(), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const near = (a, b, tol, what) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= tol, `${what}: ${a.map((x) => x.toFixed(1))} against ${b}`));

test('every shape has a name of its own and a group, and fills the box it is drawn in', () => {
  assert.equal(new Set(FORM_LIST.map((f) => f.name)).size, FORM_LIST.length);
  for (const f of FORM_LIST) {
    assert.ok(GROUPS.some(([g]) => g === f.group), f.id);
    const s = formFrom(f.id, { x: 100, y: 50 }, { x: 340, y: 200 }), b = objectBounds(obj(s));
    if (!f.line) near(span(shapeLines(s, 4)), [b.x, b.y, b.x + b.w, b.y + b.h], 1.5, f.id);
    if (!f.line && !f.ratio) near([b.x, b.y, b.x + b.w, b.y + b.h], [100, 50, 340, 200], 0.01, f.id);
    if (f.ratio) assert.ok(Math.abs(b.w / b.h - f.ratio) < 0.01 && b.w >= 239 && b.h >= 149, `${f.id} keeps its proportions and reaches the pen`);
    assert.doesNotMatch(JSON.stringify(shapePath(s, 4)), /NaN|null|Infinity/, f.id);
  }
});

test('a shape survives saving, a live class, moving and resizing', () => {
  for (const f of FORM_LIST) {
    const o = obj(formAt(f.id, { x: 200, y: 200 }, 160)), kept = JSON.parse(JSON.stringify(cleanObject(o)));
    assert.deepEqual(kept.shape, JSON.parse(JSON.stringify(o.shape)), f.id);
    assert.equal(shapePath(cleanLive(o).shape).d?.length > 5 || !!shapePath(cleanLive(o).shape).ellipse, true, `${f.id} is seen by the class`);
    const was = objectBounds(o), now = objectBounds(transformObject(o, { sx: 2, sy: 2, ox: was.x, oy: was.y, dx: 10, dy: 5 }));
    near([now.x, now.y, now.w, now.h], [was.x + 10, was.y + 5, was.w * 2, was.h * 2], 0.01, f.id);
    if (!f.oval && !f.rect) assert.equal(describeObject(o), f.name);
  }
  for (const bad of [{ kind: 'form', form: 'constructor', x: 0, y: 0, w: 9, h: 9 }, { kind: 'form', form: 'heart', x: 0, y: 0, w: 'a', h: 9 }, { kind: 'form', form: 'square', x: 0, y: 0, w: 9, h: 9 }]) {
    assert.equal(cleanObject(obj(bad)), null); assert.equal(cleanLive(obj(bad)), null);
  }
});

test('drawn to the left it faces left; Shift lets go of the proportions; a nearly level line is level', () => {
  const p = formFrom('rightangled', { x: 100, y: 0 }, { x: 0, y: 80 });
  assert.deepEqual(p.points, [[100, 0], [0, 80], [100, 80]]);
  assert.equal(formFrom('circle', { x: 0, y: 0 }, { x: 90, y: 40 }).ry, 45);
  assert.equal(formFrom('circle', { x: 0, y: 0 }, { x: 90, y: 40 }, true).ry, 20);
  assert.equal(formFrom('rectangle', { x: 0, y: 0 }, { x: 90, y: 40 }, true).h, 90);
  assert.ok(Math.abs(formFrom('line', { x: 0, y: 0 }, { x: 200, y: 7 }).y2) < 1e-9);
  assert.equal(formFrom('line', { x: 0, y: 0 }, { x: 200, y: 40 }).y2, 40);
  const cut = dashes([[0, 0], [100, 0]], 10, 5);
  assert.equal(cut.length, 7); assert.deepEqual(cut[1], [[15, 0], [25, 0]]);
});

// Hand-drawn: a wobble, uneven speed, and an end that does not meet its start.
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
function byHand(pts, seed, wobble = 0.012) {
  const r = rng(seed), out = [], xs = pts.map((p) => p.x), size = Math.max(...xs) - Math.min(...xs), a = r() * 6, b = r() * 6;
  for (let i = 1; i < pts.length; i++) { const n = Math.max(1, Math.round(Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) / 5)); for (let k = 0; k < n; k++) out.push({ x: pts[i - 1].x + ((pts[i].x - pts[i - 1].x) * k) / n, y: pts[i - 1].y + ((pts[i].y - pts[i - 1].y) * k) / n }); }
  return out.slice(0, Math.round(out.length * 0.98)).map((p, i) => ({ x: p.x + size * wobble * Math.sin(a + i / 9) + r(), y: p.y + size * wobble * Math.cos(b + i / 7) + r() }));
}
test('with Shapes in the hand, a drawn star, heart, cross, moon and arrow are corrected too', () => {
  const missed = [], names = ['star', 'star6', 'heart', 'cross', 'moon', 'drop', 'semicircle', 'lightning', 'right', 'left', 'up', 'down', 'pentagon', 'hexagon'];
  for (const id of names) for (let s = 1; s <= 10; s++) {
    const got = detectNamed(byHand(shapeOutline(formAt(id, { x: 300, y: 300 }, 180)), s * 97))?.kind;
    if (got !== id) missed.push(`${id}: ${got}`);
  }
  assert.ok(missed.length <= names.length * 10 * 0.05, `${missed.length} missed: ${missed.join(', ')}`);
  const one = [0, 4, 8, 2, 6, 0].map((i) => ({ x: FORMS.star.poly[i][0] * 200, y: FORMS.star.poly[i][1] * 200 }));
  assert.equal(detectNamed(byHand(one, 5)).kind, 'star', 'a star drawn in one go through the middle');
});
test('the plain shapes stay what they were, and a scribble stays a scribble', () => {
  for (const id of ['circle', 'oval', 'square', 'rectangle', 'triangle', 'diamond', 'parallelogram', 'trapezium']) for (let s = 1; s <= 10; s++) {
    const pts = byHand(shapeOutline(formAt(id, { x: 300, y: 300 }, 180)), s * 31, 0.008);
    assert.equal(detectNamed(pts)?.kind, detectShape(pts)?.kind, id);
  }
  const scribble = Array.from({ length: 300 }, (_, i) => ({ x: 100 + 80 * Math.cos(i / 4) + i / 3, y: 100 + 60 * Math.sin(i / 3.1) }));
  assert.equal(detectNamed(scribble), null);
  assert.equal(detectNamed(byHand(shapeOutline(formIn('heart', { x: 0, y: 0, w: 14, h: 12 })), 3)), null, 'small writing is left alone');
});

test('what is selected becomes words to search for: writing first, or else the names of the shapes', () => {
  const shape = (shape) => ({ type: 'shape', shape });
  assert.equal(searchWords([shape({ kind: 'polygon', form: 'hexagon', points: [] })]), 'Hexagon');
  assert.equal(searchWords([shape({ kind: 'polygon', points: [1, 2, 3] }), shape({ kind: 'polygon', points: [1, 2, 3] })]), 'Triangle');
  assert.equal(searchWords([shape({ kind: 'form', form: 'cylinder' })]), 'Cylinder');
  assert.equal(searchWords([shape({ kind: 'ellipse', rx: 50, ry: 50.4 })]), 'Circle');
  assert.equal(searchWords([shape({ kind: 'rect', w: 80, h: 80 }), shape({ kind: 'rect', w: 80, h: 40 })]), 'Square Rectangle');
  assert.equal(searchWords([shape({ kind: 'form', form: 'right' })]), 'Block arrow');
  assert.equal(searchWords([shape({ kind: 'rect', w: 9, h: 4 }), { type: 'text', text: 'Water\n cycle' }, { type: 'card', text: 'rain' }]), 'Water cycle rain');
  assert.equal(searchWords([{ type: 'graph', fns: [{ src: 'x^2' }, { src: 'y = 2x' }] }]), 'graph of y = x^2 and y = 2x');
  assert.equal(searchWords([{ type: 'math', src: '(a+b)^2' }]), '(a+b)^2');
  assert.equal(searchWords([{ type: 'stroke' }, { type: 'image' }, { type: 'link' }]), '');
});
