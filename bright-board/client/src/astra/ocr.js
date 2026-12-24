// Reads text from pictures, scanned PDF pages and handwriting on this device with Tesseract
// (tesseract.js, Apache-2.0), in English and Hindi. The engine and language files are served by
// this Bright Board server and kept by the browser afterwards, so it also works offline. Nothing
// is uploaded. Recognition is approximate, especially for handwriting, so the result is always
// shown for the person to check and correct before Astra uses it.
import { ALONE } from '../edition.js';
import { strokePath } from '../board/ink.js';
import { openPdf } from '../board/importers.js';

let workerP = null;
let progressFn = null;

async function worker() {
  if (!workerP) {
    workerP = (async () => {
      const { createWorker } = await import('tesseract.js');
      const at = (p) => (ALONE ? new URL(`ocr/${p}`, document.baseURI).href : `/ocr/${p}`);
      return createWorker(['eng', 'hin'], 1, {
        workerPath: at(ALONE ? 'worker.js' : 'worker.min.js'),
        corePath: at('core'),
        langPath: at('lang'),
        workerBlobURL: false,
        gzip: true,
        logger: (m) => progressFn?.(m),
      });
    })().catch((e) => { workerP = null; throw e; });
  }
  return workerP;
}

const canvasBlob = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));

// Ink on a page, drawn black on white at a size Tesseract reads well.
async function inkImage(objects) {
  const strokes = (objects || []).filter((o) => o.type === 'stroke' && o.tool !== 'highlighter');
  if (!strokes.length) return null;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const s of strokes) for (const [x, y] of s.points) { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); }
  // Tesseract reads best when letters are roughly 40-60 px tall with solid,
  // even strokes. Estimate letter height from the median stroke height and
  // scale to that, then thicken every stroke the same amount.
  const heights = strokes.map((s) => { let a = Infinity, b = -Infinity; for (const [, y] of s.points) { a = Math.min(a, y); b = Math.max(b, y); } return b - a; }).sort((m, n) => m - n);
  const tall = heights.filter((v) => v >= heights[heights.length - 1] * 0.3); // ignore flat bars and dots
  const letter = Math.max(8, tall[Math.floor(tall.length / 2)] || 40);
  const scale = Math.min(4, Math.max(0.25, 52 / letter));
  const pad = Math.ceil(30 / scale);
  const w = x2 - x1 + pad * 2;
  const h = y2 - y1 + pad * 2;
  const thick = 5 / scale;
  const paths = strokes.map((s) => `<path d="${strokePath({ ...s, color: '#000' })}" fill="#000" stroke="#000" stroke-width="${thick}" stroke-linejoin="round" stroke-linecap="round"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(w * scale)}" height="${Math.round(h * scale)}" viewBox="${x1 - pad} ${y1 - pad} ${w} ${h}"><rect x="${x1 - pad}" y="${y1 - pad}" width="${w}" height="${h}" fill="#fff"/>${paths}</svg>`;
  const img = new Image();
  img.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    await img.decode();
    const c = document.createElement('canvas');
    c.width = Math.round(w * scale);
    c.height = Math.round(h * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return canvasBlob(c);
  } finally { URL.revokeObjectURL(img.src); }
}

async function pdfImage(store, pane, page) {
  const url = await store.mediaUrl(pane.source?.hash);
  if (!url) throw new Error(`The original of ${pane.title} is not on this device.`);
  const doc = await openPdf(pane.source.hash, url);
  const p = await doc.getPage(page + 1);
  const vp = p.getViewport({ scale: Math.min(3, 2200 / p.getViewport({ scale: 1 }).width) });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width);
  c.height = Math.round(vp.height);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  await p.render({ canvasContext: ctx, viewport: vp }).promise;
  return canvasBlob(c);
}

