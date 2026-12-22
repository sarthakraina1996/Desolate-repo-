// Reads the text out of a stored .brightboard package for the Astra library: typed board text,
// PDF text, document sections, workbook cells and typed notes on files. It runs on the server,
// on packages that were already validated when they were saved, and never runs document code:
// PDFs go through pdf.js with scripting and eval off, Word through mammoth, HTML is reduced to
// text. Section and page numbers follow the same rules as the board, so a citation can open the
// right place. Handwriting and pictures are not read here.
import { readPptx } from '../../shared/pptx.js';
import { readDxf, drawingText } from '../../shared/dxf.js';
import { pageText, stripHtml, pickSheet, workbookBlocks } from '../../shared/astra-text.js';
import { documentType, safeUnzip, readEpubPackage, textSections, splitByHeadings, mergeTiny } from '../../shared/documents.js';
import { readXlsx, readDelimited } from '../../shared/workbook.js';

export const INGEST_LIMITS = { pdfPages: 300, sections: 600, chars: 2_000_000 };

let pdfjsPromise = null;
const pdfjs = () => (pdfjsPromise ||= import('pdfjs-dist/legacy/build/pdf.mjs'));

async function pdfText(bytes, maxPages) {
  const m = await pdfjs();
  const task = m.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, enableXfa: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false, verbosity: 0 });
  const doc = await task.promise;
  const out = [];
  try {
    for (let p = 1; p <= Math.min(doc.numPages, maxPages); p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      let text = '';
      for (const it of tc.items) text += (it.str || '') + (it.hasEOL ? '\n' : ' ');
      out.push({ page: p - 1, text: text.replace(/[ \t]+/g, ' ').trim() });
      page.cleanup();
    }
    return { pages: out, total: doc.numPages };
  } finally {
    await task.destroy();
  }
}

async function documentSections(bytes, name) {
  const t = documentType(name);
  if (!t) return [];
  const base = name.replace(/\.[^.]+$/, '');
  const text = () => new TextDecoder().decode(bytes);
  if (t.format === 'text') return textSections(text(), base);
  if (t.format === 'markdown') {
    const { marked } = await import('marked');
    return mergeTiny(splitByHeadings(marked.parse(text(), { async: false, gfm: true }), base));
  }
  if (t.format === 'docx') {
    const mammoth = (await import('mammoth')).default;
    const r = await mammoth.convertToHtml({ buffer: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) });
    return mergeTiny(splitByHeadings(r.value, base));
  }
  // EPUB: chapters in spine order, the body of each reduced to text.
  const files = safeUnzip(bytes);
  const pkg = readEpubPackage(files);
  const sections = pkg.spine.map((path, i) => {
    const html = new TextDecoder().decode(files[path]);
    const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html;
    const heading = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(body)?.[1] || /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || '';
    return { title: stripHtml(heading).slice(0, 120) || `Chapter ${i + 1}`, html: body };
  });
  return mergeTiny(sections);
}

async function workbookText(bytes, name, sheetName, title) {
  const wb = /\.(csv|tsv)$/i.test(name)
    ? readDelimited(new TextDecoder().decode(bytes), /\.tsv$/i.test(name) ? '\t' : undefined)
    : await readXlsx(bytes);
  return workbookBlocks(pickSheet(wb, sheetName, title));
}

// parsed: the result of readPackage. Returns { passages, notes } where each passage is
// { pane, paneTitle, kind, page, range, label, text }.
export async function extractBoard(parsed, limits = INGEST_LIMITS) {
  const { board, media } = parsed;
  const passages = [];
  const notes = [];
  let chars = 0;
  const add = (pane, page, label, text, range = null) => {
    const t = String(text || '').trim();
    if (!t || chars >= limits.chars) return;
    const kept = t.slice(0, limits.chars - chars);
    chars += kept.length;
    passages.push({ pane: pane.id, paneTitle: pane.title, kind: pane.type, page, range, label: label.slice(0, 160), text: kept });
  };
  const notesOn = (pane, page) => pageText(pane.annotations?.[page]).text;

  for (const pane of board.panes) {
    try {
      if (pane.type === 'board') {
        pane.pages.forEach((pg, i) => add(pane, i, `${pane.title} · page ${i + 1}`, pageText(pg.objects).text));
        continue;
      }
      const m = media.get(pane.source?.hash);
      if (!m) continue;
      if (pane.type === 'pdf') {
        const { pages, total } = await pdfText(m.bytes, limits.pdfPages);
        for (const p of pages) add(pane, p.page, `${pane.title} · page ${p.page + 1}`, [p.text, notesOn(pane, p.page)].filter(Boolean).join('\n'));
        if (total > limits.pdfPages) notes.push(`${pane.title}: only the first ${limits.pdfPages} of ${total} pages were read.`);
        if (pages.length && pages.every((p) => !p.text)) notes.push(`${pane.title} has no text layer (a scan?). Its pages were not read.`);
      } else if (pane.type === 'document') {
        const secs = await documentSections(m.bytes, pane.source.name || pane.title);
        secs.slice(0, limits.sections).forEach((s, i) => add(pane, i, `${pane.title} · ${s.title || `section ${i + 1}`}`, [stripHtml(s.html), notesOn(pane, i)].filter(Boolean).join('\n')));
      } else if (pane.type === 'slides') {
        readPptx(new Uint8Array(m.bytes)).slides.slice(0, limits.sections).forEach((s, i) => add(pane, i, `${pane.title} · slide ${i + 1}: ${s.title}`, [s.text, notesOn(pane, i)].filter(Boolean).join('\n')));
      } else if (pane.type === 'drawing') {
        add(pane, 0, pane.title, [drawingText(readDxf(new Uint8Array(m.bytes))), notesOn(pane, 0)].filter(Boolean).join('\n'));
      } else if (pane.type === 'workbook') {
        for (const b of await workbookText(m.bytes, pane.source.name || '', pane.sheet, pane.title)) add(pane, 0, `${pane.title} · ${b.range}`, b.text, b.range);
      } else if (pane.type === 'image') {
        add(pane, 0, `${pane.title} · notes`, notesOn(pane, 0));
      }
    } catch {
      notes.push(`${pane.title} could not be read.`);
    }
  }
  if (chars >= limits.chars) notes.push('This board has more text than the library keeps for one board; the rest was not indexed.');
  return { passages, notes };
}
