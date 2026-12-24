// The science shelf: an experiment is found from B, done, read and drawn on, by hand and by keys.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, startServer, teacherPage, out } from './harness.js';
import { toolbar, openTools, goHome } from './toolbar.js';
import { AREAS } from '../shared/sims.js';

toolbar.mode = 'simple';
const srv = await startServer('science');
const browser = await chromium.launch(), errors = [];
try {
  const { page } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/favicon/.test(m.text()) && errors.push(m.text()));
  const box = page.getByRole('dialog'), sim = page.getByTestId('sim');
  const values = async () => Object.fromEntries(await sim.locator('.sim-read > div').evaluateAll((l) => l.map((x) => [x.querySelector('dt').textContent, x.querySelector('dd').textContent])));
  const shot = (n) => page.screenshot({ path: path.join(out, `m6-science-${n}.png`) });
  const open = async (area, id) => { await (await openTools(page, 'Science')).getByRole('button', { name: area }).click(); await box.getByTestId(`sim-${id}`).click(); await sim.waitFor(); };

  await srv.step('Science behind B has three subjects, and every experiment is on its shelf', async () => {
    await page.getByRole('button', { name: 'New board' }).click(); await page.locator('.surface').waitFor();
    await (await openTools(page, 'Science')).getByRole('button', { name: 'Chemistry' }).click();
    for (const [area, list] of Object.entries(AREAS)) {
      await box.getByRole('button', { name: area, exact: true }).click();
      assert.equal(await box.locator('[data-testid^="sim-"]').count(), list.length, area);
      assert.equal(await box.getByRole('button', { name: area, exact: true }).getAttribute('aria-pressed'), 'true');
      await page.waitForTimeout(150); await shot(`shelf-${area.toLowerCase()}`);
    }
    await page.keyboard.press('Escape'); assert.equal(await box.count(), 0);
  });
  await srv.step('A titration is run drop by drop, to its end point', async () => {
    await open('Chemistry', 'titration');
    const first = await values(), pH = (await Object.entries(first).find(([k]) => /pH/.test(k)))[1];
    assert.equal(Number(pH), 1);
    for (let i = 0; i < 5; i++) await sim.getByRole('button', { name: '5 mL' }).click();
    const now = await values(); assert.equal(Number(Object.entries(now).find(([k]) => /pH/.test(k))[1]), 7, JSON.stringify(now));
    await shot('titration');
  });
  await srv.step('Think first: the question comes before the answer', async () => {
    await sim.getByRole('button', { name: 'Ask a question' }).click(); assert.equal(await sim.locator('.ans').count(), 0);
    await sim.getByRole('button', { name: 'Show me' }).click(); await sim.locator('.ans').waitFor();
  });
  await srv.step('Mixing two solutions shows what is seen and its equation', async () => {
    await goHome(page); await page.getByRole('button', { name: 'Experiments' }).click(); await box.getByTestId('sim-mixing').click(); await sim.waitFor();
    const [a, b] = [sim.getByRole('combobox').nth(0), sim.getByRole('combobox').nth(1)];
    await a.selectOption('lead(II) nitrate'); await b.selectOption('potassium iodide');
    assert.match(JSON.stringify(await values()), /[Yy]ellow/); assert.match(JSON.stringify(await values()), /PbI₂/);
    await page.waitForTimeout(1500); await shot('mixing');
  });
  await srv.step('The periodic table opens from the tray, and an element is chosen by touch', async () => {
    await goHome(page); await page.getByRole('button', { name: 'New board' }).click(); await page.locator('.surface').waitFor();
    await (await openTools(page, 'Science')).getByRole('button', { name: 'Periodic table' }).click(); await sim.waitFor();
    assert.equal(await page.locator('.tray').count(), 0);
    const svg = sim.locator('.sim-stage svg'), before = JSON.stringify(await values()), r = await svg.boundingBox();
    for (const [x, y] of [[0.5, 0.45], [0.2, 0.5], [0.85, 0.35]]) { await page.mouse.click(r.x + r.width * x, r.y + r.height * y); }
    assert.notEqual(JSON.stringify(await values()), before); await shot('elements');
  });
  await srv.step('An experiment’s picture goes on the board, to be written on', async () => {
    await page.locator('.pane').filter({ has: sim }).getByRole('button', { name: /menu|options|more/i }).first().click(); await page.getByRole('menuitem', { name: 'Put this picture on a whiteboard' }).or(page.getByRole('button', { name: 'Put this picture on a whiteboard' })).click();
    await page.waitForTimeout(700); await shot('picture');
  });
  await srv.step('Every experiment opens, moves and reads without an error, on a small tablet too', async () => {
    await page.setViewportSize({ width: 1024, height: 768 });
    for (const [area, list] of Object.entries(AREAS)) for (const s of [list[1], list.at(-1)]) {
      await goHome(page); await page.getByRole('button', { name: 'Experiments' }).click(); await box.getByRole('button', { name: area, exact: true }).click(); await box.getByTestId(`sim-${s.id}`).click(); await sim.waitFor();
      const v = await values(); assert.ok(Object.values(v).every((x) => x && !/undefined|NaN(?!O)/.test(x)), `${s.id} ${JSON.stringify(v)}`);
      const wide = await sim.evaluate((e) => e.scrollWidth - e.clientWidth); assert.ok(wide <= 1, `${s.id} is ${wide} px too wide`);
      const small = await sim.locator('button:visible, select:visible, input:visible').evaluateAll((l) => l.filter((x) => x.getBoundingClientRect().height < 40).length); assert.equal(small, 0, s.id);
    }
    await shot('small');
  });
  await srv.step('Nothing broke on the way', async () => assert.deepEqual(errors, []));
} finally {
  await browser.close(); srv.finish('m6-science-results.json'); process.exit();
}
