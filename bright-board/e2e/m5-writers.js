// Several hands on one whiteboard: two people writing at once, a pinch told apart from them, a palm
// that lands while the pen writes, and the rubber end of a pen. Runs on the edition with no account,
// as the packages carry it. Fingers are real touch events; pens other than the first, and the
// rubber end, are made in the page because the browser's test interface has no such device.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium, root, out } from './harness.js';
import { openTools } from './toolbar.js';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.json': 'application/json' };
const files = http.createServer((q, r) => {
  const f = path.join(root, 'client', 'dist-device', new URL(q.url, 'http://x').pathname.replace(/\/$/, '/index.html'));
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
await new Promise((r) => { files.listen(0, '127.0.0.1', r); });
const base = `http://127.0.0.1:${files.address().port}/`;
const browser = await chromium.launch();
const errors = [], results = [];
const only = process.argv[2];

// A fresh 1920 × 1080 touch panel with an empty board. 75 inches unless told otherwise.
async function panel({ inches = '75', width = 1920, height = 1080 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, screen: { width, height }, hasTouch: true });
  await ctx.addInitScript(() => {
    const set = Element.prototype.setPointerCapture;
    Element.prototype.setPointerCapture = function capture(id) { try { set.call(this, id); } catch { /* a pointer made by the test */ } };
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(base);
  if (inches) {
    await p.getByRole('button', { name: 'Settings', exact: true }).click();
    await p.getByLabel('Diagonal').selectOption(inches);
    await p.getByRole('button', { name: 'Save display' }).click();
  }
  await p.getByRole('button', { name: /New board/ }).click();
  await p.locator('.surface').first().waitFor();
  await p.waitForTimeout(400);
  const b = await p.locator('.surface').first().boundingBox();
  const cdp = await ctx.newCDPSession(p);
  const down = new Map();
  const send = (type, points = down) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...points].map(([id, [x, y]]) => ({ x: b.x + x, y: b.y + y, id })) });
  const finger = {
    down: (id, x, y) => { down.set(id, [x, y]); return send('touchStart'); },
    move: (pts) => { for (const [id, x, y] of pts) down.set(id, [x, y]); return send('touchMove'); },
    up: (id) => { const at = down.get(id); down.delete(id); return send('touchEnd', [[id, at]]); }, // names the finger that lifts
  };
  // A pen (or its rubber end) with its own id, sent to the board directly.
  const pen = (type, id, x, y, { rubber = false } = {}) => p.evaluate(({ type, id, x, y, rubber }) => {
    const on = type !== 'pointerup';
    document.querySelector('.surface').dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'pen', clientX: x, clientY: y, pressure: on ? 0.6 : 0, button: type === 'pointermove' ? -1 : rubber ? 5 : 0, buttons: on ? (rubber ? 32 : 1) : 0 }));
  }, { type, id, x: b.x + x, y: b.y + y, rubber });
  const ink = () => p.evaluate(() => [...document.querySelectorAll('.surface svg.ink > g > path[fill]:not(.live)')].filter((e) => e.getAttribute('d')).map((e) => { const r = e.getBBox(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; }));
  const drawing = () => p.evaluate(() => [...document.querySelectorAll('.surface .live')].filter((e) => e.getAttribute('d')).length);
  const place = () => p.evaluate(() => document.querySelector('.surface svg.ink > g').getAttribute('transform'));
  return { ctx, p, finger, pen, ink, drawing, place, settle: () => p.waitForTimeout(200) };
}
const queue = [];
const step = (name, fn, opts) => { queue.push(() => run(name, fn, opts)); };
async function run(name, fn, opts) {
  if (only && !name.toLowerCase().includes(only.toLowerCase())) return;
  let s;
  try { s = await panel(opts); await fn(s); results.push(true); console.log(`  ✓ ${name}`); } catch (e) {
    results.push(false); console.log(`  ✗ ${name}\n    ${e.stack?.split('\n').filter((l, i) => i < 9 || /m5-writers/.test(l)).slice(0, 14).join('\n    ')}`);
    await s?.p.screenshot({ path: path.join(out, `m5-writers-failed-${results.length}.png`) }).catch(() => {});
  } finally { await s?.ctx.close(); }
}
const near = (a, b, d = 14) => Math.abs(a - b) <= d;

