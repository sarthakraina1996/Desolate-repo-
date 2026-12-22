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
  [/\.pptx$/i, 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'slides'],
  [/\.dxf$/i, 'image/vnd.dxf', 'drawing'],
  [/\.stl$/i, 'model/stl', 'model'],
  [/\.obj$/i, 'model/obj', 'model'],
  [/\.glb$/i, 'model/gltf-binary', 'model'],
  [/\.gltf$/i, 'model/gltf+json', 'model'],
  [/\.ifc$/i, 'application/x-step', 'model'],
  [/\.csv$/i, 'text/csv', 'workbook'],
  [/\.tsv$/i, 'text/tab-separated-values', 'workbook'],
];

// Formats that no reader here can open faithfully, and what to do instead.
const REFUSED = {
  ppt: 'Old .ppt decks cannot be read here. Open it in PowerPoint, save it as .pptx, and open that.',
  pps: 'Old .pps shows cannot be read here. Save it as .pptx and open that.', odp: 'OpenDocument decks cannot be read here. Save it as .pptx or PDF and open that.', key: 'Keynote decks cannot be read here. Export it as PowerPoint or PDF and open that.',
  doc: 'Old .doc files cannot be read here. Save it as .docx or PDF and open that.', odt: 'OpenDocument text cannot be read here. Save it as .docx or PDF and open that.',
  xls: 'Old .xls workbooks cannot be read here. Save it as .xlsx and open that.', ods: 'OpenDocument spreadsheets cannot be read here. Save it as .xlsx and open that.',
  dwg: 'DWG is a closed format that needs a paid reader. In your CAD app, save it as DXF (or export a PDF) and open that.',
  rvt: 'Revit files can only be read by Revit or Autodesk’s cloud, and Bright Board does not send your model there. In Revit, export IFC, DXF or PDF and open that.', rfa: 'Revit families can only be read by Revit. Export IFC, DXF or PDF and open that.',
  step: 'STEP files need a CAD kernel that is not part of Bright Board. Export STL, GLB or OBJ and open that.', stp: 'STEP files need a CAD kernel that is not part of Bright Board. Export STL, GLB or OBJ and open that.',
  skp: 'SketchUp files cannot be read here. Export GLB, OBJ, STL or IFC and open that.', fbx: 'FBX files cannot be read here. Export GLB and open that.', '3ds': 'Old 3DS files cannot be read here. Export GLB or OBJ and open that.',
};

export function classify(file) {
  for (const [re, mime, kind] of KIND) if (re.test(file.name)) return { mime, kind };
  const d = documentType(file.name);
  if (d) return { mime: d.mime, kind: 'document' };
  const ext = (/\.([a-z0-9]+)$/i.exec(file.name)?.[1] || '').toLowerCase();
  if (REFUSED[ext]) return { error: REFUSED[ext] };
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
  } else if (c.kind === 'slides') {
    onProgress('Reading the slides on this device…');
    const d = await (await import('./FilePanes.jsx')).openSlides(hash, bytes);
    pane = { id: uid('pane'), type: 'slides', title, source, page: 0, pageCount: d.slides.length, annotations: {} };
  } else if (c.kind === 'drawing') {
    onProgress('Reading the drawing on this device…');
    await (await import('./FilePanes.jsx')).openDrawing(hash, bytes);
    pane = { id: uid('pane'), type: 'drawing', title, source, page: 0, annotations: {} };
  } else if (c.kind === 'model') {
    onProgress('Reading the model on this device…');
    const m = await (await import('../model/load.js')).loadModel(bytes, file.name);
    m.close?.();
    m.root.traverse((o) => o.geometry?.dispose());
    pane = { id: uid('pane'), type: 'model', title, source, page: 0 };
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
