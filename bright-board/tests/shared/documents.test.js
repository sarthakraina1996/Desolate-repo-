// Document import logic that runs without a browser: EPUB package reading, DRM refusal, unsafe
// zips, section splitting and path resolution. Uses the generated samples in samples/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { zipSync, strToU8 } from 'fflate';
import { safeUnzip, readEpubPackage, resolvePath, textSections, splitByHeadings, mergeTiny, documentType, DocumentError } from '../../shared/documents.js';

const read = (p) => new Uint8Array(fs.readFileSync(new URL(p, import.meta.url)));

test('EPUB: spine order, title, language and resources from the sample book', () => {
  const files = safeUnzip(read('../../samples/Light and colour.epub'));
  const pkg = readEpubPackage(files);
  assert.equal(pkg.title, 'Light and colour');
  assert.equal(pkg.language, 'en');
  assert.deepEqual(pkg.spine, ['OEBPS/ch1.xhtml', 'OEBPS/ch2.xhtml', 'OEBPS/ch3.xhtml']);
  assert.ok(files['OEBPS/images/prism.png']);
});

test('EPUB with encrypted chapters is refused as DRM-protected; font obfuscation alone is allowed', () => {
  assert.throws(() => readEpubPackage(safeUnzip(read('../fixtures/protected.epub'))), /protected by DRM/);
  const files = safeUnzip(read('../../samples/Light and colour.epub'));
  files['META-INF/encryption.xml'] = strToU8('<encryption><EncryptedData><CipherData><CipherReference URI="OEBPS/fonts/a.otf"/></CipherData></EncryptedData></encryption>');
  assert.equal(readEpubPackage(files).spine.length, 3);
});

test('unsafe zips: traversal paths, damaged data and expansion limits are refused', () => {
  const evil = zipSync({ '../evil.txt': strToU8('x') });
  assert.throws(() => safeUnzip(evil), /unsafe paths/);
  assert.throws(() => safeUnzip(new Uint8Array([1, 2, 3, 4])), DocumentError);
  const big = zipSync({ 'a.txt': new Uint8Array(2_000_000) });
  assert.throws(() => safeUnzip(big, { maxEntries: 10, maxEntry: 1_000_000, maxTotal: 5_000_000 }), /more data/);
  const many = zipSync(Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`f${i}.txt`, strToU8('x')])));
  assert.throws(() => safeUnzip(many, { maxEntries: 10, maxEntry: 1e6, maxTotal: 1e7 }), /too many parts/);
});

test('relative paths resolve inside the book and never outside it', () => {
  assert.equal(resolvePath('OEBPS/text/ch1.xhtml', '../images/a.png'), 'OEBPS/images/a.png');
  assert.equal(resolvePath('OEBPS/ch1.xhtml', 'images/a%20b.png#x'), 'OEBPS/images/a b.png');
  assert.equal(resolvePath('ch1.xhtml', '../../../etc/passwd'), 'etc/passwd');
  assert.equal(resolvePath('ch1.xhtml', 'https://example.com/a.png'), null);
});

test('sections: plain text splits by length, HTML splits at headings, tiny sections merge', () => {
  const long = Array.from({ length: 40 }, (_, i) => `Paragraph ${i} ` + 'word '.repeat(100)).join('\n\n');
  const t = textSections(long, 'Notes');
  assert.ok(t.length >= 2);
  assert.ok(!/<script/i.test(textSections('<script>alert(1)</script>', 'x')[0].html), 'text is escaped');
  const parts = splitByHeadings('<p>Intro</p><h1>One</h1><p>a</p><h1>Two &amp; more</h1><p>b</p>', 'Doc');
  assert.deepEqual(parts.map((p) => p.title), ['Doc', 'One', 'Two & more']);
  const merged = mergeTiny([{ title: 'Cover', html: '<p>x</p>' }, { title: 'Chapter 1', html: '<p>' + 'y'.repeat(200) + '</p>' }]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].title, 'Chapter 1');
  assert.throws(() => mergeTiny(Array.from({ length: 5 }, (_, i) => ({ title: String(i), html: '<p>' + 'z'.repeat(100) + '</p>' })), 80, { maxSections: 3 }), /more than 3/);
});

test('document types are recognised by extension only', () => {
  assert.equal(documentType('Worksheet.DOCX').format, 'docx');
  assert.equal(documentType('notes.md').format, 'markdown');
  assert.equal(documentType('book.epub').format, 'epub');
  assert.equal(documentType('slides.pptx'), null);
});