step('Two people write at the same time, and both strokes are whole', async ({ p, finger, ink, drawing, place, settle }) => {
  const at = await place();
  await finger.down(1, 200, 200);
  for (let i = 1; i <= 6; i++) { await finger.move([[1, 200 + i * 20, 200 + i * 8]]); await p.waitForTimeout(16); }
  await finger.down(2, 1200, 300);
  for (let i = 1; i <= 12; i++) { await finger.move([[1, 320 + i * 20, 248 + i * 8], [2, 1200 + i * 25, 300 + i * 10]]); await p.waitForTimeout(16); }
  assert.equal(await drawing(), 2, 'both strokes show while they are written');
  await p.screenshot({ path: path.join(out, 'm5-writers-two.png') });
  await finger.up(1);
  for (let i = 1; i <= 4; i++) { await finger.move([[2, 1500 + i * 20, 420]]); await p.waitForTimeout(16); }
  assert.equal((await ink()).length, 1, 'the first is finished while the second goes on');
  await finger.up(2); await settle();
  const all = await ink();
  assert.equal(all.length, 2); assert.equal(await place(), at, 'the page did not move');
  assert.ok(near(all[0].w, 360) && near(all[0].h, 144), JSON.stringify(all)); assert.ok(near(all[1].w, 380) && near(all[1].h, 120), JSON.stringify(all));
});

step('Two people who start in the same moment both write', async ({ p, finger, ink, settle }) => {
  await finger.down(1, 200, 300); await finger.down(2, 1300, 300);
  for (let i = 1; i <= 10; i++) { await finger.move([[1, 200 + i * 20, 300 + i * 5], [2, 1300 + i * 20, 300 + i * 9]]); await p.waitForTimeout(16); }
  await finger.up(1); await finger.up(2); await settle();
  assert.equal((await ink()).length, 2);
});

step('Four people write at once', async ({ p, finger, ink, settle }) => {
  const x = [100, 560, 1020, 1480];
  for (const i of [0, 1, 2, 3]) await finger.down(i + 1, x[i], 250);
  for (let k = 1; k <= 10; k++) { await finger.move(x.map((v, i) => [i + 1, v + k * 15, 250 + k * (6 + i * 4)])); await p.waitForTimeout(16); }
  for (const i of [0, 1, 2, 3]) await finger.up(i + 1);
  await settle(); assert.equal((await ink()).length, 4);
});

step('Two fingers of one hand still zoom, and draw nothing', async ({ p, finger, ink, settle }) => {
  await finger.down(1, 700, 400); await finger.move([[1, 702, 400]]); await finger.down(2, 850, 400);
  for (let i = 1; i <= 10; i++) { await finger.move([[1, 702 - i * 8, 400], [2, 850 + i * 8, 400]]); await p.waitForTimeout(16); }
  await finger.up(1); await finger.up(2); await settle();
  assert.notEqual(await p.locator('.zoom-chip button[data-zoom]').textContent(), '100%'); assert.equal((await ink()).length, 0);
});

step('A palm that lands by a finger or a plain stylus that is writing costs nothing', async ({ p, finger, ink, place, settle }) => {
  const at = await place();
  await finger.down(1, 400, 400);
  for (let i = 1; i <= 15; i++) { await finger.move([[1, 400 + i * 8, 400 + (i % 5) * 6]]); await p.waitForTimeout(18); }
  await finger.down(2, 600, 500);
  for (let i = 1; i <= 10; i++) { await finger.move([[1, 520 + i * 8, 400 + (i % 5) * 6], [2, 600 + i * 8, 500]]); await p.waitForTimeout(16); }
  await finger.up(1); await finger.up(2); await settle();
  const all = await ink();
  assert.equal(all.length, 1); assert.ok(near(all[0].w, 200), JSON.stringify(all)); assert.equal(await place(), at);
});

