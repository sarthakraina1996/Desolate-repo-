// Colour conversion, parsing and accessible names for the ink palette.

export const QUICK_COLOURS = [
  { hex: '#223F86', name: 'Blue' },
  { hex: '#C92026', name: 'Red' },
  { hex: '#182742', name: 'Black' },
  { hex: '#11786F', name: 'Green' },
];

// The same four pens as chalks, for dark boards.
export const CHALK_COLOURS = [
  { hex: '#FFFEEC', name: 'White chalk' },
  { hex: '#FFCA51', name: 'Yellow chalk' },
  { hex: '#91ECE2', name: 'Mint chalk' },
  { hex: '#FF8589', name: 'Coral chalk' },
];

export const SWATCHES = [
  '#223F86', '#3B6FD8', '#38B9F4', '#11786F', '#51BC63', '#B7D433',
  '#FFDE20', '#FF8528', '#ED343B', '#C92026', '#D63384', '#783FBE',
  '#182742', '#4A5568', '#8A94A6', '#C9CFDB', '#FFFFFF', '#7A4A24',
];

export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex({ r, g, b }) {
  const c = (v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

export function rgbToHsv({ r, g, b }) {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
  let h = 0;
  if (d) {
    if (max === R) h = ((G - B) / d) % 6;
    else if (max === G) h = (B - R) / d + 2;
    else h = (R - G) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max ? d / max : 0, v: max };
}

export function hsvToRgb({ h, s, v }) {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

export const hsvToHex = (hsv) => rgbToHex(hsvToRgb(hsv));
export const hexToHsv = (hex) => rgbToHsv(hexToRgb(hex) || { r: 0, g: 0, b: 0 });

// Parses "#223f86", "223F86", "#abc" or "rgb(34, 63, 134)".
export function parseColour(input) {
  const s = String(input || '').trim();
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(s);
  if (rgb) {
    const [r, g, b] = rgb.slice(1, 4).map(Number);
    return [r, g, b].every((v) => v <= 255) ? rgbToHex({ r, g, b }) : null;
  }
  const h = hexToRgb(s);
  return h ? rgbToHex(h) : null;
}

// Plain-language name for screen readers: hue family plus lightness.
export function colourName(hex) {
  const quick = [...QUICK_COLOURS, ...CHALK_COLOURS].find((q) => q.hex === String(hex).toUpperCase());
  if (quick) return quick.name;
  const { h, s, v } = hexToHsv(hex);
  if (v < 0.15) return 'Black';
  if (s < 0.12) return v > 0.92 ? 'White' : v > 0.6 ? 'Light grey' : v > 0.35 ? 'Grey' : 'Dark grey';
  const families = [[15, 'Red'], [40, 'Orange'], [65, 'Yellow'], [160, 'Green'], [195, 'Teal'], [255, 'Blue'], [290, 'Purple'], [335, 'Pink'], [360, 'Red']];
  const family = families.find(([max]) => h < max)[1];
  const tone = v < 0.45 ? 'Dark ' : s < 0.45 && v > 0.8 ? 'Light ' : '';
  return tone + family.toLowerCase().replace(/^./, (c) => (tone ? c : c.toUpperCase()));
}

// WCAG relative luminance and contrast ratio, used to warn about ink that disappears on paper.
export function contrast(a, b) {
  const L = (hex) => {
    const { r, g, b: bl } = hexToRgb(hex);
    const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl);
  };
  const [x, y] = [L(a), L(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
