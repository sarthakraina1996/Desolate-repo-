// The clean board, as a person first meets it: a pen, an eraser, a colour, and B. Everything else is
// one press of B and one group away, at every width, with a finger, a mouse or the keys alone.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, startServer, teacherPage, memberPage, out } from './harness.js';
import { toolbar, openTools } from './toolbar.js';

toolbar.mode = 'simple';
const srv = await startServer('simple'), browser = await chromium.launch();
const errors = [];
try {
  const { ctx, page } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } });
  srv.page = page; page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  const dock = page.getByRole('navigation', { name: 'Board tools' }), menu = page.locator('.launcher-menu');
  const names = (l) => l.locator('button:visible').evaluateAll((b) => b.map((e) => (e.getAttribute('aria-label') || e.innerText).split(',')[0].split('\n')[0].trim()));
  const strokes = () => page.locator('.surface svg.ink path[fill]').count();
  const draw = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 120, y + 40, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(120); };

  await srv.step('Home has one board to write on and two ways in, not a wall of choices', async () => {
    assert.deepEqual(await names(page.locator('.page-head, .topbar, main header').first()), ['Open a file', 'New board']);
    assert.equal(await page.getByText('Ready for a lesson').count(), 0);
    await page.getByRole('button', { name: 'New board' }).click();
    await dock.waitFor();
  });
  await srv.step('A new board shows a pen, an eraser, one more tool, the colour and Undo', async () => {
    assert.deepEqual(await names(dock), ['Pen', 'Eraser', 'Select', 'Colour', 'Undo']);
    assert.ok((await page.locator('.board-top button:visible').count()) <= 2, 'the way home and how it is saved');
    for (const gone of ['Share', 'Split', 'Live studio', 'More', 'Insert', 'Astra']) assert.equal(await page.locator('.board-top, .dock').getByRole('button', { name: gone, exact: true }).count(), 0, gone);
    await page.getByText('Everything else is in here').waitFor();
    await page.screenshot({ path: path.join(out, 'm6-01-clean.png') });
    await draw(500, 300);
    assert.equal(await strokes(), 1);
    assert.equal(await page.getByText('Everything else is in here').count(), 0, 'the hint goes with the first stroke');
  });
  await srv.step('B asks what you need, and each group opens its own tools', async () => {
    await openTools(page);
    await page.getByRole('heading', { name: 'What do you need?' }).waitFor();
    assert.deepEqual(await menu.locator('.cat b').allTextContents(), ['Write', 'Insert', 'Maths', 'Class', 'Board', 'Astra']);
    await page.waitForTimeout(250); await page.screenshot({ path: path.join(out, 'm6-02-b.png') });
    const inside = {};
    for (const g of ['Write', 'Insert', 'Maths', 'Class', 'Board', 'Astra']) {
      await menu.locator('.cat').filter({ hasText: new RegExp(`^${g}`) }).click();
      inside[g] = await menu.locator('.tile').allInnerTexts();
      await menu.getByRole('button', { name: `${g}: back to all groups` }).click();
    }
    assert.ok(Object.values(inside).every((x) => x.length >= 5 && x.length <= 11), JSON.stringify(inside));
    const all = Object.values(inside).flat();
    assert.equal(new Set(all).size, all.length, 'nothing is in two places');
    // Everything the full toolbar and its menu offer is somewhere under B.
    for (const t of ['Highlight', 'Shapes', 'Text', 'Together', 'File', 'Look up', 'Cut out', 'Calculator', 'Ruler', 'Lesson plan', 'Timer', 'Live studio', 'Split', 'Background', 'All pages', 'Save and share', 'Display', 'Keyboard', 'Ask Astra']) assert.ok(all.includes(t), t);
    await page.keyboard.press('Escape'); assert.equal(await menu.count(), 0);
  });
  await srv.step('What you pick stays in reach: it takes the third place beside the pen', async () => {
    await (await openTools(page, 'Write')).getByRole('button', { name: 'Highlight' }).click();
    assert.equal(await menu.count(), 0, 'and B gets out of the way');
    assert.deepEqual(await names(dock), ['Pen', 'Eraser', 'Highlight', 'Colour', 'Undo']);
    assert.equal(await dock.getByRole('button', { name: 'Highlight' }).getAttribute('aria-pressed'), 'true');
    await draw(500, 400); assert.equal(await strokes(), 2);
    await dock.getByRole('button', { name: 'Undo' }).click(); assert.equal(await strokes(), 1);
    await dock.getByRole('button', { name: 'Redo' }).click(); assert.equal(await strokes(), 2);
    await dock.getByRole('button', { name: 'Pen' }).click();
    assert.ok((await names(dock)).includes('Highlight'), 'it is still there for next time');
  });
  await srv.step('Pages, paper, split and saving come from B', async () => {
    await (await openTools(page, 'Board')).getByRole('button', { name: 'New page' }).click();
    await page.locator('.dock-page').getByText('2 of 2').waitFor();
    await (await openTools(page, 'Board')).getByRole('button', { name: 'Background' }).click();
    await page.getByRole('radio', { name: 'Midnight' }).click(); await page.getByRole('button', { name: 'Close board background' }).click();
    const seen = await page.locator('.title-input').evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e.closest('.top-left')).backgroundColor].map((c) => c.match(/[\d.]+/g).slice(0, 3).reduce((n, v) => n + Number(v), 0)));
    assert.ok(Math.abs(seen[0] - seen[1]) > 380, `the name can be read on dark paper: ${seen}`);
    await page.waitForTimeout(250); await page.screenshot({ path: path.join(out, 'm6-03-midnight.png') });
    await (await openTools(page, 'Board')).getByRole('button', { name: 'Save and share' }).click();
    await page.locator('.save-screen').waitFor(); await page.keyboard.press('Escape');
    await (await openTools(page, 'Insert')).getByRole('button', { name: 'Whiteboard' }).click();
    await page.locator('.pane').nth(1).waitFor();
    assert.ok(await page.locator('.board-top:not(.calm)').count(), 'side by side, the panes have the bar above them');
    await page.waitForTimeout(250); await page.screenshot({ path: path.join(out, 'm6-04-split.png') });
  });
  await srv.step('The zoom shows only when it matters', async () => {
    await page.getByRole('button', { name: 'Bright Board home' }).click(); await page.getByRole('button', { name: 'New board' }).click(); await dock.waitFor();
    assert.equal(await page.locator('.zoom-chip').count(), 0);
    await page.mouse.move(700, 400); await page.keyboard.down('Control'); await page.mouse.wheel(0, -300); await page.keyboard.up('Control');
    await page.locator('.zoom-chip').waitFor();
    await page.locator('[data-zoom]').click(); await page.locator('.zoom-chip').waitFor({ state: 'detached' });
  });
  await srv.step('B, the tools and the name keep clear of each other from a small tablet to a panel', async () => {
    const bad = [];
    for (const [w, h] of [[600, 960], [768, 1024], [800, 1280], [960, 540], [1024, 768], [1280, 800], [1366, 768], [1920, 1080], [2560, 1440]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(150);
      const gap = await page.evaluate(() => {
        const at = [...document.querySelectorAll('.launcher, .dock-card, .board-top .top-left')].map((e) => e.getBoundingClientRect()).filter((r) => r.width); let least = Infinity;
        at.forEach((a, i) => { least = Math.min(least, a.left, innerWidth - a.right, a.top, innerHeight - a.bottom); for (const b of at.slice(i + 1)) least = Math.min(least, Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom)); });
        return least;
      });
      if (gap < 4) bad.push([w, h, gap]);
      await openTools(page); const m = await menu.boundingBox(); if (m.x < 0 || m.y < 0 || m.x + m.width > w || m.y + m.height > h) bad.push([w, h, 'menu', m]);
      await page.keyboard.press('Escape');
    }
    assert.deepEqual(bad, []);
    await page.setViewportSize({ width: 1440, height: 900 });
  });
  await srv.step('The full toolbar is a choice, kept on this display, and one press back', async () => {
    await (await openTools(page, 'Board')).getByRole('button', { name: 'Full toolbar' }).click();
    await page.getByRole('button', { name: 'Split', exact: true }).waitFor(); await dock.getByRole('button', { name: 'Maths' }).waitFor();
    await page.reload(); await dock.getByRole('button', { name: 'Insert' }).click();
    assert.ok((await menu.locator('.tile').allInnerTexts()).includes('File'), 'its Insert opens that group at once');
    await page.keyboard.press('Escape');
    await (await openTools(page, 'Board')).getByRole('button', { name: 'Full toolbar' }).click();
    assert.equal(await page.getByRole('button', { name: 'Split', exact: true }).count(), 0);
  });
  await srv.step('With the keys alone: B, a group, a tool, and back to the board', async () => {
    const focused = () => page.evaluate(() => { const e = document.activeElement; return (e.getAttribute('aria-label') || e.innerText || '').split('\n')[0]; });
    await page.locator('.launcher').focus(); await page.keyboard.press('Enter');
    assert.equal(await focused(), 'Write');
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); assert.equal(await focused(), 'Maths'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => /^Maths: back/.test(document.activeElement.getAttribute('aria-label') || ''));
    await page.keyboard.press('Escape'); assert.match(await focused(), /^Bright Board tools/);
  });
  await srv.step('A student’s B has no lesson plans, and no Astra it may not use', async () => {
    const { page: s, ctx: c } = await memberPage(srv, browser, { email: 'asha@e2e.test', displayName: 'Asha Rao', memberId: 'S-1', group: '7B' });
    assert.equal(await s.getByRole('button', { name: 'Lessons', exact: true }).count(), 0);
    if (await s.getByRole('button', { name: 'New board' }).count()) {
      await s.getByRole('button', { name: 'New board' }).click(); await s.locator('.dock').waitFor();
      assert.ok(!(await (await openTools(s, 'Class')).locator('.tile').allInnerTexts()).includes('Lesson plan'));
    }
    await s.goto(`${srv.base}/lessons`); await s.waitForTimeout(400); assert.equal(await s.getByRole('button', { name: 'New lesson' }).count(), 0);
    await c.close();
  });
  await srv.step('Nothing broke on the way', async () => { assert.deepEqual(errors, []); });
  await ctx.close();
} finally { await browser.close(); srv.finish('m6-simple-results.json'); process.exit(); }