step('While one person writes, another’s pinch does not move the page', async ({ p, finger, ink, place, settle }) => {
  const at = await place();
  await finger.down(1, 200, 250);
  for (let i = 1; i <= 15; i++) { await finger.move([[1, 200 + i * 8, 250]]); await p.waitForTimeout(18); }
  await finger.down(2, 1300, 500); await finger.down(3, 1400, 500);
  for (let i = 1; i <= 8; i++) { await finger.move([[1, 320 + i * 8, 250], [2, 1300 - i * 8, 500], [3, 1400 + i * 8, 500]]); await p.waitForTimeout(16); }
  for (const i of [1, 2, 3]) await finger.up(i);
  await settle(); assert.equal(await place(), at); assert.ok((await ink()).some((o) => near(o.w, 184)));
});

step('A palm that lands while the pen writes does not touch the stroke or the page', async ({ p, pen, finger, ink, place, settle }) => {
  const at = await place();
  await pen('pointerdown', 50, 300, 300);
  for (let i = 1; i <= 6; i++) await pen('pointermove', 50, 300 + i * 15, 300);
  await finger.down(1, 480, 420); await finger.move([[1, 500, 440]]); await finger.move([[1, 530, 470]]);
  for (let i = 1; i <= 10; i++) await pen('pointermove', 50, 390 + i * 15, 300);
  await finger.move([[1, 560, 520]]);
  await pen('pointerup', 50, 540, 300); await finger.up(1); await settle();
  const all = await ink();
  assert.equal(await place(), at, 'the page did not move'); assert.equal(all.length, 1);
  assert.ok(near(all[0].w, 240) && all[0].h < 14, JSON.stringify(all));
  await p.waitForTimeout(400);
  await finger.down(2, 900, 500); for (let i = 1; i <= 6; i++) await finger.move([[2, 900 + i * 10, 500]]); await finger.up(2); await settle();
  assert.notEqual(await place(), at, 'a finger on its own still moves the page'); assert.equal((await ink()).length, 1);
});

step('A palm that lands just before the first pen stroke leaves no mark', async ({ pen, finger, ink, place, settle }) => {
  const at = await place();
  await finger.down(1, 400, 390); await finger.move([[1, 404, 394]]);
  await pen('pointerdown', 50, 300, 300);
  for (let i = 1; i <= 10; i++) { await pen('pointermove', 50, 300 + i * 15, 300); if (i % 3 === 0) await finger.move([[1, 404 + i * 4, 394]]); }
  await pen('pointerup', 50, 450, 300); await finger.up(1); await settle();
  const all = await ink();
  assert.equal(all.length, 1, JSON.stringify(all)); assert.ok(near(all[0].w, 150) && all[0].h < 14); assert.equal(await place(), at);
});

step('Two pens write at once', async ({ pen, ink, drawing, settle }) => {
  await pen('pointerdown', 50, 300, 300); await pen('pointerdown', 51, 420, 500);
  for (let i = 1; i <= 10; i++) { await pen('pointermove', 50, 300 + i * 15, 300); await pen('pointermove', 51, 420 + i * 20, 500 + i * 6); }
  assert.equal(await drawing(), 2);
  await pen('pointerup', 51, 620, 560); await pen('pointerup', 50, 450, 300); await settle();
  const all = await ink();
  assert.equal(all.length, 2); assert.ok(all.some((o) => near(o.w, 150) && o.h < 14) && all.some((o) => near(o.w, 200) && near(o.h, 60)), JSON.stringify(all));
});

