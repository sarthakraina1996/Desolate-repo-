// What Astra may read: the text in the scope the person chose, taken from their own board on this
// device. Each source says exactly where it comes from (pane, page, worksheet range), so a
// citation can lead back to it. Handwriting and pictures are not read yet (no handwriting
// recognition or OCR in this build); typed text, document and PDF text, and workbook cells are.
import { layerOf } from '@shared/board-model.js';
import { displayCell, colName } from '@shared/workbook.js';

const MAX_PDF_PAGES = 40;
const MAX_SECTIONS = 60;
const ROWS_PER_SOURCE = 25;
const MAX_ROWS = 400;

const strip = (html) => String(html).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|div|h\d|li|tr|br)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();

// Typed text on a page, top to bottom, left to right. Ink and pictures are counted, not read.
export function pageText(objects, ids = null) {
  const list = (objects || []).filter((o) => !ids || ids.includes(o.id));
  const texts = list.filter((o) => o.type === 'text' && String(o.text).trim()).sort((a, b) => (a.y - b.y) || (a.x - b.x));
  const ink = list.filter((o) => o.type === 'stroke' || o.type === 'shape').length;
  const images = list.filter((o) => o.type === 'image').length;
  return { text: texts.map((o) => o.text.trim()).join('\n'), ink, images };
}

const boardLabel = (pane, page) => `${pane.title} · page ${page + 1}`;

async function bytesOf(store, pane) {
  const url = await store.mediaUrl(pane.source?.hash);
  if (!url) throw new Error(`The original of ${pane.title} is not on this device.`);
  return new Uint8Array(await (await fetch(url)).arrayBuffer());
}

async function pdfPages(store, pane, pages) {
  const { pdfjs } = await import('../board/importers.js');
  const m = await pdfjs();
  const doc = await m.getDocument({ data: await bytesOf(store, pane), isEvalSupported: false, enableXfa: false }).promise;
  const out = [];
  try {
    for (const p of pages) {
      if (p >= doc.numPages) continue;
      const page = await doc.getPage(p + 1);
      const tc = await page.getTextContent();
      let text = '';
      for (const it of tc.items) text += (it.str || '') + (it.hasEOL ? '\n' : ' ');
      out.push({ page: p, text: text.replace(/[ \t]+/g, ' ').trim() });
    }
  } finally { doc.destroy?.(); }
  return out;
}

async function docSections(store, pane, sections) {
  const { convertDocument } = await import('../board/documents.js');
  const d = await convertDocument(pane.source.hash, await bytesOf(store, pane), pane.source.name);
  return sections.filter((i) => i < d.sections.length).map((i) => ({ page: i, title: d.sections[i].title, text: strip(d.sections[i].html) }));
}

async function workbookSources(store, pane) {
  const { readWorkbook } = await import('../board/importers.js');
  const wb = await readWorkbook(await bytesOf(store, pane), pane.source.name);
  const sheets = wb?.sheets?.filter((s) => !s.hidden) || (wb?.cells ? [{ ...wb, name: pane.title }] : []);
  const sheet = sheets.find((s) => s.name === pane.sheet) || sheets[0];
  if (!sheet) return [];
  const rows = Math.min(sheet.rows || 0, MAX_ROWS);
  const cols = Math.min(sheet.cols || 0, 30);
  const out = [];
  for (let r0 = 1; r0 <= rows; r0 += ROWS_PER_SOURCE) {
    const r1 = Math.min(rows, r0 + ROWS_PER_SOURCE - 1);
    const lines = [];
    for (let r = r0; r <= r1; r++) {
      const cells = [];
      for (let c = 0; c < cols; c++) {
        const ref = `${colName(c)}${r}`;
        const cl = sheet.cells[ref];
        if (!cl) continue;
        const shown = displayCell(cl);
        if (shown === '' && !cl.f) continue;
        cells.push(cl.f ? `${ref}: ${cl.f.startsWith("=") ? "" : "="}${cl.f} → ${shown}` : `${ref}: ${shown}`);
      }
      if (cells.length) lines.push(cells.join(' | '));
    }
    if (lines.length) out.push({ range: `${sheet.name}!A${r0}:${colName(Math.max(0, cols - 1))}${r1}`.slice(0, 40), text: lines.join('\n') });
  }
  return out;
}

