// The "live" content that plays on every screen on the page.
// One shared design object; every 3D display draws from it.

export const RED = '#c82026';
export const NAVY = '#233e85';
export const FONT = '"Inter Variable", "Helvetica Neue", Arial, sans-serif';

export const DEFAULTS = {
  tpl: 'offer',
  brand: 'Orlena',
  headline: 'Iced latte',
  offer: '₹180',
  colour: RED,
  art: 'latte',
  image: null,
};

const listeners = new Set();
export const live = { ...DEFAULTS, soldOut: new Set() };
export function setLive(patch) {
  Object.assign(live, patch);
  listeners.forEach((fn) => fn(live, patch));
}
export const onLive = (fn) => (listeners.add(fn), () => listeners.delete(fn));

export const MENU = [
  { id: 'latte', name: 'Iced latte', price: 180, art: 'latte' },
  { id: 'burger', name: 'Paneer burger', price: 160, art: 'burger' },
  { id: 'dosa', name: 'Masala dosa', price: 140, art: 'dosa' },
  { id: 'fries', name: 'Peri peri fries', price: 110, art: 'fries' },
  { id: 'thali', name: 'Lunch thali', price: 220, art: 'thali' },
  { id: 'kulfi', name: 'Mango kulfi', price: 90, art: 'kulfi' },
];

/* ---------- colour helpers ---------- */
export function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
export function mix(a, b, k) {
  const A = rgb(a);
  const B = rgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join('');
}
export function inkOn(hex) {
  const [r, g, b] = rgb(hex);
  return r * 0.299 + g * 0.587 + b * 0.114 > 165 ? '#17181c' : '#ffffff';
}

