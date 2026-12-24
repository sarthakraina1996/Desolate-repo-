// What the experiments are drawn with: numbers in, SVG text out, in a 1000 × 600 space.
const R = Math.PI / 180;
export const rad = (d) => d * R, deg = (r) => r / R;
export const n1 = (v) => Math.round(v * 10) / 10;
export const q = (v, u, d = 2) => (Number.isFinite(v) ? `${v < 0 ? '−' : ''}${+Math.abs(v).toFixed(d)}${u ? (u === '°' || u === '%' ? u : ` ${u}`) : ''}` : 'at infinity');
export const BLUE = '#223F86', RED = '#C92026', INK = '#182742', GREEN = '#11786F', SOFT = '#8fa3cc';
export const L = (x1, y1, x2, y2, c = INK, w = 2, extra = '') => `<line x1="${n1(x1)}" y1="${n1(y1)}" x2="${n1(x2)}" y2="${n1(y2)}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
export const T = (x, y, s, c = INK, size = 18, anchor = 'middle', extra = '') => `<text x="${n1(x)}" y="${n1(y)}" fill="${c}" font-size="${size}" font-weight="700" font-family="Manrope, Arial, sans-serif" text-anchor="${anchor}" ${extra}>${s}</text>`;
export const DASH = 'stroke-dasharray="7 7"';
export const arrow = (x1, y1, x2, y2, c, w = 4) => { const a = Math.atan2(y2 - y1, x2 - x1), k = 10 + w; return L(x1, y1, x2 - Math.cos(a) * k * 0.7, y2 - Math.sin(a) * k * 0.7, c, w) + `<polygon points="${[[x2, y2], [x2 - k * Math.cos(a - 0.42), y2 - k * Math.sin(a - 0.42)], [x2 - k * Math.cos(a + 0.42), y2 - k * Math.sin(a + 0.42)]].map((p) => p.map(n1).join()).join(' ')}" fill="${c}"/>`; };
// A ray with a small arrowhead half way along it.
export const ray = (x1, y1, x2, y2, c, w = 2.5) => { const a = Math.atan2(y2 - y1, x2 - x1), mx = (x1 + x2) / 2, my = (y1 + y2) / 2; return L(x1, y1, x2, y2, c, w) + `<polygon points="${[[mx + 7 * Math.cos(a), my + 7 * Math.sin(a)], [mx - 8 * Math.cos(a - 0.5), my - 8 * Math.sin(a - 0.5)], [mx - 8 * Math.cos(a + 0.5), my - 8 * Math.sin(a + 0.5)]].map((p) => p.map(n1).join()).join(' ')}" fill="${c}"/>`; };
export const curve = (pts, c, w = 3, extra = '') => `<polyline points="${pts.map((p) => p.map(n1).join()).join(' ')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" ${extra}/>`;
export const range = (key, label, min, max, step, unit, def) => ({ key, label, min, max, step, unit, def });
export const pick = (key, label, options, def) => ({ key, label, options, def });


export const box = (x, y, w, h, fill = '#fff', stroke = INK, sw = 2.5, r = 6, extra = '') => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(Math.max(0, w))}" height="${n1(Math.max(0, h))}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${extra}/>`;
export const dot = (x, y, r, fill, stroke = 'none', sw = 0, extra = '') => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(Math.max(0, r))}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${extra}/>`;
export const shape = (d, fill = 'none', stroke = INK, sw = 3, extra = '') => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round" ${extra}/>`;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// A number between 0 and 1 that is always the same for the same i: drawings do not jump about.
export const rnd = (i) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
export const mix = (a, b, t) => { const n = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16), k = clamp(t, 0, 1); return `#${[0, 1, 2].map((i) => Math.round(n(a, i) + (n(b, i) - n(a, i)) * k).toString(16).padStart(2, '0')).join('')}`; };
export const GLASS = '#7d8fb0';

// A test tube, x its middle and y its rim, filled to `full` of its height.
export function tube(x, y, w, h, colour, full = 0.6, inside = '') {
  const r = w / 2, top = y + h * (1 - full), body = (t) => `M${n1(x - r)} ${n1(t)}V${n1(y + h - r)}A${r} ${r} 0 0 0 ${n1(x + r)} ${n1(y + h - r)}V${n1(t)}Z`;
  return shape(body(top), colour, 'none', 0) + inside + shape(`M${n1(x - r)} ${n1(y)}V${n1(y + h - r)}A${r} ${r} 0 0 0 ${n1(x + r)} ${n1(y + h - r)}V${n1(y)}`, 'none', GLASS, 3.5) + shape(`M${n1(x - r - 6)} ${n1(y)}H${n1(x + r + 6)}`, 'none', GLASS, 5);
}
export function beaker(x, y, w, h, colour, full = 0.7, inside = '') {
  const top = y + h * (1 - full);
  return shape(`M${n1(x)} ${n1(top)}V${n1(y + h - 12)}Q${n1(x)} ${n1(y + h)} ${n1(x + 12)} ${n1(y + h)}H${n1(x + w - 12)}Q${n1(x + w)} ${n1(y + h)} ${n1(x + w)} ${n1(y + h - 12)}V${n1(top)}Z`, colour, 'none', 0) + inside
    + shape(`M${n1(x - 10)} ${n1(y - 6)}L${n1(x)} ${n1(y + 4)}V${n1(y + h - 12)}Q${n1(x)} ${n1(y + h)} ${n1(x + 12)} ${n1(y + h)}H${n1(x + w - 12)}Q${n1(x + w)} ${n1(y + h)} ${n1(x + w)} ${n1(y + h - 12)}V${n1(y)}`, 'none', GLASS, 4);
}
// Bubbles that rise from y1 to y0 between two sides. How many follows how fast the gas is made.
export const bubbles = (x0, x1, y0, y1, many, t, speed = 90, r = 5, from = 0) => Array.from({ length: Math.round(many) }, (_, i) => { const h = y1 - y0, up = (rnd(i + from) * h + t * speed * (0.7 + 0.6 * rnd(i + from + 50))) % h; return dot(x0 + (x1 - x0) * rnd(i + from + 9) + 3 * Math.sin(t * 3 + i), y1 - up, r * (0.6 + 0.7 * rnd(i + from + 77)), '#ffffff', '#9fb4d6', 1.5, 'opacity="0.9"'); }).join('');
// Axes with a caption and marks. at(x, y) gives the place of a point on them.
export function axes({ x, y, w, h, xMax, yMax, xMin = 0, yMin = 0, xs, ys, xName, yName }) {
  const at = (a, b) => [x + ((a - xMin) / (xMax - xMin)) * w, y + h - ((b - yMin) / (yMax - yMin)) * h];
  let s = L(x, y - 8, x, y + h, INK, 2.5) + L(x, y + h, x + w + 8, y + h, INK, 2.5);
  for (const v of xs) { const [px] = at(v, yMin); s += L(px, y + h, px, y + h + 6, INK, 2) + T(px, y + h + 26, String(v).replace('-', '−'), INK, 16); }
  for (const v of ys) { const [, py] = at(xMin, v); s += L(x - 6, py, x, py, INK, 2) + L(x, py, x + w, py, '#e3e9f4', 1.5) + T(x - 12, py + 6, String(v).replace('-', '−'), INK, 16, 'end'); }
  return { at, svg: s + T(x + w / 2, y + h + 52, xName, INK, 17) + T(x, y - 20, yName, INK, 17, 'start') };
}
