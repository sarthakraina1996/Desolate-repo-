// Browser stand-in for server/lib/media.js. ffmpeg and poppler are not available in a page,
// so: videos are probed and given a poster frame with a <video> element but are not
// re-encoded (the original file plays as is); PDFs are split into page images with pdf.js
// (loaded from cdnjs on first use); image work goes through the canvas sharp work-alike.
import fs, { readBlob } from './fs.js';
import path from './path.js';
import sharp from './sharp.js';

export async function sha256File(file) {
  const buf = await readBlob(file).arrayBuffer();
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const hasTool = async () => true;
export const tools = async () => ({ ffmpeg: true, pdftoppm: true });

function withVideo(file, fn, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(readBlob(file));
    const t = setTimeout(() => done(new Error('This video could not be read in the browser')), timeoutMs);
    const done = (err, val) => {
      clearTimeout(t);
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
      if (err) reject(err);
      else resolve(val);
    };
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.onerror = () => done(new Error('This video format is not supported by the browser'));
    v.src = url;
    fn(v, done);
  });
}

export function probeVideo(file) {
  return withVideo(file, (v, done) => {
    v.onloadedmetadata = () =>
      done(null, {
        width: v.videoWidth || null,
        height: v.videoHeight || null,
        durationMs: Number.isFinite(v.duration) ? Math.round(v.duration * 1000) : 0,
        hasAudio: v.mozHasAudio ?? (v.audioTracks ? v.audioTracks.length > 0 : true),
      });
  });
}
// No transcoding in the browser: the rendition is the original file.
export async function transcodeVideo(input, output) {
  fs.writeFileSync(output, readBlob(input));
}
export async function composeVideo({ video, output }) {
  fs.writeFileSync(output, readBlob(video));
}
export function videoPoster(input, output, atSeconds = 1) {
  return withVideo(input, (v, done) => {
    v.onloadedmetadata = () => {
      v.currentTime = Math.min(atSeconds, (v.duration || 2) / 2);
    };
    v.onseeked = async () => {
      try {
        const c = document.createElement('canvas');
        c.width = v.videoWidth || 1280;
        c.height = v.videoHeight || 720;
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
        fs.writeFileSync(output, blob);
        done(null);
      } catch (e) {
        done(e);
      }
    };
  });
}

let pdfjs = null;
const loadScript = (src) =>
  new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = res;
    s.onerror = () => rej(new Error(`Could not load ${src}`));
    document.head.appendChild(s);
  });
async function getPdfJs() {
  if (pdfjs) return pdfjs;
  const base = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  await loadScript(base + 'pdf.min.js');
  // Workers from another origin are not allowed here, so pdf.js runs on the main thread.
  await loadScript(base + 'pdf.worker.min.js');
  pdfjs = globalThis.pdfjsLib;
  pdfjs.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js';
  return pdfjs;
}
export async function pdfPages(input, outDir, { dpi = 110, maxPages = 50 } = {}) {
  const lib = await getPdfJs();
  const data = new Uint8Array(await readBlob(input).arrayBuffer());
  const doc = await lib.getDocument({ data, isEvalSupported: false }).promise;
  const out = [];
  for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: dpi / 72 });
    const c = document.createElement('canvas');
    c.width = Math.ceil(vp.width);
    c.height = Math.ceil(vp.height);
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const f = path.join(outDir, `page-${i}.png`);
    fs.writeFileSync(f, blob);
    out.push(f);
  }
  return out;
}
export async function imageSize(file) {
  const m = await sharp(file).metadata();
  return { width: m.width, height: m.height };
}
export async function thumbnail(input, output) {
  await sharp(input).rotate().resize(480, 480, { fit: 'inside' }).webp({ quality: 78 }).toFile(output);
}
