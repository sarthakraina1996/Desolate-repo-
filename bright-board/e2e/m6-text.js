// What teachers asked for in 0.18: the way back from an experiment and from a board, text formatted as in a word
// processor, words that can be looked up or moved, and boards that keep themselves in the cloud and carry on without it.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, startServer, teacherPage, out, root } from './harness.js';
import { toolbar, openTools } from './toolbar.js';

toolbar.mode = 'simple';
const srv = await startServer('text'), browser = await chromium.launch(), errors = [];
try {
  // Nothing is chosen under "Default save location": the cloud is the default.
  const { ctx, page } = await teacherPage(srv, browser, { viewport: { width: 1366, height: 768 } });
  srv.page = page; page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  await ctx.route(/google\.com/, (r) => r.abort());
  const btn = (name) => page.getByRole('button', { name, exact: true });
  const shot = (n) => page.screenshot({ path: path.join(out, `m6-text-${n}.png`) });
  const bar = page.getByTestId('text-bar'), B = (n) => bar.getByRole('button', { name: n, exact: typeof n === 'string' });
  const link = (l) => l.getByRole('link', { name: 'Google' }).getAttribute('href').then((h) => new URL(h).searchParams.get('q'));
  // Every piece of text drawn on the board, with its style.
  const drawn = () => page.locator('.surface svg.ink text').evaluateAll((l) => l.map((e) => ({ t: e.textContent.trim(), font: e.getAttribute('font-family').split(',')[0].replace(/['"]/g, ''), bold: +e.getAttribute('font-weight') >= 700, italic: e.getAttribute('font-style') === 'italic', fill: e.getAttribute('fill'), x: e.getBoundingClientRect().x, y: e.getBoundingClientRect().y, r: e.getBoundingClientRect().right })));
  const find = async (t) => (await drawn()).find((x) => x.t.includes(t));
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 8 }); await page.mouse.up(); };
  const boards = () => srv.app.locals?.db, saved = () => page.evaluate(async () => (await (await fetch('/api/boards', { headers: { 'x-bright-board': '1' } })).json()).boards);
  const until = async (fn, what, ms = 20_000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) throw new Error(`waited for ${what}`); await new Promise((r) => setTimeout(r, 250)); } };
  void boards;

  await srv.step('An experiment has a Back button: to the list, then to the board', async () => {
    await btn('New board').click(); await page.locator('.surface').waitFor();
    await (await openTools(page, 'Science')).getByRole('button', { name: 'Chemistry' }).click();
    await btn('Back to the board').click();
    assert.equal(await page.locator('.pane').count(), 1, 'nothing was opened');
    await (await openTools(page, 'Science')).getByRole('button', { name: 'Chemistry' }).click();
    await page.getByTestId('sim-titration').click();
    await page.getByRole('heading', { name: 'Titration' }).waitFor();
    assert.equal(await page.locator('.pane').count(), 2);
    await shot('experiment');
    await btn('Back').click();
    await page.getByRole('heading', { name: 'Science experiments' }).waitFor();
    assert.equal(await btn('Chemistry').first().getAttribute('aria-pressed') ?? 'true', 'true');
    await btn('Back to the board').click();
    assert.equal(await page.locator('.pane').count(), 1, 'the whole board again');
    await btn('Undo').click();
    await page.getByRole('heading', { name: 'Titration' }).waitFor();
    await btn('Close Titration').click();
    assert.equal(await page.getByRole('heading', { name: 'Titration' }).count(), 0);
  });

  await srv.step('My boards goes from a board to the list of every board, and back into one', async () => {
    const at = page.url();
    await btn('My boards').click();
    await page.getByRole('heading', { name: 'My boards' }).waitFor();
    await shot('boards');
    await page.locator('article').getByRole('button').first().click();
    await page.locator('.surface').waitFor();
    assert.equal(page.url(), at);
  });

  await srv.step('Text: bold, italic, colour, font and size on the words chosen, as in a word processor', async () => {
    await page.keyboard.press('t'); await page.mouse.click(300, 240);
    await page.keyboard.type('Plants make sugar from light');
    await page.keyboard.press('Control+Shift+ArrowLeft');
    await B('Bold').click(); await B('Italic').click(); await B('Underline').click();
    await B('Text colour').click(); await B('Red').click();
    await shot('format');
    assert.equal(await B('Bold').getAttribute('aria-pressed'), 'true');
    const l = await find('light'), p = await find('Plants');
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('Control+b'); await page.keyboard.press('Control+i'); await page.keyboard.press('Control+u');
    await btn('Done').click();
    const light = l || await find('light'), plants = p || await find('Plants');
    assert.ok(light.bold && light.italic, JSON.stringify(light)); assert.equal(light.fill, '#C92026');
    assert.ok(!plants.bold && !plants.italic); assert.notEqual(plants.fill, '#C92026');
    await page.keyboard.press('v'); await page.mouse.click(plants.x + 40, plants.y + 12);
    await B(/^Font:/).click(); await B(/^Tinos/).click();
    assert.ok((await drawn()).every((x) => x.font === 'Tinos'), 'with nothing chosen, the font goes on all of it');
    const before = (await find('Plants')).r - (await find('Plants')).x;
    await B('Larger').click();
    const now = await find('Plants'); assert.ok(now.r - now.x > before * 1.05);
  });

  await srv.step('Alignment, lists and line breaks', async () => {
    await page.keyboard.press('t'); await page.mouse.click(300, 420);
    await page.keyboard.type('Sun'); await page.keyboard.press('Enter'); await page.keyboard.type('Water and minerals');
    await page.keyboard.press('Control+a'); await B('Alignment').click(); await B('Right').click();
    await btn('Done').click();
    const sun = await find('Sun'), water = await find('Water');
    assert.ok(Math.abs(sun.r - water.r) < 4, `both end at one edge: ${sun.r}, ${water.r}`); assert.ok(sun.x > water.x + 30);
    await page.keyboard.press('v'); await page.mouse.click(water.x + 30, water.y + 12);
    await B(/^List/).click(); await B(/^Numbers/).click();
    assert.deepEqual((await drawn()).filter((x) => /^\d\.$/.test(x.t)).map((x) => x.t), ['1.', '2.']);
    await shot('list');
  });

  await srv.step('A keyboard that composes words (Hindi, or the one on a tablet) writes, and Escape closes a list before the text', async () => {
    await page.keyboard.press('Escape'); await page.keyboard.press('t'); await page.mouse.click(300, 560);
    const cdp = await ctx.newCDPSession(page);
    for (const t of ['न', 'नम', 'नमस्']) await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length });
    await cdp.send('Input.insertText', { text: 'नमस्ते' });
    await page.keyboard.type(' class');
    await B(/^Font/).click(); await page.keyboard.press('Escape');
    assert.equal(await page.locator('.text-editor').count(), 1);
    assert.equal((await page.locator('.text-editor').innerText()).trim(), 'नमस्ते class');
    await btn('Done').click();
    assert.ok((await drawn()).some((x) => x.t === 'नमस्ते class'), JSON.stringify(await drawn()));
    await page.keyboard.press('Control+z'); await page.keyboard.press('v');
  });

  await srv.step('Chosen words: looked up on Google in a tab of its own, moved about, and taken back', async () => {
    const water = await find('Water');
    await page.mouse.dblclick(water.x + 30, water.y + 12);
    await page.locator('.text-editor').waitFor();
    await page.keyboard.press('Control+a'); await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Control+Shift+ArrowLeft');
    await until(async () => (await link(bar)) === 'minerals', 'the chosen word in the address', 3000).catch(async (e) => { throw new Error(`${e.message}: ${await link(bar)}, selection ${await page.evaluate(() => `${getSelection()}|${document.activeElement.className}`)}`); });
    const [tab] = await Promise.all([ctx.waitForEvent('page'), bar.getByRole('link', { name: 'Google' }).click()]);
    await tab.close(); await page.bringToFront();
    await btn('Close look up').click(); // it opened beside the board, to bring back what was found
    const again = await find('Water'); await page.mouse.dblclick(again.x + 30, again.y + 12); await page.locator('.text-editor').waitFor();
    await page.keyboard.press('Control+End'); await page.keyboard.press('Control+Shift+ArrowLeft');
    await until(async () => (await link(bar)) === 'minerals', 'the word chosen again');
    await B('Move these words').click();
    await until(async () => (await drawn()).some((x) => x.t === 'minerals'), 'the words on their own');
    assert.ok(!(await find('Water')).t.includes('minerals'));
    const m = await find('minerals');
    await drag(m.x + 20, m.y + 10, m.x + 320, m.y + 60);
    const n = await find('minerals'); assert.ok(n.x > m.x + 250, 'dragged where it is wanted');
    await shot('moved');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
    assert.ok((await drawn()).some((x) => /Water and minerals/.test(x.t)), 'Undo puts them back');
  });

  await srv.step('A book page: a tap on a sentence offers Google and Move, and the page is unchanged', async () => {
    await page.locator('input[type=file][multiple]').setInputFiles(path.join(root, 'samples', 'Physics textbook.pdf'));
    await page.locator('canvas.pdf-page').waitFor(); await page.waitForTimeout(500);
    await page.keyboard.press('v');
    const b = await page.locator('canvas.pdf-page').boundingBox(), layer = page.getByTestId('clip-layer');
    await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.75); await page.waitForTimeout(400);
    assert.equal(await layer.count(), 0, 'a tap where there are no words does nothing');
    await page.mouse.click(b.x + b.width / 2, b.y + (115 / 842) * b.height);
    await page.getByTestId('clip-text').waitFor();
    assert.match(await link(layer), /^A glass prism separates/);
    await shot('sentence');
    const m = await layer.getByRole('button', { name: 'Move' }).boundingBox(), to = await page.locator('.surface').last().boundingBox();
    await drag(m.x + 20, m.y + 20, to.x + to.width / 2, to.y + 120);
    await page.locator('.surface [data-block=card]').waitFor();
    assert.equal(await layer.count(), 0);
    const c = await page.locator('.surface [data-block=card]').boundingBox();
    assert.ok(c.x > to.x - 2 && Math.abs(c.x + c.width / 2 - (to.x + to.width / 2)) < 60 && c.y < to.y + 180, `it lies where it was let go: ${JSON.stringify(c)}`);
    // Let go over the page itself, a part of it lies there as a copy.
    await drag(b.x + 0.2 * b.width, b.y + 0.3 * b.height, b.x + 0.8 * b.width, b.y + 0.5 * b.height);
    const k = await layer.getByRole('button', { name: 'Move' }).boundingBox();
    await drag(k.x + 20, k.y + 20, b.x + b.width / 2, b.y + 0.7 * b.height);
    await page.locator('.pane').filter({ has: page.locator('canvas.pdf-page') }).locator('svg.ink image').waitFor();
    await shot('dropped');
  });

  await srv.step('Without the internet: the board is still open, still saves, opens again, and new ones can be made', async () => {
    await until(async () => (await saved())?.length === 1, 'the first board in the cloud, with nothing pressed');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => 0)); await page.reload(); await page.locator('.surface').first().waitFor();
    await until(() => page.evaluate(() => !!navigator.serviceWorker.controller), 'the app kept on this device');
    await ctx.setOffline(true);
    await btn('My boards').click(); await page.getByRole('heading', { name: 'My boards' }).waitFor();
    await page.getByRole('status').filter({ hasText: 'Offline' }).first().waitFor();
    await btn('New board').click(); await page.locator('.surface').waitFor();
    await page.keyboard.press('t'); await page.mouse.click(400, 300); await page.keyboard.type('Written with no internet'); await btn('Done').click();
    await page.waitForTimeout(1500);
    await page.reload(); await page.locator('.surface').first().waitFor();
    await until(() => find('Written with no internet'), 'the words, after closing and opening with no internet');
    await btn('My boards').click(); await page.getByRole('heading', { name: 'My boards' }).waitFor();
    await page.getByText('Offline · saved on this device').first().waitFor();
    await shot('offline');
  });

  await srv.step('When the internet returns, everything goes to the cloud with nothing pressed, and it says so', async () => {
    await ctx.setOffline(false);
    await page.getByText(/You are back online\..* saved in the cloud\./).first().waitFor({ timeout: 40_000 });
    assert.equal((await saved()).length, 2);
    await shot('back');
    await until(async () => await page.getByText('Saved in the cloud', { exact: true }).count() === 2, 'both boards marked as in the cloud');
  });

  await srv.step('A teacher who kept boards on this device only is offered the cloud once', async () => {
    const o = await teacherPage(srv, browser, { org: 'other-school', email: 'other@e2e.test', saveTo: 'device' }).catch((e) => { throw e; });
    const p = o.page; p.setDefaultTimeout(8000);
    await p.getByRole('button', { name: 'New board' }).click(); await p.locator('.surface').waitFor();
    await p.mouse.move(400, 300); await p.mouse.down(); await p.mouse.move(600, 350, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(1200);
    await p.getByRole('button', { name: 'My boards' }).click();
    const ask = p.getByTestId('cloud-ask'); await ask.getByText('One board is only on this device').waitFor();
    await p.screenshot({ path: path.join(out, 'm6-text-ask.png') });
    await ask.getByRole('button', { name: 'Save in the cloud' }).click();
    await p.getByText('Saved in the cloud', { exact: true }).first().waitFor({ timeout: 20_000 });
    assert.equal(await ask.count(), 0);
    await o.ctx.close();
  });

  assert.deepEqual(errors, []);
} finally { await browser.close(); srv.finish('m6-text.json'); }
process.exit();
