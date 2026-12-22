// TeX to SVG outlines with MathJax (Apache-2.0), on this device. The result is plain paths, so
// typeset maths scales, exports and reaches the audience exactly like ink does. Only the base and
// AMS commands are loaded, and the output is cleaned before it is drawn, because boards can be
// imported from files.
import { mathjax } from 'mathjax-full/js/mathjax.js';
import { TeX } from 'mathjax-full/js/input/tex.js';
import { SVG } from 'mathjax-full/js/output/svg.js';
import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js';
import 'mathjax-full/js/input/tex/base/BaseConfiguration.js';
import 'mathjax-full/js/input/tex/ams/AmsConfiguration.js';
import DOMPurify from 'dompurify';

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const doc = mathjax.document('', { InputJax: new TeX({ packages: ['base', 'ams'], maxBuffer: 5 * 1024 }), OutputJax: new SVG({ fontCache: 'none' }) });
const cache = new Map();

// { inner, box: [x, y, w, h] in thousandths of an em, error }
export function typeset(tex) {
  const key = String(tex);
  if (cache.has(key)) return cache.get(key);
  let out;
  try {
    const html = adaptor.innerHTML(doc.convert(key, { display: true }));
    const error = /data-mjx-error="([^"]*)"/.exec(html)?.[1] || null;
    const box = /viewBox="([-\d.\s]+)"/.exec(html)[1].trim().split(/\s+/).map(Number);
    const clean = DOMPurify.sanitize(html, { USE_PROFILES: { svg: true }, FORBID_TAGS: ['a', 'style', 'image', 'use', 'foreignObject', 'title'], FORBID_ATTR: ['style', 'href', 'xlink:href', 'class', 'id'] });
    out = { inner: clean.replace(/^[^<]*<svg[^>]*>/, '').replace(/<\/svg>\s*$/, ''), box, error };
  } catch (e) {
    out = { inner: '', box: [0, 0, 1000, 1000], error: e.message || 'Could not typeset this.' };
  }
  if (cache.size > 800) cache.delete(cache.keys().next().value);
  cache.set(key, out);
  return out;
}
