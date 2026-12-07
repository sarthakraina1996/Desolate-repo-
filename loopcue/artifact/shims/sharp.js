// Canvas work-alike for the parts of sharp LoopCue uses: decode (files, buffers, SVG),
// extract, resize (fill / inside / contain / cover), composite, and encode to PNG, JPEG or
// WebP. Fonts for SVG text are embedded so designs render with Inter and Roboto Slab.
import { Buffer } from 'buffer';
import fs, { readBlob } from './fs.js';
import path from './path.js';

let fontCss = '';
// The host passes @font-face rules (data: URLs) once the font files have loaded.
export function setSvgFonts(css) {
  fontCss = css || '';
}
const known = new WeakMap(); // encoded buffer -> canvas it came from (skips a decode)

const canvasOf = (w, h) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
const isSvg = (bytes) => {
  const head = new TextDecoder().decode(bytes.subarray(0, 300)).trimStart();
  return head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'));
};
const color = (bg) => {
  if (!bg) return '#000';
  if (typeof bg === 'string') return bg;
  const { r = 0, g = 0, b = 0, alpha = 1 } = bg;
  return `rgba(${r},${g},${b},${alpha})`;
};

async function loadImg(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
async function svgCanvas(text) {
  let svg = text;
  if (fontCss && /<text/i.test(svg))
    svg = svg.replace(/<svg\b[^>]*>/i, (m) => `${m}<defs><style>${fontCss}</style></defs>`);
  const wm = /<svg\b[^>]*\bwidth="([\d.]+)/i.exec(svg);
  const hm = /<svg\b[^>]*\bheight="([\d.]+)/i.exec(svg);
  const img = await loadImg(new Blob([svg], { type: 'image/svg+xml' }));
  const w = wm ? Number(wm[1]) : img.naturalWidth || 300;
  const h = hm ? Number(hm[1]) : img.naturalHeight || 150;
  const c = canvasOf(w, h);
  c.getContext('2d').drawImage(img, 0, 0, w, h);
  return c;
}
async function decode(input) {
  if (input && input.create) {
    const { width, height, background } = input.create;
    const c = canvasOf(width, height);
    const g = c.getContext('2d');
    g.fillStyle = color(background);
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }
  if (known.has(input)) return known.get(input);
  let blob;
  if (typeof input === 'string') {
    if (!fs.existsSync(input)) throw new Error(`Input file is missing: ${input}`);
    blob = readBlob(input);
  } else if (input instanceof Blob) blob = input;
  else blob = new Blob([input]);
  const head = new Uint8Array(await blob.slice(0, 300).arrayBuffer());
  if (isSvg(head)) return svgCanvas(await blob.text());
  let src;
  try {
    src = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    src = await loadImg(blob);
  }
  const c = canvasOf(src.width || src.naturalWidth, src.height || src.naturalHeight);
  c.getContext('2d').drawImage(src, 0, 0);
  src.close?.();
  return c;
}

function resizeCanvas(c, w, h, o = {}) {
  const fit = o.fit || 'cover';
  const sw = c.width;
  const sh = c.height;
  if (!w && !h) return c;
  if (!w) w = Math.round((sw * h) / sh);
  if (!h) h = Math.round((sh * w) / sw);
  if (fit === 'fill') {
    const out = canvasOf(w, h);
    out.getContext('2d').drawImage(c, 0, 0, out.width, out.height);
    return out;
  }
  if (fit === 'inside' || fit === 'outside') {
    let k = fit === 'inside' ? Math.min(w / sw, h / sh) : Math.max(w / sw, h / sh);
    if (o.withoutEnlargement) k = Math.min(k, 1);
    const out = canvasOf(sw * k, sh * k);
    out.getContext('2d').drawImage(c, 0, 0, out.width, out.height);
    return out;
  }
  const out = canvasOf(w, h);
  const g = out.getContext('2d');
  if (fit === 'contain') {
    const k = Math.min(w / sw, h / sh);
    if (o.background) {
      g.fillStyle = color(o.background);
      g.fillRect(0, 0, w, h);
    }
    g.drawImage(c, (w - sw * k) / 2, (h - sh * k) / 2, sw * k, sh * k);
    return out;
  }
  // cover: centred crop
  const k = Math.max(w / sw, h / sh);
  const cw = w / k;
  const ch = h / k;
  g.drawImage(c, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, w, h);
  return out;
}

const encodeType = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', webp: 'image/webp' };
async function encode(c, fmt, quality) {
  const type = encodeType[fmt] || 'image/png';
  let src = c;
  if (type === 'image/jpeg') {
    // JPEG has no alpha: flatten on black like sharp.
    src = canvasOf(c.width, c.height);
    const g = src.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(c, 0, 0);
  }
  const blob = await new Promise((res, rej) =>
    src.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode image'))), type, quality / 100),
  );
  return blob;
}

class Pipeline {
  constructor(input, opts) {
    this.input = input;
    this.opts = opts;
    this.ops = [];
    this.fmt = null;
    this.q = 85;
  }
  rotate() {
    return this; // EXIF orientation is applied while decoding
  }
  extract(r) {
    this.ops.push(['extract', r]);
    return this;
  }
  resize(w, h, o) {
    if (w && typeof w === 'object') [w, h, o] = [w.width, w.height, w];
    this.ops.push(['resize', w, h, o || {}]);
    return this;
  }
  composite(list) {
    this.ops.push(['composite', list]);
    return this;
  }
  flatten(o = {}) {
    this.ops.push(['flatten', o.background]);
    return this;
  }
  png() {
    this.fmt = 'png';
    return this;
  }
  jpeg(o = {}) {
    this.fmt = 'jpeg';
    this.q = o.quality || 80;
    return this;
  }
  webp(o = {}) {
    this.fmt = 'webp';
    this.q = o.quality || 80;
    return this;
  }
  toFormat(f, o) {
    return f === 'jpeg' || f === 'jpg' ? this.jpeg(o) : f === 'webp' ? this.webp(o) : this.png(o);
  }
  async canvas() {
    let c = await decode(this.input);
    for (const op of this.ops) {
      if (op[0] === 'extract') {
        const { left, top, width, height } = op[1];
        const out = canvasOf(width, height);
        out.getContext('2d').drawImage(c, left, top, width, height, 0, 0, width, height);
        c = out;
      } else if (op[0] === 'resize') c = resizeCanvas(c, op[1], op[2], op[3]);
      else if (op[0] === 'composite') {
        const out = canvasOf(c.width, c.height);
        const g = out.getContext('2d');
        g.drawImage(c, 0, 0);
        for (const l of op[1]) {
          const lc = await decode(l.input);
          g.drawImage(lc, l.left || 0, l.top || 0);
        }
        c = out;
      } else if (op[0] === 'flatten') {
        const out = canvasOf(c.width, c.height);
        const g = out.getContext('2d');
        g.fillStyle = color(op[1] || '#000');
        g.fillRect(0, 0, c.width, c.height);
        g.drawImage(c, 0, 0);
        c = out;
      }
    }
    return c;
  }
  async metadata() {
    if (!this.ops.length && typeof this.input === 'string' && fs.existsSync(this.input)) {
      const blob = readBlob(this.input);
      const head = new Uint8Array(await blob.slice(0, 300).arrayBuffer());
      if (!isSvg(head))
        try {
          const b = await createImageBitmap(blob, { imageOrientation: 'from-image' });
          const out = { width: b.width, height: b.height, orientation: 1, format: blob.type.split('/')[1] };
          b.close?.();
          return out;
        } catch {
          /* fall through */
        }
    }
    const c = await decode(this.input);
    return { width: c.width, height: c.height, orientation: 1, channels: 4 };
  }
  async toBuffer(opts) {
    const c = await this.canvas();
    const blob = await encode(c, this.fmt || 'png', this.q);
    const buf = Buffer.from(new Uint8Array(await blob.arrayBuffer()));
    known.set(buf, c);
    if (opts?.resolveWithObject)
      return { data: buf, info: { width: c.width, height: c.height, size: buf.length, format: this.fmt || 'png' } };
    return buf;
  }
  async toFile(file) {
    const c = await this.canvas();
    const ext = path.extname(file).slice(1).toLowerCase();
    const fmt = this.fmt || (encodeType[ext] ? ext : 'png');
    const blob = await encode(c, fmt, this.q);
    fs.writeFileSync(file, blob);
    return { width: c.width, height: c.height, size: blob.size, format: fmt };
  }
}

export default function sharp(input, opts) {
  return new Pipeline(input, opts);
}
sharp.cache = () => {};
sharp.concurrency = () => 1;
