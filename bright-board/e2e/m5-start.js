// The start page: four plain ways to begin, what is next, and the boards.
import assert from 'node:assert/strict';
import { chromium, startServer, teacherPage } from './harness.js';

const srv = await startServer('start');
const browser = await chromium.launch();
try {
  const { page } = await teacherPage(srv, browser);
  srv.page = page;
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const starts = page.locator('.starts');
  const home = async () => { await page.getByRole('button', { name: 'Bright Board home' }).click(); await starts.waitFor(); };

  await srv.step('the page opens at its top, with one way to a new board', async () => {
    assert.equal(await page.evaluate(() => scrollY), 0);
    assert.equal(await page.getByRole('button', { name: /New board/ }).count(), 1);
  });
  await srv.step('Experiments opens a new board with the science shelf', async () => {
    await starts.getByRole('button', { name: 'Experiments' }).click();
    await page.getByRole('heading', { name: 'Science experiments' }).waitFor(); await page.getByTestId('sim-mixing').click(); await page.getByTestId('sim').waitFor();
    await home(); await page.locator('.board-card').first().waitFor();
    assert.match(await page.locator('.board-meta').first().innerText(), /Mix two solutions/);
  });
  await srv.step('Use a template opens the templates, and Back returns', async () => {
    await starts.getByRole('button', { name: 'Use a template' }).click(); await page.getByTestId('template-lesson').waitFor(); await page.goBack(); await starts.waitFor();
  });
  await srv.step('a template from its page opens as a board of that name', async () => {
    await page.getByRole('button', { name: 'Templates', exact: true }).click();
    await page.getByTestId('template-lesson').click();
    await page.getByText('Lesson plan added').first().waitFor();
    assert.equal(await page.getByLabel('Board title').inputValue(), 'Lesson plan');
  });
  await srv.step('its Undo does not follow you home', async () => {
    await home();
    assert.equal(await page.locator('.toast').count(), 0);
    await page.getByRole('button', { name: 'Open Lesson plan' }).waitFor();
  });
  await srv.step('the board’s tray keeps clear of the BR button at every width, with and without a panel', async () => {
    await page.locator('.board-open').first().click(); await page.locator('.dock').waitFor();
    const bad = [];
    for (const panel of [false, true]) {
      if (panel) await page.getByTestId('open-astra').click();
      for (const width of [780, 900, 980, 1024, 1100, 1200, 1366, 1500, 1600, 1700, 1800, 1920]) {
        await page.setViewportSize({ width, height: 800 }); await page.waitForTimeout(150);
        const gap = await page.evaluate(() => {
          const r = (e) => e.getBoundingClientRect();
          // BR and the bar of tools: the least room between them, and to the edges of the board.
          const at = [document.querySelector('.launcher'), document.querySelector('.dock')].map(r), s = r(document.querySelector('.stage'));
          let least = Infinity;
          at.forEach((a, i) => {
            least = Math.min(least, a.left - s.left, s.right - a.right, s.bottom - a.bottom);
            for (const b of at.slice(i + 1)) least = Math.min(least, Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom));
          });
          // In the middle, or as near to it as BR lets it; never from one side to the other.
          const d = at[1], off = Math.abs((d.left + d.right) / 2 - (s.left + s.right) / 2), wide = d.width / s.width;
          return off > 60 || (s.width > 1500 && wide > 0.85) ? -Math.round(off) - 1000 : least;
        });
        if (gap < 6) bad.push(`${width}${panel ? ' with panel' : ''}: ${Math.round(gap)}`);
      }
    }
    assert.deepEqual(bad, []);
    await page.setViewportSize({ width: 1366, height: 768 });
    await home();
  });
  await srv.step('a session that is live is one press away', async () => {
    const id = await page.evaluate(async () => {
      const headers = { 'content-type': 'application/json', 'x-bright-board': '1', 'x-bb-device': 'e2e' };
      const r = await (await fetch('/api/live/sessions', { method: 'POST', headers, body: JSON.stringify({ title: 'Fractions review', kind: 'classroom', audience: 'org' }) })).json();
      if (!r.session) throw new Error(JSON.stringify(r));
      return (await fetch(`/api/live/sessions/${r.session.id}/start`, { method: 'POST', headers, body: '{}' })).ok && r.session.id;
    });
    assert.ok(id, 'the session started');
    await page.reload();
    await page.getByRole('button', { name: /Fractions review.*Live now/ }).click();
    await page.waitForURL(new RegExp(`/live/${id}`));
  });
  await srv.step('nothing scrolls sideways from 400 to 1920 pixels', async () => {
    await page.goto(srv.base); await starts.waitFor();
    for (const [width, height] of [[1920, 1080], [1024, 768], [700, 900], [400, 800]]) {
      await page.setViewportSize({ width, height });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}`);
    }
    assert.deepEqual(errors, []);
  });
} catch { /* reported by the step */ } finally {
  await browser.close();
  srv.finish('m5-start-results.json');
}
