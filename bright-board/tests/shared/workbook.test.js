import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { zipSync, strToU8 } from 'fflate';
import { readXlsx, readDelimited, verifyCell, getter, displayCell, formatValue, evaluate, parseRange, colName, colIndex } from '../../shared/workbook.js';

const samples = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'samples');

test('opens the sample workbook with three tabs, formulas and cached values', async () => {
  const bytes = fs.readFileSync(path.join(samples, 'Rollout budget.xlsx'));
  const wb = await readXlsx(bytes, ExcelJS);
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
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('S');
  ws.addRow([1]); ws.addRow([2]);
  ws.getCell('A3').value = { formula: 'SUM(A1:A2)', result: 99 };
  ws.getCell('A4').value = { formula: 'VLOOKUP(1,A1:A2,1,FALSE)', result: 1 };
  ws.getCell('A5').value = { formula: 'A1+A2' };
  const book = await readXlsx(await wb.xlsx.writeBuffer(), ExcelJS);
  const s = book.sheets[0];
  assert.equal(verifyCell(s.cells.A3, getter(s)).status, 'stale');
  assert.equal(verifyCell(s.cells.A4, getter(s)).status, 'not-evaluated');
  assert.equal(verifyCell(s.cells.A5, getter(s)).status, 'missing');
});

test('macro-enabled and externally linked workbooks warn and never run anything', async () => {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet('S').addRow(['x']);
  const base = new Uint8Array(await wb.xlsx.writeBuffer());
  const { unzipSync } = await import('fflate');
  const files = unzipSync(base);
  files['xl/vbaProject.bin'] = strToU8('not really vba');
  files['xl/externalLinks/externalLink1.xml'] = strToU8('<externalLink/>');
  const book = await readXlsx(zipSync(files), ExcelJS);
  assert.equal(book.macros, true);
  assert.equal(book.externalLinks, 1);
  assert.ok(book.warnings.some((w) => /never run/.test(w)));
  assert.ok(book.warnings.some((w) => /not refreshed/.test(w)));
});

test('corrupt and encrypted files give clear errors', async () => {
  await assert.rejects(readXlsx(new Uint8Array([1, 2, 3, 4]), ExcelJS), /not a valid Excel workbook/);
  await assert.rejects(readXlsx(zipSync({ EncryptedPackage: strToU8('x'), EncryptionInfo: strToU8('y') }), ExcelJS), /password-protected/);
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
