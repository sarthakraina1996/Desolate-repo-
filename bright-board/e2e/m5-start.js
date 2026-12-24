// The start page: its whiteboard is a real one, and what is written on it opens in the new board.
import assert from 'node:assert/strict';
import { chromium, startServer, teacherPage } from './harness.js';

const srv = await startServer('start');
const browser = await chromium.launch();
try {
  const { page } = await teacherPage(srv, browser);
  srv.page = page;
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const face = page.getByTestId('start-board');
  const strokes = () => face.locator('.sb-ink path').count();
  const inked = () => page.locator('.surface svg.ink path[fill]:not(.live)').count();
  const line = async (x0, y0, x1, y1) => {
    const b = await face.boundingBox();
    await page.mouse.move(b.x + x0, b.y + y0); await page.mouse.down();
    await page.mouse.move(b.x + x1, b.y + y1, { steps: 6 }); await page.mouse.up();
  };
  const home = async () => { await page.getByRole('button', { name: 'Bright Board home' }).click(); await face.waitFor(); };

  await srv.step('the page opens at its top, with one way to a new board', async () => {
    assert.equal(await page.evaluate(() => scrollY), 0);
    assert.equal(await page.getByRole('button', { name: /New board/ }).count(), 1);
    assert.equal(await page.getByRole('button', { name: 'Wipe' }).isDisabled(), true);
  });
  await srv.step('writing wipes the greeting and stays in the colour picked up', async () => {
    await page.getByRole('button', { name: 'Red pen' }).click();
    await line(100, 100, 300, 160);
    await page.getByRole('button', { name: 'Green pen' }).click();
    await line(320, 100, 420, 220);
    assert.equal(await strokes(), 2);
    assert.deepEqual(await face.locator('.sb-ink path').evaluateAll((p) => p.map((x) => x.getAttribute('fill'))), ['#C92026', '#11786F']);
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.sb-hello')).opacity === '0');
  });
  await srv.step('Wipe clears it and Undo brings it back', async () => {
    await page.getByRole('button', { name: 'Wipe' }).click();
    assert.equal(await strokes(), 0);
    await page.getByRole('button', { name: 'Undo' }).click();
    assert.equal(await strokes(), 2);
  });
  await srv.step('the writing is still there after a reload', async () => {
    await page.reload(); await face.waitFor();
    assert.equal(await strokes(), 2);
  });
  await srv.step('two fingers write two strokes at once', async () => {
    const cdp = await page.context().newCDPSession(page);
    const b = await face.boundingBox();
    const at = (n) => [{ x: b.x + 450 + n * 8, y: b.y + 200, id: 1 }, { x: b.x + 650 + n * 8, y: b.y + 220, id: 2 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let n = 1; n < 8; n++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(n) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForFunction(() => document.querySelectorAll('.sb-ink path').length === 4);
  });
  await srv.step('New board opens with exactly that writing, and the start page is clean again', async () => {
    await page.getByRole('button', { name: /New board/ }).click();
    await page.locator('.dock').waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.surface svg.ink path[fill]').length >= 4);
    assert.equal(await inked(), 4);
    await home();
    assert.equal(await strokes(), 0);
    await page.locator('.board-card img').first().waitFor();
  });
  await srv.step('the carried writing is kept with the board', async () => {
    await page.locator('.board-open').first().click();
    await page.waitForFunction(() => document.querySelectorAll('.surface svg.ink path[fill]').length >= 4);
    await home();
  });
  await srv.step('a template from its page opens as a board of that name', async () => {
    await page.getByRole('button', { name: 'Templates' }).click();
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
          // BR and the three cards beside it: the least room between any two, and to the edges of the board.
          const at = [document.querySelector('.launcher'), ...document.querySelectorAll('.dock-card')].map(r), s = r(document.querySelector('.stage'));
          let least = Infinity;
          at.forEach((a, i) => {
            least = Math.min(least, a.left - s.left, s.right - a.right, s.bottom - a.bottom);
            for (const b of at.slice(i + 1)) least = Math.min(least, Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom));
          });
          return least;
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
  await srv.step('signing out takes the writing with it', async () => {
    await page.goto(srv.base); await face.waitFor();
    await line(100, 100, 300, 160);
    assert.equal(await strokes(), 1);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('heading', { name: 'Welcome to Bright Board' }).waitFor();
    assert.equal(await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('bb-start-ink')).length), 0);
  });
  await srv.step('nothing scrolls sideways from 400 to 1920 pixels', async () => {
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
