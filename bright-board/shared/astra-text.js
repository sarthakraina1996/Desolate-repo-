// Text that Astra may read, the same on the device and on the server: typed board text, plain text
// from sanitised document HTML, and workbook cells in row blocks with their exact ranges. Ink and
// pictures are counted, never guessed at.
import { displayCell, colName } from './workbook.js';
import { isBlock, blockText } from './cards.js';

export const ROWS_PER_BLOCK = 25;
export const MAX_ROWS = 400;
export const MAX_COLS = 30;

export const stripHtml = (html) => String(html).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|div|h\d|li|tr|br)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();

// Typed text, typeset maths and graph formulas on a page, top to bottom, left to right.
export function pageText(objects, ids = null) {
  const list = (objects || []).filter((o) => !ids || ids.includes(o.id));
  const texts = list.map((o) => (o.type === 'text' ? { o, t: String(o.text).trim() } : o.type === 'math' ? { o, t: String(o.src || '').trim() }
    : o.type === 'graph' ? { o, t: `Graph: ${o.fns.map((f) => (/=/.test(f.src) ? f.src : `y = ${f.src}`)).join('; ')}${Object.keys(o.params || {}).length ? ` (${Object.entries(o.params).map(([k, v]) => `${k} = ${v}`).join(', ')})` : ''}` }
      : isBlock(o) ? { o, t: blockText(o) } : null))
    .filter((x) => x?.t).sort((a, b) => (a.o.y - b.o.y) || (a.o.x - b.o.x));
  const ink = list.filter((o) => o.type === 'stroke' || o.type === 'shape').length;
  const images = list.filter((o) => o.type === 'image').length;
  return { text: texts.map((x) => x.t).join('\n'), ink, images };
}

// The sheet a workbook pane shows (or its first visible sheet).
export function pickSheet(wb, name, fallbackName = 'Sheet') {
  const sheets = wb?.sheets?.filter((s) => !s.hidden) || (wb?.cells ? [{ ...wb, name: fallbackName }] : []);
  return sheets.find((s) => s.name === name) || sheets[0] || null;
}

// Rows of one sheet as blocks of "A1: value | B1: =SUM(…) → 42" lines, each with its range.
export function workbookBlocks(sheet) {
  if (!sheet) return [];
  const rows = Math.min(sheet.rows || 0, MAX_ROWS);
  const cols = Math.min(sheet.cols || 0, MAX_COLS);
  const out = [];
  for (let r0 = 1; r0 <= rows; r0 += ROWS_PER_BLOCK) {
    const r1 = Math.min(rows, r0 + ROWS_PER_BLOCK - 1);
    const lines = [];
    for (let r = r0; r <= r1; r++) {
      const cells = [];
      for (let c = 0; c < cols; c++) {
        const ref = `${colName(c)}${r}`;
        const cl = sheet.cells[ref];
        if (!cl) continue;
        const shown = displayCell(cl);
        if (shown === '' && !cl.f) continue;
        cells.push(cl.f ? `${ref}: ${cl.f.startsWith('=') ? '' : '='}${cl.f} → ${shown}` : `${ref}: ${shown}`);
      }
      if (cells.length) lines.push(cells.join(' | '));
    }
    if (lines.length) out.push({ range: `${sheet.name}!A${r0}:${colName(Math.max(0, cols - 1))}${r1}`.slice(0, 40), text: lines.join('\n') });
  }
  return out;
}