step('The rubber end of a pen erases with any tool, in one undo step, and the tip writes again', async ({ p, pen, ink, settle }) => {
  const line = async (y) => { await pen('pointerdown', 50, 300, y); for (let i = 1; i <= 8; i++) await pen('pointermove', 50, 300 + i * 30, y); await pen('pointerup', 50, 540, y); };
  const rub = async (x) => { await pen('pointerdown', 50, x, 260, { rubber: true }); for (let i = 1; i <= 8; i++) await pen('pointermove', 50, x, 260 + i * 20, { rubber: true }); await pen('pointerup', 50, x, 420, { rubber: true }); await settle(); };
  await line(300); await line(400); await line(600); await settle();
  assert.equal((await ink()).length, 3);
  await rub(420); assert.equal((await ink()).length, 1, 'two lines rubbed out');
  assert.equal(await p.getByRole('button', { name: 'Pen', exact: true }).getAttribute('aria-pressed'), 'true', 'the pen is still chosen');
  await p.keyboard.press('Control+z'); await settle(); assert.equal((await ink()).length, 3, 'one Undo brings both back');
  await p.keyboard.press('v'); await rub(420); assert.equal((await ink()).length, 1, 'also with Select chosen');
  await p.keyboard.press('p'); await line(500); await settle(); assert.equal((await ink()).length, 2);
});

step('One person erases while another writes', async ({ p, pen, ink, settle }) => {
  await pen('pointerdown', 50, 300, 300); for (let i = 1; i <= 8; i++) await pen('pointermove', 50, 300 + i * 30, 300); await pen('pointerup', 50, 540, 300);
  await pen('pointerdown', 51, 900, 400);
  await pen('pointerdown', 50, 420, 260, { rubber: true });
  for (let i = 1; i <= 8; i++) { await pen('pointermove', 50, 420, 260 + i * 10, { rubber: true }); await pen('pointermove', 51, 900 + i * 20, 400); }
  await pen('pointerup', 50, 420, 340, { rubber: true }); await pen('pointerup', 51, 1060, 400); await settle();
  const all = await ink(); assert.equal(all.length, 1); assert.ok(all[0].x > 880, JSON.stringify(all));
  await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z'); await settle(); assert.equal((await ink()).length, 1);
});

step('Keep original restores the right stroke when someone else has written since', async ({ p, pen, ink, settle }) => {
  const ring = Array.from({ length: 33 }, (_, i) => [600 + 90 * Math.cos((i * Math.PI) / 16), 350 + 88 * Math.sin((i * Math.PI) / 16)]);
  await pen('pointerdown', 50, ...ring[0]);
  for (const q of ring.slice(1)) await pen('pointermove', 50, ...q);
  await p.locator('.ghost-label').waitFor();
  await pen('pointerdown', 51, 1200, 300); await pen('pointermove', 51, 1230, 320);
  await pen('pointerup', 50, ...ring[32]);
  for (let i = 1; i <= 8; i++) await pen('pointermove', 51, 1230 + i * 20, 320 + (i % 2) * 40);
  await pen('pointerup', 51, 1390, 320); await settle();
  assert.equal(await p.locator('.surface svg.ink > g > ellipse').count(), 1); assert.equal((await ink()).length, 1);
  await p.getByRole('button', { name: 'Keep original' }).click(); await settle();
  assert.equal(await p.locator('.surface svg.ink > g > ellipse').count(), 0); assert.equal((await ink()).length, 2);
});

step('Turning the page does not carry a stroke that is being written with it', async ({ p, pen, ink, settle }) => {
  await pen('pointerdown', 50, 300, 300); for (let i = 1; i <= 6; i++) await pen('pointermove', 50, 300 + i * 30, 300);
  await p.getByRole('button', { name: 'Add page' }).first().click(); await settle();
  await pen('pointermove', 50, 600, 300); await pen('pointerup', 50, 600, 300); await settle();
  assert.equal((await ink()).length, 0, 'the new page is empty');
  await p.getByRole('button', { name: 'Previous page' }).first().click(); await settle();
  assert.equal((await ink()).length, 1);
});