// One pane's sources for the given pages (null = the pane's current page).
async function paneSources(store, pane, which, selection) {
  const out = [];
  const add = (page, label, text, range) => { if (String(text).trim()) out.push({ pane: pane.id, kind: pane.type, page, label: label.slice(0, 160), text: String(text).slice(0, 60000), ...(range ? { range } : {}) }); };
  let skipped = { ink: 0, images: 0 };
  const count = (t) => { skipped = { ink: skipped.ink + t.ink, images: skipped.images + t.images }; return t.text; };
  if (pane.type === 'board') {
    const pages = which === 'all' ? pane.pages.map((_, i) => i) : [pane.page];
    for (const i of pages) add(i, boardLabel(pane, i), count(pageText(pane.pages[i]?.objects, selection?.page === i ? selection.ids : null)));
  } else if (pane.type === 'pdf') {
    const pages = which === 'all' ? Array.from({ length: Math.min(pane.pageCount || 1, MAX_PDF_PAGES) }, (_, i) => i) : [pane.page];
    for (const p of await pdfPages(store, pane, pages)) {
      const notes = count(pageText(layerOf(pane, p.page)));
      add(p.page, `${pane.title} · page ${p.page + 1}`, [p.text, notes].filter(Boolean).join('\n'));
    }
  } else if (pane.type === 'document') {
    const secs = which === 'all' ? Array.from({ length: Math.min(pane.pageCount || 1, MAX_SECTIONS) }, (_, i) => i) : [pane.page];
    for (const s of await docSections(store, pane, secs)) add(s.page, `${pane.title} · ${s.title || `section ${s.page + 1}`}`, [s.text, count(pageText(layerOf(pane, s.page)))].filter(Boolean).join('\n'));
  } else if (pane.type === 'workbook') {
    for (const s of await workbookSources(store, pane)) add(0, `${pane.title} · ${s.range}`, s.text, s.range);
  } else if (pane.type === 'image') {
    count(pageText(layerOf(pane, 0)));
    skipped.images += 1;
  }
  return { sources: out, skipped };
}

export const SCOPES = {
  selection: 'Selection',
  page: 'This page',
  pane: 'This pane',
  board: 'Whole board',
  help: 'Bright Board help',
};

// Everything Astra sends for one request: the board's panes (so actions can be checked) and the
// sources in scope.
export async function collect(store, board, activePane, scope, selection) {
  const panes = board.panes.filter((p) => p.type !== 'empty').slice(0, 12).map((p) => ({
    id: p.id, type: p.type, title: String(p.title || '').slice(0, 160), page: p.page || 0,
    ...(p.type === 'board' ? { pageCount: p.pages.length } : p.pageCount ? { pageCount: p.pageCount } : {}),
  }));
  let sources = [];
  let skipped = { ink: 0, images: 0 };
  const merge = (r) => { sources = sources.concat(r.sources); skipped = { ink: skipped.ink + r.skipped.ink, images: skipped.images + r.skipped.images }; };
  if (scope === 'selection' && selection) {
    const pane = board.panes.find((p) => p.id === selection.pane);
    if (pane) merge(await paneSources(store, { ...pane, page: selection.page }, 'current', selection));
  } else if (scope === 'page' && activePane) merge(await paneSources(store, activePane, 'current'));
  else if (scope === 'pane' && activePane) merge(await paneSources(store, activePane, 'all'));
  else if (scope === 'board') for (const p of board.panes.filter((x) => x.type !== 'empty')) merge(await paneSources(store, p, 'all'));
  return { panes, sources: sources.slice(0, 80), skipped };
}

export function scopeLabel(scope, activePane, selection) {
  if (scope === 'selection') return selection ? `Selection (${selection.ids.length} item${selection.ids.length === 1 ? '' : 's'})` : 'Selection';
  if (scope === 'page') return activePane ? (activePane.type === 'workbook' ? `${activePane.title} · current sheet` : `${activePane.title} · page ${(activePane.page || 0) + 1}`) : 'This page';
  if (scope === 'pane') return activePane ? `${activePane.title} (all pages)` : 'This pane';
  return SCOPES[scope];
}
