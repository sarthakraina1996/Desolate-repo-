// Pictures of part of a page, made on this device: from a PDF, a picture, or a document that the
// browser has laid out. Documents are drawn again word by word where they stand, because a browser
// gives no picture of its own page.
import { domWords } from './ClipLayer.jsx';

const MOST = 12e6; // pixels in one picture
const shot = (rect, want) => {
  const k = Math.min(want, Math.sqrt(MOST / Math.max(1, rect.w * rect.h)));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(rect.w * k)); c.height = Math.max(1, Math.round(rect.h * k));
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  return { c, x, k };
};
// Print stays sharp as PNG; a photograph that would be very large that way is kept as JPEG.
export async function fileOf(canvas, name) {
  const as = (type, q) => new Promise((r) => canvas.toBlob(r, type, q));
  let blob = await as('image/png');
  if (!blob) throw new Error('This browser could not make a picture of that part.');
  if (blob.size > 2.5e6) blob = await as('image/jpeg', 0.92);
  return new File([blob], `${String(name).slice(0, 80)}.${blob.type === 'image/png' ? 'png' : 'jpg'}`, { type: blob.type });
}
const sharp = (rect) => Math.min(4, Math.max(2, 1800 / Math.max(rect.w, rect.h)));

export async function pdfPart(page, unit, rect, name) {
  const { c, x, k } = shot(rect, sharp(rect));
  const viewport = page.getViewport({ scale: unit * k, offsetX: -rect.x * k, offsetY: -rect.y * k });
  await page.render({ canvasContext: x, viewport, canvas: c }).promise;
  return fileOf(c, name);
}
// `img` is anything that can be drawn; `per` is its own pixels in one page unit.
export async function imagePart(img, rect, name, per = 1) {
  const { c, x } = shot(rect, Math.max(1, per));
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, rect.x * per, rect.y * per, rect.w * per, rect.h * per, 0, 0, c.width, c.height);
  return fileOf(c, name);
}
export async function loadImage(url) {
  const i = new Image();
  i.src = url;
  try { await i.decode(); } catch { throw new Error('That picture could not be read.'); }
  return i;
}

const clear = (c) => !c || c === 'transparent' || /,\s*0\)$/.test(c);
export async function domPart(root, rect, name) {
  const { c, x, k } = shot(rect, sharp(rect));
  const o = root.getBoundingClientRect(), z = o.width / root.offsetWidth || 1;
  const place = (e) => { const r = e.getBoundingClientRect(); return { x: (r.left - o.left) / z, y: (r.top - o.top) / z, w: r.width / z, h: r.height / z }; };
  const seen = (r) => r.x < rect.x + rect.w && r.x + r.w > rect.x && r.y < rect.y + rect.h && r.y + r.h > rect.y;
  x.setTransform(k, 0, 0, k, -rect.x * k, -rect.y * k);
  for (const e of root.querySelectorAll('*')) {
    const r = place(e);
    if (!r.w || !r.h || !seen(r)) continue;
    const s = getComputedStyle(e);
    if (s.display !== 'inline' && !clear(s.backgroundColor)) { x.fillStyle = s.backgroundColor; x.fillRect(r.x, r.y, r.w, r.h); }
    for (const [side, bx, by, across] of [['Top', r.x, r.y, true], ['Bottom', r.x, r.y + r.h, true], ['Left', r.x, r.y, false], ['Right', r.x + r.w, r.y, false]]) {
      const w = parseFloat(s[`border${side}Width`]);
      if (!w || s[`border${side}Style`] === 'none' || s.display === 'inline') continue;
      x.fillStyle = s[`border${side}Color`];
      const in_ = side === 'Bottom' || side === 'Right' ? w : 0;
      if (across) x.fillRect(bx, by - in_, r.w, w); else x.fillRect(bx - in_, by, w, r.h);
    }
    if (e.tagName === 'IMG' && e.complete && e.naturalWidth) x.drawImage(e, r.x, r.y, r.w, r.h);
    else if (e.tagName === 'svg') {
      const copy = e.cloneNode(true); copy.setAttribute('width', r.w); copy.setAttribute('height', r.h); copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      try { x.drawImage(await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`), r.x, r.y, r.w, r.h); } catch { /* its words are still drawn */ }
    } else if (e.tagName === 'LI') {
      const list = e.parentElement, size = parseFloat(s.fontSize), line = parseFloat(s.lineHeight) || size * 1.5;
      x.fillStyle = s.color; x.font = `${s.fontWeight} ${size}px ${s.fontFamily}`; x.textAlign = 'right'; x.textBaseline = 'middle';
      x.fillText(list.tagName === 'OL' ? `${(Number(list.getAttribute('start')) || 1) + [...list.children].filter((n) => n.tagName === 'LI').indexOf(e)}.` : '•', r.x - size * 0.4, r.y + line / 2);
    }
  }
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  for (const w of domWords(root, true)) {
    if (!seen(w) || w.el.closest('svg')) continue;
    const s = getComputedStyle(w.el);
    x.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    x.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing;
    x.fillStyle = s.color;
    const m = x.measureText(w.t);
    // The box of a word is as tall as its font, so the line it stands on follows from the font.
    x.fillText(w.t, w.x, w.y + (w.h * m.fontBoundingBoxAscent) / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent));
  }
  return fileOf(c, name);
}