step('On a tablet two far fingers are still a pinch', async ({ p, finger, ink, settle }) => {
  await finger.down(1, 300, 300); await finger.down(2, 900, 300);
  for (let i = 1; i <= 8; i++) { await finger.move([[1, 300 + i * 15, 300], [2, 900 - i * 15, 300]]); await p.waitForTimeout(16); }
  await finger.up(1); await finger.up(2); await settle();
  assert.notEqual(await p.locator('.zoom-chip button[data-zoom]').textContent(), '100%'); assert.equal((await ink()).length, 0);
}, { inches: 'tablet', width: 1280, height: 800 });

step('Before the screen size is set, two people far apart can still write', async ({ p, finger, ink, settle }) => {
  await finger.down(1, 200, 250);
  for (let i = 1; i <= 15; i++) { await finger.move([[1, 200 + i * 8, 250]]); await p.waitForTimeout(18); }
  await finger.down(2, 1300, 300);
  for (let i = 1; i <= 8; i++) { await finger.move([[1, 320 + i * 8, 250], [2, 1300 + i * 15, 300]]); await p.waitForTimeout(16); }
  await finger.up(1); await finger.up(2); await settle(); assert.equal((await ink()).length, 2);
}, { inches: null });

// ---------- places with a colour of their own ----------
const BLUE = '#223F86', RED = '#C92026', GREEN = '#11786F', BLACK = '#182742';
async function together(p, people) {
  await (await openTools(p, 'Write')).getByRole('button', { name: 'Together' }).click();
  await p.getByTestId('place-1').waitFor();
  if (people) await p.getByRole('button', { name: `${people} people` }).click();
}
// A stroke that rests is straightened into a shape, which a stalled machine can look like: its colour is in the line then.
const colours = (p) => p.evaluate(() => [...document.querySelectorAll('.surface svg.ink > g > path[fill]')].map((e) => (e.getAttribute('fill') === 'none' ? e.getAttribute('stroke') : e.getAttribute('fill'))));
const middle = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

step('Together: each place writes in its own colour at the same moment, and the page keeps still', async ({ p, finger, ink, place, settle }) => {
  await together(p); const at = await place();
  assert.equal(await p.locator('.zoom-chip').count(), 0);
  await finger.down(1, 300, 300); await finger.down(2, 1200, 300);
  for (let i = 1; i <= 10; i++) { await finger.move([[1, 300 + i * 20, 300 + i * 6], [2, 1200 + i * 20, 300 + i * 9]]); await p.waitForTimeout(16); }
  await p.screenshot({ path: path.join(out, 'm5-writers-together.png') });
  await finger.up(1); await finger.up(2); await settle();
  assert.deepEqual((await colours(p)).sort(), [BLUE, RED].sort());
  // Two fingers in one place write one stroke, not a zoom.
  await finger.down(1, 300, 600); await finger.down(2, 420, 600);
  for (let i = 1; i <= 8; i++) { await finger.move([[1, 300 - i * 8, 600], [2, 420 + i * 8, 600]]); await p.waitForTimeout(16); }
  await finger.up(1); await finger.up(2); await settle();
  assert.equal(await place(), at); assert.equal((await ink()).length, 3);
});

