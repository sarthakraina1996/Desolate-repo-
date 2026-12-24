// The "live" content that plays on every screen on the page.
// One shared design object; every 3D display draws from it.

export const RED = '#c82026';
export const NAVY = '#233e85';
export const FONT = '"Jost Variable", Jost, Futura, "Century Gothic", sans-serif';

export const DEFAULTS = {
  tpl: 'offer',
  brand: 'Your brand',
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
  c.font = `${weight} ${size}px ${FONT}`;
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

/* ---------- illustrations, each drawn in a -50..50 box ---------- */
const P = (c, fill, fn) => {
  c.fillStyle = fill;
  c.beginPath();
  fn();
  c.fill();
};
export const art = {
  latte(c, t = 0) {
    // glass
    c.save();
    c.beginPath();
    c.moveTo(-23, -34);
    c.lineTo(23, -34);
    c.lineTo(17, 44);
    c.quadraticCurveTo(16, 48, 12, 48);
    c.lineTo(-12, 48);
    c.quadraticCurveTo(-16, 48, -17, 44);
    c.closePath();
    c.fillStyle = '#ffffff55';
    c.fill();
    c.clip();
    const g = c.createLinearGradient(0, -22, 0, 48);
    g.addColorStop(0, '#5b2f18');
    g.addColorStop(0.35, '#8d5328');
    g.addColorStop(0.62, '#d9a56c');
    g.addColorStop(1, '#f8ead4');
    c.fillStyle = g;
    c.fillRect(-30, -22 + Math.sin(t * 1.6) * 0.8, 60, 80);
    // milk swirls
    c.strokeStyle = '#fff3df';
    c.lineWidth = 4;
    c.globalAlpha = 0.7;
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      for (let y = -6; y < 34; y += 2) c.lineTo(-12 + i * 12 + Math.sin(y * 0.16 + t * 1.2 + i * 2) * 6, y);
      c.stroke();
    }
    c.globalAlpha = 1;
    // ice
    [[-14, -24, 0.3], [5, -28, -0.25], [-4, -10, 0.7]].forEach(([x, y, a], i) => {
      c.save();
      c.translate(x + 5, y + 6 + Math.sin(t * 1.6 + i) * 1.4);
      c.rotate(a + Math.sin(t + i) * 0.08);
      c.fillStyle = '#ffffff9c';
      rr(c, -8, -8, 16, 16, 3);
      c.fill();
      c.fillStyle = '#ffffffaa';
      rr(c, -6, -6, 6, 4, 2);
      c.fill();
      c.restore();
    });
    c.fillStyle = '#ffffff60';
    c.fillRect(-18, -34, 5, 84);
    c.restore();
    c.save();
    c.translate(6, -34);
    c.rotate(0.24);
    c.fillStyle = '#17181c';
    c.fillRect(-2, -20, 4.5, 30);
    c.restore();
    c.strokeStyle = '#ffffffcc';
    c.lineWidth = 1.6;
    c.beginPath();
    c.ellipse(0, -34, 23, 4, 0, 0, 7);
    c.stroke();
  },
  burger(c, t = 0) {
    const lift = (Math.sin(t * 1.5) * 0.5 + 0.5) * 5;
    P(c, '#b9682a', () => c.roundRect(-40, 24, 80, 16, [5, 5, 14, 14]));
    P(c, '#d98a3d', () => c.roundRect(-40, 22, 80, 8, 4));
    P(c, '#f6efdc', () => c.roundRect(-39, 11, 78, 12, 4));
    P(c, '#d9b98a', () => {
      for (let i = 0; i < 6; i++) c.ellipse(-30 + i * 12, 17, 3.5, 1.4, 0, 0, 7);
    });
    P(c, '#ffc531', () => {
      c.moveTo(-42, 8 - lift * 0.3);
      c.lineTo(42, 8 - lift * 0.3);
      c.lineTo(28, 14);
      c.lineTo(16, 9);
      c.lineTo(4, 17);
      c.lineTo(-10, 9);
      c.lineTo(-24, 15);
    });
    P(c, '#d5332b', () => c.roundRect(-36, 0 - lift * 0.5, 34, 7, 3));
    P(c, '#e2463a', () => c.roundRect(2, 0 - lift * 0.5, 34, 7, 3));
    c.fillStyle = '#5da832';
    c.beginPath();
    c.moveTo(-44, -2 - lift);
    for (let i = 0; i <= 11; i++) c.quadraticCurveTo(-44 + i * 8 - 4, (i % 2 ? 7 : 4) - lift, -44 + i * 8, -1 - lift);
    c.lineTo(42, -7 - lift);
    c.lineTo(-42, -7 - lift);
    c.fill();
    c.save();
    c.translate(0, -lift * 1.6);
    const g = c.createLinearGradient(0, -44, 0, -4);
    g.addColorStop(0, '#efae58');
    g.addColorStop(1, '#c4702b');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(-41, -6);
    c.bezierCurveTo(-42, -56, 42, -56, 41, -6);
    c.quadraticCurveTo(41, -3, 37, -3);
    c.lineTo(-37, -3);
    c.quadraticCurveTo(-41, -3, -41, -6);
    c.fill();
    c.fillStyle = '#fff2d2';
    [[-22, -24, 0.5], [-8, -35, 0.2], [9, -31, -0.4], [22, -22, -0.7], [-2, -22, 0], [13, -17, 0.4], [-15, -14, -0.3]].forEach(([x, y, a]) => {
      c.beginPath();
      c.ellipse(x, y, 3, 1.7, a, 0, 7);
      c.fill();
    });
    c.restore();
  },
  fries(c, t = 0) {
    for (let i = 0; i < 9; i++) {
      c.save();
      c.translate(-26 + i * 6.5, 4);
      c.rotate((i - 4) * 0.055 + Math.sin(t * 1.4 + i) * 0.02);
      const h = 38 + ((i * 37) % 17);
      c.fillStyle = i % 2 ? '#ffd257' : '#f4b62f';
      rr(c, -3.4, -h, 6.8, h + 8, 1.6);
      c.fill();
      c.restore();
    }
    P(c, '#ffffff', () => {
      c.moveTo(-34, -8);
      c.quadraticCurveTo(0, 12, 34, -8);
      c.lineTo(26, 46);
      c.lineTo(-26, 46);
    });
    P(c, '#c82026', () => {
      c.moveTo(-32, 6);
      c.quadraticCurveTo(0, 26, 32, 6);
      c.lineTo(26, 46);
      c.lineTo(-26, 46);
    });
  },
  dosa(c, t = 0) {
    P(c, '#f2f3f0', () => c.ellipse(0, 16, 48, 24, 0, 0, 7));
    P(c, '#d8dbd4', () => c.ellipse(0, 16, 40, 18, 0, 0, 7));
    P(c, '#f2f3f0', () => c.ellipse(0, 15, 39, 17, 0, 0, 7));
    c.save();
    c.translate(-2, 5);
    c.rotate(-0.16);
    const g = c.createLinearGradient(0, -14, 0, 14);
    g.addColorStop(0, '#f3b660');
    g.addColorStop(0.5, '#d58330');
    g.addColorStop(1, '#a95a1c');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(-46, 4);
    c.quadraticCurveTo(-44, -13, -30, -13);
    c.lineTo(38, -9);
    c.quadraticCurveTo(49, -4, 44, 8);
    c.quadraticCurveTo(0, 18, -40, 13);
    c.closePath();
    c.fill();
    c.strokeStyle = '#8f4a1677';
    c.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      c.beginPath();
      c.moveTo(-38, -7 + i * 4);
      c.quadraticCurveTo(0, -5 + i * 4.4, 40, -5 + i * 3);
      c.stroke();
    }
    c.restore();
    [[-22, 28, '#ffffff', '#f3efe2'], [0, 32, '#fff', '#d9572a'], [22, 28, '#fff', '#5da832']].forEach(([x, y, a, b], i) => {
      P(c, a, () => c.ellipse(x, y, 9.5, 6, 0, 0, 7));
      P(c, b, () => c.ellipse(x, y - 0.5 + Math.sin(t * 2 + i) * 0.2, 7.4, 4.2, 0, 0, 7));
    });
  },
  thali(c, t = 0) {
    P(c, '#9aa1ab', () => c.ellipse(0, 6, 48, 40, 0, 0, 7));
    P(c, '#dfe3e8', () => c.ellipse(0, 4, 47, 39, 0, 0, 7));
    P(c, '#c3c9d1', () => c.ellipse(0, 4, 41, 33, 0, 0, 7));
    [[-24, -10, '#d9572a'], [0, -19, '#e8b13a'], [24, -10, '#5b8f31'], [30, 11, '#fff8ea']].forEach(([x, y, k], i) => {
      P(c, '#f3f5f7', () => c.ellipse(x, y, 11.5, 9.5, 0, 0, 7));
      P(c, k, () => c.ellipse(x, y, 9, 7.2, 0, 0, 7));
      P(c, '#ffffff66', () => c.ellipse(x - 3 + Math.sin(t + i) * 1.5, y - 2, 2.6, 1.2, 0, 0, 7));
    });
    P(c, '#fffdf6', () => c.ellipse(-20, 14, 14, 10, 0.2, 0, 7));
    P(c, '#e2ab62', () => c.ellipse(9, 16, 17, 13, 0, 0, 7));
    P(c, '#b36c2b', () => {
      [[3, 11], [13, 14], [8, 21], [16, 21], [-1, 18]].forEach(([x, y]) => {
        c.moveTo(x, y);
        c.ellipse(x, y, 2.4, 1.8, 0, 0, 7);
      });
    });
  },
  kulfi(c, t = 0) {
    c.save();
    c.rotate(Math.sin(t * 1.2) * 0.07);
    P(c, '#d9b27a', () => c.roundRect(-4, 20, 8, 28, 4));
    const g = c.createLinearGradient(-18, 0, 18, 0);
    g.addColorStop(0, '#ffb52c');
    g.addColorStop(1, '#f28c18');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(-13, -34);
    c.quadraticCurveTo(0, -50, 13, -34);
    c.lineTo(20, 20);
    c.quadraticCurveTo(0, 28, -20, 20);
    c.closePath();
    c.fill();
    P(c, '#ffd98a', () => c.roundRect(-10, -30, 5, 42, 3));
    P(c, '#6fa23a', () => {
      [[2, -22], [9, -6], [-1, 4], [8, 12], [0, -9]].forEach(([x, y], i) => {
        c.moveTo(x, y);
        c.ellipse(x, y, 2.6, 1.3, i, 0, 7);
      });
    });
    c.restore();
  },
  shoe(c, t = 0) {
    c.save();
    c.rotate(-0.14 + Math.sin(t * 1.3) * 0.04);
    P(c, '#ffffff', () => c.roundRect(-47, 17, 94, 13, [5, 10, 7, 7]));
    P(c, '#d4d7dd', () => c.rect(-47, 25, 92, 2));
    P(c, '#17181c', () => {
      c.moveTo(-46, 18);
      c.lineTo(-44, -18);
      c.quadraticCurveTo(-34, -10, -22, -20);
      c.quadraticCurveTo(-8, 2, 22, 4);
      c.quadraticCurveTo(45, 6, 46, 18);
    });
    P(c, '#ffffff', () => {
      c.moveTo(-36, 12);
      c.quadraticCurveTo(-12, 16, 12, 1);
      c.quadraticCurveTo(-8, 7, -28, -2);
    });
    c.strokeStyle = '#fff';
    c.lineWidth = 2.4;
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      c.moveTo(-18 + i * 8, -14 + i * 5);
      c.lineTo(-10 + i * 8, -18 + i * 5);
      c.stroke();
    }
    c.restore();
  },
};
export const ARTS = [
  ['latte', 'Coffee'],
  ['burger', 'Burger'],
  ['thali', 'Thali'],
  ['dosa', 'Dosa'],
  ['kulfi', 'Kulfi'],
  ['shoe', 'Sneaker'],
];
export function drawArt(c, name, x, y, size, t) {
  c.save();
  c.translate(x, y);
  c.scale(size / 100, size / 100);
  (art[name] || art.latte)(c, t);
  c.restore();
}