/* ---------- text ---------- */
export function font(c, size, weight = 700) {
  c.font = `${Math.min(weight, 640)} ${size}px ${FONT}`;
}
// Largest size at which the text wraps into the box. Returns {size, lines}.
export function fit(c, text, w, h, { max = 400, min = 8, weight = 750, lead = 0.98 } = {}) {
  const words = String(text).trim().split(/\s+/);
  let lo = min;
  let hi = max;
  let best = { size: min, lines: [String(text)] };
  for (let i = 0; i < 11; i++) {
    const size = (lo + hi) / 2;
    font(c, size, weight);
    const lines = [];
    let line = '';
    let ok = true;
    for (const word of words) {
      if (c.measureText(word).width > w) ok = false;
      const next = line ? line + ' ' + word : word;
      if (c.measureText(next).width > w && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    if (ok && lines.length * size * lead <= h) {
      best = { size, lines };
      lo = size;
    } else hi = size;
  }
  return best;
}
export function block(c, text, x, y, w, h, { align = 'left', valign = 'top', weight = 750, lead = 0.98, max } = {}) {
  const f = fit(c, text, w, h, { weight, lead, max: max || h });
  font(c, f.size, weight);
  c.textAlign = align;
  c.textBaseline = 'alphabetic';
  const total = f.lines.length * f.size * lead;
  let yy = y + f.size * 0.8 + (valign === 'bottom' ? h - total : valign === 'middle' ? (h - total) / 2 : 0);
  const xx = align === 'center' ? x + w / 2 : align === 'right' ? x + w : x;
  for (const l of f.lines) {
    c.fillText(l, xx, yy);
    yy += f.size * lead;
  }
  return { bottom: yy - f.size * lead + f.size * 0.25, size: f.size };
}
export function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

/* ---------- photographs: rendered in Blender, transparent background ---------- */
const PHOTOS = {
  latte: 'img/food/latte.webp',
  burger: 'img/food/burger.webp',
  fries: 'img/food/fries.webp',
  thali: 'img/food/thali.webp',
  dosa: 'img/food/dosa.webp',
  kulfi: 'img/food/kulfi.webp',
  chair: 'img/food/chair.webp',
  silk: 'img/food/silk.webp',
  diya: 'img/food/diya.webp',
  water: 'img/ads/water.webp',
  jewel: 'img/ads/jewel.webp',
  sides: 'img/ads/sides.webp',
  globe: 'img/ads/globe.webp',
  sunset: 'img/ads/sunset.webp',
  wave: 'img/ads/wave.webp',
};
const pics = {};
export const picsReady = Promise.all(
  Object.entries(PHOTOS).map(([k, src]) => {
    const im = new Image();
    im.src = src;
    return im.decode().then(() => (pics[k] = im)).catch(() => {});
  }),
);
export const ARTS = [
  ['latte', 'Iced latte'],
  ['burger', 'Paneer burger'],
  ['thali', 'Lunch thali'],
  ['dosa', 'Masala dosa'],
  ['kulfi', 'Mango kulfi'],
  ['chair', 'Lounge chair'],
];
// draws the photo centred on x, y inside a square of the given size
export function drawArt(c, name, x, y, size) {
  const im = pics[name];
  if (!im) return;
  const k = size / Math.max(im.width, im.height);
  c.drawImage(im, x - (im.width * k) / 2, y - (im.height * k) / 2, im.width * k, im.height * k);
}
// the photo standing on a surface: its lowest edge sits on y
export function standArt(c, name, x, y, w, h) {
  const im = pics[name];
  if (!im) return;
  const k = Math.min(w / im.width, h / im.height);
  const iw = im.width * k;
  const ih = im.height * k;
  c.save();
  c.translate(x, y - ih * 0.03);
  c.scale(1, 0.13);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, iw * 0.62);
  g.addColorStop(0, '#000000b0');
  g.addColorStop(0.55, '#00000055');
  g.addColorStop(1, '#00000000');
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, iw * 0.62, 0, 7);
  c.fill();
  c.restore();
  c.drawImage(im, x - iw / 2, y - ih, iw, ih);
}
// seamless paper studio in the brand colour
export function backdrop(c, w, h, colour, fx = 0.5, fy = 0.6, line = 0.78) {
  c.fillStyle = mix(colour, '#000000', 0.28);
  c.fillRect(0, 0, w, h);
  const R = Math.max(w, h) * 0.75;
  let g = c.createRadialGradient(w * fx, h * fy, 0, w * fx, h * fy, R);
  g.addColorStop(0, mix(colour, '#ffffff', 0.2));
  g.addColorStop(0.45, colour);
  g.addColorStop(1, mix(colour, '#000000', 0.42));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  g = c.createLinearGradient(0, h * (line - 0.05), 0, h);
  g.addColorStop(0, '#00000000');
  g.addColorStop(0.18, '#00000026');
  g.addColorStop(0.5, '#ffffff12');
  g.addColorStop(1, '#00000030');
  c.fillStyle = g;
  c.fillRect(0, h * (line - 0.05), w, h);
}
// a photo filling the canvas, drifting slowly; tint multiplies the brand colour into it
const tints = new Map();
function cover(c, name, w, h, t, tint) {
  let im = pics[name];
  if (!im) {
    c.fillStyle = mix(tint || '#3a1608', '#000000', 0.45);
    c.fillRect(0, 0, w, h);
    return;
  }
  if (tint) {
    const key = name + tint;
    if (!tints.has(key)) {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 640;
      const x = cv.getContext('2d');
      x.drawImage(im, 0, 0, 640, 640);
      x.globalCompositeOperation = 'multiply';
      x.fillStyle = mix(tint, '#ffffff', 0.12);
      x.fillRect(0, 0, 640, 640);
      x.globalCompositeOperation = 'screen';
      x.fillStyle = mix(tint, '#000000', 0.78);
      x.fillRect(0, 0, 640, 640);
      if (tints.size > 12) tints.delete(tints.keys().next().value);
      tints.set(key, cv);
    }
    im = tints.get(key);
  }
  const s = Math.max(w / im.width, h / im.height) * (1.14 + Math.sin(t * 0.16) * 0.06);
  const dx = Math.sin(t * 0.21) * 0.5 + 0.5;
  const dy = Math.cos(t * 0.17) * 0.5 + 0.5;
  c.drawImage(im, (w - im.width * s) * dx, (h - im.height * s) * dy, im.width * s, im.height * s);
}

/* ---------- templates: draw(ctx, w, h, time, design) ---------- */
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

