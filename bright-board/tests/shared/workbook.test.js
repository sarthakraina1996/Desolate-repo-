import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeXlsx } from '../../scripts/lib/xlsx-writer.js';
import { parseXml, shiftFormula } from '../../shared/xlsx.js';
import { zipSync, strToU8 } from 'fflate';
import { readXlsx, readDelimited, verifyCell, getter, displayCell, formatValue, evaluate, parseRange, colName, colIndex } from '../../shared/workbook.js';

const samples = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'samples');

test('opens the sample workbook with three tabs, formulas and cached values', async () => {
  const bytes = fs.readFileSync(path.join(samples, 'Rollout budget.xlsx'));
  const wb = await readXlsx(bytes);
  assert.deepEqual(wb.sheets.map((s) => s.name), ['Delhi', 'Gurugram', 'Mumbai']);
  const delhi = wb.sheets[0];
  assert.equal(delhi.frozen.rows, 1);
  const d6 = delhi.cells.D6;
  assert.equal(d6.f, '=SUM(D2:D5)');
  assert.equal(d6.v, 330000);
  assert.equal(displayCell(d6), '₹3,30,000');
  assert.equal(displayCell(delhi.cells.D2), '₹3,00,000');
  assert.equal(delhi.cells.A1.b, true);
  // The required verification: INR 330,000 from the four sample rows.
  const check = verifyCell(d6, getter(delhi));
  assert.equal(check.status, 'verified');
  assert.equal(check.computed, 330000);
  assert.equal(verifyCell(delhi.cells.D2, getter(delhi)).status, 'verified');
});

test('a stale cached value is flagged, not silently recomputed', async () => {
  const book = await readXlsx(writeXlsx([{ name: 'S', rows: [[1], [2], [{ v: 99, f: 'SUM(A1:A2)' }], [{ v: 1, f: 'VLOOKUP(1,A1:A2,1,FALSE)' }], [{ f: 'A1+A2' }]] }]));
  const s = book.sheets[0];
  assert.equal(verifyCell(s.cells.A3, getter(s)).status, 'stale');
  assert.equal(verifyCell(s.cells.A4, getter(s)).status, 'not-evaluated');
  assert.equal(verifyCell(s.cells.A5, getter(s)).status, 'missing');
});

test('macro-enabled and externally linked workbooks warn and never run anything', async () => {
  const { unzipSync } = await import('fflate');
  const files = unzipSync(writeXlsx([{ name: 'S', rows: [['x']] }]));
  files['xl/vbaProject.bin'] = strToU8('not really vba');
  files['xl/externalLinks/externalLink1.xml'] = strToU8('<externalLink/>');
  const book = await readXlsx(zipSync(files));
  assert.equal(book.macros, true);
  assert.equal(book.externalLinks, 1);
  assert.ok(book.warnings.some((w) => /never run/.test(w)));
  assert.ok(book.warnings.some((w) => /not refreshed/.test(w)));
});

test('reads a workbook written by another library (ExcelJS) the same way', async () => {
  const wb = await readXlsx(fs.readFileSync(path.join(samples, '..', 'tests', 'fixtures', 'written-by-exceljs.xlsx')));
  const delhi = wb.sheets[0];
  assert.deepEqual(wb.sheets.map((s) => s.name), ['Delhi', 'Gurugram', 'Mumbai']);
  assert.equal(delhi.cells.D6.f, '=SUM(D2:D5)');
  assert.equal(displayCell(delhi.cells.D6), '₹3,30,000');
  assert.equal(delhi.cells.D6.bg, '#EDF3FF');
  assert.equal(delhi.frozen.rows, 1);
  assert.equal(verifyCell(delhi.cells.D6, getter(delhi)).status, 'verified');
});

test('cell types, dates, styles, merges, widths and hidden sheets', async () => {
  const when = new Date(Date.UTC(2026, 11, 20));
  const bytes = writeXlsx([
    { name: 'Data', widths: [20, 8], merges: ['A5:B5'], frozen: { rows: 1, cols: 1 }, rows: [
      [{ v: 'Name', bold: true, italic: true, align: 'center' }, { v: 'On', fill: 'FFF4F2' }],
      [{ v: 'inline text', inline: true }, true],
      [{ v: when }, { v: '#DIV/0!', error: true }],
      [{ v: 0.256, fmt: '0.0%' }, { v: 'Fe & <O>', f: 'A1&"x"' }],
      ['Merged across'],
    ] },
    { name: 'Notes', hidden: true, rows: [['secret-ish']] },
    { name: 'Gone', hidden: 'very', rows: [['never shown']] },
  ]);
  const wb = await readXlsx(bytes);
  assert.deepEqual(wb.sheets.map((s) => [s.name, s.hidden]), [['Data', false], ['Notes', true]]);
  const s = wb.sheets[0];
  assert.deepEqual([s.cells.A1.b, s.cells.A1.i, s.cells.A1.a], [true, true, 'center']);
  assert.equal(s.cells.B1.bg, '#FFF4F2');
  assert.equal(s.cells.A2.v, 'inline text');
  assert.equal(s.cells.B2.v, true);
  assert.equal(s.cells.A3.d, true);
  assert.equal(displayCell(s.cells.A3), '20-Dec-2026');
  assert.equal(s.cells.B3.v, '#DIV/0!');
  assert.equal(displayCell(s.cells.A4), '25.6%');
  assert.deepEqual([s.cells.B4.v, s.cells.B4.f], ['Fe & <O>', '=A1&"x"']);
  assert.deepEqual(s.merges, ['A5:B5']);
  assert.deepEqual(s.frozen, { rows: 1, cols: 1 });
  assert.equal(s.widths[0], 20 * 8 + 12);
});

