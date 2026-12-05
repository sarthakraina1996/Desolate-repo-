// Layout geometry shared by the studio editor (live preview) and the server renderer.
// A design names a layout; the layout turns any screen size into zone rectangles, reflowing
// side-by-side zones (landscape) into stacked zones (portrait). Per-orientation adjustments
// live in doc.variants.landscape / doc.variants.portrait.

export const LAYOUTS = {
  full: { label: 'Full screen', slots: ['a'], hint: 'One zone fills the screen' },
  split50: { label: 'Equal split', slots: ['a', 'b'], hint: 'Two equal zones' },
  split70: { label: '70 / 30', slots: ['a', 'b'], hint: 'A large zone and a side panel' },
  three: { label: 'Three zones', slots: ['a', 'b', 'c'], hint: 'One large zone and two small' },
  grid: { label: 'Custom grid', slots: null, hint: 'Your own rows and columns' },
};

export const ZONE_TYPES = {
  media: 'Photo or video',
  text: 'Text',
  prices: 'Price list',
  qr: 'QR code',
  playlist: 'Playlist',
  schedule: 'Schedule / directory',
};

export function orientationOf(w, h) {
  if (w >= h * 1.15) return 'landscape';
  if (h >= w * 1.15) return 'portrait';
  return 'square';
}

const rect = (x, y, w, h) => ({
  x: Math.round(x),
  y: Math.round(y),
  w: Math.round(w),
  h: Math.round(h),
});

// Zone rectangles for a design at a canvas size.
// Returns { orientation, rects: { slot: {x,y,w,h} }, ticker, safe, header }.
export function geometry(doc, W, H) {
  const orientation = orientationOf(W, H);
  const stacked = orientation === 'portrait';
  const variant = (doc.variants && doc.variants[stacked ? 'portrait' : 'landscape']) || {};
  const marginPct = doc.safeMargin ?? 0.03;
  const m = Math.round(Math.min(W, H) * marginPct);
  const safe = rect(m, m, W - 2 * m, H - 2 * m);

  // Footer ticker takes a strip at the bottom of the safe area.
  let ticker = null;
  let area = { ...safe };
  if (doc.ticker && doc.ticker.enabled) {
    const th = Math.round(H * (stacked ? 0.06 : 0.09));
    ticker = rect(0, H - th, W, th);
    area = rect(safe.x, safe.y, safe.w, H - th - safe.y - Math.round(m / 2));
  }
  // Optional brand header strip (logo + title).
  let header = null;
  if (doc.header && doc.header.enabled) {
    const hh = Math.round(H * (stacked ? 0.08 : 0.12));
    header = rect(area.x, area.y, area.w, hh);
    area = rect(area.x, area.y + hh + Math.round(m / 2), area.w, area.h - hh - Math.round(m / 2));
  }
  const gap = Math.round(Math.min(W, H) * 0.02);
  const rects = {};
  const layout = doc.layout || 'full';
  const split = variant.split ?? (layout === 'split70' ? (stacked ? 0.52 : 0.7) : 0.5);

  if (layout === 'full') rects.a = { ...area };
  else if (layout === 'split50' || layout === 'split70') {
    if (stacked) {
      const h1 = (area.h - gap) * split;
      rects.a = rect(area.x, area.y, area.w, h1);
      rects.b = rect(area.x, area.y + h1 + gap, area.w, area.h - h1 - gap);
    } else {
      const w1 = (area.w - gap) * split;
      rects.a = rect(area.x, area.y, w1, area.h);
      rects.b = rect(area.x + w1 + gap, area.y, area.w - w1 - gap, area.h);
    }
  } else if (layout === 'three') {
    const s = variant.split ?? (stacked ? 0.5 : 0.62);
    if (stacked) {
      const h1 = (area.h - gap) * s;
      const w2 = (area.w - gap) / 2;
      rects.a = rect(area.x, area.y, area.w, h1);
      rects.b = rect(area.x, area.y + h1 + gap, w2, area.h - h1 - gap);
      rects.c = rect(area.x + w2 + gap, area.y + h1 + gap, w2, area.h - h1 - gap);
    } else {
      const w1 = (area.w - gap) * s;
      const h2 = (area.h - gap) / 2;
      rects.a = rect(area.x, area.y, w1, area.h);
      rects.b = rect(area.x + w1 + gap, area.y, area.w - w1 - gap, h2);
      rects.c = rect(area.x + w1 + gap, area.y + h2 + gap, area.w - w1 - gap, h2);
    }
  } else if (layout === 'grid') {
    const g = doc.grid || { cols: 2, rows: 2, cells: [] };
    // Portrait screens transpose the grid unless the designer turned that off.
    const transpose = stacked && variant.transpose !== false;
    const cols = transpose ? g.rows : g.cols;
    const rows = transpose ? g.cols : g.rows;
    const cw = (area.w - gap * (cols - 1)) / cols;
    const ch = (area.h - gap * (rows - 1)) / rows;
    for (const c of g.cells || []) {
      const col = transpose ? c.row : c.col;
      const row = transpose ? c.col : c.row;
      const cs = (transpose ? c.rowSpan : c.colSpan) || 1;
      const rs = (transpose ? c.colSpan : c.rowSpan) || 1;
      rects[c.zone] = rect(
        area.x + col * (cw + gap),
        area.y + row * (ch + gap),
        cw * cs + gap * (cs - 1),
        ch * rs + gap * (rs - 1),
      );
    }
  }
  return { orientation, rects, ticker, safe, header, gap };
}

