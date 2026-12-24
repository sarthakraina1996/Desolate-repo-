// Browser check for M2 documents and layouts: Word, EPUB and Markdown open as sanitised reading
// panes with notes, contents and search; protected and unsupported files are refused with a
// reason; the split dialog offers only arrangements that fit; panes swap and lock; a saved
// .brightboard keeps the document pane.
// Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m2-documents.js
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium, startServer, teacherPage, root, out } from './harness.js';
import { readPackage } from '../shared/package.js';
import { zipSync, strToU8 } from 'fflate';

const srv = await startServer('docs');
const step = (t, fn) => srv.step(t, fn);
const sample = (n) => path.join(root, 'samples', n);
const browser = await chromium.launch();
try {
  console.log(`Bright Board M2 documents and layouts on ${srv.base}`);
  let page;
  const errors = [];
  await step('Teacher signs in and opens a new board', async () => {
    ({ page } = await teacherPage(srv, browser));
    srv.page = page;
    page.on('pageerror', (e) => { errors.push(e.message); console.log('    pageerror:', e.message, e.stack?.split('\n').slice(0, 6).join(' / ')); });
    await page.getByRole('button', { name: /New board/ }).click();
    await page.waitForURL(/\/board\//);
    await page.locator('.pane .surface').first().waitFor();
  });

  const importFile = async (file) => {
    await page.locator('input[type=file][multiple]').setInputFiles(file);
  };
  const docPane = (title) => page.locator('.pane', { has: page.locator('.pane-title', { hasText: title }) });

  await step('Word document opens as a converted reading pane beside the whiteboard', async () => {
    await importFile(sample('Refraction worksheet.docx'));
    const pane = docPane('Refraction worksheet.docx');
    await pane.locator('.doc-page h1', { hasText: 'Refraction worksheet' }).waitFor({ timeout: 20_000 });
    await pane.locator('.doc-page h2', { hasText: 'Part B: Calculations' }).waitFor();
    await pane.getByText('Converted').waitFor({ state: 'attached' }); assert.ok(await pane.locator('.pane-lock.conv svg').isVisible(), 'the mark stays when its word has no room');
    assert.equal(await page.locator('.pane').count(), 2, 'two panes: document and whiteboard');
  });

  await step('Notes written over the document stay on its layer', async () => {
    const pane = docPane('Refraction worksheet.docx');
    const b = await pane.locator('.surface').boundingBox();
    await page.mouse.move(b.x + 120, b.y + 160); await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(b.x + 120 + i * 20, b.y + 160 + (i % 2) * 6);
    await page.mouse.up();
    await pane.locator('svg.ink > g > path[fill]:not(.live)').first().waitFor();
    await page.screenshot({ path: `${out}/m2-10-docx.png` });
  });

  await step('EPUB book: chapters as pages, scripts and handlers removed, packaged images shown', async () => {
    await importFile(sample('Light and colour.epub'));
    const pane = docPane('Light and colour');
    await pane.locator('.doc-page h1', { hasText: 'What is light?' }).waitFor({ timeout: 20_000 });
    await pane.getByText('1 of 3').waitFor();
    await pane.getByRole('button', { name: /Next page/i }).click();
    await pane.locator('.doc-page h1', { hasText: 'Refraction' }).waitFor();
    assert.equal(await pane.locator('.doc-page script, .doc-page [onclick], .doc-page style').count(), 0);
    assert.equal(await page.title(), await page.evaluate(() => document.title));
    assert.notEqual(await page.title(), 'x', 'book script did not run');
    await pane.getByRole('button', { name: /Next page/i }).click();
    const img = pane.locator('.doc-page img');
    await img.waitFor();
    assert.match(await img.getAttribute('src'), /^blob:/);
    await page.waitForFunction(() => document.querySelector('.doc-page img')?.naturalWidth > 0);
    await page.screenshot({ path: `${out}/m2-11-epub.png` });
  });

  await step('Contents and search find text across chapters and jump there', async () => {
    const pane = docPane('Light and colour');
    await pane.getByRole('button', { name: 'Light and colour options' }).click();
    await page.getByRole('button', { name: 'Contents and search' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Search this document').fill('glass');
    await dlg.getByText(/matches in 2 sections/).waitFor();
    await page.screenshot({ path: `${out}/m2-12-contents.png` });
    await dlg.getByRole('button', { name: /Refraction/ }).click();
    await pane.getByText('2 of 3').waitFor();
  });

  await step('Markdown renders headings and tables', async () => {
    await importFile(sample('Optics notes.md'));
    const pane = docPane('Optics notes.md');
    await pane.locator('.doc-page h1', { hasText: 'Reflection of light' }).waitFor({ timeout: 20_000 });
    await pane.getByRole('button', { name: /Next page/i }).click();
    await pane.locator('.doc-page td', { hasText: 'Crown glass' }).waitFor();
  });

  await step('A DRM-protected book and an old .ppt deck are refused with a reason', async () => {
    await importFile(path.join(root, 'tests', 'fixtures', 'protected.epub'));
    await page.getByRole('alert').filter({ hasText: /protected by DRM/ }).waitFor({ timeout: 20_000 });
    await page.getByRole('alert').getByRole('button', { name: 'Dismiss' }).click();
    const deck = path.join(out, 'Lesson.ppt');
    fs.writeFileSync(deck, 'not really a deck');
    await importFile(deck);
    await page.getByRole('alert').filter({ hasText: /Old \.ppt decks cannot be read here/ }).waitFor();
    await page.getByRole('alert').getByRole('button', { name: 'Dismiss' }).click();
  });

  await step('A long conversion can be cancelled; nothing is added', async () => {
    // A 1,500-chapter book takes a few seconds to prepare, long enough to press Cancel.
    const n = 1500;
    const files = {
      mimetype: strToU8('application/epub+zip'),
      'META-INF/container.xml': strToU8('<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="b/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
      'b/content.opf': strToU8(`<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Long book</dc:title></metadata><manifest>${Array.from({ length: n }, (_, i) => `<item id="c${i}" href="c${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${Array.from({ length: n }, (_, i) => `<itemref idref="c${i}"/>`).join('')}</spine></package>`),
    };
    for (let i = 0; i < n; i++) files[`b/c${i}.xhtml`] = strToU8(`<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Chapter ${i + 1}</h1>${'<p>Light travels in straight lines until something bends it.</p>'.repeat(80)}</body></html>`);
    const book = path.join(out, 'Long book.epub');
    fs.writeFileSync(book, zipSync(files));
    const panes = await page.locator('.pane').count();
    await importFile(book);
    await page.getByTestId('cancel-import').click({ timeout: 20_000 });
    await page.getByRole('alert').filter({ hasText: 'Cancelled. Nothing was added to the board.' }).waitFor({ timeout: 20_000 });
    assert.equal(await page.locator('.pane').count(), panes, 'no pane was added');
    await page.getByRole('alert').getByRole('button', { name: 'Dismiss' }).click();
  });

  await step('Split dialog: stacking is unavailable on 1366×768; 60/40 applies', async () => {
    await page.getByRole('button', { name: 'Split' }).click();
    const dlg = page.getByRole('dialog');
    assert.equal(await dlg.getByRole('radio', { name: 'Stacked' }).isDisabled(), true, 'two stacked panes would be too short here');
    await dlg.getByRole('radio', { name: '60 / 40' }).click();
    await page.screenshot({ path: `${out}/m2-13-split.png` });
    await dlg.getByRole('button', { name: /Close/ }).click();
    const [a, b] = await page.locator('.pane-slot').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
    assert.ok(a > b * 1.3, `first pane wider (${a} vs ${b})`);
  });

  await step('Swap moves panes; a locked pane ignores the pen', async () => {
    const first = async () => (await page.locator('.pane-slot').first().locator('.pane-title').textContent()).trim();
    const before = await first();
    await page.locator('.pane-slot').first().getByRole('button', { name: /options$/ }).click();
    await page.getByRole('button', { name: 'Swap with the next pane' }).click();
    await page.waitForFunction((t) => document.querySelector('.pane-slot .pane-title')?.textContent.trim() !== t, before);
    const slot = page.locator('.pane-slot').first();
    await slot.getByRole('button', { name: /options$/ }).click();
    await page.getByRole('button', { name: 'Lock this pane' }).click();
    await slot.getByText('Locked').waitFor();
    const count = () => slot.locator('svg.ink > g > path[fill]:not(.live)').count();
    const n = await count();
    const b = await slot.locator('.surface').boundingBox();
    await page.mouse.move(b.x + 200, b.y + 200); await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(b.x + 200 + i * 15, b.y + 220);
    await page.mouse.up();
    await page.waitForTimeout(300);
    assert.equal(await count(), n, 'no ink on a locked pane');
  });

  await step('Saved .brightboard keeps the document panes and their notes', async () => {
    await page.getByRole('button', { name: 'Save session' }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save to device' }).click()]);
    const file = path.join(out, 'm2-documents.brightboard');
    await dl.saveAs(file);
    const pkg = await readPackage(new Uint8Array(fs.readFileSync(file)));
    const docs = pkg.board.panes.filter((p) => p.type === 'document');
    assert.deepEqual(docs.map((p) => p.source.name).sort(), ['Light and colour.epub', 'Optics notes.md', 'Refraction worksheet.docx'].sort());
    const docx = docs.find((p) => p.source.name.endsWith('.docx'));
    assert.ok(Object.values(docx.annotations).flat().length >= 1, 'note on the Word document kept');
    assert.ok(pkg.board.panes.some((p) => p.locked), 'lock kept');
  });

  await step('No page errors', async () => { assert.deepEqual(errors, []); });
} finally {
  await browser.close();
  srv.finish('m2-documents-results.json');
}