test('shared formulas are translated to each cell', async () => {
  const rows = [[1, 10], [2, 20], [3, 30]].map(([a, b], i) => [a, b, i === 0
    ? { v: a * b, f: 'A1*B1+$A$1', shared: { si: 0, ref: 'C1:C3' } }
    : { v: a * b + 1, shared: { si: 0 } }]);
  const s = (await readXlsx(writeXlsx([{ name: 'S', rows }]))).sheets[0];
  assert.deepEqual([s.cells.C1.f, s.cells.C2.f, s.cells.C3.f], ['=A1*B1+$A$1', '=A2*B2+$A$1', '=A3*B3+$A$1']);
  assert.equal(verifyCell(s.cells.C3, getter(s)).status, 'verified');
  assert.equal(shiftFormula('SUM(A1:B2)&"A1"&LOG10(C3)', 1, 1), 'SUM(B2:C3)&"A1"&LOG10(D4)');
  assert.equal(shiftFormula('A1', -1, 0), '#REF!');
});

test('XML with a DOCTYPE and zip bombs are refused', async () => {
  assert.throws(() => parseXml('<!DOCTYPE x [<!ENTITY a "b">]><x>&a;</x>'), /DOCTYPE/);
  assert.equal(parseXml('<a x="1 &amp; 2"><b>&#65;&lt;</b><![CDATA[<raw>]]></a>').children[0].text, 'A<');
  const { unzipSync } = await import('fflate');
  const files = unzipSync(writeXlsx([{ name: 'S', rows: [['x']] }]));
  files['xl/worksheets/sheet1.xml'] = strToU8(`<worksheet><sheetData>${'<row/>'.repeat(4_000_000)}</sheetData></worksheet>`);
  await assert.rejects(readXlsx(zipSync(files, { level: 9 })), /expands to more data/);
});

test('corrupt and encrypted files give clear errors', async () => {
  await assert.rejects(readXlsx(new Uint8Array([1, 2, 3, 4])), /not a valid Excel workbook/);
  await assert.rejects(readXlsx(zipSync({ EncryptedPackage: strToU8('x'), EncryptionInfo: strToU8('y') })), /password-protected/);
});

test('CSV and TSV with quotes and embedded newlines', () => {
  const csv = readDelimited('Item,Note\n"Displays, 4K","line one\nline two"\nMounts,10\n');
  assert.equal(csv.sheets[0].cells.A2.v, 'Displays, 4K');
  assert.equal(csv.sheets[0].cells.B2.v, 'line one\nline two');
  assert.equal(csv.sheets[0].cells.B3.v, 10);
  assert.equal(readDelimited('a\tb\n1\t2').kind, 'tsv');
});

test('number formats', () => {
  assert.equal(formatValue(1234567, '#,##0'), '1,234,567');
  assert.equal(formatValue(1234567, '#,##,##0'), '12,34,567');
  assert.equal(formatValue(0.256, '0.0%'), '25.6%');
  assert.equal(formatValue(-1500, '#,##0;(#,##0)'), '(1,500)');
  assert.equal(formatValue(3.14159, '0.00'), '3.14');
  assert.equal(formatValue(new Date(Date.UTC(2026, 11, 20)), 'dd-mmm-yyyy'), '20-Dec-2026');
  assert.equal(formatValue('text', '@'), 'text');
});

test('evaluator covers its subset and refuses the rest', () => {
  const g = (r, c) => [[2, 3], [4, 5]][r]?.[c] ?? null;
  assert.equal(evaluate('=SUM(A1:B2)', g), 14);
  assert.equal(evaluate('=(A1+B1)*A2/2', g), 10);
  assert.equal(evaluate('=AVERAGE(A1:A2)', g), 3);
  assert.equal(evaluate('=MAX(A1:B2)-MIN(A1:B2)', g), 3);
  assert.equal(evaluate('=INDIRECT("A1")', g), undefined);
  assert.equal(evaluate('=A1&B1', g), undefined);
  assert.deepEqual(parseRange('B2:A1'), { r1: 0, c1: 0, r2: 1, c2: 1 });
  assert.equal(colName(27), 'AB');
  assert.equal(colIndex('AB'), 27);
});

test('dates in a 1904-system workbook land on the right day', async () => {
  const when = new Date(Date.UTC(2026, 11, 21));
  const s = (await readXlsx(writeXlsx([{ name: 'S', rows: [[{ v: when }]] }], { date1904: true }))).sheets[0];
  assert.equal(s.cells.A1.v, when.toISOString());
  assert.equal(displayCell(s.cells.A1), '21-Dec-2026');
});
