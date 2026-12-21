// Converts documents to sanitised reading sections on this device. Nothing is uploaded and no
// document code runs: scripts, styles, forms, frames and event handlers are removed, and only
// images packaged inside the file are shown. Conversions are approximate by nature, so each
// result carries warnings that the pane shows next to the content.
import DOMPurify from 'dompurify';
import { documentType, safeUnzip, readEpubPackage, resolvePath, textSections, splitByHeadings, mergeTiny, DocumentError } from '@shared/documents.js';

const IMAGE_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };

const PURIFY = {
  USE_PROFILES: { html: true, svg: true },
  FORBID_TAGS: ['style', 'link', 'script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'video', 'audio', 'source', 'base', 'meta'],
  FORBID_ATTR: ['style', 'class', 'id', 'srcset'],
  ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|blob:|data:image\/(?:png|jpe?g|gif|webp);base64,|#)/i,
};

function clean(html) {
  const frag = DOMPurify.sanitize(html, { ...PURIFY, RETURN_DOM_FRAGMENT: true });
  // External links open in a new tab without access back to this app; internal ones become text.
  for (const a of frag.querySelectorAll('a')) {
    const href = a.getAttribute('href') || '';
    if (/^https?:/i.test(href)) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); }
    else a.removeAttribute('href');
  }
  const div = document.createElement('div');
  div.append(frag);
  return div.innerHTML;
}

const cache = new Map(); // content hash → Promise<result>

export function convertDocument(hash, bytes, name, opts) {
  if (!cache.has(hash)) cache.set(hash, convert(bytes, name, opts).catch((e) => { cache.delete(hash); throw e; }));
  return cache.get(hash);
}

export class CancelledError extends Error {
  constructor() { super('Cancelled. Nothing was added to the board.'); this.name = 'CancelledError'; }
}
export const checkCancelled = (signal) => { if (signal?.aborted) throw new CancelledError(); };

async function convert(bytes, name, { onProgress: report = () => {}, signal } = {}) {
  checkCancelled(signal);
  // Progress is for people: at most a few updates a second, so the board isn't re-rendered
  // for every chapter of a long book.
  let lastReport = 0;
  const onProgress = (m, force) => { const t = performance.now(); if (force || t - lastReport > 250) { lastReport = t; report(m); } };
  const t = documentType(name);
  if (!t) throw new DocumentError(`${name} is not a supported document.`);
  const base = name.replace(/\.[^.]+$/, '');
  if (t.format === 'text') {
    return { format: t.format, title: base, sections: textSections(new TextDecoder().decode(bytes), base).map((s) => ({ ...s, html: clean(s.html) })), warnings: [] };
  }
  if (t.format === 'markdown') {
    const { marked } = await import('marked');
    const html = clean(marked.parse(new TextDecoder().decode(bytes), { async: false, gfm: true }));
    return { format: t.format, title: base, sections: mergeTiny(splitByHeadings(html, base)), warnings: [] };
  }
  if (t.format === 'docx') {
    onProgress('Converting the Word document on this device…', true);
    const mammoth = (await import('mammoth')).default;
    let r;
    try {
      r = await mammoth.convertToHtml({ arrayBuffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
    } catch {
      throw new DocumentError(`${name} could not be read as a Word document. It may be damaged or password-protected.`);
    }
    checkCancelled(signal); // mammoth can't stop midway; the result is discarded instead
    const html = clean(r.value);
    const warnings = ['Converted on this device. Page layout, fonts, headers and footers, comments and tracked changes are not reproduced.'];
    const unsupported = r.messages.filter((m) => m.type === 'warning').length;
    if (unsupported) warnings.push(`${unsupported} formatting element${unsupported === 1 ? ' was' : 's were'} not converted.`);
    return { format: t.format, title: base, sections: mergeTiny(splitByHeadings(html, base)), warnings };
  }
  // EPUB
  const files = safeUnzip(bytes);
  const pkg = readEpubPackage(files);
  const urls = new Map();
  const imageUrl = (path) => {
    if (!path || !files[path]) return null;
    const mime = IMAGE_MIME[(/\.([a-z0-9]+)$/i.exec(path)?.[1] || '').toLowerCase()];
    if (!mime) return null;
    if (!urls.has(path)) urls.set(path, URL.createObjectURL(new Blob([files[path]], { type: mime })));
    return urls.get(path);
  };
  const sections = [];
  let lastYield = performance.now();
  for (let i = 0; i < pkg.spine.length; i++) {
    if (signal?.aborted) { for (const u of urls.values()) URL.revokeObjectURL(u); throw new CancelledError(); }
    onProgress(`Preparing chapter ${i + 1} of ${pkg.spine.length}…`);
    const path = pkg.spine[i];
    const text = new TextDecoder().decode(files[path]);
    let doc = new DOMParser().parseFromString(text, 'application/xhtml+xml');
    if (doc.querySelector('parsererror')) doc = new DOMParser().parseFromString(text, 'text/html');
    for (const img of doc.querySelectorAll('img')) {
      const u = imageUrl(resolvePath(path, img.getAttribute('src') || ''));
      if (u) img.setAttribute('src', u); else img.remove();
    }
    for (const im of doc.querySelectorAll('image')) {
      const href = im.getAttribute('href') || im.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '';
      const u = imageUrl(resolvePath(path, href));
      if (u) { im.setAttribute('href', u); im.removeAttributeNS('http://www.w3.org/1999/xlink', 'href'); } else im.remove();
    }
    const body = doc.body || doc.querySelector('body');
    const html = clean(body ? body.innerHTML : '');
    const heading = (body?.querySelector('h1,h2,h3')?.textContent || doc.querySelector('title')?.textContent || '').trim();
    sections.push({ title: heading.slice(0, 120) || `Chapter ${i + 1}`, html });
    // Give the page a frame every ~30 ms of work so input, progress and Cancel stay responsive.
    if (performance.now() - lastYield > 30) { await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); lastYield = performance.now(); }
  }
  return {
    format: 'epub', title: pkg.title || base, language: pkg.language, sections: mergeTiny(sections),
    warnings: ['Publisher styles are not applied, so text reflows to fit the pane. Page numbers are chapters, not printed pages.'],
  };
}