step('Together: four places, and Done gives the board back', async ({ p, finger, settle }) => {
  await together(p, 4);
  const x = [100, 560, 1020, 1480];
  for (const i of [0, 1, 2, 3]) await finger.down(i + 1, x[i], 250);
  for (let k = 1; k <= 8; k++) { await finger.move(x.map((v, i) => [i + 1, v + k * 15, 250 + k * 8])); await p.waitForTimeout(16); }
  await p.screenshot({ path: path.join(out, 'm5-writers-four.png') });
  for (const i of [0, 1, 2, 3]) await finger.up(i + 1);
  await settle(); assert.deepEqual((await colours(p)).sort(), [BLUE, RED, GREEN, BLACK].sort());
  await p.getByRole('button', { name: 'Done' }).click();
  assert.equal(await p.getByTestId('place-1').count(), 0); assert.equal(await p.locator('.zoom-chip').count(), 1);
  await p.getByRole('group', { name: 'Quick colours' }).waitFor();
});

step('Together: a colour, the eraser and Undo work while the neighbour is writing', async ({ p, finger, ink, settle }) => {
  await together(p);
  const surface = await p.locator('.surface').boundingBox(), of = async (name) => { const [x, y] = await middle(p.getByRole('button', { name })); return [x - surface.x, y - surface.y]; };
  const tap = async (name) => { await finger.down(2, ...await of(name)); await finger.up(2); await p.waitForTimeout(60); };
  const line = async (y, x = 1200) => { await finger.down(2, x, y); for (let i = 1; i <= 8; i++) { await finger.move([[2, x + i * 20, y]]); await p.waitForTimeout(12); } await finger.up(2); await p.waitForTimeout(60); };
  await finger.down(1, 200, 200); let n = 0;
  const go = async () => { n++; await finger.move([[1, 200 + n * 15, 200 + (n % 2) * 20]]); };
  await go(); await line(300); await go();
  await tap('Green ink, place 2'); await go(); await line(400); await go();
  assert.deepEqual(await colours(p), [RED, GREEN]);
  await tap('Undo, place 2'); await go(); assert.deepEqual(await colours(p), [RED], 'only its own last line');
  await tap('Eraser, place 2'); await go();
  await finger.down(2, 1280, 260); for (let i = 1; i <= 8; i++) await finger.move([[2, 1280, 260 + i * 10]]); await finger.up(2); await p.waitForTimeout(60);
  assert.equal((await colours(p)).length, 0, 'rubbed out'); await go();
  await tap('Undo, place 2'); assert.deepEqual(await colours(p), [RED], 'and brought back');
  await finger.up(1); await settle();
  assert.deepEqual((await colours(p)).sort(), [BLUE, RED].sort()); assert.ok((await ink()).some((o) => near(o.w, n * 15)), 'the neighbour’s stroke is whole');
});

step('Together: Undo in a place leaves the neighbour’s newer work, and skips what is already gone', async ({ p, pen, ink, settle }) => {
  await together(p);
  const line = async (id, x, y) => { await pen('pointerdown', id, x, y); for (let i = 1; i <= 8; i++) await pen('pointermove', id, x + i * 20, y); await pen('pointerup', id, x + 160, y); await p.waitForTimeout(30); };
  await line(50, 200, 300); await line(50, 200, 400); await line(51, 1200, 300); await settle();
  await p.getByRole('button', { name: 'Undo, place 1' }).click(); await settle();
  let all = await ink(); assert.equal(all.length, 2); assert.ok(all.some((o) => o.x > 1000) && all.some((o) => near(o.y, 300)), JSON.stringify(all));
  await pen('pointerdown', 51, 280, 260, { rubber: true }); for (let i = 1; i <= 8; i++) await pen('pointermove', 51, 280, 260 + i * 10, { rubber: true }); await pen('pointerup', 51, 280, 340, { rubber: true }); await settle();
  all = await ink(); assert.equal(all.length, 1);
  await p.getByRole('button', { name: 'Undo, place 1' }).click(); await settle(); assert.equal((await ink()).length, 2, 'the rubbing out is taken back');
  await p.getByRole('button', { name: 'Undo, place 1' }).click(); await settle(); assert.equal((await ink()).length, 1);
  assert.equal(await p.getByRole('button', { name: 'Undo, place 1' }).getAttribute('aria-disabled'), 'true');
});

