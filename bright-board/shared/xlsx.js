// A small, read-only XLSX/XLSM reader for the workbook pane, built on fflate and a minimal XML
// parser. It reads values, cached formula results, formula text (shared formulas are
// translated to each cell), number formats, bold/italic, alignment, solid fills, merges, column
// widths, frozen panes and hidden sheets. It never evaluates, never runs macros and never
// follows external links. XML with a DOCTYPE is refused, so no entity expansion can happen.
import { unzipSync, strFromU8 } from 'fflate';

export const XLSX_LIMITS = { maxBytes: 50 * 1024 * 1024, maxUnzipped: 400 * 1024 * 1024, maxRatio: 200, maxCells: 2_000_000 };

// ---------- XML ----------
const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decode = (s) => (s.indexOf('&') < 0 ? s : s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') {
    const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(n) && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  }
  return ENT[e] ?? m;
}));
const local = (name) => name.slice(name.indexOf(':') + 1);

// Returns the root element as { name, attrs, children, text }. Names lose their namespace
// prefix; attribute names keep theirs (r:id stays r:id).
export function parseXml(text) {
  if (/<!DOCTYPE/i.test(text)) throw new Error('XML with a DOCTYPE is not accepted.');
  const root = { name: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(text))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2]) {
      if (stack.length > 1 && local(m[2]) === top.name) stack.pop();
    } else if (m[3]) {
      const attrs = {};
      const ar = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      let a;
      while ((a = ar.exec(m[4] || ''))) attrs[a[1]] = decode(a[2] ?? a[3]);
      const el = { name: local(m[3]), attrs, children: [], text: '' };
      top.children.push(el);
      if (!m[5]) stack.push(el);
    } else if (m[6] !== undefined && !m[0].startsWith('<')) {
      top.text += decode(m[6]);
    }
  }
  return root.children[0] || null;
}
const kids = (el, name) => (el ? el.children.filter((c) => c.name === name) : []);
const kid = (el, name) => (el ? el.children.find((c) => c.name === name) || null : null);
const textOf = (el) => (el ? el.text + el.children.map(textOf).join('') : '');

