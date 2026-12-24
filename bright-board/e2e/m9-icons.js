// The picture icons: every tool behind B has its own, each answers a pointer, a finger, the keyboard and being
// chosen with one short movement, nothing moves by itself, and "reduce motion" stops it all.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, startServer, teacherPage, out } from './harness.js';
import { toolbar, openTools } from './toolbar.js';

toolbar.mode = 'simple';
const srv = await startServer('icons'), browser = await chromium.launch();
const errors = [], GROUPS = ['Write', 'Insert', 'Maths', 'Science', 'Activities', 'Class', 'Board', 'Astra'];
// Every movement of a picture that starts is written down, so that a slow computer cannot miss one.
const watch = () => { if (window.__moves) return; window.__moves = []; addEventListener('animationstart', (e) => { if (e.animationName.startsWith('pic-')) window.__moves.push(e.target); }, true); };
const forget = (page) => page.evaluate(() => { window.__moves.length = 0; });
const count = (l) => l.evaluate((e) => window.__moves.filter((t) => e.contains(t)).length);
const moves = async (page, l, act) => { await forget(page); await act(); const until = Date.now() + 5000; let n = 0; while (!(n = await count(l)) && Date.now() < until) await page.waitForTimeout(50); return n; };
// Points at a tool; on a touch panel, which knows no pointing, a finger goes down on it.
const point = async (page, l) => (await page.evaluate(() => matchMedia('(hover: hover)').matches) ? l.hover() : l.dispatchEvent('pointerdown', { pointerType: 'touch', bubbles: true }));
const still = async (page) => { await page.mouse.move(720, 40); await page.waitForFunction(() => !document.getAnimations().some((a) => a.animationName?.startsWith('pic-') && a.playState === 'running')); };
try {
  const { ctx, page } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } });
  srv.page = page; page.setDefaultTimeout(8000); await ctx.addInitScript(watch); await page.evaluate(watch);
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && /unique "key"|Invalid|NaN/.test(m.text()) && errors.push(m.text().slice(0, 200)));

  await srv.step('The start page and its menu have pictures, and they rest until someone points at one', async () => {
    assert.equal(await page.locator('.start .pic').count(), 5);
    for (const b of await page.locator('.side-item').all()) assert.equal(await b.locator('.pic').count(), 1, await b.innerText());
    await still(page);
    const files = page.getByRole('button', { name: 'Open a file' });
    assert.ok(await moves(page, files, () => point(page, files)) > 0, 'it answers the pointer');
    assert.equal(await count(page.getByRole('button', { name: 'Experiments' })), 0, 'and only the one pointed at');
    await page.waitForTimeout(700); await forget(page); await page.waitForTimeout(1000); assert.equal(await count(files), 0, 'once, though the pointer is still there');
  });
  await srv.step('Every tool behind B has a picture of its own, and a movement', async () => {
    await page.getByRole('button', { name: 'New board' }).click(); await page.locator('.surface').waitFor();
    const menu = await openTools(page); assert.equal(await menu.locator('.cat .pic').count(), GROUPS.length); await page.screenshot({ path: path.join(out, 'm9-b.png') }); await page.keyboard.press('Escape');
    for (const g of GROUPS) {
      const t = await openTools(page, g), tools = await t.locator('.tool:visible').evaluateAll((b) => b.map((e) => [e.innerText.trim(), e.querySelector('.pic')?.dataset.pic, e.querySelectorAll('.pic .mv').length]));
      const own = tools.filter(([n]) => !['Close', 'More', 'Colour', '4 px'].includes(n));
      assert.ok(own.every(([, p, m]) => p && m > 0), `${g}: ${JSON.stringify(own)}`); assert.equal(new Set(own.map((x) => x[1])).size, own.length, `${g}: no two alike`);
    }
  });
  await srv.step('The chosen tool stands on a pale tile with a blue line, and the pen carries the ink in the hand', async () => {
    const t = await openTools(page, 'Write'), pen = t.getByRole('button', { name: 'Pen', exact: true }), eraser = t.getByRole('button', { name: 'Eraser' });
    const look = async (l) => (await page.waitForTimeout(250), l).evaluate((e) => ({ tile: getComputedStyle(e).backgroundColor, line: getComputedStyle(e.querySelector('.pic')).stroke, ink: e.querySelector('.pic-ink') && getComputedStyle(e.querySelector('.pic-ink')).fill }));
    assert.equal((await look(pen)).tile, 'rgb(232, 239, 255)'); assert.equal((await look(pen)).line, 'rgb(35, 79, 202)'); assert.notEqual((await look(eraser)).tile, 'rgb(232, 239, 255)');
    const before = (await look(pen)).ink; await t.getByRole('button', { name: /Red ink/ }).click(); const after = (await look(pen)).ink;
    assert.notEqual(after, before); assert.equal(after, 'rgb(201, 32, 38)');
    await still(page); assert.ok(await moves(page, eraser, async () => { await eraser.focus(); await page.keyboard.press('Enter'); }) > 0, 'choosing it by keyboard moves it');
    assert.equal((await look(eraser)).tile, 'rgb(232, 239, 255)'); await pen.click(); await still(page);
  });
  await srv.step('The small line icons answer too: a mouse, and a finger', async () => {
    const t = await openTools(page, 'Write'), close = t.getByRole('button', { name: 'Put the tools away' }).or(t.locator('.put-away')).first();
    assert.ok(await moves(page, close, () => point(page, close)) > 0, 'Close moves when pointed at'); await page.waitForTimeout(500); await still(page);
    const width = t.getByRole('button', { name: /^Stroke width/ }); assert.ok(await moves(page, width, () => point(page, width)) > 0, 'and the line of the stroke width');
    const loose = await page.locator('button:visible svg.icon:not(.mv)').count(); assert.equal(loose, 0, 'every one of them has a movement');
  });
  await srv.step('On a dark board the pictures stay clear of the dark bar', async () => {
    const t = await openTools(page, 'Board'); await t.getByRole('button', { name: 'Background' }).click();
    await page.getByRole('radio', { name: 'Midnight' }).click(); await page.getByRole('button', { name: 'Close board background' }).click();
    const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    for (const g of GROUPS) {
      const tray = await openTools(page, g), bar = await tray.evaluate((e) => getComputedStyle(e).backgroundColor);
      const best = await tray.locator('.pic').evaluateAll((s) => s.map((e) => [e.dataset.pic, [...e.querySelectorAll('path, rect, circle')].flatMap((x) => { const c = getComputedStyle(x); return [c.fill, c.stroke].filter((v) => v.startsWith('rgb')); })]));
      for (const [name, colours] of best) { const r = Math.max(...colours.map((c) => (lum(c) + 0.05) / (lum(bar) + 0.05))); assert.ok(r >= 3, `${name} is ${r.toFixed(1)} to 1 on the dark bar`); }
    }
    await openTools(page, 'Activities'); await page.waitForTimeout(700); await page.screenshot({ path: path.join(out, 'm9-dark.png') });
  });
  await srv.step('In a lesson plan, choosing what a part is moves its picture', async () => {
    await page.goto(new URL('/lessons', page.url()).href); await page.getByRole('button', { name: 'New lesson', exact: true }).click();
    await page.getByLabel('Title').fill('Pollination'); await page.getByRole('button', { name: 'Add and write it' }).click();
    await page.locator('.step-open').nth(1).click(); const row = page.locator('.step-open').nth(2); assert.ok(await moves(page, row, async () => { await row.focus(); await page.keyboard.press('Enter'); }) > 0, 'choosing it in the list'); await page.getByRole('button', { name: 'In pairs, change what it is' }).click(); const kind = page.getByRole('menuitemradio', { name: 'Quick quiz' }); assert.ok(await moves(page, kind, () => point(page, kind)) > 0, 'and in the menu'); await kind.click(); await still(page); await page.screenshot({ path: path.join(out, 'm9-plan.png') });
  });
  const state = await ctx.storageState();
  await srv.step('A finger sets a picture off as it touches it', async () => {
    const c = await browser.newContext({ storageState: state, viewport: { width: 1280, height: 800 }, hasTouch: true, isMobile: true }), p = await c.newPage(); await p.goto(new URL('/', page.url()).href);
    const item = p.locator('.side-item').filter({ hasText: 'Templates' }); await item.waitFor(); const box = await item.boundingBox();
    const seen = p.evaluate(() => new Promise((done) => { document.addEventListener('animationstart', (e) => e.target.closest('.side-item')?.innerText.includes('Templates') && done(e.animationName)); setTimeout(() => done(null), 4000); }));
    await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); assert.match(String(await seen), /^pic-/); await c.close();
  });
  await srv.step('With “reduce motion” on, nothing moves', async () => {
    const c = await browser.newContext({ storageState: state, viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }), p = await c.newPage(); await p.goto(new URL('/', page.url()).href);
    const b = p.getByRole('button', { name: 'Open a file' }); await point(p, b); await p.waitForTimeout(120); assert.equal(await b.evaluate((e) => e.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length), 0); await c.close();
  });
  await srv.step('Nothing broke on the way', () => assert.deepEqual(errors, []));
} finally { await browser.close(); srv.finish('m9-icons-results.json'); process.exit(); }
