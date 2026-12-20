// Document import that runs on the device: plain text, Markdown, Word (.docx) and unprotected
// EPUB books become reading sections. This module holds the format logic that does not need a
// browser (zip and package parsing, DRM detection, splitting into sections) so it can be unit
// tested. HTML is always sanitised by the client before display; nothing here executes content.
import { unzipSync, strFromU8 } from 'fflate';

export class DocumentError extends Error {}

export const DOC_LIMITS = { maxEntries: 4000, maxEntry: 64 * 1024 * 1024, maxTotal: 512 * 1024 * 1024, maxSections: 600 };

export const DOCUMENT_TYPES = [
  { ext: 'txt', mime: 'text/plain', format: 'text', label: 'Plain text' },
  { ext: 'md', mime: 'text/markdown', format: 'markdown', label: 'Markdown' },
  { ext: 'markdown', mime: 'text/markdown', format: 'markdown', label: 'Markdown' },
  { ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', format: 'docx', label: 'Word document' },
  { ext: 'epub', mime: 'application/epub+zip', format: 'epub', label: 'EPUB book' },
];

export const documentType = (name) => DOCUMENT_TYPES.find((t) => new RegExp(`\\.${t.ext}$`, 'i').test(name)) || null;

// Unzips with limits on entry count and expanded size (zip bombs) and refuses unsafe paths.
export function safeUnzip(bytes, limits = DOC_LIMITS) {
  let count = 0;
  let total = 0;
  let files;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        count += 1;
        total += f.originalSize;
        if (count > limits.maxEntries) throw new DocumentError('The file has too many parts to open safely.');
        if (f.originalSize > limits.maxEntry || total > limits.maxTotal) throw new DocumentError('The file expands to more data than can be opened safely.');
        return true;
      },
    });
  } catch (e) {
    if (e instanceof DocumentError) throw e;
    throw new DocumentError('The file is damaged or is not a zip-based document.');
  }
  for (const name of Object.keys(files)) {
    if (name.startsWith('/') || name.split('/').includes('..') || name.includes('\\')) throw new DocumentError('The file contains unsafe paths.');
  }
  return files;
}

// Resolves an href inside a zip relative to the file that references it.
export function resolvePath(fromFile, href) {
  const clean = decodeURIComponent(String(href).split('#')[0].split('?')[0]);
  if (!clean || /^[a-z]+:/i.test(clean)) return null;
  const parts = (clean.startsWith('/') ? [] : fromFile.split('/').slice(0, -1));
  for (const seg of clean.replace(/^\/+/, '').split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

const attr = (tag, name) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return m ? (m[2] ?? m[3]) : null;
};
const decodeXml = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

const FONT_RE = /\.(otf|ttf|woff2?)$/i;

// Reads the EPUB package: title, ordered spine documents and resources. Refuses DRM.
export function readEpubPackage(files) {
  if (files.mimetype && !/application\/epub\+zip/.test(strFromU8(files.mimetype))) throw new DocumentError('This is not an EPUB book.');
  const container = files['META-INF/container.xml'];
  if (!container) throw new DocumentError('This EPUB has no container file, so its chapters cannot be found.');
  // Font obfuscation is allowed; any other encrypted resource means the book is protected.
  const enc = files['META-INF/encryption.xml'] ? strFromU8(files['META-INF/encryption.xml']) : '';
  const encrypted = [...enc.matchAll(/<(?:\w+:)?CipherReference[^>]*>/gi)].map((m) => attr(m[0], 'URI')).filter(Boolean);
  if (files['META-INF/rights.xml'] || encrypted.some((u) => !FONT_RE.test(u))) {
    throw new DocumentError('This book is protected by DRM. Bright Board only opens unprotected EPUB files and never removes protection.');
  }
  const rootTag = /<(?:\w+:)?rootfile\b[^>]*>/i.exec(strFromU8(container))?.[0];
  const opfPath = rootTag && attr(rootTag, 'full-path');
  if (!opfPath || !files[opfPath]) throw new DocumentError('This EPUB does not say where its contents are.');
  const opf = strFromU8(files[opfPath]);
  const manifest = new Map();
  for (const m of opf.matchAll(/<(?:\w+:)?item\b[^>]*>/gi)) {
    const id = attr(m[0], 'id');
    const href = attr(m[0], 'href');
    if (id && href) manifest.set(id, { href: resolvePath(opfPath, decodeXml(href)), type: attr(m[0], 'media-type') || '', properties: attr(m[0], 'properties') || '' });
  }
  const spine = [];
  for (const m of opf.matchAll(/<(?:\w+:)?itemref\b[^>]*>/gi)) {
    const item = manifest.get(attr(m[0], 'idref'));
    if (item && /x?html/.test(item.type) && files[item.href] && attr(m[0], 'linear') !== 'no') spine.push(item.href);
  }
  if (!spine.length) throw new DocumentError('This EPUB has no readable chapters.');
  const title = decodeXml(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i.exec(opf)?.[1]?.trim() || '');
  const language = /<dc:language[^>]*>([\s\S]*?)<\/dc:language>/i.exec(opf)?.[1]?.trim() || null;
  return { title, language, spine, manifest, opfPath };
}

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Plain text: paragraphs from blank lines; long texts are split into sections of ~1,500 words.
export function textSections(text, title = 'Text') {
  const paras = String(text).replace(/\r\n?/g, '\n').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const sections = [];
  let cur = [];
  let words = 0;
  const flush = () => {
    if (!cur.length) return;
    sections.push({ title: sections.length ? `${title} (${sections.length + 1})` : title, html: cur.map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('\n') });
    cur = [];
    words = 0;
  };
  for (const p of paras) {
    cur.push(p);
    words += p.split(/\s+/).length;
    if (words > 1500) flush();
  }
  flush();
  if (!sections.length) sections.push({ title, html: '<p class="muted">This file is empty.</p>' });
  return sections;
}

const strip = (html) => String(html).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();

// Splits an HTML string into sections at top-level headings (h1, or h2 when there is no h1).
export function splitByHeadings(html, fallbackTitle = 'Document') {
  const level = /<h1[\s>]/i.test(html) ? 1 : /<h2[\s>]/i.test(html) ? 2 : 0;
  if (!level) return [{ title: fallbackTitle, html }];
  const re = new RegExp(`(?=<h${level}[\\s>])`, 'i');
  const parts = html.split(re).filter((p) => p.trim());
  return parts.map((p, i) => {
    const h = new RegExp(`<h${level}[^>]*>([\\s\\S]*?)</h${level}>`, 'i').exec(p);
    return { title: (h && strip(h[1])) || (i === 0 ? fallbackTitle : `Section ${i + 1}`), html: p };
  });
}

// Joins very short sections (front matter, blank pages) so page counts stay meaningful.
export function mergeTiny(sections, minChars = 80, limits = DOC_LIMITS) {
  const out = [];
  for (const s of sections) {
    const prev = out[out.length - 1];
    if (prev && strip(prev.html).length < minChars) { prev.html += s.html; prev.title = s.title; }
    else out.push({ ...s });
  }
  if (out.length > limits.maxSections) throw new DocumentError(`This document has more than ${limits.maxSections} sections.`);
  return out;
}

export const sectionText = (s) => strip(s.html);