step('Together: one writes with a pen, the other with a finger, and the pen’s palm leaves nothing', async ({ p, pen, finger, ink, settle }) => {
  await together(p);
  await finger.down(3, 420, 420); // the palm lands first
  await pen('pointerdown', 50, 300, 300);
  await finger.down(2, 1300, 300);
  for (let i = 1; i <= 10; i++) { await pen('pointermove', 50, 300 + i * 15, 300); await finger.move([[2, 1300 + i * 20, 300 + i * 5], [3, 420 + i * 10, 420]]); }
  await pen('pointerup', 50, 450, 300); await finger.up(3);
  await finger.down(3, 460, 430); await finger.move([[3, 480, 440]]); await finger.up(3); // and rests between two words
  await finger.up(2); await settle();
  const all = await ink(); assert.equal(all.length, 2, JSON.stringify(all)); assert.deepEqual((await colours(p)).sort(), [BLUE, RED].sort());
  // The pen, hovering over its own strip, chooses a colour while the neighbour writes.
  await finger.down(2, 1300, 500);
  const spot = await p.getByRole('button', { name: 'Green ink, place 1' }).boundingBox();
  await p.evaluate(([x, y]) => {
    const on = document.elementFromPoint(x, y), at = { bubbles: true, cancelable: true, pointerId: 50, pointerType: 'pen', clientX: x, clientY: y };
    on.dispatchEvent(new PointerEvent('pointermove', { ...at, button: -1 })); on.dispatchEvent(new PointerEvent('pointerdown', { ...at, button: 0, buttons: 1 })); on.dispatchEvent(new PointerEvent('pointerup', { ...at, button: 0 }));
  }, [spot.x + spot.width / 2, spot.y + spot.height / 2]);
  assert.equal(await p.getByRole('button', { name: 'Green ink, place 1' }).getAttribute('aria-pressed'), 'true');
  await finger.up(2);
});

step('Together: a line along the ruler takes the colour of its place, and a spare finger draws nothing', async ({ p, finger, ink, settle }) => {
  await together(p);
  await (await openTools(p, 'Maths')).getByRole('button', { name: 'Ruler' }).click();
  await p.getByRole('button', { name: 'Green ink, place 1' }).focus(); await p.keyboard.press('Enter');
  const edge = await p.getByTestId('ruler').locator('.inst-body').boundingBox(), s = await p.locator('.surface').boundingBox();
  const x = edge.x - s.x + 60, y = edge.y - s.y - 4;
  await finger.down(1, x, y); await finger.move([[1, x + 60, y]]);
  await finger.down(2, x + 60, y - 200); await finger.move([[1, x + 150, y], [2, x + 120, y - 200]]);
  await finger.up(1); await finger.up(2); await settle();
  const all = await ink(); assert.equal(all.length, 1, 'only the ruled line'); assert.equal(all[0].h, 0); assert.ok(near(all[0].w, 152), 'and it is exact');
  assert.ok(await p.evaluate((c) => [...document.querySelectorAll('.surface svg.ink [stroke]')].some((e) => e.getAttribute('stroke') === c), GREEN), 'a green line');
});

step('Together ends when the whiteboard is locked, and its zoom comes back', async ({ p }) => {
  await together(p);
  await p.getByRole('button', { name: 'Whiteboard options' }).click(); await p.getByRole('button', { name: 'Lock this pane' }).click();
  await p.locator('.zoom-chip').waitFor(); assert.equal(await p.getByTestId('place-1').count(), 0);
  await p.getByRole('group', { name: 'Quick colours' }).waitFor();
});

