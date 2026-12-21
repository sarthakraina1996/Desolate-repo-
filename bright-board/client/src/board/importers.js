// Turns picked or dropped files into panes. Originals are stored unchanged by content hash;
// annotations live on a separate layer. Formats we cannot open faithfully are refused with a
// clear reason instead of a fake conversion.
import { sha256 } from '@shared/package.js';
import { uid } from '@shared/board-model.js';
import { putMedia } from '../lib/idb.js';
import { documentType } from '@shared/documents.js';

export const MAX_FILE = 250 * 1024 * 1024;

const KIND = [
  [/\.pdf$/i, 'application/pdf', 'pdf'],
  [/\.(png)$/i, 'image/png', 'image'],
  [/\.(jpe?g)$/i, 'image/jpeg', 'image'],
  [/\.(webp)$/i, 'image/webp', 'image'],
  [/\.(gif)$/i, 'image/gif', 'image'],
  [/\.(svg)$/i, 'image/svg+xml', 'image'],
  [/\.xlsx$/i, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'workbook'],
  [/\.xlsm$/i, 'application/vnd.ms-excel.sheet.macroEnabled.12', 'workbook'],
  [/\.csv$/i, 'text/csv', 'workbook'],
  [/\.tsv$/i, 'text/tab-separated-values', 'workbook'],
];

const LATER = {
  doc: 'Legacy .doc files', odt: 'OpenDocument text files', pptx: 'PowerPoint decks', ppt: 'PowerPoint decks', odp: 'OpenDocument presentations', xls: 'legacy .xls workbooks', ods: 'OpenDocument spreadsheets',
  rvt: 'Revit models', dwg: 'DWG drawings', ifc: 'IFC models', obj: '3D models', glb: '3D models', gltf: '3D models', stl: '3D models',
};

export function classify(file) {
  for (const [re, mime, kind] of KIND) if (re.test(file.name)) return { mime, kind };
  const d = documentType(file.name);
  if (d) return { mime: d.mime, kind: 'document' };
  const ext = (/\.([a-z0-9]+)$/i.exec(file.name)?.[1] || '').toLowerCase();
  if (LATER[ext]) return { error: `${LATER[ext]} need a converter that is not part of this build yet. Export a PDF from the original app and open that instead.` };
  return { error: `${file.name} is not a format Bright Board can open.` };
}

let pdfjsP = null;
export function pdfjs() {
  if (!pdfjsP) {
    pdfjsP = import('pdfjs-dist').then((m) => {
      m.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
      return m;
    });
  }
  return pdfjsP;
}

const docs = new Map();
export async function openPdf(hash, url) {
  if (!docs.has(hash)) {
    docs.set(hash, pdfjs().then((m) => m.getDocument({ url, isEvalSupported: false, enableXfa: false }).promise).catch((e) => { docs.delete(hash); throw e; }));
  }
  return docs.get(hash);
}


// signal (an AbortSignal) cancels between steps; nothing is stored or added once it fires.
export async function importFile(owner, file, { onProgress = () => {}, signal } = {}) {
  const { checkCancelled } = await import('./documents.js');
  const c = classify(file);
  if (c.error) throw new Error(c.error);
  if (file.size > MAX_FILE) throw new Error(`${file.name} is larger than 250 MB.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  checkCancelled(signal);
  const hash = await sha256(bytes);
  const blob = new Blob([bytes], { type: c.mime });
  const source = { hash, name: file.name, mime: c.mime, size: bytes.byteLength };
  const title = file.name;
  let pane;
  if (c.kind === 'pdf') {
    const m = await pdfjs();
    const task = m.getDocument({ data: bytes.slice(), isEvalSupported: false, enableXfa: false });
    const stop = () => task.destroy?.();
    signal?.addEventListener('abort', stop, { once: true });
    let doc;
    try { doc = await task.promise; }
    catch (e) { checkCancelled(signal); throw new Error(e?.name === 'PasswordException' ? `${file.name} is password-protected.` : `${file.name} could not be read as a PDF.`); }
    signal?.removeEventListener('abort', stop);
    pane = { id: uid('pane'), type: 'pdf', title, source, page: 0, pageCount: doc.numPages, annotations: {} };
    task.destroy?.();
  } else if (c.kind === 'image') {
    await new Promise((resolve, reject) => {
      const img = new Image();
      const u = URL.createObjectURL(blob);
      img.onload = () => { URL.revokeObjectURL(u); resolve(); };
      img.onerror = () => { URL.revokeObjectURL(u); reject(new Error(`${file.name} could not be read as an image.`)); };
      img.src = u;
    });
    pane = { id: uid('pane'), type: 'image', title, source, page: 0, annotations: {} };
  } else if (c.kind === 'document') {
    // Convert once now so a damaged or protected document is reported before it becomes a pane.
    const { convertDocument } = await import('./documents.js');
    const d = await convertDocument(hash, bytes, file.name, { onProgress, signal });
    pane = { id: uid('pane'), type: 'document', title: d.title && d.format === 'epub' ? d.title.slice(0, 120) : title, source, page: 0, pageCount: d.sections.length, annotations: {} };
  } else {
    // Parse once now so a damaged or protected workbook is reported before it becomes a pane.
    await readWorkbook(bytes, file.name);
    pane = { id: uid('pane'), type: 'workbook', title, source, page: 0 };
  }
  checkCancelled(signal);
  await putMedia(owner, hash, blob, { name: file.name, mime: c.mime, size: bytes.byteLength });
  return pane;
}

export async function readWorkbook(bytes, name) {
  const wb = await import('@shared/workbook.js');
  if (/\.(csv|tsv)$/i.test(name)) {
    const text = new TextDecoder().decode(bytes);
    return wb.readDelimited(text, /\.tsv$/i.test(name) ? '\t' : undefined);
  }
  return wb.readXlsx(bytes);
}

// An image placed on a whiteboard page, fitted to a sensible size at the given centre.
export async function imageObject(owner, file, at, maxSide = 640) {
  const c = classify(file);
  if (c.kind !== 'image') throw new Error('Choose an image to place on the board.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const hash = await sha256(bytes);
  const blob = new Blob([bytes], { type: c.mime });
  const size = await new Promise((resolve, reject) => {
    const img = new Image();
    const u = URL.createObjectURL(blob);
    img.onload = () => { URL.revokeObjectURL(u); resolve({ w: img.naturalWidth || 640, h: img.naturalHeight || 480 }); };
    img.onerror = () => { URL.revokeObjectURL(u); reject(new Error('That image could not be read.')); };
    img.src = u;
  });
  await putMedia(owner, hash, blob, { name: file.name, mime: c.mime, size: bytes.byteLength });
  const k = Math.min(1, maxSide / Math.max(size.w, size.h));
  const w = size.w * k, h = size.h * k;
  return { id: uid('img'), type: 'image', x: at.x - w / 2, y: at.y - h / 2, w, h, media: hash };
}
