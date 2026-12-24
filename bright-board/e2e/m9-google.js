// "Add a section where, when I select something, it can be searched on Google": the section opens for
// anything that is selected, follows the selection, and sends nothing until a button is pressed. Google
// itself is never reached here: every request to it is stopped, and only the address is checked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, startServer, teacherPage, out, root } from './harness.js';
import { toolbar, openTools } from './toolbar.js';

toolbar.mode = 'simple';
const srv = await startServer('google'), browser = await chromium.launch(), errors = [];
try {
  const { ctx, page } = await teacherPage(srv, browser, { viewport: { width: 1366, height: 768 }, acceptDownloads: true });
  srv.page = page; page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && /unique "key"|Invalid|NaN|Content Security/.test(m.text()) && errors.push(m.text().slice(0, 200)));
  const sent = []; await ctx.route(/google\.com/, (r) => { sent.push(r.request().url()); return r.abort(); });
  const shot = async (n) => { await page.waitForTimeout(400); return page.screenshot({ path: path.join(out, `m9-google-${n}.png`) }); };
  const btn = (name) => page.getByRole('button', { name, exact: true });
  const card = page.getByRole('dialog', { name: 'Search on Google' }), box = card.getByLabel('What to look for'), words = () => box.inputValue();
  const is = async (w) => { await page.waitForFunction((t) => document.querySelector('#look-words')?.value === t, w).catch(async () => assert.equal(await words(), w)); };
  const q = async (where) => new URL(await card.getByTestId(`look-${where}`).getAttribute('href')).searchParams.get('q');
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 8 }); await page.mouse.up(); };
  const write = async (x, y, t) => { await page.keyboard.press('t'); await page.mouse.click(x, y); await page.keyboard.type(t); await btn('Done').click(); };
  const shape = async (name, ...at) => { await openTools(page, 'Write'); await page.locator('[data-shapes-toggle]').click(); await page.getByRole('dialog', { name: 'Shapes' }).getByRole('radio', { name, exact: true }).click(); await drag(...at); };

  await srv.step('Words on the board: Google in their bar opens the section, with six places to look', async () => {
    await btn('New board').click(); await page.locator('.surface').waitFor();
    await write(120, 130, 'Sunflowers turn towards the sun every morning');
    await page.keyboard.press('v'); await page.mouse.click(200, 145);
    assert.equal(await card.count(), 0, 'nothing more on the screen until it is asked for');
    await page.getByTestId('text-bar').getByRole('button', { name: 'Google' }).click(); await card.waitFor();
    await is('Sunflowers turn towards the sun every morning');
    assert.deepEqual(await card.getByRole('group', { name: 'Search on Google' }).getByRole('link').allInnerTexts(), ['Web', 'Pictures', 'Videos', 'Books', 'Meaning', 'In Hindi']);
    for (const w of ['web', 'pictures', 'videos', 'books']) { assert.equal(await q(w), 'Sunflowers turn towards the sun every morning'); assert.match(await card.getByTestId(`look-${w}`).getAttribute('href'), /&safe=active$/); }
    assert.equal(sent.length, 0, 'nothing is sent by opening it');
    await shot('words');
  });
  await srv.step('Only some of the words: a finger chooses them, and choosing none brings all back', async () => {
    await card.getByRole('button', { name: 'Only some of the words' }).click();
    const w = card.getByRole('group', { name: 'Words to keep' });
    await w.getByRole('button', { name: 'sun', exact: true }).click(); await w.getByRole('button', { name: 'Sunflowers' }).click();
    await is('Sunflowers sun'); assert.equal(await q('pictures'), 'Sunflowers sun'); await shot('some');
    await w.getByRole('button', { name: 'sun', exact: true }).click(); assert.equal(await q('meaning'), 'Sunflowers meaning');
    await w.getByRole('button', { name: 'Sunflowers' }).click(); await is('Sunflowers turn towards the sun every morning');
  });
  await srv.step('A button opens Google in a tab of its own, with these words only, and the section waits', async () => {
    await box.fill('photosynthesis');
    const [tab] = await Promise.all([ctx.waitForEvent('page'), card.getByTestId('look-pictures').click()]);
    await tab.close(); await page.bringToFront();
    assert.deepEqual(sent, ['https://www.google.com/search?q=photosynthesis&udm=2&safe=active']);
    await is('photosynthesis'); await card.getByLabel('Paste words, a picture or a link').waitFor();
    await box.focus(); const [two] = await Promise.all([ctx.waitForEvent('page'), page.keyboard.press('Enter')]); await two.close(); await page.bringToFront();
    assert.equal(sent[1], 'https://www.google.com/search?q=photosynthesis&safe=active', 'Enter searches the web');
  });
  await srv.step('The section follows what is selected next: a shape by its name, two things together, a graph', async () => {
    await shape('Hexagon', 160, 300, 300, 440); await shape('Cylinder', 420, 300, 520, 440);
    await page.keyboard.press('v'); await page.locator('.surface').focus();
    await is('photosynthesis');
    await drag(130, 270, 330, 470); await is('Hexagon');
    await drag(390, 480, 560, 288); await is('Cylinder');
    await drag(90, 100, 700, 480); await is('Sunflowers turn towards the sun every morning');
    await page.mouse.click(300, 560); await is('Sunflowers turn towards the sun every morning');
    assert.equal(await card.count(), 1); await shot('shape');
    assert.equal(sent.length, 2, 'following a selection sends nothing');
  });
  await srv.step('G, or B then Google, searches for what is selected already', async () => {
    await btn('Close search on google').click(); await card.waitFor({ state: 'detached' });
    await drag(130, 270, 330, 470); await page.locator('.surface').focus(); await page.keyboard.press('g'); await is('Hexagon');
    await btn('Close search on google').click();
    await (await openTools(page, 'Insert')).getByRole('button', { name: 'Google' }).click(); await is('Hexagon');
    await btn('Close search on google').click(); await page.locator('.surface').focus(); await page.keyboard.press('Escape');
    const tool = async () => { await page.waitForTimeout(700); return page.locator('.surface').evaluate((e) => getComputedStyle(e).cursor); };
    assert.equal(await tool(), 'crosshair', 'the pen is back once nothing is selected');
    await page.keyboard.press('g'); await is(''); assert.equal(await tool(), 'default', 'Select is in the hand, to choose something'); assert.equal(await card.getByTestId('look-web').isDisabled(), true); await shot('empty');
    await page.mouse.click(180, 372); await page.mouse.click(161, 370); await drag(130, 270, 330, 470); await is('Hexagon');
    await btn('Close search on google').click(); assert.equal(await tool(), 'default', 'what is selected stays selected'); await page.keyboard.press('Escape'); assert.equal(await tool(), 'crosshair');
  });
  await srv.step('Handwriting is read on this device first, and only then can it be searched', async () => {
    await btn('Undo').click().catch(() => {});
    await page.keyboard.press('p');
    // H and I, in print letters.
    for (const l of [[620, 520, 620, 640], [620, 580, 690, 580], [690, 520, 690, 640], [760, 520, 760, 640]]) await drag(...l);
    await page.keyboard.press('v'); await drag(590, 490, 800, 670);
    await page.getByTestId('pick-bar').getByRole('button', { name: 'Google' }).click(); await card.waitFor();
    await card.locator('.look-busy').waitFor({ state: 'detached', timeout: 60_000 });
    const got = await words(); console.log(`    read as "${got}"`);
    if (!got) assert.equal(await card.getByTestId('look-web').isDisabled(), true); // never a guess
    assert.equal(sent.length, 2); await btn('Close search on google').click();
  });
  await srv.step('A picture: its words are read here, or it is saved to be uploaded; nothing is uploaded by itself', async () => {
    const scan = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 200; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 900, 200); x.fillStyle = '#000'; x.font = '64px serif'; x.fillText('Taj Mahal, Agra', 60, 120); return c.toDataURL('image/png').split(',')[1]; });
    await page.evaluate((d) => { document.activeElement?.blur(); const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(d), (c) => c.charCodeAt(0))], 'image.png', { type: 'image/png' })); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, scan);
    await page.getByRole('toolbar', { name: 'Picture tools' }).getByRole('button', { name: 'Google' }).click();
    const part = card.getByRole('region', { name: 'The picture' }); await part.locator('img').waitFor(); await shot('picture');
    const [d] = await Promise.all([page.waitForEvent('download'), part.getByRole('button', { name: 'Save the picture' }).click()]);
    assert.equal(d.suggestedFilename(), 'Picture to search.png'); assert.ok(fs.statSync(await d.path()).size > 1000);
    assert.equal(await part.getByRole('link', { name: 'Open Google' }).getAttribute('href'), 'https://www.google.com/');
    await part.getByRole('button', { name: 'Read the words in it' }).click();
    await page.waitForFunction(() => document.querySelector('#look-words').value, null, { timeout: 60_000 }); assert.match(await words(), /Taj Mahal/);
    assert.equal(sent.length, 2, 'the picture went nowhere'); await btn('Close search on google').click();
  });
  await srv.step('A book: a sentence, the next sentence chosen, and a part of the page without words', async () => {
    await page.locator('input[type=file][multiple]').setInputFiles(path.join(root, 'samples', 'Physics textbook.pdf'));
    await page.locator('canvas.pdf-page').waitFor(); await page.waitForTimeout(500); await page.keyboard.press('v');
    const b = await page.locator('canvas.pdf-page').boundingBox(), layer = page.getByTestId('clip-layer');
    await page.mouse.click(b.x + b.width / 2, b.y + (115 / 842) * b.height); await page.getByTestId('clip-text').waitFor();
    await layer.getByRole('button', { name: 'Google' }).click(); await page.waitForFunction(() => /^A glass prism separates/.test(document.querySelector('#look-words')?.value));
    const first = await words(); await layer.getByRole('button', { name: 'Next sentence' }).click();
    await page.waitForFunction((t) => document.querySelector('#look-words').value.length > t.length, first); assert.ok((await words()).startsWith(first)); await shot('book');
    await drag(b.x + b.width * 0.15, b.y + b.height * 0.26, b.x + b.width * 0.8, b.y + b.height * 0.44);
    await layer.getByRole('button', { name: 'Google' }).click(); await card.getByRole('region', { name: 'The picture' }).locator('img').waitFor();
    await is('');
  });
  await srv.step('Words marked in any panel on the screen are taken too, and Hindi is turned into English', async () => {
    await page.evaluate(() => { const p = document.createElement('p'); p.id = 'said'; p.setAttribute('role', 'note'); p.textContent = 'जल चक्र'; p.style.cssText = 'position:absolute;top:80px;left:300px;z-index:99;user-select:text'; document.querySelector('.board-screen').append(p); const r = document.createRange(); r.selectNodeContents(p); getSelection().removeAllRanges(); getSelection().addRange(r); });
    await is('जल चक्र'); const t = card.getByTestId('look-translate'); assert.equal(await t.innerText(), 'In English');
    assert.equal(new URL(await t.getAttribute('href')).searchParams.get('tl'), 'en'); await page.evaluate(() => document.querySelector('#said').remove());
  });
  await srv.step('Without the internet it says so, and works again when it is back', async () => {
    await ctx.setOffline(true); await card.getByText('There is no internet now').waitFor(); assert.equal(await card.getByTestId('look-web').isDisabled(), true);
    await ctx.setOffline(false); await card.getByRole('link', { name: 'Web' }).waitFor();
  });
  await srv.step('No fault on the page', async () => assert.deepEqual(errors, []));
} finally { await browser.close(); srv.finish('m9-google-results.json'); }
process.exit();
