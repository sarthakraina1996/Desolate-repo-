// Spreadsheet reading for the workbook pane. Opens XLSX/XLSM with ExcelJS and CSV/TSV with a
// local parser. Shows formula text separately from the cached value the file stores. Never
// executes macros, never refreshes external links and never computes anything it cannot
// verify: a small evaluator checks supported formulas (SUM, AVERAGE, MIN, MAX, COUNT,
// arithmetic) against the cached value and marks the rest as not evaluated.
import { unzipSync } from 'fflate';

export const LIMITS = { maxBytes: 50 * 1024 * 1024, maxCells: 2_000_000 };

// ---------- references ----------
export function colName(n) {
  let s = '';
  for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
export function colIndex(name) {
  let n = 0;
  for (const ch of name.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
export function parseRef(ref) {
  const m = /^\$?([A-Z]{1,3})\$?(\d{1,7})$/i.exec(ref);
  return m ? { c: colIndex(m[1]), r: Number(m[2]) - 1 } : null;
}
export const refOf = (r, c) => `${colName(c)}${r + 1}`;
export function parseRange(range) {
  const [a, b = a] = String(range).split(':');
  const p = parseRef(a), q = parseRef(b);
  if (!p || !q) return null;
  return { r1: Math.min(p.r, q.r), c1: Math.min(p.c, q.c), r2: Math.max(p.r, q.r), c2: Math.max(p.c, q.c) };
}

// ---------- number formatting ----------
function groupIndian(intStr) {
  if (intStr.length <= 3) return intStr;
  const last3 = intStr.slice(-3);
  const rest = intStr.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest},${last3}`;
}
const groupWestern = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatValue(value, fmt = 'General') {
  if (value == null || value === '') return '';
  if (value instanceof Date) {
    if (Number.isNaN(+value)) return '#VALUE!';
    const d = value;
    const f = String(fmt || '').toLowerCase();
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    if (/mmm/.test(f)) return `${dd}-${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()}`;
    if (/^m+\/d+\/y+/.test(f)) return `${mm}/${dd}/${d.getUTCFullYear()}`;
    return `${dd}-${mm}-${d.getUTCFullYear()}`;
  }
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value !== 'number') return String(value);
  let f = String(fmt || 'General');
  // Use the positive section; show negatives with a minus or parentheses as the format asks.
  const sections = f.split(';');
  const neg = value < 0;
  if (neg && sections[1]) f = sections[1]; else f = sections[0];
  const paren = neg && /\(.*\)/.test(f);
  const currency = (/\[\$([^\]-]+)/.exec(f)?.[1]) || (/"([₹$€£¥])"/.exec(f)?.[1]) || (/([₹$€£¥])/.exec(f.replace(/\[[^\]]*\]/g, ''))?.[1]) || '';
  const core = f.replace(/\[[^\]]*\]/g, '').replace(/"[^"]*"/g, '').replace(/[₹$€£¥()\s_\\*-]/g, '');
  if (f === 'General' || !/[0#]/.test(core)) {
    const v = Math.abs(value) >= 1e15 || (Math.abs(value) < 1e-9 && value !== 0) ? value.toExponential(5) : String(Math.round(value * 1e10) / 1e10);
    return v;
  }
  const percent = core.includes('%');
  let v = Math.abs(value) * (percent ? 100 : 1);
  const decimals = (core.split('.')[1] || '').replace(/[^0#]/g, '').length;
  const fixed = v.toFixed(decimals);
  let [int, frac] = fixed.split('.');
  if (/#,##,##0/.test(core)) int = groupIndian(int);
  else if (core.includes(',')) int = groupWestern(int);
  let s = frac ? `${int}.${frac}` : int;
  if (percent) s += '%';
  if (currency) s = currency + s;
  if (neg) s = paren ? `(${s})` : `-${s}`;
  return s;
}

// ---------- formula verification ----------
// Tokenises and evaluates a small, safe subset. Anything else returns undefined.
export function evaluate(formula, getValue) {
  const src = String(formula || '').replace(/^=/, '');
  const tokens = src.match(/\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?|\d+(?:\.\d+)?(?:E[+-]?\d+)?|[A-Z]+(?=\()|[()+\-*/,]|\S/gi);
  if (!tokens) return undefined;
  let i = 0;
  const peek = () => tokens[i];
  const next = () => tokens[i++];
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : v == null || v === '' ? 0 : NaN);
  function rangeValues(t) {
    const r = parseRange(t);
    if (!r || (r.r2 - r.r1 + 1) * (r.c2 - r.c1 + 1) > 100000) throw new Error('range');
    const out = [];
    for (let rr = r.r1; rr <= r.r2; rr++) for (let cc = r.c1; cc <= r.c2; cc++) out.push(getValue(rr, cc));
    return out;
  }
  function args() {
    const list = [];
    if (next() !== '(') throw new Error('(');
    if (peek() === ')') { next(); return list; }
    for (;;) {
      const t = peek();
      if (/^\$?[A-Z]{1,3}\$?\d+:\$?[A-Z]{1,3}\$?\d+$/i.test(t)) { next(); list.push(...rangeValues(t)); }
      else list.push(expr());
      const sep = next();
      if (sep === ')') return list;
      if (sep !== ',') throw new Error(',');
    }
  }
  const FN = {
    SUM: (a) => a.filter((v) => typeof v === 'number').reduce((s, v) => s + v, 0),
    AVERAGE: (a) => { const n = a.filter((v) => typeof v === 'number'); return n.length ? n.reduce((s, v) => s + v, 0) / n.length : NaN; },
    MIN: (a) => { const n = a.filter((v) => typeof v === 'number'); return n.length ? Math.min(...n) : 0; },
    MAX: (a) => { const n = a.filter((v) => typeof v === 'number'); return n.length ? Math.max(...n) : 0; },
    COUNT: (a) => a.filter((v) => typeof v === 'number').length,
  };
  function primary() {
    const t = next();
    if (t === undefined) throw new Error('eof');
    if (t === '(') { const v = expr(); if (next() !== ')') throw new Error(')'); return v; }
    if (t === '-') return -primary();
    if (t === '+') return primary();
    if (/^\d/.test(t)) return Number(t);
    const fn = FN[t.toUpperCase()];
    if (fn && peek() === '(') return fn(args());
    const ref = parseRef(t);
    if (ref) return num(getValue(ref.r, ref.c));
    throw new Error('unsupported');
  }
  function term() {
    let v = primary();
    while (peek() === '*' || peek() === '/') { const op = next(); const w = primary(); v = op === '*' ? v * w : v / w; }
    return v;
  }
  function expr() {
    let v = term();
    while (peek() === '+' || peek() === '-') { const op = next(); const w = term(); v = op === '+' ? v + w : v - w; }
    return v;
  }
  try {
    const v = expr();
    if (i !== tokens.length || !Number.isFinite(v)) return undefined;
    return v;
  } catch {
    return undefined;
  }
}

export function verifyCell(cell, getValue) {
  if (!cell?.f) return null;
  if (cell.v == null || cell.v === '') return { status: 'missing', note: 'The file stores no calculated value for this formula.' };
  const computed = evaluate(cell.f, getValue);
  if (computed === undefined) return { status: 'not-evaluated', note: 'Shown as saved in the file. This formula is not checked here.' };
  if (typeof cell.v !== 'number') return { status: 'not-evaluated', note: 'Shown as saved in the file.' };
  const ok = Math.abs(computed - cell.v) <= 1e-9 * Math.max(1, Math.abs(cell.v));
  return ok
    ? { status: 'verified', computed, note: 'Checked: the saved value matches the formula.' }
    : { status: 'stale', computed, note: `Saved value differs from the formula (${computed}). The file may need recalculating in its original app.` };
}

// ---------- reading ----------
function inspectZip(bytes) {
  const names = [];
  try {
    unzipSync(bytes, { filter: (f) => { names.push(f.name); return false; } });
  } catch {
    return null;
  }
  return {
    hasMacros: names.some((n) => /vbaProject\.bin$/i.test(n)),
    externalLinks: names.filter((n) => /^xl\/externalLinks\/externalLink\d+\.xml$/i.test(n)).length,
    names,
  };
}

const cellValue = (c) => {
  const v = c.value;
  if (v == null) return null;
  if (typeof v === 'object' && !(v instanceof Date)) {
    if ('formula' in v || 'sharedFormula' in v) return v.result ?? null;
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('text' in v && 'hyperlink' in v) return v.text;
    if ('error' in v) return v.error;
    return null;
  }
  return v;
};

export async function readXlsx(bytes, ExcelJS) {
  if (bytes.byteLength > LIMITS.maxBytes) throw new Error('This workbook is larger than 50 MB. Open it in its original app.');
  const zip = inspectZip(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  if (!zip) throw new Error('This file is not a valid Excel workbook, or it is damaged or password-protected.');
  if (zip.names.includes('EncryptedPackage')) throw new Error('This workbook is password-protected. Open it with its password in Excel and save an unprotected copy.');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes);
  const warnings = [];
  if (zip.hasMacros) warnings.push('This workbook contains macros. They are kept in the original file and are never run here.');
  if (zip.externalLinks) warnings.push(`This workbook links to ${zip.externalLinks} external file(s). Links are not refreshed; values are shown as saved.`);
  let total = 0;
  const sheets = [];
  wb.eachSheet((ws) => {
    if (ws.state === 'veryHidden') return;
    const cells = {};
    let rows = 0, cols = 0;
    ws.eachRow({ includeEmpty: false }, (row, rn) => {
      row.eachCell({ includeEmpty: false }, (cell, cn) => {
        total++;
        if (total > LIMITS.maxCells) throw new Error('This workbook has too many cells to preview.');
        const raw = cell.value;
        const f = raw && typeof raw === 'object' && (raw.formula || raw.sharedFormula) ? '=' + (raw.formula || translateShared(raw, cell, ws)) : null;
        const v = cellValue(cell);
        const fmt = cell.numFmt || 'General';
        const font = cell.font || {};
        const fill = cell.fill?.fgColor?.argb;
        cells[refOf(rn - 1, cn - 1)] = {
          v: v instanceof Date ? v.toISOString() : v,
          d: v instanceof Date,
          f,
          fmt,
          b: !!font.bold,
          i: !!font.italic,
          a: cell.alignment?.horizontal || null,
          bg: fill && /^FF[0-9A-F]{6}$/i.test(fill) && fill.toUpperCase() !== 'FFFFFFFF' ? '#' + fill.slice(2) : null,
        };
        rows = Math.max(rows, rn);
        cols = Math.max(cols, cn);
      });
    });
    const view = ws.views?.[0];
    const widths = [];
    for (let c = 1; c <= Math.max(cols, 1); c++) widths.push(Math.round(Math.min(60, Math.max(6, ws.getColumn(c).width || 10)) * 8 + 12));
    sheets.push({
      name: ws.name,
      hidden: ws.state === 'hidden',
      rows, cols, cells,
      merges: Object.keys(ws._merges || {}).map((k) => ws._merges[k].range || ws._merges[k].shortRange || k).filter(Boolean),
      frozen: view?.state === 'frozen' ? { rows: view.ySplit || 0, cols: view.xSplit || 0 } : { rows: 0, cols: 0 },
      widths,
    });
  });
  if (!sheets.length) throw new Error('This workbook has no visible sheets.');
  return { kind: 'xlsx', sheets, warnings, macros: zip.hasMacros, externalLinks: zip.externalLinks };
}

function translateShared(raw, cell) {
  // ExcelJS reports shared formulas by master address; show the master's text, marked.
  return raw.sharedFormula ? `(shared from ${raw.sharedFormula})` : '';
}

// RFC 4180 CSV / TSV, with quoted fields and embedded newlines.
export function readDelimited(text, delimiter) {
  const d = delimiter || (text.split('\n', 1)[0].includes('\t') ? '\t' : ',');
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') q = false;
      else field += ch;
    } else if (ch === '"' && field === '') q = true;
    else if (ch === d) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const cells = {};
  let cols = 0;
  rows.forEach((r, ri) => {
    cols = Math.max(cols, r.length);
    r.forEach((val, ci) => {
      if (val === '') return;
      const n = /^-?\d+(\.\d+)?$/.test(val.trim()) ? Number(val) : null;
      cells[refOf(ri, ci)] = { v: n ?? val, f: null, fmt: 'General' };
    });
  });
  return {
    kind: d === '\t' ? 'tsv' : 'csv',
    sheets: [{ name: 'Sheet1', rows: rows.length, cols, cells, merges: [], frozen: { rows: 0, cols: 0 }, widths: Array.from({ length: cols }, () => 120) }],
    warnings: ['Plain text table: no formulas or formatting.'],
  };
}

export function getter(sheet) {
  return (r, c) => {
    const cell = sheet.cells[refOf(r, c)];
    return cell ? cell.v : null;
  };
}

export function displayCell(cell) {
  if (!cell) return '';
  if (cell.d) return formatValue(new Date(cell.v), cell.fmt);
  return formatValue(cell.v, cell.fmt);
}
