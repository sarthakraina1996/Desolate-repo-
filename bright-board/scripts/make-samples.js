// Generates the sample files used by the demo, tests and templates:
//   samples/Rollout budget.xlsx   three city sheets, formulas with saved results, Indian format
//   samples/Physics textbook.pdf  a short three-page optics chapter (our own text and figure)
//   samples/Prism.png             the dispersion figure as an image
// Run: npm run samples
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeXlsx } from '../shared/xlsx-writer.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'samples');
fs.mkdirSync(out, { recursive: true });

// ---------- workbook ----------
const INR = '[$₹-4009]#,##,##0';
const cities = {
  Delhi: [['Displays', 4, 75000], ['Mounts', 4, 2500], ['Install', 1, 12000], ['Freight', 1, 8000]],
  Gurugram: [['Displays', 3, 75000], ['Mounts', 3, 2500], ['Install', 1, 10000], ['Freight', 1, 6500]],
  Mumbai: [['Displays', 5, 78000], ['Mounts', 5, 2600], ['Install', 2, 12500], ['Freight', 1, 9500]],
};
const sheets = Object.entries(cities).map(([city, rows]) => {
  const total = rows.reduce((sum, [, u, r]) => sum + u * r, 0);
  return {
    name: city,
    frozen: { rows: 1, cols: 0 },
    widths: [16, 10, 14, 16],
    rows: [
      ['Item', 'Units', 'Rate (₹)', 'Total (₹)'].map((v) => ({ v, bold: true })),
      ...rows.map(([item, units, rate], i) => [item, units, { v: rate, fmt: INR }, { v: units * rate, f: `B${i + 2}*C${i + 2}`, fmt: INR }]),
      [{ v: 'Total', bold: true }, null, null, { v: total, f: 'SUM(D2:D5)', fmt: INR, bold: true, fill: 'EDF3FF' }],
    ],
  };
});
fs.writeFileSync(path.join(out, 'Rollout budget.xlsx'), writeXlsx(sheets));
console.log('wrote samples/Rollout budget.xlsx');

// ---------- figure, PDF and image (rendered with the pre-installed Chromium) ----------
const prism = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 340" width="700" height="340">
  <rect width="700" height="340" rx="24" fill="#142f70"/>
  <path d="M60 230 L262 178 L318 184" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M230 60 L360 280 L100 280 Z" fill="#dfe9fb" fill-opacity=".55" stroke="#fff" stroke-width="4"/>
  ${['#ed343b', '#ff8528', '#ffde20', '#51bc63', '#38b9f4', '#395edf', '#783fbe']
    .map((c, i) => `<path d="M318 184 L640 ${150 + i * 18} L640 ${166 + i * 18} Z" fill="${c}"/>`).join('')}
</svg>`;
fs.writeFileSync(path.join(out, 'Prism.svg'), prism);

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  try {
    const { createRequire } = await import('node:module');
    ({ chromium } = createRequire(import.meta.url)('playwright'));
  } catch {
    console.log('Playwright is not available: skipped the PDF and PNG samples.');
    process.exit(0);
  }
}
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2 });
await page.setContent(`<body style="margin:0;background:transparent">${prism}</body>`);
await page.locator('svg').screenshot({ path: path.join(out, 'Prism.png'), omitBackground: true });

const chapter = (n, title, body) => `<section style="page-break-after:always;padding:56px 64px;font-family:Georgia,serif;color:#1b2540">
  <div style="font:700 12px Arial;letter-spacing:2px;color:#223f86">CHAPTER 9 / OPTICS · PAGE ${n}</div>
  <h1 style="font:700 34px Arial;margin:12px 0 18px">${title}</h1>${body}</section>`;
await page.setContent(`<html><body style="margin:0">
${chapter(1, 'The visible spectrum', `<p style="font-size:17px;line-height:1.6">White light contains many wavelengths. A glass prism separates them because the glass bends each wavelength by a different amount. This spreading of light into its colours is called <b>dispersion</b>.</p>${prism}<p style="font:14px Arial;color:#555">Fig. 9.2 Light passing through a prism.</p>`)}
${chapter(2, 'Why violet bends most', '<p style="font-size:17px;line-height:1.6">The refractive index of glass is slightly higher for shorter wavelengths. Violet light therefore slows down more and deviates most; red deviates least. The order from least to most deviation is red, orange, yellow, green, blue, indigo, violet.</p><p style="font-size:17px;line-height:1.6"><b>Try it:</b> place a second, inverted prism in the path of the spectrum. The colours recombine into white light.</p>')}
${chapter(3, 'Check your understanding', '<ol style="font-size:17px;line-height:1.9"><li>Define dispersion of light.</li><li>Which colour deviates least through a prism?</li><li>What happens when a second, inverted prism is placed in the spectrum?</li></ol>')}
</body></html>`);
await page.pdf({ path: path.join(out, 'Physics textbook.pdf'), format: 'A4', printBackground: true });
await browser.close();
console.log('wrote samples/Physics textbook.pdf, samples/Prism.png, samples/Prism.svg');
