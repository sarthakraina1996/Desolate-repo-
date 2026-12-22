// The audience scene is built from an allow-list and cleaned again on arrival, so nothing but
// drawable board content can reach the audience.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildScene, cleanScene, cleanObject, frameOf, cleanFrame, mediaHashes } from '../../client/src/live/scene.js';

const pane = {
  id: 'p1', type: 'board', title: 'Whiteboard 1', page: 1, locked: true, notes: 'private speaker notes',
  pages: [
    { id: 'a', background: 'dots', objects: [] },
    { id: 'b', background: 'ruled', objects: [
      { id: 's1', type: 'stroke', tool: 'pen', color: '#223F86', width: 4, opacity: 1, points: [[1.234, 2.345, 0.51234, 17], [3, 4, 0.5, 30]], author: 'secret' },
      { id: 'sh1', type: 'shape', color: '#C51F2C', width: 3, shape: { kind: 'arrow', x1: 0, y1: 0, x2: 10, y2: 10, head: 'end', onclick: 'alert(1)' }, raw: { id: 'raw' } },
      { id: 't1', type: 'text', x: 5, y: 6, text: 'Snell’s law', size: 32, color: 'url(javascript:alert(1))', font: 'hand' },
      { id: 'i1', type: 'image', media: 'hash-abc', x: 0, y: 0, w: 100, h: 50 },
      { id: 'n1', type: 'note', text: 'answer key: 42' },
      { id: 'x1', type: 'script', src: 'evil.js' },
    ] },
  ],
};

test('a scene holds the current page only, with allow-listed fields', () => {
  const sc = buildScene(pane);
  assert.deepEqual(sc.pane, { id: 'p1', title: 'Whiteboard 1' });
  assert.deepEqual(sc.page, { id: 'b', index: 1, count: 2, background: 'ruled' });
  assert.deepEqual(sc.objects.map((o) => o.id), ['s1', 'sh1', 't1', 'i1']);
  const json = JSON.stringify(sc);
  for (const leak of ['private speaker notes', 'answer key', 'secret', 'evil.js', 'onclick', 'javascript', '"raw"']) assert.ok(!json.includes(leak), leak);
  assert.deepEqual(sc.objects[0].points, [[1.2, 2.3, 0.51], [3, 4, 0.5]]);
  assert.equal(sc.objects[2].color, '#223F86', 'a colour that is not a hex value is replaced');
  assert.deepEqual(mediaHashes(sc), ['hash-abc']);
  assert.equal(buildScene({ type: 'pdf' }), null);
});

test('received scenes and objects are cleaned again', () => {
  assert.equal(cleanScene(null), null);
  assert.equal(cleanScene({ objects: 'x' }), null);
  const sc = cleanScene({ pane: { title: 'T'.repeat(500) }, page: { index: -3, count: 0, background: '<script>' }, objects: [{ id: 'a', type: 'stroke', points: [[0, 0], ['x', 1], [NaN, 2]], width: 1e9, opacity: 7 }, { id: 'b', type: 'html' }] });
  assert.equal(sc.pane.title.length, 120);
  assert.deepEqual(sc.page, { index: 0, count: 1, background: 'plain' });
  assert.equal(sc.objects.length, 1);
  assert.deepEqual(sc.objects[0].points, [[0, 0, 0.5]]);
  assert.equal(sc.objects[0].width, 200);
  assert.equal(sc.objects[0].opacity, 1);
  assert.equal(cleanObject({ id: 'x', type: 'shape', shape: { kind: 'iframe' } }), null);
});

test('the frame is the area the presenter is looking at, in page units', () => {
  assert.deepEqual(frameOf({ x: -100, y: 50, zoom: 2 }, { width: 800, height: 600 }), { x: 50, y: -25, w: 400, h: 300 });
  assert.equal(cleanFrame({ x: 0, y: 0, w: 0, h: 1 }), null);
  assert.equal(cleanFrame({ x: 'a', y: 0, w: 1, h: 1 }), null);
});

test('polygons, arcs, maths and graphs reach the audience intact; extra fields do not', () => {
  const tri = cleanObject({ id: 'p', type: 'shape', color: '#223F86', width: 3, shape: { kind: 'polygon', points: [[0, 0], [10, 0], [5, 8]] } });
  assert.deepEqual(tri.shape.points, [[0, 0], [10, 0], [5, 8]]);
  assert.deepEqual(cleanObject({ id: 'a', type: 'shape', shape: { kind: 'arc', cx: 1, cy: 2, r: 30, start: 0, sweep: 90 } }).shape, { kind: 'arc', cx: 1, cy: 2, r: 30, start: 0, sweep: 90 });
  const eq = cleanObject({ id: 'm', type: 'math', x: 1, y: 2, w: 30, h: 10, size: 20, color: '#223F86', src: 'x = 2', tex: 'x = 2', mark: 'bad', note: 'private' });
  assert.equal(eq.mark, 'bad');
  assert.ok(!('note' in eq));
  const g = cleanObject({ id: 'g', type: 'graph', x: 0, y: 0, w: 100, h: 100, fns: [{ src: 'a x', color: 'red' }], params: { a: 2, __proto__x: 3 }, view: { x0: 1, x1: 1, y0: 0, y1: 1 } });
  assert.equal(g, null);
  assert.deepEqual(cleanObject({ id: 'g', type: 'graph', x: 0, y: 0, w: 100, h: 100, fns: [{ src: 'a x', color: 'red' }], params: { a: 2 } }).fns, [{ src: 'a x', color: '#223F86' }]);
});