/* ---------- templates: draw(ctx, w, h, time, design) ---------- */
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

export const templates = {
  offer(c, w, h, t, d) {
    const wide = w > h * 1.15;
    const ink = inkOn(d.colour);
    const loop = t % 9;
    c.fillStyle = d.colour;
    c.fillRect(0, 0, w, h);
    const cx = wide ? w * 0.74 : w * 0.5;
    const cy = wide ? h * 0.54 : h * 0.63;
    const R = wide ? h * 0.44 : w * 0.47;
    c.fillStyle = mix(d.colour, '#ffffff', 0.2);
    c.beginPath();
    c.arc(cx, cy, R * ease(loop * 1.4), 0, 7);
    c.fill();
    c.fillStyle = mix(d.colour, '#ffffff', 0.34);
    c.beginPath();
    c.arc(cx, cy, R * 0.72 * ease(loop * 1.4 - 0.2), 0, 7);
    c.fill();
    c.fillStyle = '#00000026';
    c.beginPath();
    c.ellipse(cx, cy + R * 0.78, R * 0.5, R * 0.09, 0, 0, 7);
    c.fill();
    const s = ease(loop * 1.3 - 0.3);
    drawArt(c, d.art, cx, cy + (1 - s) * h * 0.4 + Math.sin(t * 1.5) * R * 0.02, R * 1.62, t);
    const m = Math.min(w, h) * 0.075;
    c.fillStyle = ink;
    const k = ease(loop * 1.5);
    c.globalAlpha = k;
    if (wide) block(c, d.headline, m - (1 - k) * m, h * 0.2, w * 0.46, h * 0.52, { weight: 800 });
    else block(c, d.headline, m - (1 - k) * m, m * 2.3, w - m * 2, h * 0.235, { weight: 800 });
    c.globalAlpha = 1;
    font(c, Math.min(w, h) * 0.05, 600);
    c.textAlign = 'left';
    c.fillText(d.brand, m, m * 1.5);
    // price disc
    if (d.offer) {
      const pr = (wide ? h * 0.19 : w * 0.185) * ease(loop * 1.6 - 1.1) * (1 + Math.sin(t * 3) * 0.02);
      const px = wide ? w * 0.555 : w * 0.79;
      const py = wide ? h * 0.8 : h * 0.87;
      if (pr > 2) {
        c.fillStyle = ink === '#ffffff' ? '#ffffff' : '#17181c';
        c.beginPath();
        c.arc(px, py, pr, 0, 7);
        c.fill();
        c.fillStyle = ink === '#ffffff' ? mix(d.colour, '#000000', 0.12) : '#ffffff';
        block(c, d.offer, px - pr * 0.78, py - pr * 0.5, pr * 1.56, pr, { align: 'center', valign: 'middle', weight: 800, max: pr * 0.85 });
      }
    }
    if (!wide) {
      font(c, w * 0.05, 600);
      c.fillStyle = ink;
      c.textAlign = 'left';
      c.fillText('Today, at the counter', m, h - m * 1.1);
    }
  },
  ribbon(c, w, h, t, d) {
    const deep = mix(d.colour, '#05070f', 0.72);
    c.fillStyle = deep;
    c.fillRect(0, 0, w, h);
    const n = 9;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      const g = c.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, mix(d.colour, '#ffffff', 0.05 + k * 0.5));
      g.addColorStop(0.55, mix(d.colour, '#05070f', 0.3 - k * 0.2));
      g.addColorStop(1, mix(d.colour, '#ffffff', k * 0.75));
      c.fillStyle = g;
      c.globalAlpha = 0.32;
      c.beginPath();
      const L = 26;
      for (let j = 0; j <= L; j++) {
        const u = j / L;
        const y = h * (0.12 + k * 0.62) + Math.sin(u * 4.2 + t * 0.55 + k * 2.6) * h * 0.17 + Math.cos(u * 2.1 - t * 0.35 + k) * h * 0.08;
        c.lineTo(u * w, y);
      }
      for (let j = L; j >= 0; j--) {
        const u = j / L;
        const y = h * (0.2 + k * 0.66) + Math.sin(u * 3.6 + t * 0.48 + k * 3.1 + 0.7) * h * 0.19;
        c.lineTo(u * w, y);
      }
      c.fill();
    }
    c.globalAlpha = 1;
    c.fillStyle = '#fff';
    const m = Math.min(w, h) * 0.08;
    block(c, d.brand, m, h * 0.36, w - 2 * m, h * 0.28, { align: 'center', valign: 'middle', weight: 750, max: Math.min(w, h) * 0.3 });
  },
  welcome(c, w, h, t, d) {
    const ink = inkOn(d.colour);
    c.fillStyle = d.colour;
    c.fillRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h * 0.98;
    c.fillStyle = mix(d.colour, '#ffffff', 0.13);
    const R = Math.hypot(w, h);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + t * 0.07;
      c.beginPath();
      c.moveTo(cx, cy);
      c.arc(cx, cy, R, a, a + Math.PI / 18);
      c.fill();
    }
    for (let i = 3; i > 0; i--) {
      c.fillStyle = mix(d.colour, '#ffffff', 0.16 + (3 - i) * 0.17);
      c.beginPath();
      c.arc(cx, cy, Math.min(w, h) * (0.15 + i * 0.11 + Math.sin(t * 1.4 + i) * 0.012), 0, 7);
      c.fill();
    }
    c.fillStyle = ink;
    const m = Math.min(w, h) * 0.09;
    font(c, Math.min(w, h) * 0.085, 500);
    c.textAlign = 'center';
    c.fillText('Welcome to', cx, h * 0.2);
    block(c, d.brand, m, h * 0.235, w - 2 * m, h * 0.3, { align: 'center', weight: 800, max: Math.min(w, h) * 0.32 });
  },
  menu(c, w, h, t, d) {
    c.fillStyle = '#14151a';
    c.fillRect(0, 0, w, h);
    const m = Math.min(w, h) * 0.07;
    const wide = w > h * 1.15;
    c.fillStyle = d.colour;
    const headH = wide ? h * 0.2 : h * 0.13;
    c.fillRect(0, 0, w, headH);
    c.fillStyle = inkOn(d.colour);
    block(c, d.brand, m, headH * 0.22, w - 2 * m, headH * 0.6, { weight: 800, valign: 'middle' });
    const cols = wide ? 2 : 1;
    const rows = Math.ceil(MENU.length / cols);
    const hi = Math.floor(t / 2.4) % MENU.length;
    MENU.forEach((it, i) => {
      const col = Math.floor(i / rows);
      const cw = (w - m * (cols + 1)) / cols;
      const x = m + col * (cw + m);
      const rh = (h - headH - m) / rows;
      const y = headH + m * 0.5 + (i % rows) * rh;
      const out = live.soldOut.has(it.id);
      if (i === hi && !out) {
        c.fillStyle = '#ffffff14';
        rr(c, x - m * 0.4, y + rh * 0.06, cw + m * 0.8, rh * 0.88, m * 0.4);
        c.fill();
      }
      const s = Math.min(rh * 0.72, cw * 0.3);
      c.globalAlpha = out ? 0.35 : 1;
      drawArt(c, it.art, x + s / 2, y + rh / 2, s * (i === hi ? 1.06 : 0.94), i === hi ? t : 0);
      c.fillStyle = '#fff';
      c.textAlign = 'left';
      let fs = Math.min(rh * 0.26, cw * 0.088);
      font(c, fs, 600);
      c.fillText(it.name, x + s + m * 0.5, y + rh * 0.48);
      font(c, fs * 1.05, 750);
      c.fillStyle = out ? '#ffffff' : mix(d.colour, '#ffffff', 0.45);
      c.fillText(out ? 'Sold out' : '₹' + it.price, x + s + m * 0.5, y + rh * 0.48 + fs * 1.2);
      c.globalAlpha = 1;
    });
  },
  festival(c, w, h, t, d) {
    const deep = mix(d.colour, '#1a0508', 0.55);
    c.fillStyle = deep;
    c.fillRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h * 0.5;
    const R = Math.max(w, h) * 0.62;
    const cols = ['#f7a21b', '#ffd04a', mix(d.colour, '#ffffff', 0.15), '#fff3d8', '#e2571e'];
    for (let ring = 7; ring > 0; ring--) {
      const r = (R * ring) / 7;
      const n = 8 + ring * 4;
      c.save();
      c.translate(cx, cy);
      c.rotate((ring % 2 ? 1 : -1) * t * 0.09);
      c.fillStyle = cols[ring % cols.length];
      for (let i = 0; i < n; i++) {
        c.rotate((Math.PI * 2) / n);
        c.beginPath();
        c.ellipse(0, -r + R * 0.05, (r / n) * 2.5, R * 0.075, 0, 0, 7);
        c.fill();
      }
      c.fillStyle = ring % 2 ? deep : mix(deep, d.colour, 0.5);
      c.beginPath();
      c.arc(0, 0, r - R * 0.045, 0, 7);
      c.fill();
      c.restore();
    }
    const q = Math.min(w, h);
    c.fillStyle = deep;
    c.beginPath();
    c.arc(cx, cy, q * 0.37, 0, 7);
    c.fill();
    c.fillStyle = '#fff';
    block(c, d.headline, cx - q * 0.29, cy - q * 0.2, q * 0.58, q * 0.26, { align: 'center', valign: 'middle', weight: 800 });
    c.fillStyle = '#ffd04a';
    block(c, d.offer || d.brand, cx - q * 0.24, cy + q * 0.09, q * 0.48, q * 0.13, { align: 'center', valign: 'middle', weight: 700 });
  },
  photo(c, w, h, t, d) {
    if (!d.image) return templates.offer(c, w, h, t, d);
    const im = d.image;
    const z = 1.06 + Math.sin(t * 0.25) * 0.05;
    const s = Math.max(w / im.width, h / im.height) * z;
    c.drawImage(im, (w - im.width * s) / 2, (h - im.height * s) / 2, im.width * s, im.height * s);
    const bh = h * (w > h ? 0.3 : 0.2);
    c.fillStyle = d.colour;
    c.fillRect(0, h - bh, w, bh);
    c.fillStyle = inkOn(d.colour);
    const m = Math.min(w, h) * 0.06;
    block(c, d.headline, m, h - bh + bh * 0.2, w * (d.offer ? 0.62 : 0.88), bh * 0.62, { weight: 800, valign: 'middle' });
    if (d.offer) block(c, d.offer, w * 0.68, h - bh + bh * 0.2, w * 0.32 - m, bh * 0.62, { weight: 800, align: 'right', valign: 'middle' });
  },
};
export const TEMPLATE_NAMES = [
  ['offer', 'Offer'],
  ['menu', 'Menu board'],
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
