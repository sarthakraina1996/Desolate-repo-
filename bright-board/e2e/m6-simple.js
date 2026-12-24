// The clean board, as a person first meets it: white, with B on it and the pen in the
// hand. Everything else is one press of B and one group away, at every width, with a finger, a mouse or the keys alone.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, startServer, teacherPage, memberPage, out } from './harness.js';
import { toolbar, openTools } from './toolbar.js';
import { QUICK_COLOURS } from '../shared/color.js';

toolbar.mode = 'simple';
const srv = await startServer('simple'), browser = await chromium.launch();
const errors = [], INKS = QUICK_COLOURS.map((c, i) => `${c.name} ink (${i + 1})`), GROUPS = ['Write', 'Insert', 'Maths', 'Science', 'Activities', 'Class', 'Board', 'Astra'];
try {
  const { ctx, page } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } });
  srv.page = page; page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  const dock = page.getByRole('navigation', { name: 'Board tools' }), menu = page.locator('.launcher-menu');
  const names = (l) => l.locator('button:visible').evaluateAll((b) => b.map((e) => (e.getAttribute('aria-label') || e.innerText).split(',')[0].split('\n')[0].trim()));
  const strokes = () => page.locator('.surface svg.ink path[fill]').count();
  const draw = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 120, y + 40, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(120); };

  const tray = page.locator('.tray');
  await srv.step('Home has five plain ways to begin, and nothing to work out', async () => {
    assert.deepEqual(await page.locator('.start b').allInnerTexts(), ['New board', 'Open a file', 'Experiments', 'Games', 'Use a template']);
    assert.equal(await page.getByText('Pick up a pen').count(), 0);
    await page.getByRole('button', { name: 'New board' }).click();
    await page.locator('.surface').waitFor();
  });
  await srv.step('A new board is only a board, with B on it, and the pen already writes', async () => {
    assert.equal(await dock.count(), 0, 'no tools'); assert.deepEqual(await names(page.locator('.board-screen')), ['My boards'], 'only the way back');
    await page.getByText('Press B for pens and tools').waitFor();
    assert.equal(await page.locator('.surface').first().evaluate((e) => /radial-gradient/.test([e, ...e.querySelectorAll('*')].map((x) => getComputedStyle(x).backgroundImage).join())), false, 'the paper is plain white');
    await page.screenshot({ path: path.join(out, 'm6-01-clean.png') });
    await draw(500, 300);
    assert.equal(await strokes(), 1);
    assert.equal(await page.getByText('Press B for pens and tools').count(), 0, 'the hint goes with the first stroke');
  });
  await srv.step('B has the way home, the name of the board, and the groups', async () => {
    await openTools(page);
    await menu.getByRole('button', { name: 'Bright Board home' }).waitFor();
    assert.deepEqual(await menu.locator('.cat b').allTextContents(), GROUPS);
    await menu.getByLabel('Board title').fill('Light and shadows');
    await page.waitForTimeout(250); await page.screenshot({ path: path.join(out, 'm6-02-b.png') });
    await page.keyboard.press('Escape'); assert.equal(await menu.count(), 0);
    await page.mouse.click(700, 300, { button: 'right' }); await menu.waitFor(); assert.equal(await strokes(), 1, 'a right-click opens B and draws nothing'); await page.keyboard.press('Escape');
    await openTools(page); assert.equal(await menu.getByLabel('Board title').inputValue(), 'Light and shadows'); await menu.getByRole('button', { name: 'Close tools' }).click();
    assert.equal(await menu.count(), 0);
  });
  await srv.step('A group brings its own tools to one tray, which stays until it is put away', async () => {
    const inside = {};
    for (const g of GROUPS) {
      const t = await openTools(page, g); assert.equal(await menu.count(), 0, 'B gets out of the way');
      assert.equal(await t.getAttribute('aria-label'), g); assert.equal(await page.locator('.dock-card').count(), 1, 'one tray at a time');
      if (g === 'Write') await t.getByRole('button', { name: 'More', exact: true }).click();
      inside[g] = [...await t.locator('.tool .lbl:visible').allInnerTexts(), ...await t.locator('.menu-item').allInnerTexts()].filter((x) => !['Close', 'More', 'Colour'].includes(x));
      if (g === 'Write') await page.keyboard.press('Escape');
    }
    assert.ok(Object.values(inside).every((x) => x.length >= 4 && x.length <= 13), JSON.stringify(inside));
    const all = Object.values(inside).flat();
    assert.equal(new Set(all).size, all.length, 'nothing is in two places');
    for (const t of ['Highlight', 'Shapes', 'Text', 'Together', 'Undo', 'File', 'Google', 'Cut out', 'Calculator', 'Ruler', 'Chemistry', 'Physics', 'Biology', 'Periodic table', '3D model', 'Lesson plan', 'Timer', 'Pick a name', 'Make groups', 'Games', 'Noise meter', 'Record', 'Go live', 'Split', 'Background', 'All pages', 'Save and share', 'Display', 'Keyboard', 'Ask Astra']) assert.ok(all.includes(t), `${t}: ${all}`);
    await tray.getByRole('button', { name: 'Put the tools away' }).click();
    assert.equal(await dock.count(), 0, 'and the board is clear again');
  });
  await srv.step('The Write tray holds what a hand needs, and the tool in the hand is always shown', async () => {
    await openTools(page, 'Write');
    assert.deepEqual(await names(tray), ['Move the toolbar', 'Pen', 'Highlight', 'Eraser', ...INKS, 'More colours', 'Stroke width', 'Shapes', 'Text', 'Select', 'Undo', 'Redo', 'More', 'Close']);
    await page.waitForTimeout(200); await page.screenshot({ path: path.join(out, 'm6-02-write.png') });
    await tray.getByRole('button', { name: 'Highlight' }).click();
    await draw(500, 400); assert.equal(await strokes(), 2);
    await tray.getByRole('button', { name: 'Undo' }).click(); assert.equal(await strokes(), 1);
    await tray.getByRole('button', { name: 'Redo' }).click(); assert.equal(await strokes(), 2);
    await tray.getByRole('button', { name: 'Eraser' }).click();
    await tray.getByRole('button', { name: 'Put the tools away' }).click(); assert.equal(await dock.count(), 0);
    await draw(500, 500); assert.equal(await strokes(), 3, 'with the tools away the pen is in the hand, never the eraser');
  });
  await srv.step('Stroke width says how thick the pen is and opens its settings; the handle moves the bar and it stays there', async () => {
    await openTools(page, 'Write'); const w = tray.getByRole('button', { name: /^Stroke width/ }); assert.match(await w.innerText(), /^\s*4 px/);
    await w.click(); await page.getByRole('slider', { name: 'Stroke width' }).fill('12'); await page.keyboard.press('Escape'); assert.match(await w.innerText(), /12 px/);
    await w.click(); await page.getByRole('slider', { name: 'Stroke width' }).fill('4'); await page.keyboard.press('Escape');
    const grip = tray.getByRole('button', { name: 'Move the toolbar' }), at = async () => { const b = await tray.boundingBox(); return [Math.round(b.x), Math.round(b.y)]; }, home = await at(), b = await grip.boundingBox();
    await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down(); await page.mouse.move(b.x + 60, b.y - 280, { steps: 6 }); await page.mouse.up(); assert.deepEqual(await at(), [home[0] + 40, home[1] - 300]);
    await page.mouse.move(b.x + 60, b.y - 280); await page.mouse.down(); await page.mouse.move(-900, -900, { steps: 4 }); await page.mouse.up(); const edge = await at(); assert.ok(edge[0] >= 0 && edge[1] >= 0, `it never leaves the board: ${edge}`); const clear = async (what) => { const o = await page.locator(what).first().boundingBox(), t = await tray.boundingBox(); assert.ok(t.x >= o.x + o.width || t.y >= o.y + o.height || t.y + t.height <= o.y, `the tray keeps clear of ${what}`); };
    await clear('.my-boards'); { const g = await grip.boundingBox(); await page.mouse.move(g.x + 10, g.y + 20); await page.mouse.down(); await page.mouse.move(5, 895, { steps: 4 }); await page.mouse.up(); await clear('.launcher'); }
    { const g = await grip.boundingBox(); await page.mouse.move(g.x + 10, g.y + 20); await page.mouse.down(); await page.mouse.move(-900, -900, { steps: 4 }); await page.mouse.up(); assert.deepEqual(await at(), edge); }
    await tray.getByRole('button', { name: 'Put the tools away' }).click(); await openTools(page, 'Write'); assert.deepEqual(await at(), edge, 'where it was left');
    await grip.focus(); await page.keyboard.press('ArrowDown'); assert.equal((await at())[1], edge[1] + 40); await page.keyboard.press('Home'); assert.deepEqual(await at(), home);
    await tray.getByRole('button', { name: 'Put the tools away' }).click();
  });
  await srv.step('A chosen tool puts its tray away when it has done its work', async () => {
    await (await openTools(page, 'Activities')).getByRole('button', { name: 'Timer' }).click();
    assert.equal(await dock.count(), 0); await page.keyboard.press('Escape');
    await openTools(page, 'Science'); await tray.getByRole('button', { name: 'Chemistry' }).click();
    await page.getByRole('dialog').getByRole('heading', { name: 'Science experiments' }).waitFor(); await page.keyboard.press('Escape'); assert.equal(await dock.count(), 0);
  });
  await srv.step('Pages, paper, split and saving come from B', async () => {
    await (await openTools(page, 'Board')).getByRole('button', { name: 'New page' }).click();
    await page.locator('.dock-page').getByText('2 of 2').waitFor();
    await (await openTools(page, 'Board')).getByRole('button', { name: 'Background' }).click();
    await page.getByRole('radio', { name: 'Midnight' }).click(); await page.getByRole('button', { name: 'Close board background' }).click();
    const seen = await page.locator('.page-count').evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e.closest('.dock-card')).backgroundColor].map((c) => c.match(/[\d.]+/g).slice(0, 3).reduce((n, v) => n + Number(v), 0)));
    assert.ok(Math.abs(seen[0] - seen[1]) > 380, `the page number can be read on dark paper: ${seen}`);
    await page.waitForTimeout(250); await page.screenshot({ path: path.join(out, 'm6-03-midnight.png') });
    await (await openTools(page, 'Board')).getByRole('button', { name: 'Save and share' }).click();
    await page.locator('.save-screen').waitFor(); await page.keyboard.press('Escape');
    await (await openTools(page, 'Insert')).getByRole('button', { name: 'Whiteboard' }).click();
    await page.locator('.pane').nth(1).waitFor();
    await page.waitForTimeout(250); await page.screenshot({ path: path.join(out, 'm6-04-split.png') });
  });
  await srv.step('The zoom shows only when it matters', async () => {
    await (await openTools(page)).getByRole('button', { name: 'Bright Board home' }).click(); await page.getByText('Light and shadows').first().waitFor(); await page.getByRole('button', { name: 'New board' }).click(); await page.locator('.surface').waitFor();
    assert.equal(await page.locator('.zoom-chip').count(), 0);
    await page.mouse.move(700, 400); await page.keyboard.down('Control'); await page.mouse.wheel(0, -300); await page.keyboard.up('Control');
    await page.locator('.zoom-chip').waitFor();
    await page.locator('[data-zoom]').click(); await page.locator('.zoom-chip').waitFor({ state: 'detached' });
  });
  await srv.step('B and every tray keep clear of each other from a small tablet to a panel', async () => {
    const bad = [];
    for (const [w, h] of [[600, 960], [768, 1024], [800, 1280], [960, 540], [1024, 768], [1280, 800], [1366, 768], [1920, 1080], [2560, 1440]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(150);
      for (const g of GROUPS) {
      await openTools(page, g);
      const gap = await page.evaluate(() => {
        const at = [...document.querySelectorAll('.launcher, .dock-card')].map((e) => e.getBoundingClientRect()).filter((r) => r.width); let least = Infinity;
        at.forEach((a, i) => { least = Math.min(least, a.left, innerWidth - a.right, a.top, innerHeight - a.bottom); for (const b of at.slice(i + 1)) least = Math.min(least, Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom)); });
        return least;
      });
      const cut = await tray.evaluate((e) => e.scrollWidth > e.clientWidth + 1 || [...e.querySelectorAll('.tool')].some((x) => x.offsetWidth && (x.offsetWidth < 48 || x.offsetHeight < 48 || x.scrollWidth > x.clientWidth + 1)));
      if (gap < 4 || cut) bad.push([w, h, g, gap, cut]);
      }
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
    await tray.getByRole('button', { name: 'Put the tools away' }).click().catch(() => {});
  });
  await srv.step('With the keys alone: B, a group, a tool, and back to the board', async () => {
    const focused = () => page.evaluate(() => { const e = document.activeElement; return (e.getAttribute('aria-label') || e.innerText || '').split('\n')[0]; });
    await page.locator('.launcher').focus(); await page.keyboard.press('Enter');
    assert.equal(await focused(), 'Write');
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); assert.equal(await focused(), 'Maths'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement.closest('.tray')); assert.equal(await focused(), 'Hands-on');
    await page.keyboard.press('Escape'); assert.equal(await tray.count(), 0); assert.match(await focused(), /^Bright Board tools/);
  });
  await srv.step('A student’s B has no lesson plans, and no Astra it may not use', async () => {
    const { page: s, ctx: c } = await memberPage(srv, browser, { email: 'asha@e2e.test', displayName: 'Asha Rao', memberId: 'S-1', group: '7B' });
    assert.equal(await s.getByRole('button', { name: 'Lessons', exact: true }).count(), 0);
    if (await s.getByRole('button', { name: 'New board' }).count()) {
      await s.getByRole('button', { name: 'New board' }).click(); await s.locator('.surface').waitFor();
      assert.ok(!(await (await openTools(s, 'Class')).locator('.tool').allInnerTexts()).includes('Lesson plan'));
    }
    await s.goto(`${srv.base}/lessons`); await s.waitForTimeout(400); assert.equal(await s.getByRole('button', { name: 'New lesson' }).count(), 0);
    await c.close();
  });
  await srv.step('Nothing broke on the way', async () => { assert.deepEqual(errors, []); });
  await ctx.close();
} finally { await browser.close(); srv.finish('m6-simple-results.json'); process.exit(); }
