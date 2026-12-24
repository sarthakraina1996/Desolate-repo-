// Word-style text: what may be stored, how it is edited, and where every line breaks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanRich, fromPlain, plain, restyle, reparagraph, without, insertAt, styleAt, styleAll, wordAround, numbers, layOut, richSvg, richBounds, parasOf, FONTS, MAX_TEXT } from '../../shared/rich.js';
import { cleanObject, objectBounds } from '../../shared/board-model.js';
import { cleanObject as cleanSeen } from '../../client/src/live/scene.js';
import { writePackage, readPackage } from '../../shared/package.js';
import { newBoard } from '../../shared/board-model.js';

// Every letter half as wide as it is tall, bold a little wider.
const measure = (t, x) => ({ w: t.length * (x.b ? 0.55 : 0.5), a: 0.9, d: 0.3 });
const rich = (paras, w) => ({ ...(w ? { w } : {}), paras, lay: layOut(paras, measure, w) });
const linesOf = (lay) => { const by = new Map(); for (const q of lay.p) by.set(q.y, (by.get(q.y) || '') + q.t); return [...by.values()]; };

test('a style goes on exactly the letters chosen, and neighbours of one style join', () => {
  const p = restyle(fromPlain('light and shadow'), 0, 5, { b: 1, c: '#C92026' });
  assert.deepEqual(p[0].r, [{ t: 'light', b: 1, c: '#C92026' }, { t: ' and shadow' }]);
  assert.deepEqual(restyle(p, 0, 16, { b: null, c: null })[0].r, [{ t: 'light and shadow' }]);
  const at = styleAt(p, 0, 16);
  assert.equal(at.b, undefined, 'mixed'); assert.equal(styleAt(p, 1, 4).b, 1); assert.equal(at.i, null);
  assert.equal(plain(p), 'light and shadow');
});
test('across paragraphs: styling, taking out, putting in', () => {
  const p = fromPlain('one\ntwo\nthree');
  assert.deepEqual(restyle(p, 1, 9, { i: 1 }).map((x) => x.r.map((r) => [r.t, r.i || 0])), [[['o', 0], ['ne', 1]], [['two', 1]], [['t', 1], ['hree', 0]]]);
  assert.equal(plain(without(p, 2, 9)), 'onhree');
  assert.equal(plain(without(p, 0, 13)), '');
  assert.equal(plain(insertAt(p, 5, 'X\nY')), 'one\ntX\nYwo\nthree');
  assert.deepEqual(wordAround(p, 6), [4, 7]); assert.equal(wordAround(p, 3), null);
});
test('lists are numbered per level and begin again after a break', () => {
  const l = (l, d) => ({ l, ...(d ? { d } : {}), r: [{ t: 'x' }] });
  assert.deepEqual(numbers([l('n'), l('n', 1), l('n', 1), l('n'), { r: [] }, l('n')]), ['1.', 'a.', 'b.', '2.', null, '1.']);
  const p = reparagraph(fromPlain('a\nb'), 0, 3, { l: 'b', a: 'c', s: 1.5 });
  assert.deepEqual(p.map(({ r, ...x }) => x), [{ l: 'b', a: 'c', s: 1.5 }, { l: 'b', a: 'c', s: 1.5 }]);
  assert.deepEqual(reparagraph(p, 0, 3, { l: null, a: 'l', s: 1.3 }).map(({ r, ...x }) => x), [{}, {}]);
});
test('lines break at the width, on words, and a word longer than a line is cut', () => {
  assert.deepEqual(linesOf(layOut(fromPlain('the sun gives light to plants'), measure, 7)).map((t) => t.trim()), ['the sun gives', 'light to', 'plants']);
  const long = linesOf(layOut(fromPlain('photosynthesis'), measure, 3));
  assert.equal(long.join(''), 'photosynthesis'); assert.ok(long.every((t) => t.length <= 6));
  assert.deepEqual(linesOf(layOut(fromPlain('a much longer line\nshort'), measure)), ['a much longer line', 'short'], 'without a width only Enter breaks a line');
});
test('alignment: centre, right and both edges', () => {
  const at = (a) => layOut(reparagraph(fromPlain('ab cd ef gh'), 0, 11, { a }), measure, 4).p;
  assert.equal(at('l')[0].x, 0); assert.equal(at('c')[0].x, 0); // 'ab cd ef' fills the width
  assert.equal(at('c').at(-1).x, 1.5); assert.equal(at('r').at(-1).x, 3);
  const j = layOut(reparagraph(fromPlain('ab cd efghij'), 0, 12, { a: 'j' }), measure, 4).p;
  assert.equal(j[1].x + j[1].w, 4, 'the last word of a full line ends at the edge');
});
test('what is chosen for all the words becomes the object’s own', () => {
  const o = { x: 0, y: 100, size: 40, color: '#182742', font: 'sans' }, p = restyle(fromPlain('all of it'), 0, 3, { c: '#C92026', k: 2 });
  const r = styleAll(o, p, 10, { c: '#11786F', size: 80 });
  assert.deepEqual(r.base, { color: '#11786F', size: 80, y: 140 }); assert.equal(r.w, 5, 'as wide on the board as before');
  assert.deepEqual(r.paras[0].r, [{ t: 'all of it' }]);
});
test('only known styles are kept, and only plain values', () => {
  const evil = { paras: [{ a: 'x', l: 'z', s: 'NaN', r: [{ t: 'hi<script>\u0000', b: 'yes', c: 'url(#x)', h: '#ffee00', f: 'constructor', k: 1e9, onload: 1 }] }], lay: { w: 1, h: 1, p: [{ t: '<img>', x: 0, y: 1, w: 1, c: '"onload="', f: 'arial', z: 1 }, { t: 'no', x: null, y: 1, w: 1 }] }, extra: 1 };
  const c = cleanRich(evil);
  assert.deepEqual(c, { paras: [{ r: [{ t: 'hi<script>', b: 1, h: '#FFEE00', k: 20 }] }], lay: { w: 1, h: 1, p: [{ t: '<img>', x: 0, y: 1, w: 1, f: 'arial' }] } });
  assert.deepEqual(cleanRich(c), c, 'cleaning again changes nothing');
  assert.match(richSvg({ x: 0, y: 0, size: 10, color: '#182742', font: 'sans', rich: c }), /&lt;img&gt;/);
  for (const bad of [null, {}, { paras: [] }, { paras: 'x', lay: {} }, { paras: [], lay: { p: [] } }]) assert.equal(cleanRich(bad), null);
  assert.equal(plain(cleanRich({ paras: [{ r: [{ t: 'a'.repeat(9000) }] }], lay: { p: [] } }).paras).length, MAX_TEXT);
});
test('it goes through the board, a live class and a package unchanged', async () => {
  const p = reparagraph(restyle(fromPlain('Water is H2O\nसूरज'), 10, 11, { v: 'sub', f: 'times', u: 1 }), 0, 12, { l: 'b' });
  const o = { id: 't1', type: 'text', x: 10, y: 60, text: plain(p), size: 40, color: '#223F86', font: 'baloo', rich: rich(p, 12) };
  const kept = cleanObject(o);
  assert.deepEqual(kept.rich, cleanRich(o.rich)); assert.deepEqual(parasOf(kept), p); assert.equal(kept.text, o.text);
  assert.deepEqual(cleanSeen(o).rich, kept.rich);
  assert.deepEqual(objectBounds(kept), richBounds(kept));
  const b = newBoard({ title: 'T', owner: 'u' }); b.panes[0].pages[0].objects.push(kept);
  const back = await readPackage(await writePackage(b, { media: new Map() }));
  assert.deepEqual(back.board.panes[0].pages[0].objects[0].rich, kept.rich);
  assert.ok(Object.hasOwn(FONTS, kept.font));
});
