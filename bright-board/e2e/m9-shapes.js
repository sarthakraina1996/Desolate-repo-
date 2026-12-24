// Shapes: draw one yourself and the board corrects it, or choose one of the list and draw that; by pen, by
// touch, by a tap and by keyboard, two people at once, and it is there again after opening.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, startServer, teacherPage, out } from './harness.js';
import { toolbar, openTools } from './toolbar.js';
import { FORM_LIST, FORMS } from '../shared/forms.js';

toolbar.mode = 'simple';
const srv = await startServer('shapes'), browser = await chromium.launch();
const errors = [];
try {
  const { ctx, page } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } });
  srv.page = page; page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && /unique "key"|Invalid|NaN|<path>/.test(m.text()) && errors.push(m.text().slice(0, 200)));
  const panel = page.getByRole('dialog', { name: 'Shapes' }), button = page.locator('[data-shapes-toggle]'), shapes = page.locator('.surface svg.ink > g > :is(path, ellipse)[fill="none"]');
  const drag = async (x1, y1, x2, y2) => { await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 3 }); await page.mouse.move(x2, y2, { steps: 3 }); await page.mouse.up(); };
  const trace = async (pts) => { await page.mouse.move(...pts[0]); await page.mouse.down(); for (const p of pts.slice(1)) await page.mouse.move(...p, { steps: 5 }); await page.mouse.up(); };
  const pick = async (name) => { if (!(await panel.isVisible())) await button.click(); await panel.getByRole('radio', { name, exact: true }).click(); await panel.waitFor({ state: 'hidden' }); };
  const box = (l) => l.evaluate((e) => { const b = e.getBBox(); return [b.width, b.height].map(Math.round); });
  const clear = async () => { await page.keyboard.press('v'); await page.locator('.surface').focus(); await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); await page.waitForFunction(() => !document.querySelector('.surface svg.ink > g > :is(path, ellipse)[fill="none"]')); };

  await srv.step('Shapes gives two choices: draw it yourself, or choose one of the shapes', async () => {
    await page.getByRole('button', { name: 'New board' }).click(); await page.locator('.surface').waitFor();
    assert.equal(await button.count(), 0, 'nothing more on the clean board');
    await openTools(page, 'Write'); await button.click(); await panel.waitFor();
    assert.equal(await panel.getByRole('radio').count(), FORM_LIST.length + 1);
    assert.equal(await panel.getByRole('radio', { name: /Draw it yourself/ }).getAttribute('aria-checked'), 'true');
    for (const h of ['Lines and arrows', 'Flat shapes', 'Solid shapes', 'Signs and symbols']) await panel.getByRole('group', { name: h }).waitFor();
    const [p, b] = [await panel.boundingBox(), await button.boundingBox()]; assert.ok(p.y >= 0 && p.y + p.height <= b.y, 'it covers no tool');
    assert.ok(await panel.evaluate((e) => e.scrollHeight <= e.clientHeight + 1), 'all of it is in view');
    await page.screenshot({ path: path.join(out, 'm9-shapes-panel.png') });
    await page.keyboard.press('Escape'); await panel.waitFor({ state: 'hidden' }); await button.waitFor(); await button.click(); await panel.waitFor(); // Escape closes the panel, not the tray under it
    await page.locator('.tray').getByRole('button', { name: 'Close' }).click(); await panel.waitFor({ state: 'hidden' }); await openTools(page, 'Write'); assert.equal(await panel.count(), 0); await button.click(); await panel.waitFor();
  });
  await srv.step('Drawing yourself: the panel goes, and a circle, a star and a heart are corrected', async () => {
    const ring = (cx, cy, r) => Array.from({ length: 25 }, (_, i) => [cx + r * Math.cos((i / 24.5) * 2 * Math.PI) + (i % 3), cy + r * Math.sin((i / 24.5) * 2 * Math.PI)]);
    await trace(ring(200, 300, 90)); await panel.waitFor({ state: 'hidden' });
    await page.locator('.toast', { hasText: 'Circle straightened' }).waitFor(); assert.equal(await shapes.count(), 1);
    await trace([0, 4, 8, 2, 6, 0].map((i) => [420 + FORMS.star.poly[i][0] * 200 + (i % 3) * 2, 200 + FORMS.star.poly[i][1] * 190]));
    await page.locator('.toast', { hasText: 'Star tidied' }).waitFor(); assert.equal(await shapes.count(), 2);
    const heart = FORMS.heart.draw({ w: 220, h: 200 })[0]; await trace(heart.filter((_, i) => i % 4 === 0).map(([x, y]) => [760 + x, 200 + y]));
    await page.locator('.toast', { hasText: 'Heart tidied' }).waitFor(); assert.equal(await shapes.count(), 3);
    await page.getByRole('button', { name: 'Undo' }).click(); assert.equal(await shapes.count(), 2, 'one Undo brings the drawing back');
    await clear();
  });
  await srv.step('Choosing: the shape follows the pen, keeps its proportions, and stays in the hand', async () => {
    await openTools(page, 'Write'); await pick('Star');
    assert.equal(await button.locator('.form-pic').count(), 1, 'the tool shows which shape it draws');
    await page.mouse.move(200, 200); await page.mouse.down(); await page.mouse.move(300, 280, { steps: 4 });
    const live = await page.locator('path.live').getAttribute('d'); await page.mouse.move(400, 300, { steps: 4 }); assert.notEqual(await page.locator('path.live').getAttribute('d'), live); await page.mouse.up();
    assert.equal(await shapes.count(), 1); const [w, h] = await box(shapes.first()); assert.ok(Math.abs(w / h - FORMS.star.ratio) < 0.03 && Math.abs(w - 200) <= 2, `${w} by ${h}`);
    await drag(700, 200, 850, 350); assert.equal(await shapes.count(), 2, 'a second one straight away');
    await pick('Rectangle'); await drag(200, 450, 500, 600); assert.deepEqual(await box(shapes.nth(2)), [300, 150]);
    await pick('Circle'); await page.mouse.click(800, 520); const c = await box(shapes.nth(3)); assert.ok(c[0] === c[1] && c[0] > 120, 'a tap places one of a good size');
    await clear();
  });
  await srv.step('Every shape in the list can be chosen and drawn', async () => {
    await openTools(page, 'Write');
    for (const [i, f] of FORM_LIST.entries()) { const x = 40 + (i % 13) * 106, y = 90 + Math.floor(i / 13) * 170; await pick(f.name); await drag(x, y + (f.line ? 70 : 0), x + 84, y + (f.line ? 0 : 84 / (f.ratio || f.tap || 1) > 130 ? 130 : 84 / (f.ratio || f.tap || 1))); }
    assert.equal(await shapes.count(), FORM_LIST.length);
    await page.screenshot({ path: path.join(out, 'm9-shapes-all.png') });
  });
  await srv.step('They move, resize and rub out like anything else, and are there again after opening', async () => {
    const at = await shapes.nth(40).boundingBox(); // the star
    await page.getByRole('button', { name: 'Select', exact: true }).click(); await page.mouse.click(at.x + at.width / 2, at.y + 1); await page.getByTestId('pick-bar').waitFor();
    await page.locator('.surface').focus(); await page.keyboard.press('ArrowDown'); const down = await shapes.nth(40).boundingBox(); assert.ok(Math.abs(down.y - at.y - 10) < 1);
    await page.keyboard.press('+'); assert.ok((await shapes.nth(40).boundingBox()).width > at.width * 1.05); await page.keyboard.press('Escape');
    const heart = await shapes.nth(42).boundingBox(); await page.getByRole('button', { name: 'Eraser', exact: true }).click(); await page.mouse.click(heart.x + heart.width / 2, heart.y + heart.height / 2); assert.equal(await shapes.count(), FORM_LIST.length, 'inside a heart there is nothing to rub out');
    await page.mouse.click(heart.x + 2, heart.y + heart.height * 0.3); assert.equal(await shapes.count(), FORM_LIST.length - 1);
    await page.keyboard.press('Control+s'); await page.locator('.toast', { hasText: 'Saved' }).waitFor(); await page.reload(); await page.waitForFunction((n) => document.querySelectorAll('.surface svg.ink > g > :is(path, ellipse)[fill="none"]').length === n, FORM_LIST.length - 1);
    await clear();
  });
  await srv.step('By keyboard: S, S again, the arrows, Enter, and Enter places it', async () => {
    await page.locator('.surface').focus(); await page.keyboard.press('s'); await panel.waitFor(); await page.keyboard.press('s');
    const on = () => page.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.innerText.slice(0, 16)); assert.equal(await on(), FORM_LIST.at(-1).name, 'it starts from the one chosen last');
    const first = await on(); await page.keyboard.press('ArrowRight'); assert.match(await on(), /^Draw it/, 'round to the beginning'); await page.keyboard.press('ArrowRight'); assert.equal(await on(), 'Line'); assert.notEqual(first, 'Line'); await page.keyboard.press('ArrowDown'); const name = await on();
    await page.keyboard.press('Enter'); await panel.waitFor({ state: 'hidden' }); await page.waitForFunction(() => document.activeElement.classList.contains('surface'));
    await page.keyboard.press('Enter'); await page.locator('.surface [role=status]').first().filter({ hasText: `${name} added` }).waitFor(); assert.equal(await shapes.count(), 1);
    await page.keyboard.press('s'); await panel.waitFor(); await page.keyboard.press('Escape'); await panel.waitFor({ state: 'hidden' });
    await clear();
  });
  await srv.step('On an upright tablet, by finger, the list fits and two people draw at once', async () => {
    const t = await browser.newContext({ storageState: await ctx.storageState({ indexedDB: true }), viewport: { width: 800, height: 1280 }, hasTouch: true }), q = await t.newPage(); q.setDefaultTimeout(8000);
    await q.goto(srv.base); await q.getByRole('button', { name: 'New board' }).click(); await q.locator('.surface').waitFor(); await openTools(q, 'Write'); await q.locator('[data-shapes-toggle]').tap(); const p = q.getByRole('dialog', { name: 'Shapes' }); await p.waitFor();
    for (const b of await p.getByRole('radio').all()) { const r = await b.boundingBox(); assert.ok(r.width >= 47.9 && r.height >= 47.9); }
    assert.ok(await p.evaluate((e) => e.scrollWidth <= e.clientWidth)); await q.screenshot({ path: path.join(out, 'm9-shapes-tablet.png') });
    await p.getByRole('radio', { name: 'Heart' }).tap(); await p.waitFor({ state: 'hidden' });
    const cdp = await t.newCDPSession(q), fingers = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    const drawn = (n) => q.waitForFunction((k) => document.querySelectorAll('.surface svg.ink > g > path[fill="none"]').length === k, n);
    await fingers('touchStart', [120, 300]); await fingers('touchMove', [180, 340]); await fingers('touchMove', [240, 400]); await fingers('touchEnd'); await drawn(1);
    await q.setViewportSize({ width: 1600, height: 1000 }); await q.locator('.tray').getByRole('button', { name: 'More', exact: true }).click(); await q.getByRole('button', { name: 'Together' }).click(); await q.getByTestId('place-1').waitFor();
    await fingers('touchStart', [240, 300]); await fingers('touchMove', [300, 360]);
    await fingers('touchStart', [300, 360], [1200, 300]); await fingers('touchMove', [360, 420], [1260, 350]); await fingers('touchMove', [400, 460], [1330, 420]); await fingers('touchEnd');
    await drawn(3); await t.close();
  });
  await srv.step('No fault on the page', async () => assert.deepEqual(errors, []));
} finally { await browser.close(); srv.finish('m9-shapes-results.json'); }
process.exit();