export const templates = {
  offer(c, w, h, t, d) {
    const wide = w > h * 1.15;
    const q = Math.min(w, h);
    const loop = t % 10;
    const ink = inkOn(d.colour);
    const m = q * 0.08;
    backdrop(c, w, h, d.colour, wide ? 0.72 : 0.5, 0.58, wide ? 0.8 : 0.79);
    const s = ease(loop * 0.9);
    c.fillStyle = ink;
    c.textBaseline = 'alphabetic';
    c.textAlign = 'left';
    c.globalAlpha = 0.86;
    font(c, q * 0.044, 550);
    c.fillText(d.brand, m, m * 1.55);
    const k = ease(loop * 1.1 - 0.15);
    c.globalAlpha = k;
    const b = wide
      ? block(c, d.headline, m, h * 0.24, w * 0.4, h * 0.36, { weight: 620, lead: 1.02 })
      : block(c, d.headline, m, m * 2.5, w - m * 2, h * 0.17, { weight: 620, lead: 1.02 });
    if (d.offer) {
      font(c, wide ? h * 0.13 : w * 0.125, 420);
      c.globalAlpha = ease(loop * 1.1 - 0.5);
      c.fillText(d.offer, m, b.bottom + (wide ? h * 0.15 : w * 0.125));
    }
    c.globalAlpha = 0.86;
    font(c, q * 0.036, 500);
    c.fillText(d.art === 'chair' ? 'In the showroom now' : 'Freshly made, all day', m, h - m * 0.85);
    // the picture takes the room the words leave, so a long headline never runs into it
    const top = b.bottom + (d.offer ? w * 0.125 : 0) + m * 0.5;
    c.globalAlpha = s;
    if (wide) standArt(c, d.art, w * 0.72, h * (0.93 + (1 - s) * 0.03), w * 0.5, h * 0.8);
    else standArt(c, d.art, w * 0.5, h * (0.865 + (1 - s) * 0.02), w * 0.9, Math.min(h * 0.53, h * 0.865 - top));
    c.globalAlpha = 1;
  },
  ribbon(c, w, h, t, d) {
    cover(c, 'silk', w, h, t, d.colour);
    const q = Math.min(w, h);
    c.fillStyle = '#fff';
    block(c, d.brand, w * 0.1, h * 0.34, w * 0.8, h * 0.3, { align: 'center', valign: 'middle', weight: 600, max: q * 0.24 });
  },
  // LED stage wall: a light design, so the speaker keeps the natural edges of the photograph
  stage(c, w, h, t, d) {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, w, h);
    const im = pics.globe;
    if (im) {
      const key = 'globe' + d.colour;
      if (!tints.has(key)) {
        const cv = document.createElement('canvas');
        cv.width = im.width;
        cv.height = im.height;
        const x = cv.getContext('2d');
        x.drawImage(im, 0, 0);
        x.globalCompositeOperation = 'source-in';
        x.fillStyle = mix(d.colour, '#000000', 0.12);
        x.fillRect(0, 0, cv.width, cv.height);
        if (tints.size > 12) tints.delete(tints.keys().next().value);
        tints.set(key, cv);
      }
      c.drawImage(tints.get(key), 0, 0, w, h);
    }
    c.fillStyle = '#1b2440';
    block(c, d.brand, w * 0.335, h * 0.13, w * 0.2, h * 0.24, { weight: 620, max: h * 0.17, valign: 'bottom', lead: 1.02 });
    c.textAlign = 'left';
    font(c, h * 0.05, 450);
    c.fillStyle = '#4b546d';
    c.fillText('Annual partner meet', w * 0.336, h * 0.455);
    c.fillStyle = d.colour;
    c.fillRect(w * 0.336, h * 0.5, w * 0.035, h * 0.009);
  },
  // supermarket advert: the brand is on the bottle, the offer sits in a band below
  water(c, w, h, t, d) {
    const im = pics.water;
    const s0 = Math.max(w / 540, h / 1270);
    const oy = Math.min(0, h - 1270 * s0) * 0.72;
    const ox = (w - 540 * s0) / 2;
    c.fillStyle = '#2b78a8';
    c.fillRect(0, 0, w, h);
    if (im) c.drawImage(im, ox, oy, 540 * s0, (540 * s0 * im.height) / im.width);
    const cap = oy + 405 * s0;
    c.fillStyle = '#17396b';
    c.strokeStyle = '#17396b';
    const q = Math.min(w, cap * 2.1);
    const peak = (x, y, k) => {
      c.lineWidth = k * 0.12;
      c.lineJoin = 'miter';
      c.beginPath();
      [[-0.95, 0.5], [-0.32, -0.3], [-0.02, 0.02], [0.24, -0.22], [0.95, 0.5]].forEach(([a, b], i) => (i ? c.lineTo(x + a * k, y + b * k) : c.moveTo(x + a * k, y + b * k)));
      c.stroke();
    };
    peak(w / 2, cap * 0.25, q * 0.085);
    block(c, d.brand, w * 0.1, cap * 0.37, w * 0.8, cap * 0.2, { align: 'center', weight: 620, max: q * 0.13 });
    block(c, 'Natural spring water', w * 0.1, cap * 0.64, w * 0.8, cap * 0.2, { align: 'center', weight: 480, max: q * 0.07, lead: 1.2 });
    // the label on the bottle
    const ly = oy + 762 * s0;
    peak(ox + 270 * s0, ly - 22 * s0, 24 * s0);
    c.fillStyle = '#17396b';
    block(c, d.brand, ox + 184 * s0, ly - 4 * s0, 172 * s0, 40 * s0, { align: 'center', valign: 'middle', weight: 620, max: 34 * s0 });
    c.textAlign = 'center';
    font(c, 13 * s0, 500);
    c.fillText('Spring water, 1 litre', ox + 270 * s0, ly + 60 * s0);
    // offer
    const by = Math.min(h * 0.865, oy + 1100 * s0);
    c.fillStyle = d.colour;
    c.fillRect(0, by, w, h - by);
    c.fillStyle = inkOn(d.colour);
    c.textAlign = 'left';
    font(c, (h - by) * 0.42, 620);
    c.fillText('2 for ₹50', w * 0.075, by + (h - by) * 0.52);
    font(c, (h - by) * 0.17, 450);
    c.fillText('This week only, aisle 4', w * 0.077, by + (h - by) * 0.8);
  },
  // jewellery shop
  jewel(c, w, h, t, d) {
    const im = pics.jewel;
    c.fillStyle = '#5e1e14';
    c.fillRect(0, 0, w, h);
    if (im) {
      const s = Math.max(w / im.width, h / im.height);
      c.drawImage(im, (w - im.width * s) / 2, (h - im.height * s) / 2, im.width * s, im.height * s);
    }
    c.fillStyle = '#ffe9dc';
    block(c, d.brand, w * 0.1, h * 0.07, w * 0.8, h * 0.09, { align: 'center', valign: 'middle', weight: 420, max: w * 0.13 });
    block(c, 'The bridal collection is here', w * 0.1, h * 0.53, w * 0.8, h * 0.17, { align: 'center', weight: 440, max: w * 0.1, lead: 1.14 });
    c.strokeStyle = '#ffe9dc99';
    c.lineWidth = Math.max(1, w * 0.004);
    c.strokeRect(w * 0.14, h * 0.76, w * 0.72, h * 0.1);
    block(c, '20% off making charges', w * 0.17, h * 0.765, w * 0.66, h * 0.09, { align: 'center', valign: 'middle', weight: 520, max: w * 0.056 });
    c.textAlign = 'center';
    font(c, w * 0.04, 420);
    c.fillText('First floor, open till 9 pm', w / 2, h * 0.92);
  },
  // one panel of a restaurant menu wall
  sides(c, w, h, t, d) {
    c.fillStyle = '#e9edf5';
    c.fillRect(0, 0, w, h);
    const im = pics.sides;
    const ph = (w * 470) / 640;
    if (im) c.drawImage(im, 0, h * 0.08, w, ph);
    c.fillStyle = '#23703f';
    c.textAlign = 'left';
    font(c, w * 0.12, 640);
    c.fillText('Sides', w * 0.09, h * 0.115);
    const top = h * 0.08 + ph + h * 0.055;
    const list = [['French fries', 140], ['Curly fries', 159], ['Onion rings', 150], ['Cheesy fries', 179], ['Mashed potato', 129], ['Coleslaw', 99], ['Garlic bread', 99]];
    const rh = (h * 0.97 - top) / list.length;
    font(c, Math.min(rh * 0.5, w * 0.068), 460);
    list.forEach(([n, p], i) => {
      c.fillStyle = '#23262e';
      c.textAlign = 'left';
      c.fillText(n, w * 0.09, top + rh * (i + 0.5));
      c.textAlign = 'right';
      c.fillText(String(p), w * 0.91, top + rh * (i + 0.5));
    });
  },
  // the LED comparison: a photo with fine detail and text from very large to small
  compare(c, w, h, t, d) {
    const wide = w > h * 1.05;
    backdrop(c, w, h, '#1f5f4a', wide ? 0.7 : 0.5, 0.5, 0.8);
    const s = wide ? Math.min(h * 0.86, w * 0.52) : Math.min(w * 0.88, h * 0.5);
    standArt(c, 'burger', wide ? w * 0.72 : w * 0.5, wide ? h * 0.9 : h * 0.93, s, s);
    c.fillStyle = '#fff';
    c.textAlign = 'left';
    const x = w * (wide ? 0.09 : 0.08);
    const q = wide ? Math.min(h, w * 0.62) : w * 0.86;
    font(c, q * 0.055, 600);
    c.fillText(d.brand, x, q * 0.13);
    font(c, q * 0.135, 620);
    c.fillText('Paneer', x, q * 0.33);
    c.fillText('burger', x, q * 0.465);
    font(c, q * 0.12, 480);
    c.fillText('₹160', x, q * 0.635);
    if (wide) {
      font(c, q * 0.038, 480);
      ['Grilled paneer, mint sauce,', 'red onion and a soft bun.', 'Served hot until 11 pm.'].forEach((l, i) => c.fillText(l, x, q * (0.73 + i * 0.057)));
    }
  },
  // a landscape film with the brand in the corner
  scene(c, w, h, t, d) {
    const im = pics[d.pic || 'sunset'];
    if (!im) return;
    const s = Math.max(w / im.width, h / im.height) * (1.05 + Math.sin(t * 0.12) * 0.04);
    c.drawImage(im, (w - im.width * s) / 2, (h - im.height * s) / 2, im.width * s, im.height * s);
    const q = Math.min(w, h);
    const g = c.createLinearGradient(0, h * 0.55, 0, h);
    g.addColorStop(0, '#00000000');
    g.addColorStop(1, '#000000a0');
    c.fillStyle = g;
    c.fillRect(0, h * 0.55, w, h * 0.45);
    c.fillStyle = '#fff';
    block(c, d.brand, w * 0.05, h * 0.72, w * 0.7, h * 0.22, { weight: 600, valign: 'bottom', max: q * 0.13 });
  },
  welcome(c, w, h, t, d) {
    cover(c, 'silk', w, h, t, d.colour);
    const q = Math.min(w, h);
    const m = q * 0.09;
    const g = c.createLinearGradient(0, 0, 0, h * 0.6);
    g.addColorStop(0, mix(d.colour, '#000000', 0.5) + 'cc');
    g.addColorStop(1, '#00000000');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff';
    c.textAlign = 'left';
    font(c, q * 0.07, 420);
    c.fillText('Welcome to', m, h * 0.15);
    block(c, d.brand, m, h * 0.15 + q * 0.055, w - 2 * m, h * 0.28, { weight: 620, max: q * 0.19, lead: 1.02 });
    const now = new Date();
    font(c, q * 0.13, 300);
    c.fillText(now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false }), m, h - m * 1.75);
    font(c, q * 0.042, 500);
    c.fillText(now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }), m, h - m * 1.0);
  },
  menu(c, w, h, t, d) {
    c.fillStyle = '#16171a';
    c.fillRect(0, 0, w, h);
    const q = Math.min(w, h);
    const m = q * 0.075;
    const wide = w > h * 1.15;
    const cols = wide ? (w > h * 2 ? 3 : 2) : 1;
    const rows = Math.ceil(MENU.length / cols);
    const headH = wide ? h * 0.2 : h * 0.13;
    c.fillStyle = '#fff';
    block(c, d.brand, m, headH * 0.28, w * 0.66, headH * 0.5, { weight: 620, valign: 'middle' });
    c.fillStyle = d.colour;
    c.fillRect(m, headH - 2, w - 2 * m, Math.max(2, q * 0.006));
    const hi = Math.floor(t / 2.8) % MENU.length;
    const cw = (w - m * (cols + 1)) / cols;
    const rh = (h - headH - m * 0.6) / rows;
    MENU.forEach((it, i) => {
      const x = m + Math.floor(i / rows) * (cw + m);
      const y = headH + (i % rows) * rh;
      const out = live.soldOut.has(it.id);
      const s = Math.min(rh * 0.86, cw * 0.36);
      c.globalAlpha = out ? 0.3 : 1;
      drawArt(c, it.art, x + s / 2, y + rh / 2, s * (i === hi && !out ? 1.05 : 0.95));
      c.fillStyle = '#fff';
      c.textAlign = 'left';
      const fs = Math.min(rh * 0.21, cw * 0.085);
      font(c, fs, 560);
      c.fillText(it.name, x + s + m * 0.5, y + rh * 0.47);
      font(c, fs, 420);
      c.fillStyle = '#c9ccd2';
      c.fillText(out ? 'Sold out' : '₹' + it.price, x + s + m * 0.5, y + rh * 0.47 + fs * 1.3);
      c.globalAlpha = 1;
      if ((i + 1) % rows) {
        c.fillStyle = '#ffffff1c';
        c.fillRect(x, y + rh, cw, 1.5);
      }
    });
  },
  festival(c, w, h, t, d) {
    cover(c, 'diya', w, h, t);
    const q = Math.min(w, h);
    const g = c.createLinearGradient(0, 0, 0, h * 0.62);
    g.addColorStop(0, '#140602ee');
    g.addColorStop(0.6, '#14060288');
    g.addColorStop(1, '#14060200');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    const m = q * 0.09;
    c.fillStyle = '#fff4e2';
    const b = block(c, d.headline, m, h * 0.09, w - 2 * m, h * 0.25, { align: 'center', weight: 560, max: q * 0.17, lead: 1.04 });
    c.fillStyle = '#ffc46b';
    if (d.offer) block(c, d.offer, m, b.bottom + q * 0.02, w - 2 * m, h * 0.11, { align: 'center', weight: 420, max: q * 0.1 });
  },
  photo(c, w, h, t, d) {
    if (!d.image) return templates.offer(c, w, h, t, d);
    const im = d.image;
    const z = 1.06 + Math.sin(t * 0.25) * 0.05;
    const s = Math.max(w / im.width, h / im.height) * z;
    c.drawImage(im, (w - im.width * s) / 2, (h - im.height * s) / 2, im.width * s, im.height * s);
    const m = Math.min(w, h) * 0.08;
    const g = c.createLinearGradient(0, h * 0.5, 0, h);
    g.addColorStop(0, '#00000000');
    g.addColorStop(1, '#000000d0');
    c.fillStyle = g;
    c.fillRect(0, h * 0.5, w, h * 0.5);
    c.fillStyle = '#fff';
    block(c, d.headline, m, h * 0.7, w * (d.offer ? 0.62 : 0.84), h * 0.22, { weight: 620, valign: 'bottom', max: Math.min(w, h) * 0.13 });
    if (d.offer) block(c, d.offer, w * 0.66, h * 0.7, w * 0.34 - m, h * 0.22, { weight: 420, align: 'right', valign: 'bottom', max: Math.min(w, h) * 0.13 });
  },
};
export const TEMPLATE_NAMES = [
  ['offer', 'Offer'],
  ['menu', 'Menu board'],
  ['water', 'Product advert'],
  ['welcome', 'Welcome'],
  ['festival', 'Festival'],
  ['ribbon', 'Brand film'],
];

/* ---------- a feed: one canvas playing one design ---------- */
export class Feed {
  constructor(w, h, override = {}) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    this.c = this.canvas.getContext('2d');
    this.override = override;
    this.start = 0;
    this.version = 0;
  }
  draw(t) {
    const d = { ...live, ...(typeof this.override === 'function' ? this.override() : this.override) };
    const tpl = d.image && d.tpl === 'photo' ? 'photo' : d.tpl;
    this.c.setTransform(1, 0, 0, 1, 0, 0);
    this.c.globalAlpha = 1;
    (templates[tpl] || templates.offer)(this.c, this.canvas.width, this.canvas.height, t + 2 - this.start, d);
    this.version++;
  }
}