step('Together works on a tablet, with as many places as fit', async ({ p, finger, settle }) => {
  await together(p);
  assert.equal(await p.getByRole('button', { name: '4 people' }).isDisabled(), true);
  await finger.down(1, 250, 250); await finger.down(2, 850, 250);
  for (let i = 1; i <= 8; i++) { await finger.move([[1, 250 + i * 15, 250], [2, 850 + i * 15, 250]]); await p.waitForTimeout(16); }
  await finger.up(1); await finger.up(2); await settle(); assert.deepEqual((await colours(p)).sort(), [BLUE, RED].sort());
  await p.getByRole('button', { name: '3 people' }).click(); await p.screenshot({ path: path.join(out, 'm5-writers-tablet.png') });
}, { inches: 'tablet', width: 1280, height: 800 });

step('Two people who start writing are offered a colour each, once', async ({ p, finger, settle }) => {
  const both = async (y) => { await finger.down(1, 200, y); await finger.down(2, 1300, y); for (let i = 1; i <= 8; i++) { await finger.move([[1, 200 + i * 20, y], [2, 1300 + i * 20, y]]); await p.waitForTimeout(12); } await finger.up(1); await finger.up(2); await settle(); };
  await both(250); await p.getByRole('button', { name: 'Give each a colour' }).click(); await p.getByTestId('place-2').waitFor();
  await both(400); assert.deepEqual(await colours(p), [BLUE, BLUE, BLUE, RED]);
  await p.getByRole('button', { name: 'Done' }).click(); await both(500); assert.equal(await p.getByRole('button', { name: 'Give each a colour' }).count(), 0);
});

step('With no account: a lesson is planned, moved with a finger, started and still there after a reload', async ({ p, settle }) => {
  await p.getByRole('button', { name: 'Bright Board home' }).click(); await p.getByRole('button', { name: 'Lessons', exact: true }).click(); await p.getByRole('button', { name: 'New lesson', exact: true }).click();
  await p.getByRole('dialog').getByLabel('Title').fill('Light'); await p.getByRole('button', { name: 'Add and write it' }).click(); await p.getByTestId('plan-total').waitFor();
  const grip = async (n) => { const b = await p.locator('.step-grip').nth(n).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const from = await grip(0), to = await grip(1), cdp = await p.context().newCDPSession(p), touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: from.x, y, id: 1 }] });
  await touch('touchStart', from.y); for (let i = 1; i <= 8; i++) { await touch('touchMove', from.y + ((to.y - from.y) * i) / 8); await p.waitForTimeout(16); } await touch('touchEnd'); await settle();
  assert.deepEqual((await p.locator('.step-words b').allTextContents()).slice(0, 2), ['Explain', 'Starter']);
  await p.getByRole('button', { name: 'Start lesson' }).click(); await p.getByTestId('lesson-bar').getByText('Explain').waitFor();
  await p.reload(); await p.getByTestId('lesson-bar').getByText('Explain').waitFor();
});

step('Together with a keyboard: every control in a place is named and works', async ({ p, settle }) => {
  await together(p);
  await p.getByRole('button', { name: 'Black ink, place 2' }).focus(); await p.keyboard.press('Enter');
  assert.equal(await p.getByRole('button', { name: 'Black ink, place 2' }).getAttribute('aria-pressed'), 'true');
  await p.getByRole('button', { name: 'Eraser, place 1' }).focus(); await p.keyboard.press('Space'); await settle();
  assert.equal(await p.getByRole('button', { name: 'Eraser, place 1' }).getAttribute('aria-pressed'), 'true');
  assert.equal(await p.getByRole('button', { name: 'Eraser, place 2' }).getAttribute('aria-pressed'), 'false');
});

// Each step has a page of its own, so three run at a time.
await Promise.all([0, 1, 2].map(async () => { while (queue.length) await queue.shift()(); }));
await browser.close(); files.close();
if (errors.length) console.log(`  page errors: ${[...new Set(errors)].join(' | ')}`);
const ok = results.filter(Boolean).length;
console.log(`\n${ok}/${results.length} steps passed.`);
process.exit(ok === results.length && !errors.length ? 0 : 1);
