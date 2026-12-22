import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanObject, newBoard, applyOp, inverse, transformObject, objectBounds } from '../../shared/board-model.js';
import { cleanObject as cleanScene } from '../../client/src/live/scene.js';
import { TEMPLATES } from '../../shared/templates.js';
import { settle, carried, withLinks, wrapText, textWidth, fitCard, cardMinHeight, blockSvg, blockHit, actionsOf, actionsCsv, zoneOf, isDate } from '../../shared/cards.js';
import { readPackage, writePackage } from '../../shared/package.js';

const byId = (list, id) => list.find((o) => o.id === id);

test('every template is made of valid objects, with room for its words and no card on another', () => {
  assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, TEMPLATES.length);
  for (const t of TEMPLATES) {
    const objs = t.build();
    for (const o of objs) {
      assert.deepEqual(JSON.parse(JSON.stringify(cleanObject(o))), JSON.parse(JSON.stringify({ ...o, ...(o.type === 'shape' ? { shape: cleanObject(o).shape } : {}) })), `${t.id}: ${o.type} survives cleaning`);
      assert.ok(cleanScene(o), `${t.id}: audience can draw ${o.type}`);
      if (o.type === 'card') assert.ok(o.h >= cardMinHeight(o), `${t.id}: "${o.text}" fits`);
    }
    const cards = objs.filter((o) => o.type === 'card');
    cards.forEach((a, i) => cards.slice(i + 1).forEach((b) => assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${t.id}: "${a.text}" overlaps "${b.text}"`)));
    // A template is already settled: nothing jumps when the first card is touched.
    assert.equal(settle(objs, cards.slice(0, 1)).after.length, 0, `${t.id} is at rest`);
  }
});

test('the lens template obeys the lens formula', () => {
  const objs = TEMPLATES.find((t) => t.id === 'optics').build();
  const [object, image] = objs.filter((o) => o.shape?.kind === 'arrow' && o.shape.x1 === o.shape.x2).map((o) => o.shape);
  const lens = 520, u = lens - object.x1, v = image.x1 - lens;
  assert.ok(Math.abs(1 / v + 1 / u - 1 / 120) < 1e-9);
  assert.ok(Math.abs((image.y2 - image.y1) / (object.y1 - object.y2) - v / u) < 1e-9);
});

test('a card dropped in another column restacks both, in one step that undoes', () => {
  const objs = TEMPLATES.find((t) => t.id === 'kanban').build();
  const board = newBoard();
  const pane = board.panes[0];
  applyOp(board, { kind: 'add', pane: pane.id, page: 0, objects: objs });
  const now = pane.pages[0].objects;
  const [todo, , , done] = now.filter((o) => o.type === 'zone');
  const [first, second] = now.filter((o) => o.type === 'card' && zoneOf(now, o).id === todo.id);
  const r = settle(now, [{ ...first, x: done.x + 60, y: done.y + 300 }]);
  assert.deepEqual(new Set(r.after.map((o) => o.id)), new Set([first.id, second.id]));
  assert.equal(byId(r.after, first.id).x, done.x + 12);
  assert.equal(byId(r.after, second.id).y, first.y, 'the next card moves up');
  const op = { kind: 'update', pane: pane.id, page: 0, ...r };
  const saved = JSON.stringify(now);
  const inv = inverse(board, op);
  applyOp(board, op);
  assert.notEqual(JSON.stringify(pane.pages[0].objects), saved);
  applyOp(board, inv);
  assert.equal(JSON.stringify(pane.pages[0].objects), saved);
});

test('a full column grows, and moving a column takes its cards along', () => {
  let objs = TEMPLATES.find((t) => t.id === 'kanban').build();
  const z = objs.find((o) => o.type === 'zone');
  const many = Array.from({ length: 9 }, (_, i) => fitCard({ id: `c${i}`, type: 'card', kind: 'task', x: z.x + 20, y: z.y + 200 + i, w: 200, h: 0, text: `Task ${i}`, tint: 'white', size: 18 }, 56));
  objs = [...objs, ...many];
  const r = settle(objs, many);
  const grown = byId(r.after, z.id);
  assert.ok(grown.h > z.h);
  const all = objs.map((o) => byId(r.after, o.id) || o);
  const inZone = all.filter((o) => o.type === 'card' && zoneOf(all, o)?.id === z.id);
  assert.equal(carried(all, [z.id]).length, inZone.length + 1);
  assert.ok(inZone.every((c) => c.y + c.h <= grown.y + grown.h));
});

test('links follow their boxes and go when a box goes', () => {
  const objs = TEMPLATES.find((t) => t.id === 'mindmap').build();
  const main = objs[0], branch = objs[1], l = objs[2];
  const r = settle(objs, [transformObject(branch, { dx: 900, dy: 0 })]);
  const moved = byId(r.after, l.id);
  assert.ok(l.x1 === main.x && moved.x1 === main.x + main.w, 'the line now leaves from the other side');
  assert.deepEqual(withLinks(objs, [main.id]).length, 1 + objs.filter((o) => o.type === 'link').length);
  assert.ok(blockHit(l, (l.x1 + l.x2) / 2, (l.y1 + l.y2) / 2, 2));
});

test('text wraps inside the card in Latin and Hindi, and markup is shown, not run', () => {
  for (const t of ['A long sentence that has to wrap over several lines', 'Pneumonoultramicroscopicsilicovolcanoconiosis', 'प्रकाश का अपवर्तन और लेंस का सूत्र']) {
    for (const l of wrapText(t, 18, 150)) assert.ok(textWidth(l, 18) <= 150, l);
    assert.equal(wrapText(t, 18, 150).join('').replace(/\s/g, ''), t.replace(/\s/g, ''));
  }
  const c = fitCard({ id: 'a', type: 'card', kind: 'note', x: 0, y: 0, w: 300, h: 0, text: '<script>alert(1)</script>', owner: '<b>x', tint: 'white', size: 18 });
  assert.ok(!/<script|<b>/.test(blockSvg(c)));
});

test('damaged cards are repaired or refused', () => {
  assert.equal(cleanObject({ type: 'card', x: 0, y: NaN, w: 100, h: 100 }), null);
  assert.equal(cleanObject({ type: 'link', from: '"><x', to: 'b', x1: 0, y1: 0, x2: 1, y2: 1 }), null);
  const c = cleanObject({ id: 'a', type: 'card', kind: 'evil', x: 0, y: 0, w: 100, h: 100, tint: 'url(#x)', due: '2026-02-31', status: 'x', votes: -4, text: 'ok' });
  assert.deepEqual(c, { id: 'a', type: 'card', kind: 'note', x: 0, y: 0, w: 100, h: 100, text: 'ok', tint: 'white', size: 18 });
  assert.ok(isDate('2028-02-29') && !isDate('2027-02-29'));
  assert.deepEqual(objectBounds(c), { x: 0, y: 0, w: 100, h: 100 });
});

test('actions are collected by date and exported safely; cards survive a saved package', async () => {
  const b = newBoard();
  b.panes[0].pages[0].objects.push(...[['=HYPERLINK("x")', '2026-03-01', 'todo'], ['Early', '2026-01-02', 'doing'], ['Finished', '2025-01-01', 'done']].map(([text, due, status], i) => ({ id: `k${i}`, type: 'card', kind: 'task', x: 0, y: i * 90, w: 200, h: 80, text, tint: 'white', size: 18, due, status, owner: 'Asha Iyer' })));
  const rows = actionsOf(b);
  assert.deepEqual(rows.map((r) => r.text), ['Early', '=HYPERLINK("x")', 'Finished']);
  assert.match(actionsCsv(rows), /"'=HYPERLINK\(""x""\)","Asha Iyer","2026-03-01","To do"/);
  const back = await readPackage(await writePackage(b));
  assert.deepEqual(back.board.panes[0].pages[0].objects, b.panes[0].pages[0].objects);
});
