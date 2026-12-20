// Generates document samples written for Bright Board (our own optics lesson text):
//   samples/Optics notes.md          Markdown with headings, a list and a table
//   samples/Refraction worksheet.docx a Word document built from WordprocessingML
//   samples/Light and colour.epub    an unprotected EPUB 3 book with three chapters and a figure
//   tests/fixtures/protected.epub    an EPUB that declares encrypted chapters (must be refused)
// Run: node scripts/make-doc-samples.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync, strToU8 } from 'fflate';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'samples');
const fixtures = path.join(root, 'tests', 'fixtures');
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(fixtures, { recursive: true });
const fixed = new Date('2026-01-01T00:00:00Z');
const zip = (files, opts = {}) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, [typeof v === 'string' ? strToU8(v) : v, { mtime: fixed, ...opts[k] }]])));

// ---------- Markdown ----------
fs.writeFileSync(path.join(out, 'Optics notes.md'), `# Reflection of light

Light travels in straight lines and bounces off smooth surfaces. The **angle of incidence equals the angle of reflection**, both measured from the normal.

- The incident ray, the reflected ray and the normal lie in one plane.
- Plane mirrors form virtual, upright images the same size as the object.

# Refraction

When light passes from air into glass it slows down and bends towards the normal.

| Medium | Refractive index |
| --- | --- |
| Air | 1.0003 |
| Water | 1.33 |
| Crown glass | 1.52 |

Snell's law: n₁ sin θ₁ = n₂ sin θ₂.

# Dispersion

A prism separates white light into a spectrum because each colour refracts by a slightly different amount. Violet bends the most and red the least.
`);

// ---------- Word (.docx) ----------
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const para = (text, style) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t xml:space="preserve">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</w:t></w:r></w:p>`;
const bold = (text) => `<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
const docBody = [
  para('Refraction worksheet', 'Heading1'),
  para('Class 10 · Light: reflection and refraction'),
  para('Part A: Concepts', 'Heading2'),
  para('1. State the two laws of refraction.'),
  para('2. Why does a pencil look bent when it stands in a glass of water?'),
  bold('Remember: light bends towards the normal when it enters a denser medium.'),
  para('Part B: Calculations', 'Heading2'),
  para('3. Light enters glass (n = 1.5) at 30° to the normal. Find the angle of refraction.'),
  para('4. The speed of light in water is 2.25 × 10⁸ m/s. Find the refractive index of water.'),
  para('Answer space', 'Heading2'),
  para('Show your working on the board pane beside this document.'),
].join('');
const docx = zip({
  '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
  '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  'word/_rels/document.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  'word/styles.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="${W}"><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/></w:style></w:styles>`,
  'word/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}"><w:body>${docBody}<w:sectPr/></w:body></w:document>`,
});
fs.writeFileSync(path.join(out, 'Refraction worksheet.docx'), docx);

// ---------- EPUB ----------
const prism = fs.readFileSync(path.join(out, 'Prism.png'));
const xhtml = (title, body) => `<?xml version="1.0" encoding="utf-8"?><!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" lang="en"><head><title>${title}</title><link rel="stylesheet" href="style.css"/></head><body>${body}</body></html>`;
const chapters = {
  'OEBPS/ch1.xhtml': xhtml('What is light?', '<h1>What is light?</h1><p>Light is a form of energy that lets us see. It travels at about 3 × 10<sup>8</sup> m/s in a vacuum.</p><p>We see objects when light from them enters our eyes.</p>'),
  'OEBPS/ch2.xhtml': xhtml('Refraction', '<h1>Refraction</h1><p>Light changes direction when it crosses the boundary between two media.</p><p onclick="alert(1)">A glass slab shifts a ray sideways without changing its direction.</p><script>document.title = "x"</script>'),
  'OEBPS/ch3.xhtml': xhtml('Colours of white light', '<h1>Colours of white light</h1><p>A prism splits white light into seven colours.</p><figure><img src="images/prism.png" alt="Light dispersing through a prism"/><figcaption>Dispersion through a glass prism.</figcaption></figure><p>Remember the order with VIBGYOR.</p>'),
};
const opf = `<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">bright-board-sample-light</dc:identifier><dc:title>Light and colour</dc:title><dc:language>en</dc:language></metadata><manifest><item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="ch2.xhtml" media-type="application/xhtml+xml"/><item id="c3" href="ch3.xhtml" media-type="application/xhtml+xml"/><item id="img" href="images/prism.png" media-type="image/png"/><item id="css" href="style.css" media-type="text/css"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/><itemref idref="c3"/></spine></package>`;
const container = '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>';
const epubFiles = {
  mimetype: 'application/epub+zip',
  'META-INF/container.xml': container,
  'OEBPS/content.opf': opf,
  'OEBPS/style.css': 'body { font-family: serif; color: red; }',
  'OEBPS/images/prism.png': prism,
  ...chapters,
};
fs.writeFileSync(path.join(out, 'Light and colour.epub'), zip(epubFiles, { mimetype: { level: 0 } }));

// A protected book: chapter files are declared as encrypted (content left as-is; it is a fixture).
const encryption = '<?xml version="1.0"?><encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:CipherData><enc:CipherReference URI="OEBPS/ch1.xhtml"/></enc:CipherData></enc:EncryptedData></encryption>';
fs.writeFileSync(path.join(fixtures, 'protected.epub'), zip({ ...epubFiles, 'META-INF/encryption.xml': encryption }, { mimetype: { level: 0 } }));

console.log('Document samples written.');