// What can be read on the pane's current page, if anything.
export function ocrTarget(pane) {
  if (!pane) return null;
  if (pane.type === 'image') return { kind: 'picture', label: `${pane.title}` };
  if (pane.type === 'pdf') return { kind: 'page', label: `${pane.title} · page ${(pane.page || 0) + 1}` };
  if (pane.type === 'board') {
    const has = (pane.pages[pane.page]?.objects || []).some((o) => o.type === 'stroke' && o.tool !== 'highlighter');
    return has ? { kind: 'handwriting', label: `${pane.title} · page ${pane.page + 1}` } : null;
  }
  return null;
}

// Recognises the text on the pane's current page. Returns { text, confidence } (0–100).
export async function recognise(store, pane, { onProgress } = {}) {
  let image;
  if (pane.type === 'image') {
    const url = await store.mediaUrl(pane.source?.hash);
    if (!url) throw new Error(`The original of ${pane.title} is not on this device.`);
    image = await (await fetch(url)).blob();
  } else if (pane.type === 'pdf') image = await pdfImage(store, pane, pane.page || 0);
  else if (pane.type === 'board') image = await inkImage(pane.pages[pane.page]?.objects);
  if (!image) throw new Error('There is nothing to read on this page.');
  progressFn = (m) => {
    if (m.status === 'recognizing text') onProgress?.(`Reading… ${Math.round((m.progress || 0) * 100)}%`);
    else if (/loading|initializ/.test(m.status || '')) onProgress?.('Preparing the text reader on this device…');
  };
  try {
    const w = await worker();
    const { data } = await w.recognize(image);
    return { text: String(data.text || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(), confidence: Math.round(data.confidence || 0) };
  } finally { progressFn = null; }
}

// The words in any picture, such as a part cut out of a scan.
export const recogniseInk = async (objects, how) => recogniseImage(await inkImage(objects), how);
export async function recogniseImage(image, { onProgress } = {}) {
  progressFn = (m) => onProgress?.(m.status === 'recognizing text' ? `Reading… ${Math.round((m.progress || 0) * 100)}%` : 'Preparing the text reader on this device…');
  try {
    const w = await worker();
    const { data } = await w.recognize(image);
    return { text: String(data.text || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(), confidence: Math.round(data.confidence || 0) };
  } finally { progressFn = null; }
}

// Tidies what the reader makes of handwritten maths. A digit straight after a letter is taken as
// a power (nobody writes x2 for 2x); the person sees and corrects the draft before it is used.
export function tidyMaths(text) {
  return String(text).split('\n').map((l) => l.trim()
    .replace(/[—–−_]/g, '-').replace(/[×*]/g, '×').replace(/[X]/g, 'x').replace(/(?<=\d)[oO]|[oO](?=\d)/g, '0')
    .replace(/([a-z])\s?(\d)(?!\d)/g, '$1^$2').replace(/={2,}|=\s*=/g, '=').replace(/-{2,}/g, '-').replace(/\s*([=+×/-])\s*/g, ' $1 ').replace(/\s+/g, ' ').trim())
    .filter((l) => /[\da-z]/i.test(l)).join('\n');
}
// Reads handwritten maths strokes with a reader limited to the characters of school algebra.
export async function recogniseMaths(objects, { onProgress } = {}) {
  const image = await inkImage(objects);
  if (!image) throw new Error('There is no handwriting to read here.');
  progressFn = (m) => onProgress?.(m.status === 'recognizing text' ? `Reading… ${Math.round((m.progress || 0) * 100)}%` : 'Preparing the reader on this device…');
  const w = await worker();
  try {
    await w.setParameters({ tessedit_char_whitelist: '0123456789xyabcntX+-=()/.^', tessedit_pageseg_mode: '6' });
    const { data } = await w.recognize(image);
    return { text: tidyMaths(data.text || ''), confidence: Math.round(data.confidence || 0) };
  } finally {
    progressFn = null;
    await w.setParameters({ tessedit_char_whitelist: '', tessedit_pageseg_mode: '3' }).catch(() => {});
  }
}
