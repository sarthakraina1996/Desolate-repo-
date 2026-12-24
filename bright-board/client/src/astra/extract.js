// What Astra may read: the text in the scope the person chose, taken from their own board on this
// device. Each source says exactly where it comes from (pane, page, worksheet range), so a
// citation can lead back to it. Typed text, document and PDF text and workbook cells are read
// directly; handwriting, pictures and scans only after the person runs text recognition (ocr.js)
// on that page and checks the result.
// The Library scope is read on the server and the Web scope sends only an approved query, so
// neither sends board content from here.
import { layerOf } from '@shared/board-model.js';
import { CLAUDE } from '../edition.js';
import { pageText, stripHtml as strip, pickSheet, workbookBlocks } from '@shared/astra-text.js';

export { pageText };

const MAX_PDF_PAGES = 40;
const MAX_SECTIONS = 60;

const boardLabel = (pane, page) => `${pane.title} · page ${page + 1}`;

// Text recognised from handwriting, pictures and scans on this device, after the person checked
// it. Kept for this session only, per board, pane and page.
const recognised = new Map();
export const setRecognised = (boardId, paneId, page, text) => {
  const k = `${boardId}|${paneId}|${page}`;
  if (text && text.trim()) recognised.set(k, text.trim()); else recognised.delete(k);
};
export const getRecognised = (boardId, paneId, page) => recognised.get(`${boardId}|${paneId}|${page}`) || null;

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
  return workbookBlocks(pickSheet(wb, pane.sheet, pane.title));
}

// One pane's sources for the given pages (null = the pane's current page).
async function paneSources(store, pane, which, selection, boardId) {
  const out = [];
  const add = (page, label, text, range) => { if (String(text).trim()) out.push({ pane: pane.id, kind: pane.type, page, label: label.slice(0, 160), text: String(text).slice(0, 60000), ...(range ? { range } : {}) }); };
  const ocr = (page, label) => { const t = getRecognised(boardId, pane.id, page); if (t) add(page, `${label} (recognised text, checked)`, t); return !!t; };
  let skipped = { ink: 0, images: 0 };
  const count = (t) => { skipped = { ink: skipped.ink + t.ink, images: skipped.images + t.images }; return t.text; };
  if (pane.type === 'board') {
    const pages = which === 'all' ? pane.pages.map((_, i) => i) : [pane.page];
    for (const i of pages) {
      const t = pageText(pane.pages[i]?.objects, selection?.page === i ? selection.ids : null);
      add(i, boardLabel(pane, i), t.text);
      if (!(selection?.page === i) && ocr(i, boardLabel(pane, i))) t.ink = 0;
      count(t);
    }
  } else if (pane.type === 'pdf') {
    const pages = which === 'all' ? Array.from({ length: Math.min(pane.pageCount || 1, MAX_PDF_PAGES) }, (_, i) => i) : [pane.page];
    for (const p of await pdfPages(store, pane, pages)) {
      const notes = count(pageText(layerOf(pane, p.page)));
      add(p.page, `${pane.title} · page ${p.page + 1}`, [p.text, notes].filter(Boolean).join('\n'));
      ocr(p.page, `${pane.title} · page ${p.page + 1}`);
    }
  } else if (pane.type === 'document') {
    const secs = which === 'all' ? Array.from({ length: Math.min(pane.pageCount || 1, MAX_SECTIONS) }, (_, i) => i) : [pane.page];
    for (const s of await docSections(store, pane, secs)) add(s.page, `${pane.title} · ${s.title || `section ${s.page + 1}`}`, [s.text, count(pageText(layerOf(pane, s.page)))].filter(Boolean).join('\n'));
  } else if (pane.type === 'sim') {
    const { simById, simParams, simText } = await import('@shared/sims.js');
    const s = simById(pane.sim);
    if (s) add(0, pane.title, simText(s, simParams(s, pane.params)));
  } else if (pane.type === 'game') {
    const { gameText, cleanGame } = await import('@shared/games.js'), g = cleanGame(pane.game);
    if (g) add(0, pane.title, gameText(pane.title, g));
  } else if (pane.type === 'slides' || pane.type === 'drawing') {
    const { openSlides, openDrawing } = await import('../board/FilePanes.jsx');
    const bytes = new Uint8Array(await (await fetch(await store.mediaUrl(pane.source.hash))).arrayBuffer());
    if (pane.type === 'slides') {
      const { slides } = await openSlides(pane.source.hash, bytes);
      slides.slice(0, MAX_SECTIONS).forEach((s, i) => { if (which === 'all' || i === pane.page) add(i, `${pane.title} · slide ${i + 1}: ${s.title}`.slice(0, 160), [s.text, s.notes && `Speaker notes: ${s.notes}`, count(pageText(layerOf(pane, i)))].filter(Boolean).join('\n')); });
    } else {
      const { drawingText } = await import('@shared/dxf.js');
      add(0, pane.title, [drawingText(await openDrawing(pane.source.hash, bytes)), count(pageText(layerOf(pane, 0)))].filter(Boolean).join('\n'));
    }
  } else if (pane.type === 'workbook') {
    for (const s of await workbookSources(store, pane)) add(0, `${pane.title} · ${s.range}`, s.text, s.range);
  } else if (pane.type === 'image') {
    count(pageText(layerOf(pane, 0)));
    if (!ocr(0, pane.title)) skipped.images += 1;
  }
  return { sources: out, skipped };
}

export const SCOPES = {
  selection: 'Selection',
  page: 'This page',
  pane: 'This pane',
  board: 'Whole board',
  library: 'Library',
  web: 'Web',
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
    if (pane) merge(await paneSources(store, { ...pane, page: selection.page }, 'current', selection, board.id));
  } else if (scope === 'page' && activePane) merge(await paneSources(store, activePane, 'current', null, board.id));
  else if (scope === 'pane' && activePane) merge(await paneSources(store, activePane, 'all', null, board.id));
  else if (scope === 'board') for (const p of board.panes.filter((x) => x.type !== 'empty')) merge(await paneSources(store, p, 'all', null, board.id));
  return { panes, sources: sources.slice(0, 80), skipped };
}

export function scopeLabel(scope, activePane, selection) {
  if (scope === 'selection') return selection ? `Selection (${selection.ids.length} item${selection.ids.length === 1 ? '' : 's'})` : 'Selection';
  if (scope === 'page') return activePane ? (activePane.type === 'workbook' ? `${activePane.title} · current sheet` : `${activePane.title} · page ${(activePane.page || 0) + 1}`) : 'This page';
  if (scope === 'pane') return activePane ? `${activePane.title} (all pages)` : 'This pane';
  if (scope === 'library') return 'Library: saved boards you can open';
  if (scope === 'web') return CLAUDE ? 'Web: a public query you approve' : 'Web (Google): a public query you approve';
  return SCOPES[scope];
}
