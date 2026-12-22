// The board itself: what a new board offers, its background, its pages, the pen settings and the dock.
import assert from 'node:assert/strict';
import { chromium, startServer, teacherPage } from './harness.js';

const srv = await startServer('board');
const browser = await chromium.launch();
try {
  const { page } = await teacherPage(srv, browser);
  srv.page = page;
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const fills = () => page.locator('.surface').first().locator('svg.ink > g > path[fill]:not(.live)').evaluateAll((p) => p.map((x) => x.getAttribute('fill')));
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 8 }); await page.mouse.up(); };
  const more = async (name) => { await page.getByRole('button', { name: 'More', exact: true }).click(); await page.getByRole('button', { name, exact: true }).click(); };
  const paper = page.getByRole('dialog', { name: 'Board background' });
  const pages = page.getByRole('dialog', { name: 'Pages' });
  const starters = page.getByText('What are we working on?');

  await srv.step('a new board offers a start, and a stroke that begins on the offer is written', async () => {
    await page.getByRole('button', { name: /New board/ }).click();
    await starters.waitFor();
    const b = await page.getByRole('button', { name: 'Templates' }).boundingBox();
    await drag(b.x + 20, b.y + 20, b.x + 260, b.y + 60);
    await starters.waitFor({ state: 'detached' });
    assert.deepEqual(await fills(), ['#223F86']);
    assert.equal(await page.getByRole('dialog').count(), 0, 'the button under the stroke did not open');
  });
  await srv.step('two fingers that land on the offer zoom the page', async () => {
    await page.getByRole('button', { name: 'Bright Board home' }).click();
    await page.getByRole('button', { name: /New board/ }).click();
    await starters.waitFor();
    const cdp = await page.context().newCDPSession(page);
    const b = await page.getByRole('button', { name: 'Templates' }).boundingBox();
    const y = b.y + b.height / 2, x = b.x + b.width / 2;
    const send = (type, n, k = 2) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: x - 20 - n * 8, y, id: 1 }, { x: x + 20 + n * 8, y, id: 2 }].slice(0, k) });
    await send('touchStart', 0, 1); await send('touchStart', 0);
    for (let i = 1; i <= 8; i++) { await send('touchMove', i); await page.waitForTimeout(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForFunction(() => document.querySelector('[data-zoom]').textContent !== '100%');
    assert.deepEqual(await fills(), []);
    await page.locator('[data-zoom]').click();
  });
  await srv.step('on a midnight board blue ink is shown as chalk, and is blue again on white', async () => {
    await drag(300, 250, 500, 300);
    assert.deepEqual(await fills(), ['#223F86']);
    await more('Board background');
    await paper.getByRole('radio', { name: 'Midnight' }).click();
    await paper.getByRole('radio', { name: 'Music' }).click();
    assert.equal(await paper.getByRole('radio', { name: 'Midnight' }).getAttribute('aria-checked'), 'true');
    assert.deepEqual(await fills(), ['#FFFEEC']);
    await page.waitForTimeout(900);
    const kept = await page.evaluate(() => new Promise((done, bad) => {
      const all = [];
      indexedDB.databases().then(async (dbs) => {
        for (const { name } of dbs) await new Promise((next) => {
          const open = indexedDB.open(name);
          open.onerror = next;
          open.onsuccess = () => { const db = open.result; const stores = [...db.objectStoreNames]; if (!stores.length) return next(); const tx = db.transaction(stores); for (const s of stores) tx.objectStore(s).getAll().onsuccess = (e) => all.push(JSON.stringify(e.target.result)); tx.oncomplete = () => { db.close(); next(); }; };
        });
        done(all.join('\n'));
      }).catch(bad);
    }));
    assert.ok(/#223F86/i.test(kept) && !/#FFFEEC/i.test(kept), 'the colour that was written is the one that is stored');
    await paper.getByRole('radio', { name: 'White' }).click();
    assert.deepEqual(await fills(), ['#223F86']);
    await paper.getByRole('button', { name: 'Close board background' }).click();
  });
  await srv.step('pages: add, duplicate, move, delete, and Undo brings a page back', async () => {
    await more('All pages');
    await pages.getByRole('button', { name: 'Add page' }).click();
    await pages.getByRole('button', { name: 'Page 2, empty' }).waitFor();
    await pages.getByRole('button', { name: 'Page 1', exact: true }).click();
    await pages.getByRole('button', { name: 'Duplicate' }).click();
    assert.equal(await pages.getByRole('listitem').count(), 3);
    assert.deepEqual(await fills(), ['#223F86']);
    await pages.getByRole('button', { name: 'Later' }).click();
    await pages.getByRole('button', { name: 'Page 2, empty' }).waitFor();
    assert.equal(await pages.getByRole('button', { name: 'Page 3' }).getAttribute('aria-current'), 'page');
    await pages.getByRole('button', { name: 'Delete' }).click();
    assert.equal(await pages.getByRole('listitem').count(), 2);
    await page.keyboard.press('Control+z');
    await pages.getByRole('button', { name: 'Page 3' }).waitFor();
  });
  await srv.step('one background for every page is one step of Undo', async () => {
    await pages.getByRole('button', { name: 'Close pages' }).click();
    await more('Board background');
    await paper.getByRole('radio', { name: 'Chalk green' }).click();
    await paper.getByRole('switch').click();
    const dark = () => page.evaluate(() => [...document.querySelectorAll('.page-thumb')].filter((e) => e.style.background === 'rgb(19, 63, 57)').length);
    await page.keyboard.press('Escape');
    await more('All pages'); await page.waitForTimeout(400);
    assert.equal(await dark(), 3);
    await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
    assert.equal(await dark(), 1);
    await pages.getByRole('button', { name: 'Close pages' }).click();
  });
  await srv.step('pen settings: a marker of another width and colour is used at once', async () => {
    await page.getByRole('button', { name: 'More colours' }).click();
    const card = page.getByRole('dialog', { name: 'Pen settings' });
    await card.getByRole('radio', { name: 'Marker' }).click();
    await card.getByLabel('Stroke width').fill('20');
    await card.getByLabel('HEX / RGB').fill('#FF8800');
    await page.keyboard.press('Escape');
    const had = (await fills()).length;
    await drag(300, 380, 520, 390);
    const now = await fills();
    assert.equal(now.length, had + 1); assert.equal(now.at(-1), '#FF8800');
    const h = await page.locator('.surface svg.ink > g > path[fill="#FF8800"]').evaluate((e) => e.getBBox().height);
    assert.ok(h > 15, `the marker is wide: ${h}`);
  });
  await srv.step('a fingertip beside the corner of a selection resizes it', async () => {
    await page.locator('.dock').getByRole('button', { name: 'Select', exact: true }).click();
    await page.mouse.click(410, 385);
    const frame = page.locator('.selection > rect').first();
    const a = await frame.boundingBox();
    await drag(a.x + a.width + 25, a.y + a.height + 25, a.x + a.width + 125, a.y + a.height + 65);
    const b = await frame.boundingBox();
    assert.ok(b.width > a.width + 40, `${a.width} to ${b.width}`);
    await page.keyboard.press('Control+z');
    await page.locator('.dock').getByRole('button', { name: 'Pen', exact: true }).click();
  });
  await srv.step('Focus hides the bar and gives it back; the dock stays inside every window', async () => {
    await page.getByRole('button', { name: 'Focus' }).click();
    await page.locator('.board-top').waitFor({ state: 'detached' });
    await page.keyboard.press('Escape');
    await page.locator('.board-top').waitFor();
    for (const [width, height] of [[1920, 1080], [1366, 768], [1024, 768], [820, 1180], [768, 1024]]) {
      await page.setViewportSize({ width, height }); await page.waitForTimeout(200);
      const out = await page.evaluate(() => [...document.querySelectorAll('.dock-card button, .launcher')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight); }).map((e) => e.ariaLabel));
      assert.deepEqual(out, [], `${width}`);
    }
    assert.deepEqual(errors, []);
  });
} catch { /* reported by the step */ } finally {
  await browser.close();
  srv.finish('m5-board-results.json');
}