// ---------- references ----------
const colName = (n) => { let s = ''; for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const colIndex = (name) => { let n = 0; for (const ch of name.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
const splitRef = (ref) => { const m = /^([A-Z]{1,3})(\d+)$/i.exec(ref || ''); return m ? { c: colIndex(m[1]), r: Number(m[2]) - 1 } : null; };

// Moves the relative references of a shared formula from its master cell to another cell.
// Text inside string literals is left alone, and absolute ($) parts do not move.
export function shiftFormula(formula, dr, dc) {
  return formula.split(/("(?:[^"]|"")*")/).map((part, i) => (i % 2 ? part : part.replace(
    /(?<![A-Za-z0-9_.])(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?![A-Za-z0-9_(])/g,
    (all, ca, col, ra, row) => {
      const c = ca ? colIndex(col) : colIndex(col) + dc;
      const r = ra ? Number(row) : Number(row) + dr;
      if (c < 0 || c > 16383 || r < 1) return '#REF!';
      return `${ca}${colName(c)}${ra}${r}`;
    },
  ))).join('');
}

// ---------- number formats ----------
const BUILTIN_FMT = {
  0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??',
  14: 'mm-dd-yy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yy h:mm',
  37: '#,##0 ;(#,##0)', 38: '#,##0 ;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)',
  45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mmss.0', 48: '##0.0E+0', 49: '@',
};
export function isDateFormat(code) {
  const bare = String(code || '').split(';')[0].replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
  return /[dmyhs]/i.test(bare) && !/^general$/i.test(bare.trim());
}
const fromSerial = (serial, date1904) => new Date(Math.round((serial - 25569 + (date1904 ? 1462 : 0)) * 86400000));

// ---------- package ----------
function unzipLimited(bytes) {
  let total = 0;
  let files;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        total += f.originalSize;
        if (total > XLSX_LIMITS.maxUnzipped || total > Math.max(bytes.length, 1) * XLSX_LIMITS.maxRatio) throw Object.assign(new Error('bomb'), { bomb: true });
        return /\.(xml|rels)$/i.test(f.name);
      },
    });
  } catch (e) {
    if (e.bomb) throw new Error('This workbook expands to more data than can be previewed safely.');
    return null;
  }
  return files;
}
function listNames(bytes) {
  const names = [];
  try { unzipSync(bytes, { filter: (f) => { names.push(f.name); return false; } }); } catch { return null; }
  return names;
}
const resolveTarget = (target) => (target.startsWith('/') ? target.slice(1) : `xl/${target}`.replace(/\/\.\//g, '/'));

export function readXlsxPackage(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength > XLSX_LIMITS.maxBytes) throw new Error('This workbook is larger than 50 MB. Open it in its original app.');
  const names = listNames(bytes);
  if (!names) throw new Error('This file is not a valid Excel workbook, or it is damaged or password-protected.');
  if (names.includes('EncryptedPackage')) throw new Error('This workbook is password-protected. Open it with its password in Excel and save an unprotected copy.');
  const files = unzipLimited(bytes);
  if (!files || !files['xl/workbook.xml']) throw new Error('This file is not a valid Excel workbook, or it is damaged or password-protected.');
  const xml = (name) => (files[name] ? parseXml(strFromU8(files[name])) : null);

  const wbx = xml('xl/workbook.xml');
  const date1904 = ['1', 'true'].includes(kid(wbx, 'workbookPr')?.attrs.date1904);
  const rels = {};
  for (const r of kids(xml('xl/_rels/workbook.xml.rels'), 'Relationship')) rels[r.attrs.Id] = resolveTarget(r.attrs.Target);

  // Rich text keeps its runs' text; phonetic guides (rPh) are not part of the value.
  const richText = (el) => (kid(el, 't') ? textOf(kid(el, 't')) : kids(el, 'r').map((r) => textOf(kid(r, 't'))).join(''));
  const strings = kids(xml('xl/sharedStrings.xml'), 'si').map(richText);

  const st = xml('xl/styles.xml');
  const fmts = { ...BUILTIN_FMT };
  for (const n of kids(kid(st, 'numFmts'), 'numFmt')) fmts[n.attrs.numFmtId] = n.attrs.formatCode;
  const on = (el) => !!el && !['0', 'false'].includes(el.attrs.val);
  const fonts = kids(kid(st, 'fonts'), 'font').map((f) => ({ b: on(kid(f, 'b')), i: on(kid(f, 'i')) }));
  const fills = kids(kid(st, 'fills'), 'fill').map((f) => {
    const p = kid(f, 'patternFill');
    const rgb = p?.attrs.patternType === 'solid' ? kid(p, 'fgColor')?.attrs.rgb : null;
    return rgb && /^[0-9A-F]{8}$/i.test(rgb) && rgb.slice(0, 2).toUpperCase() === 'FF' && rgb.toUpperCase() !== 'FFFFFFFF' ? `#${rgb.slice(2).toUpperCase()}` : null;
  });
  const xfs = kids(kid(st, 'cellXfs'), 'xf').map((x) => {
    const fmt = fmts[x.attrs.numFmtId ?? 0] ?? 'General';
    return { fmt, date: isDateFormat(fmt), font: fonts[x.attrs.fontId ?? 0] || {}, bg: fills[x.attrs.fillId ?? 0] || null, a: kid(x, 'alignment')?.attrs.horizontal || null };
  });

  let total = 0;
  const sheets = [];
  for (const s of kids(kid(wbx, 'sheets'), 'sheet')) {
    if (s.attrs.state === 'veryHidden') continue;
    const path = rels[s.attrs['r:id']] || rels[Object.entries(s.attrs).find(([k]) => /(^|:)id$/.test(k) && k !== 'sheetId')?.[1]];
    const ws = path && xml(path);
    if (!ws) continue;
    const cells = {};
    const shared = {};
    let rows = 0, cols = 0;
    for (const row of kids(kid(ws, 'sheetData'), 'row')) {
      let next = 0;
      const rn = Number(row.attrs.r) || rows + 1;
      for (const c of kids(row, 'c')) {
        const pos = splitRef(c.attrs.r) || { r: rn - 1, c: next };
        next = pos.c + 1;
        const fEl = kid(c, 'f');
        const vEl = kid(c, 'v');
        const t = c.attrs.t || 'n';
        let f = null;
        if (fEl) {
          const ftext = textOf(fEl);
          if (fEl.attrs.t === 'shared' && fEl.attrs.si !== undefined) {
            if (ftext) shared[fEl.attrs.si] = { f: ftext, r: pos.r, c: pos.c };
            const master = shared[fEl.attrs.si];
            f = ftext || (master ? shiftFormula(master.f, pos.r - master.r, pos.c - master.c) : null);
          } else f = ftext || null;
        }
        const raw = vEl ? textOf(vEl) : null;
        const style = xfs[c.attrs.s ?? 0] || xfs[0] || { fmt: 'General', font: {} };
        let v = null;
        let d = false;
        if (t === 's') v = raw == null ? null : strings[Number(raw)] ?? null;
        else if (t === 'inlineStr') v = richText(kid(c, 'is'));
        else if (t === 'str' || t === 'e') v = raw;
        else if (t === 'b') v = raw == null ? null : raw === '1' || raw === 'true';
        else if (t === 'd') { v = raw && new Date(raw); d = !!v && !Number.isNaN(+v); if (!d) v = raw; }
        else if (raw != null && raw !== '') {
          const n = Number(raw);
          if (style.date && Number.isFinite(n)) { v = fromSerial(n, date1904); d = true; } else v = Number.isFinite(n) ? n : raw;
        }
        if (v == null && !f && !c.attrs.s) continue;
        if (v == null && !f && style.fmt === 'General' && !style.bg && !style.font.b) continue;
        if (++total > XLSX_LIMITS.maxCells) throw new Error('This workbook has too many cells to preview.');
        cells[`${colName(pos.c)}${pos.r + 1}`] = {
          v: d ? v.toISOString() : v, d, f: f ? `=${f}` : null, fmt: style.fmt,
          b: !!style.font.b, i: !!style.font.i, a: style.a, bg: style.bg,
        };
        rows = Math.max(rows, pos.r + 1);
        cols = Math.max(cols, pos.c + 1);
      }
    }
    const widthOf = [];
    for (const col of kids(kid(ws, 'cols'), 'col')) {
      for (let i = Number(col.attrs.min); i <= Math.min(Number(col.attrs.max), 16384); i++) widthOf[i - 1] = Number(col.attrs.width) || undefined;
    }
    const defW = Number(kid(ws, 'sheetFormatPr')?.attrs.defaultColWidth) || 10;
    const widths = [];
    for (let c = 0; c < Math.max(cols, 1); c++) widths.push(Math.round(Math.min(60, Math.max(6, widthOf[c] || defW)) * 8 + 12));
    const pane = kid(kid(kid(ws, 'sheetViews'), 'sheetView'), 'pane');
    const frozen = pane && ['frozen', 'frozenSplit'].includes(pane.attrs.state) ? { rows: Number(pane.attrs.ySplit) || 0, cols: Number(pane.attrs.xSplit) || 0 } : { rows: 0, cols: 0 };
    sheets.push({
      name: s.attrs.name, hidden: s.attrs.state === 'hidden', rows, cols, cells,
      merges: kids(kid(ws, 'mergeCells'), 'mergeCell').map((mc) => mc.attrs.ref).filter(Boolean),
      frozen, widths,
    });
  }
  const hasMacros = names.some((n) => /vbaProject\.bin$/i.test(n));
  const externalLinks = names.filter((n) => /^xl\/externalLinks\/externalLink\d+\.xml$/i.test(n)).length;
  return { sheets, hasMacros, externalLinks };
}
