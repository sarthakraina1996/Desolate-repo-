import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recommendation, plan, fits, paneRects, MIN_PANE, PANE_HEADER } from '../../shared/layout.js';
import { clampToBounds, toProportional, fromProportional, isDrag, menuPlacement, defaultPosition, dock, MARGIN } from '../../shared/launcher.js';
import { parseColour, hexToHsv, hsvToHex, colourName, contrast } from '../../shared/color.js';

test('layout recommendations follow the diagonal table', () => {
  assert.deepEqual(recommendation('laptop').offer, ['single', 'two']);
  assert.equal(recommendation('43').suggested, 'two');
  assert.deepEqual(recommendation('65').offer, ['single', 'two', 'three']);
  assert.deepEqual(recommendation('96').offer, ['single', 'two', 'three', 'four']);
  assert.deepEqual(recommendation('98').offer, ['single', 'two', 'three', 'four']);
  assert.equal(recommendation('unknown').suggested, 'single');
  assert.equal(recommendation('custom', 24).suggested, 'single');
});

test('fit check never squeezes panes below the minimum', () => {
  // 1366×768 laptop: board area after the header and toolbar is about 1340×600.
  const laptop = { width: 1340, height: 600 };
  assert.equal(fits('two', laptop), true);
  assert.equal(fits('four', laptop), false);
  // 4K panel at 200% gives 1920×1080 logical px.
  const panel = { width: 1880, height: 900 };
  assert.equal(fits('four', panel), true);
  const p = plan(laptop, '96', 'four');
  assert.equal(p.use, 'two');
  assert.match(p.reason, /480 × 320/);
  // Portrait stacking keeps panes usable on a rotated display.
  const portrait = { width: 1040, height: 1700 };
  const rects = paneRects('two', portrait);
  assert.ok(rects[1].y > rects[0].y && rects.every((r) => r.width === 1040));
  assert.ok(rects.every((r) => r.width >= MIN_PANE.width && r.height - PANE_HEADER >= MIN_PANE.height));
});

test('launcher clamps inside bounds and survives resolution changes proportionally', () => {
  const b = { width: 1920, height: 1080 };
  assert.deepEqual(clampToBounds({ x: -50, y: 5000 }, b, 74), { x: MARGIN, y: 1080 - 74 - MARGIN });
  const pos = { x: 1500, y: 300 };
  const prop = toProportional(pos, b, 74);
  // Rotate to portrait: still inside, same relative place.
  const r = fromProportional(prop, { width: 1080, height: 1920 }, 74);
  assert.ok(r.x >= MARGIN && r.x <= 1080 - 74 - MARGIN && r.y >= MARGIN && r.y <= 1920 - 74 - MARGIN);
  assert.ok(Math.abs(r.x / 1080 - pos.x / 1920) < 0.05);
});

test('launcher: 6 px separates a tap from a drag; writing hand picks the default side', () => {
  assert.equal(isDrag({ x: 0, y: 0 }, { x: 4, y: 4 }), false);
  assert.equal(isDrag({ x: 0, y: 0 }, { x: 5, y: 5 }), true);
  const b = { width: 1600, height: 900 };
  assert.ok(defaultPosition('left', b, 74).x < 100);
  assert.ok(defaultPosition('right', b, 74).x > 1400);
  assert.equal(dock({ x: 30, y: 400 }, b, 74).x, MARGIN);
});

test('launcher menu opens toward free space and stays reachable from every corner', () => {
  const b = { width: 1366, height: 768 };
  const menu = { width: 480, height: 330 };
  for (const corner of [{ x: 12, y: 12 }, { x: 1280, y: 12 }, { x: 12, y: 682 }, { x: 1280, y: 682 }]) {
    const m = menuPlacement(corner, 74, menu, b);
    assert.ok(m.x >= MARGIN && m.x + menu.width <= b.width - MARGIN + 1, `x in bounds from ${JSON.stringify(corner)}`);
    assert.ok(m.y >= MARGIN && m.y + Math.min(menu.height, m.maxHeight) <= b.height - MARGIN + 1, `y in bounds from ${JSON.stringify(corner)}`);
  }
  assert.equal(menuPlacement({ x: 12, y: 600 }, 74, menu, b).side, 'right');
  assert.equal(menuPlacement({ x: 1280, y: 600 }, 74, menu, b).side, 'left');
  // Tiny screen: menu taller than the screen becomes scrollable.
  const tiny = menuPlacement({ x: 12, y: 12 }, 62, { width: 300, height: 900 }, { width: 400, height: 500 });
  assert.ok(tiny.maxHeight <= 500);
});

test('colour parsing, conversion and accessible names', () => {
  assert.equal(parseColour('#223f86'), '#223F86');
  assert.equal(parseColour('rgb(201, 32, 38)'), '#C92026');
  assert.equal(parseColour('#abc'), '#AABBCC');
  assert.equal(parseColour('nope'), null);
  assert.equal(hsvToHex(hexToHsv('#11786F')), '#11786F');
  assert.equal(colourName('#223F86'), 'Blue');
  assert.equal(colourName('#FF8528'), 'Orange');
  assert.equal(colourName('#FFFFFF'), 'White');
  assert.ok(contrast('#223F86', '#FFFFFF') > 9);
  assert.ok(contrast('#FFDE20', '#FFFFFF') < 2);
});

test('arrangements: stacked and side-by-side follow the choice, and the fit check still decides', async () => {
  const { layoutOpts, paneRects, plan } = await import('../../shared/layout.js');
  const wide = { width: 1880, height: 900 };
  const side = paneRects('two', wide, layoutOpts({ arrangement: 'side', ratio: 0.6 }));
  assert.ok(side[1].x > side[0].x && side[0].width > side[1].width, '60/40 side by side');
  const stack = paneRects('two', wide, layoutOpts({ arrangement: 'stack' }));
  assert.ok(stack[1].y > stack[0].y && stack[0].width === wide.width, 'stacked');
  // Stacking two panes in 1366×768 leaves each under 320 px of content, so it does not fit.
  const laptop = { width: 1318, height: 590 };
  assert.ok(plan(laptop, 'laptop', 'two', layoutOpts({ arrangement: 'side' })).usable.includes('two'));
  assert.ok(!plan(laptop, 'laptop', 'two', layoutOpts({ arrangement: 'stack' })).usable.includes('two'));
});

test('package keeps arrangement and locked panes', async () => {
  const { newBoard } = await import('../../shared/board-model.js');
  const { writePackage, readPackage } = await import('../../shared/package.js');
  const b = newBoard({ title: 'Arranged' });
  b.layout.arrangement = 'stack';
  b.panes[0].locked = true;
  const r = await readPackage(await writePackage(b, {}));
  assert.equal(r.board.layout.arrangement, 'stack');
  assert.equal(r.board.panes[0].locked, true);
});