// Places a source image of size (iw, ih) into a zone of size (zw, zh).
// fit: 'fill' crops around the focal point; 'fit' letterboxes.
// Returns the visible source crop and where the image lands inside the zone.
export function placeImage(iw, ih, zw, zh, fit = 'fill', focal = { x: 0.5, y: 0.5 }) {
  if (fit === 'fit') {
    const s = Math.min(zw / iw, zh / ih);
    const w = iw * s;
    const h = ih * s;
    return {
      crop: { x: 0, y: 0, w: iw, h: ih },
      dest: rect((zw - w) / 2, (zh - h) / 2, w, h),
      scale: s,
    };
  }
  const s = Math.max(zw / iw, zh / ih);
  const cw = zw / s;
  const ch = zh / s;
  const fx = (focal?.x ?? 0.5) * iw;
  const fy = (focal?.y ?? 0.5) * ih;
  const x = Math.min(Math.max(fx - cw / 2, 0), iw - cw);
  const y = Math.min(Math.max(fy - ch / 2, 0), ih - ch);
  return { crop: rect(x, y, cw, ch), dest: rect(0, 0, zw, zh), scale: s };
}

// True if a fill crop cuts into the protected box (normalised to the source image).
export function cropCutsProtected(crop, iw, ih, protect) {
  if (!protect) return false;
  const px = protect.x * iw;
  const py = protect.y * ih;
  const pw = protect.w * iw;
  const ph = protect.h * ih;
  return (
    px < crop.x - 1 ||
    py < crop.y - 1 ||
    px + pw > crop.x + crop.w + 1 ||
    py + ph > crop.y + crop.h + 1
  );
}

// Rough text measurement used for wrapping and overflow warnings on both sides.
export function charWidth(ch) {
  if (/[ऀ-ॿ]/.test(ch)) return 0.62;
  if (/[ il.,:;'|!]/.test(ch)) return 0.3;
  if (/[MW@%]/.test(ch)) return 0.85;
  if (/[A-Z0-9₹]/.test(ch)) return 0.64;
  return 0.53;
}
export function measure(text, size) {
  let w = 0;
  for (const ch of String(text)) w += charWidth(ch);
  return w * size;
}
// Splits text into lines that fit `maxWidth` at `size`.
export function wrap(text, size, maxWidth) {
  const out = [];
  for (const para of String(text || '').split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next, size) <= maxWidth || !line) line = next;
      else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

// The words to show for a field in the design's language ('en', 'hi').
export function tr(obj, field, lang) {
  if (!obj) return '';
  if (lang === 'hi' && obj[`${field}_hi`]) return obj[`${field}_hi`];
  return obj[field] ?? '';
}
