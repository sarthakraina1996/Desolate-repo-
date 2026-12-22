import test from 'node:test';
import assert from 'node:assert/strict';
import { SURFACES, PATTERNS, BACKGROUNDS, paperName, paperOf, inkOn, onPaper } from '../../shared/paper.js';
import { QUICK_COLOURS, CHALK_COLOURS, SWATCHES, contrast } from '../../shared/color.js';
import { newBoard, applyOp, inverse } from '../../shared/board-model.js';
import { writePackage, readPackage } from '../../shared/package.js';

test('every surface and pattern has a name of its own, and the name says which', () => {
  const names = Object.keys(SURFACES).flatMap((s) => Object.keys(PATTERNS).map((p) => [s, p, paperName(s, p)]));
  assert.equal(new Set(names.map((n) => n[2])).size, names.length);
  assert.deepEqual([...BACKGROUNDS].sort(), names.map((n) => n[2]).sort());
  for (const [s, p, n] of names) { assert.equal(paperOf(n).surface, s); assert.equal(paperOf(n).pattern, p); }
  // Boards made before there were surfaces keep their paper.
  for (const old of ['dots', 'plain', 'squared', 'ruled', 'graph', 'isometric']) assert.equal(paperOf(old).surface, 'white');
  assert.equal(paperOf('something else').name, 'plain');
});

test('ink can be read on a dark board, and white paper shows what was written', () => {
  QUICK_COLOURS.forEach((q, i) => {
    assert.equal(inkOn(q.hex, true), CHALK_COLOURS[i].hex);
    assert.equal(inkOn(CHALK_COLOURS[i].hex, false), q.hex);
    assert.equal(inkOn(q.hex, false), q.hex);
  });
  for (const c of [...SWATCHES, ...QUICK_COLOURS.map((q) => q.hex), '#000000']) {
    for (const s of ['green', 'midnight']) assert.ok(contrast(inkOn(c, true), SURFACES[s].bg) >= 3, `${c} on ${s}`);
    if (!CHALK_COLOURS.some((k) => k.hex === c.toUpperCase())) assert.equal(inkOn(c, false), c);
  }
});

test('a dark board changes how objects are shown, never the objects', () => {
  const stroke = Object.freeze({ id: 's1', type: 'stroke', tool: 'pen', color: '#223F86', width: 4, points: [[0, 0, 0.5]] });
  const seen = onPaper(stroke, true);
  assert.equal(seen.color, CHALK_COLOURS[0].hex);
  assert.equal(onPaper(stroke, true), seen, 'one lasting copy');
  assert.equal(onPaper(stroke, false), stroke);
  const card = { id: 'c', type: 'card', color: 'honey' };
  assert.equal(onPaper(card, true), card);
});

test('a background is an ordinary change: it can be undone, on one page or all, and is kept in a package', async () => {
  const b = newBoard({ title: 'Night' });
  const pane = b.panes[0], was = pane.pages[0].background;
  const op = { kind: 'batch', pane: pane.id, page: 0, ops: [{ kind: 'page.background', pane: pane.id, index: 0, before: was, after: 'midnight-music' }] };
  const undo = inverse(b, op);
  applyOp(b, op);
  assert.equal(b.panes[0].pages[0].background, 'midnight-music');
  const back = await readPackage(await writePackage(b));
  assert.equal(back.board.panes[0].pages[0].background, 'midnight-music');
  applyOp(b, undo);
  assert.equal(b.panes[0].pages[0].background, was);
});
