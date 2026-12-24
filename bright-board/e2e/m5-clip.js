// Cutting a sentence or a part out of a page, showing it large, looking something up, and bringing
// it back. Google itself is never opened here: only the address that a person would open is checked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, startServer, teacherPage, out, root } from './harness.js';

const srv = await startServer('clip');
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const S = (f) => path.join(root, 'samples', f);
const png = fs.readFileSync(S('Prism.png')).toString('base64');
try {
  const { page } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } });
  srv.page = page; page.setDefaultTimeout(15_000);
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.log('    page error:', e.message, e.stack?.split('\n').slice(1, 4).join(' ')); });
  page.on('console', (m) => { if (/Content Security|Refused to/.test(m.text())) errors.push(m.text()); });
  const shot = (n) => page.screenshot({ path: path.join(out, `m5-clip-${n}.png`) });
  const btn = (name, exact = true) => page.getByRole('button', { name, exact });
  const open = (f) => page.locator('input[type=file][multiple]').setInputFiles(f);
  const layer = page.getByTestId('clip-layer'), touch = layer.getByRole('application'), chosen = page.getByTestId('clip-text');
  const cards = () => page.locator('.surface [data-block=card]').evaluateAll((l) => l.map((e) => [...e.querySelectorAll('text')].map((t) => [...t.children].map((x) => x.textContent).join(' '))));
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 8 }); await page.mouse.up(); };
  const close = async (title) => { await btn(`${title} options`).click(); await page.locator('.pane-menu .menu').getByRole('button', { name: 'Close pane' }).click(); };
  const paste = (kind, data) => page.evaluate(async ([k, d]) => {
    const dt = new DataTransfer();
    if (k === 'text') dt.setData('text/plain', d);
    else dt.items.add(new File([Uint8Array.from(atob(d), (c) => c.charCodeAt(0))], 'image.png', { type: 'image/png' }));
    const at = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body;
    at.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [kind, data]);
  const images = () => page.locator('.surface svg.ink image').count();

  await srv.step('a tap on a PDF page takes one sentence, whole and word for word', async () => {
    await btn(/New board/, false).click();
    await page.waitForURL(/\/board\//);
    await open(S('Physics textbook.pdf'));
    await page.locator('canvas.pdf-page').waitFor();
    await btn('Cut out').click();
    await layer.getByText('Tap a sentence, or drag').waitFor();
    const b = await page.locator('canvas.pdf-page').boundingBox(); // 595 × 842 points
    const pt = (x, y) => [b.x + (x / 595) * b.width, b.y + (y / 842) * b.height];
    await page.mouse.click(...pt(300, 842 - 727));
    assert.equal(await chosen.innerText(), 'A glass prism separates them because the glass bends each wavelength by a different amount.');
    await shot('pdf-sentence');
    await btn('Next sentence').click();
    assert.match(await chosen.innerText(), /amount\. This spreading of light into its colours is called dispersion\.$/);
    await page.mouse.click(...pt(100, 842 - 727));
    assert.equal(await chosen.innerText(), 'White light contains many wavelengths.');
    await layer.getByRole('button', { name: 'Put on the board' }).click();
    await page.locator('.surface [data-block=card]').waitFor();
    assert.deepEqual(await cards(), [['White light contains many wavelengths.', 'Physics textbook, page 1']]);
    await page.waitForTimeout(400);
    await shot('pdf-card');
  });

  await srv.step('a drag takes a part of the page as a picture, with the ink on it and its source', async () => {
    await layer.getByRole('button', { name: 'Done' }).click();
    const b = await page.locator('canvas.pdf-page').boundingBox();
    const pt = (x, y) => [b.x + (x / 595) * b.width, b.y + (y / 842) * b.height];
    await page.locator('.dock').getByRole('button', { name: 'Pen', exact: true }).click();
    await drag(...pt(120, 300), ...pt(300, 330));
    await btn('Cut out').click();
    await drag(...pt(40, 178), ...pt(560, 465));
    await layer.getByRole('button', { name: 'Only the words' }).waitFor();
    assert.equal(await chosen.innerText(), 'Fig. 9.2 Light passing through a prism.');
    await shot('pdf-area');
    await layer.getByRole('button', { name: 'Put on the board' }).click();
    const board = page.locator('.pane').filter({ has: page.getByRole('heading', { name: 'Whiteboard' }) });
    await board.locator('svg.ink image').waitFor();
    assert.equal(await board.locator('svg.ink > g > path[fill]:not(.live)').count(), 1, 'the ink came along');
    const size = await board.locator('svg.ink image').evaluate(async (e) => { const i = new Image(); i.src = e.getAttribute('href'); await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return [i.naturalWidth, [...x.getImageData(Math.round(i.naturalWidth * 0.05), Math.round(i.naturalHeight * 0.2), 1, 1).data].slice(0, 3)]; });
    assert.ok(size[0] >= 1500, `sharp enough for a big screen: ${size[0]} px`);
    assert.ok(size[1][2] > size[1][0] + 30, `the picture shows the figure: ${size[1]}`);
    await page.waitForTimeout(400);
    await shot('pdf-picture');
  });

  await srv.step('Show large fills the screen with the sentence, and the board is unchanged', async () => {
    const before = (await cards()).length;
    await touch.focus(); await touch.press('ArrowRight'); await touch.press('ArrowRight'); await touch.press('ArrowRight'); await touch.press('Shift+ArrowRight');
    assert.match(await chosen.innerText(), /^White light.*different amount\.$/s);
   
    await layer.getByRole('button', { name: 'Show large' }).click();
    const big = page.getByRole('dialog', { name: 'Shown large' });
    await big.getByText('Physics textbook, page 1').waitFor();
    const font = await big.locator('blockquote').evaluate((e) => [parseFloat(getComputedStyle(e).fontSize), e.closest('figure').scrollHeight <= e.closest('figure').clientHeight]);
    assert.ok(font[0] > 40 && font[1], `large, and all of it in sight: ${font}`);
   await shot('large');
    await page.keyboard.press('Escape');
    await big.waitFor({ state: 'detached' });
    assert.equal((await cards()).length, before);
    await touch.focus(); await touch.press('Escape'); await touch.press('Escape');
    await layer.waitFor({ state: 'detached' });
    await close('Physics textbook.pdf');
  });

  await srv.step('with fingers: a tap takes a sentence, a drag an area, two fingers zoom without choosing', async () => {
    await open(S('Physics textbook.pdf'));
    await page.locator('canvas.pdf-page').waitFor();
    await btn('Cut out').click();
    await layer.getByText('Tap a sentence, or drag').waitFor();
    const cdp = await page.context().newCDPSession(page);
    const send = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    let b = await page.locator('canvas.pdf-page').boundingBox();
    const pt = (x, y) => [b.x + (x / 595) * b.width, b.y + (y / 842) * b.height];
    await send('touchStart', pt(300, 115)); await send('touchEnd');
    await chosen.waitFor();
    assert.match(await chosen.innerText(), /^A glass prism separates .* amount\.$/s);
    await layer.getByRole('button', { name: 'Choose again' }).click();
    const [cx, cy] = pt(300, 300);
    await send('touchStart', [cx - 40, cy]); await send('touchStart', [cx - 40, cy], [cx + 40, cy]);
    for (let d = 48; d <= 80; d += 8) await send('touchMove', [cx - d, cy], [cx + d, cy]);
    await send('touchEnd');
    const wide = (await page.locator('canvas.pdf-page').boundingBox()).width;
    assert.ok(wide > b.width * 1.5, `zoomed: ${b.width} to ${wide}`);
    assert.equal(await chosen.count(), 0);
    await page.waitForTimeout(300);
    b = await page.locator('canvas.pdf-page').boundingBox();
    const from = pt(200, 240), to = pt(400, 330);
    await send('touchStart', from);
    for (let i = 1; i <= 6; i++) await send('touchMove', [from[0] + ((to[0] - from[0]) * i) / 6, from[1] + ((to[1] - from[1]) * i) / 6]);
    await send('touchEnd');
    await layer.getByRole('button', { name: 'Read the words' }).waitFor();
    await shot('touch');
    await layer.getByRole('button', { name: 'Choose again' }).click();
    await layer.getByRole('button', { name: 'Done' }).click();
    await close('Physics textbook.pdf');
  });

  await srv.step('Word, slides and a drawing: a sentence, or a part as it looks', async () => {
    await open(S('Refraction worksheet.docx'));
    await page.locator('.doc-page').waitFor();
    await btn('Cut out').click();
    await layer.getByText('Tap a sentence').waitFor();
    for (let i = 0; i < 3; i++) await touch.press('ArrowRight');
    const t = await chosen.innerText();
    console.log('    document:', t);
    assert.ok((await page.locator('.doc-page').innerText()).replace(/\s+/g, ' ').includes(t.replace(/\s+/g, ' ')), 'the words are in the document');
    await shot('doc');
    await layer.getByRole('button', { name: 'Choose again' }).click();
    await layer.getByRole('button', { name: 'Whole page' }).click();
    await layer.getByRole('button', { name: 'Show large' }).click();
    await page.locator('.spotlight img').waitFor(); await page.waitForTimeout(300);
    await shot('doc-picture');
    await page.keyboard.press('Escape');
    await close('Refraction worksheet.docx');
    await open(S('Refraction slides.pptx'));
    await page.getByTestId('slide').waitFor();
    await btn('Cut out').click();
    await layer.getByText('Tap a sentence').waitFor();
    await touch.press('ArrowRight');
    console.log('    slide:', await chosen.innerText());
    await layer.getByRole('button', { name: 'As a picture' }).click();
    await page.waitForTimeout(900);
    await shot('slide');
    await close('Refraction slides.pptx');
    await open(S('Shop floor.dxf'));
    await page.getByTestId('drawing').waitFor();
    await btn('Cut out').click();
    const d = await page.getByTestId('drawing').boundingBox();
    await drag(d.x + d.width * 0.1, d.y + d.height * 0.1, d.x + d.width * 0.6, d.y + d.height * 0.7);
    await layer.getByRole('button', { name: 'Show large' }).click();
    await page.locator('.spotlight img').waitFor(); await page.waitForTimeout(300);
    await shot('drawing');
    await page.keyboard.press('Escape');
    await close('Shop floor.dxf');
  });

  await srv.step('Look up: the address holds only the words, and a found sentence comes back with its source', async () => {
    await btn('More').click(); await btn('Search on Google').click();
    const card = page.getByRole('dialog', { name: 'Search on Google' });
    assert.equal(await card.getByTestId('look-web').isDisabled(), true);
    await card.getByLabel('What to look for').fill('why does a prism split light');
    const go = card.getByTestId('look-web');
    assert.equal(await go.getAttribute('href'), 'https://www.google.com/search?q=why%20does%20a%20prism%20split%20light&safe=active');
    assert.deepEqual([await go.getAttribute('target'), await go.getAttribute('rel')], ['_blank', 'noopener noreferrer']);
    assert.match(await card.getByRole('link', { name: 'Books' }).getAttribute('href'), /&udm=36&safe=active$/);
    await card.getByRole('button', { name: 'Bring something back' }).click();
    await card.getByLabel('Paste words, a picture or a link').click();
    await paste('text', 'https://www.example.org/optics?chapter=9');
    assert.equal(await card.getByLabel('Where it is from').inputValue(), 'example.org');
    await card.getByLabel('Paste words, a picture or a link').fill('Newton used a prism. He showed that white light is a mixture. Others doubted him.');
    await card.getByRole('button', { name: 'He showed that white light is a mixture.' }).click();
    await shot('look-up');
    await card.getByRole('button', { name: 'Put on the board' }).click();
    await page.locator('.surface [data-block=card]').getByText('He showed that').waitFor(); // on a new page if this one is full
    assert.deepEqual((await cards()).at(-1), ['He showed that white light is a mixture.', 'example.org']);
    await card.getByRole('button', { name: 'Close search on google' }).click();
    const bar = page.getByRole('toolbar', { name: 'Card tools' });
    assert.equal(await bar.getByRole('link', { name: 'Open link' }).getAttribute('href'), 'https://www.example.org/optics?chapter=9');
    await bar.getByRole('button', { name: 'Source' }).click();
    await bar.getByLabel('From').fill('Opticks, 1704');
    assert.equal((await cards()).at(-1)[1], 'Opticks, 1704');
    await shot('quote');
  });

  await srv.step('Ctrl+V: a sentence and a picture go on the board, several sentences are offered one by one', async () => {
    await page.evaluate(() => document.activeElement?.blur());
    await paste('text', 'Red deviates least.');
    await page.locator('.surface [data-block=card]').getByText('Red deviates least.').waitFor();
    await page.evaluate(() => document.activeElement?.blur());
    await paste('picture', png);
    await page.getByRole('toolbar', { name: 'Picture tools' }).waitFor();
    await shot('pasted');
    await page.evaluate(() => document.activeElement?.blur());
    await paste('text', 'First sentence here. Second sentence here.');
    const card = page.getByRole('dialog', { name: 'Search on Google' });
    await card.getByRole('button', { name: 'Second sentence here.' }).waitFor();
    await card.getByRole('button', { name: 'Close search on google' }).click();
  });

  await srv.step('a part of a picture on the board is cut out; the picture stays', async () => {
    const pics = await images();
    await btn('Cut out a part').click();
    const dlg = page.getByRole('dialog', { name: 'Cut out a part' });
    await dlg.locator('.cut-stage > img').waitFor();
    const b = await dlg.locator('.cut-stage > img').boundingBox();
    await drag(b.x + b.width * 0.1, b.y + b.height * 0.1, b.x + b.width * 0.5, b.y + b.height * 0.9);
    await dlg.getByRole('button', { name: 'Read the words' }).waitFor();
    await shot('picture');
    await dlg.getByRole('button', { name: 'Put on the board' }).click();
    await dlg.waitFor({ state: 'detached' });
    await page.waitForTimeout(500);
    await shot('picture-placed');
    assert.ok(await images() >= 1 && pics >= 1);
  });

  await srv.step('the words of a scan are read on this device and checked before they are used', async () => {
    const scan = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 200; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 900, 200); x.fillStyle = '#000'; x.font = '40px serif'; x.fillText('Violet light bends the most.', 40, 110); return c.toDataURL('image/png').split(',')[1]; });
    await open({ name: 'Scan.png', mimeType: 'image/png', buffer: Buffer.from(scan, 'base64') });
    await page.locator('.underlay img').waitFor();
    await btn('Cut out').click();
    await layer.getByRole('button', { name: 'Whole page' }).click();
    await layer.getByRole('button', { name: 'Read the words' }).click();
    const box = layer.getByLabel(/Read from a picture/);
    await box.waitFor({ timeout: 40_000 });
    assert.equal((await box.inputValue()).trim(), 'Violet light bends the most.');
    await shot('scan');
    await layer.getByRole('button', { name: 'Put words on the board' }).click();
    await page.waitForTimeout(300);
    assert.deepEqual((await cards()).at(-1), ['Violet light bends the most.', 'Scan']);
    await close('Scan.png');
  });

  await srv.step('a picture of a window comes into the cutting window, never straight onto the board', async () => {
    const pics = await images();
    await btn('More').click(); await btn('Search on Google').click();
    await btn('Bring something back').click(); await btn('Picture of a window').click();
    const dlg = page.getByRole('dialog', { name: 'Cut out a part' });
    await dlg.locator('.cut-stage > img').waitFor();
    assert.equal(await images(), pics);
    await page.keyboard.press('Escape');
    await dlg.waitFor({ state: 'detached' });
  });

  await srv.step('Undo takes the last part away, and the others are there after opening the board again', async () => {
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('Escape');
    await paste('text', 'A sentence to take back.');
    const last = page.locator('.surface [data-block=card]').getByText('A sentence to take back.');
    await last.waitFor();
    await page.keyboard.press('Control+z');
    await last.waitFor({ state: 'detached' });
    await page.waitForTimeout(1500);
    await page.reload();
    await btn('Previous page').first().waitFor();
    for (let i = 0; i < 6 && !(await cards()).flat().includes('Opticks, 1704'); i++) { await btn('Previous page').first().click(); await page.waitForTimeout(200); }
    assert.ok((await cards()).some((c) => c[0] === 'He showed that white light is a mixture.' && c[1] === 'Opticks, 1704'));
    assert.deepEqual(errors, []);
  });
} catch { /* reported by the step */ } finally {
  await browser.close();
  srv.finish('m5-clip-results.json');
}
