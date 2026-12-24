// Touch apps. Each one is drawn on a canvas that becomes the screen of a 3D display,
// so a tap on the model is a tap in the app.
import { live, MENU, drawArt, font, block, rr, mix, inkOn, ARTS } from './content.js';

const INK = '#17181c';
const SOFT = '#6a6d77';
export const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
export const GST = 0.05;

class App {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    this.c = this.canvas.getContext('2d');
    this.hits = [];
    this.taps = [];
    this.used = false;
    this.on = {};
  }
  hit(x, y, w, h, label, fn) {
    this.hits.push({ x, y, w, h, label, fn });
  }
  button(x, y, w, h, label, fn, { bg = live.colour, ink = inkOn(bg), r = h / 2, size = h * 0.4, weight = 650, off = false } = {}) {
    const c = this.c;
    c.globalAlpha = off ? 0.35 : 1;
    c.fillStyle = bg;
    rr(c, x, y, w, h, r);
    c.fill();
    c.fillStyle = ink;
    font(c, size, weight);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(label, x + w / 2, y + h / 2 + size * 0.04);
    c.textBaseline = 'alphabetic';
    c.globalAlpha = 1;
    if (!off) this.hit(x, y, w, h, label, fn);
  }
  text(s, x, y, size, { weight = 500, col = INK, align = 'left', max } = {}) {
    const c = this.c;
    font(c, size, weight);
    c.textAlign = align;
    c.textBaseline = 'alphabetic';
    c.fillStyle = col;
    c.fillText(s, x, y, max);
  }
  render(t) {
    this.t = t;
    this.hits = [];
    const c = this.c;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    this.view(c, this.w, this.h, t);
    this.taps = this.taps.filter((p) => t - p.t < 0.6);
    for (const p of this.taps) {
      const k = (t - p.t) / 0.6;
      c.strokeStyle = live.colour;
      c.globalAlpha = 1 - k;
      c.lineWidth = 10 * (1 - k) + 1;
      c.beginPath();
      c.arc(p.x, p.y, 14 + k * 70, 0, 7);
      c.stroke();
      c.globalAlpha = 1;
    }
  }
  down(x, y) {
    this.used = true;
    this.taps.push({ x, y, t: this.t || 0 });
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) {
        h.fn();
        return h.label;
      }
    }
    return null;
  }
  move() {}
  up() {}
}

/* ---------- a real QR code: www.brainadzlive.com ---------- */
const QR = ["11111110000011110001101111111","10000010000111111100101000001","10111010110101010010001011101","10111010110010110101001011101","10111010110110011011101011101","10000010100110000000001000001","11111110101010101010101111111","00000000111100101000100000000","10111110010100001111001111100","00111101000101110111111110001","11010011001011111100010000000","00010000010111010011011101010","10000010110000110101100001100","01011001110100011011101010001","00000110011010000110010101100","01011001000110101000111110010","11101011000100001100000101100","10110000101101110111111110101","10100010001011111100110100100","10110000100011010000000110010","10001111101110110100111110111","00000000110110011110100011111","11111110010000000001101011100","10000010111110101001100010010","10111010110010001010111110101","10111010110111110110100101100","10111010111001111101111111110","10000010010000010110111101010","11111110100111010001000111100"];
export function qr(c, x, y, size, col = INK) {
  const n = QR.length;
  const s = size / n;
  c.fillStyle = col;
  QR.forEach((row, j) => [...row].forEach((b, i) => b === '1' && c.fillRect(x + i * s, y + j * s, s + 0.4, s + 0.4)));
}

/* ---------- self-ordering ---------- */
export class OrderApp extends App {
  constructor() {
    super(720, 1280);
    this.reset();
  }
  reset() {
    this.page = 'start';
    this.cart = {};
    this.pay = 'UPI';
  }
  get lines() {
    return MENU.filter((m) => this.cart[m.id]).map((m) => ({ ...m, qty: this.cart[m.id] }));
  }
  get sub() {
    return this.lines.reduce((s, l) => s + l.price * l.qty, 0);
  }
  view(c, w, h, t) {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, w, h);
    this[this.page](c, w, h, t);
  }
  start(c, w, h, t) {
    const k = live.colour;
    c.fillStyle = k;
    c.fillRect(0, 0, w, h);
    c.fillStyle = mix(k, '#ffffff', 0.18);
    c.beginPath();
    c.arc(w / 2, h * 0.52, 320 + Math.sin(t * 1.5) * 8, 0, 7);
    c.fill();
    const i = Math.floor(t / 2.6) % MENU.length;
    drawArt(c, MENU[i].art, w / 2, h * 0.52 + Math.sin(t * 2) * 8, 540, t);
    c.fillStyle = inkOn(k);
    block(c, 'Order here', 48, 80, w - 96, 130, { weight: 800, align: 'center', max: 130 });
    this.text(live.brand, w / 2, 258, 42, { align: 'center', col: inkOn(k), max: w - 80 });
    const p = 1 + Math.sin(t * 3.4) * 0.018;
    this.button(w / 2 - 250 * p, 1040, 500 * p, 128, 'Touch to start', () => (this.page = 'menu'), { bg: inkOn(k), ink: inkOn(k) === '#ffffff' ? k : '#fff', size: 50 });
  }
  bar(title, back) {
    const c = this.c;
    c.fillStyle = live.colour;
    c.fillRect(0, 0, this.w, 128);
    this.text(title, this.w / 2, 80, 44, { weight: 750, align: 'center', col: inkOn(live.colour) });
    if (back) {
      this.text('‹ Back', 36, 78, 34, { weight: 600, col: inkOn(live.colour) });
      this.hit(0, 0, 190, 128, 'Back', back);
    }
  }
  menu(c, w, h, t) {
    this.bar('Menu', () => (this.page = 'start'));
    MENU.forEach((m, i) => {
      const x = 28 + (i % 2) * 340;
      const y = 156 + Math.floor(i / 2) * 306;
      const out = live.soldOut.has(m.id);
      const n = this.cart[m.id] || 0;
      c.fillStyle = n ? mix(live.colour, '#ffffff', 0.88) : '#f3f3f4';
      rr(c, x, y, 324, 290, 28);
      c.fill();
      c.globalAlpha = out ? 0.3 : 1;
      drawArt(c, m.art, x + 162, y + 92, 168, n ? t : 0);
      this.text(m.name, x + 24, y + 218, 32, { weight: 650 });
      this.text(out ? 'Sold out' : inr(m.price), x + 24, y + 260, 32, { weight: 500, col: SOFT });
      c.globalAlpha = 1;
      if (out) return;
      const addOne = () => (this.cart[m.id] = Math.min(9, n + 1));
      if (n) {
        this.hit(x, y, 324, 200, 'Add ' + m.name, addOne);
        this.button(x + 172, y + 222, 50, 50, '–', () => (this.cart[m.id] = n - 1), { bg: '#fff', ink: INK, size: 36 });
        this.text(String(n), x + 246, y + 259, 34, { weight: 750, align: 'center' });
        this.button(x + 268, y + 222, 50, 50, '+', addOne, { size: 36 });
      } else {
        this.hit(x, y, 324, 290, 'Add ' + m.name, addOne);
        this.button(x + 254, y + 218, 56, 56, '+', addOne, { size: 40 });
      }
    });
    const n = this.lines.reduce((s, l) => s + l.qty, 0);
    this.button(28, 1120, w - 56, 124, n ? `Review order   ${inr(this.sub)}` : 'Tap a dish to add it', () => (this.page = 'review'), { size: 42, off: !n });
  }
  review(c, w) {
    this.bar('Your order', () => (this.page = 'menu'));
    let y = 170;
    for (const l of this.lines) {
      drawArt(c, l.art, 90, y + 46, 96, 0);
      this.text(`${l.qty} × ${l.name}`, 160, y + 58, 36, { weight: 600 });
      this.text(inr(l.qty * l.price), w - 44, y + 58, 36, { weight: 650, align: 'right' });
      y += 104;
    }
    c.fillStyle = '#e3e3e6';
    c.fillRect(44, y + 6, w - 88, 3);
    this.text('GST 5%', 44, y + 62, 32, { col: SOFT });
    this.text(inr(this.sub * GST), w - 44, y + 62, 32, { col: SOFT, align: 'right' });
    this.text('To pay', 44, y + 122, 46, { weight: 750 });
    this.text(inr(this.sub * (1 + GST)), w - 44, y + 122, 46, { weight: 750, align: 'right' });
    ['UPI', 'Card'].forEach((p, i) => {
      const x = 44 + i * 322;
      const on = this.pay === p;
      c.fillStyle = on ? mix(live.colour, '#ffffff', 0.86) : '#f3f3f4';
      rr(c, x, 940, 310, 130, 26);
      c.fill();
      if (on) {
        c.strokeStyle = live.colour;
        c.lineWidth = 6;
        rr(c, x + 3, 943, 304, 124, 24);
        c.stroke();
      }
      this.text(p === 'UPI' ? 'UPI QR' : 'Tap card', x + 155, 1020, 40, { weight: 650, align: 'center' });
      this.hit(x, 940, 310, 130, 'Pay by ' + p, () => (this.pay = p));
    });
    this.button(28, 1120, w - 56, 124, 'Pay ' + inr(this.sub * (1 + GST)), () => {
      this.page = 'paying';
      this.at = this.t;
    }, { size: 44 });
  }
  paying(c, w, h, t) {
    this.bar(this.pay === 'UPI' ? 'Scan to pay' : 'Tap your card below');
    const k = Math.min(1, (t - this.at) / 2.4);
    if (this.pay === 'UPI') {
      qr(c, 170, 320, 380);
      c.fillStyle = live.colour;
      c.globalAlpha = 0.8;
      c.fillRect(150, 320 + (Math.sin(t * 4) * 0.5 + 0.5) * 380, 420, 6);
      c.globalAlpha = 1;
    } else {
      c.save();
      c.translate(w / 2, 520 + Math.sin(t * 3) * 26);
      c.rotate(-0.1);
      c.fillStyle = INK;
      rr(c, -210, -130, 420, 260, 28);
      c.fill();
      c.fillStyle = '#d9b25e';
      rr(c, -165, -40, 70, 54, 10);
      c.fill();
      c.restore();
    }
    this.text(inr(this.sub * (1 + GST)), w / 2, 850, 84, { weight: 800, align: 'center' });
    c.fillStyle = '#e7e7ea';
    rr(c, 110, 930, 500, 20, 10);
    c.fill();
    c.fillStyle = live.colour;
    rr(c, 110, 930, 500 * k, 20, 10);
    c.fill();
    this.text('Demo payment. No money moves.', w / 2, 1010, 30, { col: SOFT, align: 'center' });
    if (k >= 1) {
      this.token = 40 + Math.floor(Math.random() * 59);
      this.page = 'done';
      this.at = t;
      const order = { lines: this.lines, sub: this.sub, gst: this.sub * GST, total: this.sub * (1 + GST), pay: this.pay, token: this.token, from: 'kiosk' };
      this.on.order?.(order);
      window.dispatchEvent(new CustomEvent('bl:order', { detail: order }));
    }
  }
  done(c, w, h, t) {
    c.fillStyle = '#138a4b';
    c.fillRect(0, 0, w, h);
    const k = Math.max(0, Math.min(1, (t - this.at) * 2));
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(w / 2, 330, 130 * k, 0, 7);
    c.fill();
    c.strokeStyle = '#138a4b';
    c.lineWidth = 26;
    c.lineCap = c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(w / 2 - 54, 334);
    c.lineTo(w / 2 - 14, 376);
    c.lineTo(w / 2 + 60, 290);
    c.stroke();
    this.text('Token', w / 2, 580, 48, { align: 'center', col: '#fff' });
    this.text(String(this.token), w / 2, 790, 240, { align: 'center', col: '#fff', weight: 800 });
    this.text('Your bill is printing below', w / 2, 890, 40, { align: 'center', col: '#fff' });
    this.button(110, 1040, 500, 116, 'New order', () => {
      this.reset();
      this.page = 'menu';
      this.on.reset?.();
    }, { bg: '#fff', ink: '#138a4b', size: 44 });
  }
}
export function drawReceipt(cv, o) {
  const c = cv.getContext('2d');
  c.fillStyle = '#fffef9';
  c.fillRect(0, 0, 256, 420);
  c.fillStyle = INK;
  c.textAlign = 'center';
  font(c, 26, 750);
  c.fillText(live.brand.slice(0, 18), 128, 38);
  font(c, 15, 500);
  c.fillText('Tax invoice', 128, 60);
  c.textAlign = 'left';
  let y = 98;
  for (const l of o.lines) {
    font(c, 16, 550);
    c.textAlign = 'left';
    c.fillText(`${l.qty} x ${l.name}`, 18, y);
    c.textAlign = 'right';
    c.fillText(inr(l.qty * l.price), 238, y);
    y += 24;
  }
  c.fillRect(18, y - 8, 220, 1.5);
  y += 16;
  c.textAlign = 'left';
  c.fillText('GST 5%', 18, y);
  c.textAlign = 'right';
  c.fillText(inr(o.gst), 238, y);
  y += 28;
  font(c, 24, 750);
  c.fillText(inr(o.total), 238, y);
  c.textAlign = 'left';
  c.fillText('Total', 18, y);
  font(c, 34, 800);
  c.textAlign = 'center';
  c.fillText('Token ' + o.token, 128, 394);
}

/* ---------- information kiosk: products, offers, feedback, enquiry, QR ---------- */
export class KioskApp extends App {
  constructor() {
    super(720, 1280);
    this.page = 'home';
    this.item = 0;
    this.stars = 0;
    this.want = {};
  }
  view(c, w, h, t) {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, w, h);
    this[this.page](c, w, h, t);
    if (this.page !== 'home') this.button(210, 1150, 300, 92, 'Home', () => ((this.page = 'home'), (this.sent = false)), { bg: '#ececef', ink: INK });
  }
  head(s) {
    const c = this.c;
    c.fillStyle = live.colour;
    c.fillRect(0, 0, this.w, 170);
    c.fillStyle = inkOn(live.colour);
    block(c, s, 44, 48, this.w - 88, 80, { weight: 800, valign: 'middle' });
  }
  home(c, w, h, t) {
    const k = live.colour;
    c.fillStyle = k;
    c.fillRect(0, 0, w, 560);
    c.fillStyle = mix(k, '#ffffff', 0.16);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + t * 0.06;
      c.beginPath();
      c.moveTo(w / 2, 600);
      c.arc(w / 2, 600, 760, a, a + Math.PI / 14);
      c.save();
      c.clip();
      c.fillRect(0, 0, w, 560);
      c.restore();
    }
    c.fillStyle = inkOn(k);
    this.text('Welcome to', 48, 130, 44, { col: inkOn(k) });
    c.fillStyle = inkOn(k);
    block(c, live.brand, 48, 160, w - 96, 300, { weight: 800, max: 150 });
    const tiles = [
      ['Products', 'products', this.icBag],
      ['Offers', 'offers', this.icTag],
      ['Feedback', 'feedback', this.icStar],
      ['Enquiry', 'enquiry', this.icChat],
    ];
    tiles.forEach(([n, p, ic], i) => {
      const x = 36 + (i % 2) * 332;
      const y = 500 + Math.floor(i / 2) * 300;
      c.fillStyle = '#00000014';
      rr(c, x + 4, y + 8, 316, 280, 36);
      c.fill();
      c.fillStyle = '#ffffff';
      rr(c, x, y, 316, 280, 36);
      c.fill();
      c.fillStyle = mix(k, '#ffffff', 0.85);
      c.beginPath();
      c.arc(x + 158, y + 112, 78, 0, 7);
      c.fill();
      c.save();
      c.translate(x + 158, y + 112);
      c.strokeStyle = k;
      c.fillStyle = k;
      c.lineWidth = 9;
      c.lineJoin = c.lineCap = 'round';
      ic(c);
      c.restore();
      this.text(n, x + 158, y + 244, 38, { weight: 650, align: 'center' });
      this.hit(x, y, 316, 280, n, () => (this.page = p));
    });
    this.button(36, 1130, w - 72, 108, 'Scan and carry on with your phone', () => (this.page = 'scan'), { size: 36, bg: INK });
  }
  icBag(c) {
    c.strokeRect(-34, -14, 68, 54);
    c.beginPath();
    c.arc(0, -14, 20, Math.PI, 0);
    c.stroke();
  }
  icTag(c) {
    c.beginPath();
    c.moveTo(-36, -36);
    c.lineTo(4, -36);
    c.lineTo(40, 2);
    c.lineTo(2, 40);
    c.lineTo(-36, 2);
    c.closePath();
    c.stroke();
    c.beginPath();
    c.arc(-16, -16, 7, 0, 7);
    c.fill();
  }
  icStar(c) {
    star(c, 0, 0, 44);
    c.fill();
  }
  icChat(c) {
    rr(c, -40, -34, 80, 54, 16);
    c.stroke();
    c.beginPath();
    c.moveTo(-14, 20);
    c.lineTo(-22, 40);
    c.lineTo(6, 20);
    c.stroke();
  }
  products(c, w, h, t) {
    this.head('Products');
    const [a, name] = ARTS[this.item];
    c.fillStyle = mix(live.colour, '#ffffff', 0.86);
    rr(c, 36, 206, w - 72, 560, 40);
    c.fill();
    drawArt(c, a, w / 2, 470, 420, t);
    this.text(name, w / 2, 730, 54, { weight: 750, align: 'center' });
    ARTS.forEach(([b, n], i) => {
      const x = 36 + (i % 3) * 220;
      const y = 800 + Math.floor(i / 3) * 170;
      c.fillStyle = i === this.item ? live.colour : '#f1f1f3';
      rr(c, x, y, 208, 156, 26);
      c.fill();
      drawArt(c, b, x + 104, y + 78, 124, 0);
      this.hit(x, y, 208, 156, 'Show ' + n, () => (this.item = i));
    });
  }
  offers(c, w, h, t) {
    this.head('Today’s offer');
    c.fillStyle = mix(live.colour, '#ffffff', 0.86);
    rr(c, 36, 206, w - 72, 900, 40);
    c.fill();
    drawArt(c, live.art, w / 2, 520 + Math.sin(t * 1.6) * 8, 520, t);
    c.fillStyle = INK;
    block(c, live.headline, 80, 800, w - 160, 150, { weight: 800, align: 'center', valign: 'middle' });
    c.fillStyle = live.colour;
    block(c, live.offer, 80, 960, w - 160, 110, { weight: 800, align: 'center', valign: 'middle' });
  }
  feedback(c, w, h, t) {
    this.head('How was your visit?');
    for (let i = 0; i < 5; i++) {
      const on = i < this.stars;
      c.fillStyle = on ? '#f5a623' : '#e4e4e8';
      star(c, 104 + i * 128, 420, on ? 62 : 54);
      c.fill();
      this.hit(44 + i * 128, 350, 120, 140, `${i + 1} star${i ? 's' : ''}`, () => ((this.stars = i + 1), (this.sent = false)));
    }
    const words = ['Touch a star', 'We’re sorry', 'Could be better', 'It was fine', 'Good', 'Loved it'];
    this.text(words[this.stars], w / 2, 600, 60, { weight: 750, align: 'center' });
    if (this.stars && !this.sent) this.button(110, 720, 500, 116, 'Send feedback', () => ((this.sent = true), this.on.feedback?.(this.stars)), { size: 42 });
    if (this.sent) this.text('Thank you. It is now in the CRM.', w / 2, 790, 38, { align: 'center', col: '#138a4b', weight: 600 });
  }
  enquiry(c, w) {
    this.head('Send me details');
    const opts = ['Price list', 'Home delivery', 'Party orders', 'Call me back'];
    opts.forEach((o, i) => {
      const y = 220 + i * 140;
      const on = this.want[o];
      c.fillStyle = on ? mix(live.colour, '#ffffff', 0.85) : '#f3f3f4';
      rr(c, 36, y, w - 72, 122, 26);
      c.fill();
      c.fillStyle = on ? live.colour : '#ffffff';
      rr(c, 66, y + 36, 50, 50, 14);
      c.fill();
      if (on) {
        c.strokeStyle = inkOn(live.colour);
        c.lineWidth = 7;
        c.beginPath();
        c.moveTo(78, y + 62);
        c.lineTo(88, y + 73);
        c.lineTo(105, y + 50);
        c.stroke();
      }
      this.text(o, 150, y + 75, 40, { weight: 600 });
      this.hit(36, y, w - 72, 122, o, () => ((this.want[o] = !on), (this.sent = false)));
    });
    const any = Object.values(this.want).some(Boolean);
    if (this.sent) this.text('Sent to the sales team as a new lead.', w / 2, 890, 38, { align: 'center', col: '#138a4b', weight: 600 });
    else this.button(110, 830, 500, 116, 'Send enquiry', () => ((this.sent = true), this.on.enquiry?.()), { size: 42, off: !any });
  }
  scan(c, w) {
    this.head('Carry on with your phone');
    qr(c, 150, 330, 420);
    this.text('www.brainADZlive.com', w / 2, 850, 40, { weight: 650, align: 'center' });
    this.text('This is a real code. Try your camera.', w / 2, 910, 32, { col: SOFT, align: 'center' });
  }
}
function star(c, x, y, r) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const q = i % 2 ? r * 0.44 : r;
    c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  c.closePath();
}

/* ---------- wayfinding ---------- */
const SHOPS = [
  { id: 'coffee', n: 'Coffee bar', x: 400, y: 60, w: 190, h: 150, d: [495, 210], k: '#f3c58b' },
  { id: 'books', n: 'Bookshop', x: 600, y: 60, w: 170, h: 150, d: [685, 210], k: '#b9d3f2' },
  { id: 'cinema', n: 'Cinema', x: 780, y: 60, w: 260, h: 150, d: [910, 210], k: '#d3c2ee' },
  { id: 'kids', n: 'Kids’ play', x: 1050, y: 60, w: 190, h: 250, d: [1050, 265], k: '#ffd6d6' },
  { id: 'shoes', n: 'Shoes', x: 400, y: 325, w: 150, h: 130, d: [475, 325], k: '#c9e6cd' },
  { id: 'phones', n: 'Mobiles', x: 560, y: 325, w: 150, h: 130, d: [635, 325], k: '#f7e2a4' },
  { id: 'fashion', n: 'Fashion', x: 780, y: 325, w: 190, h: 130, d: [875, 325], k: '#f4c1d5' },
  { id: 'atm', n: 'ATM', x: 1140, y: 390, w: 100, h: 110, d: [1140, 445], k: '#cfd6df' },
  { id: 'food', n: 'Food court', x: 400, y: 570, w: 310, h: 110, d: [555, 570], k: '#ffcf9f' },
  { id: 'lift', n: 'Lift', x: 780, y: 570, w: 110, h: 110, d: [835, 570], k: '#cfd6df' },
  { id: 'wash', n: 'Washrooms', x: 900, y: 570, w: 170, h: 110, d: [985, 570], k: '#bfe6e6' },
];
const NODES = { a: [495, 267], b: [635, 267], c: [745, 267], d: [910, 267], e: [1050 - 45, 267], f: [745, 512], g: [555, 512], h: [835, 512], i: [985, 512], j: [1095, 512], k: [1095, 445] };
export class WayApp extends App {
  constructor() {
    super(1280, 720);
    this.dest = null;
    this.at = 0;
    this.me = [1160, 640];
  }
  path(s) {
    // corridors: two horizontals (y 267, 512) joined at x 745 and x 1005
    const [dx, dy] = s.d;
    const p = [this.me, [1105, 640], [1105, 512]];
    if (dy >= 500) p.push([dx, 512]);
    else if (s.id === 'atm') p.push([1105, 445]);
    else {
      const via = dx > 850 ? 1005 : 745;
      p.push([via, 512], [via, 267]);
      if (s.id !== 'kids') p.push([dx, 267]);
    }
    p.push([dx, dy]);
    return p;
  }
  view(c, w, h, t) {
    const k = live.colour;
    c.fillStyle = '#e9ebee';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffffff';
    rr(c, 388, 44, 866, 652, 26);
    c.fill();
    for (const s of SHOPS) {
      const on = this.dest === s;
      c.fillStyle = on ? k : s.k;
      rr(c, s.x, s.y, s.w, s.h, 14);
      c.fill();
      c.fillStyle = on ? inkOn(k) : INK;
      block(c, s.n, s.x + 10, s.y + 10, s.w - 20, s.h - 20, { weight: 600, align: 'center', valign: 'middle', max: 27 });
      this.hit(s.x, s.y, s.w, s.h, 'Go to ' + s.n, () => this.go(s));
    }
    // sidebar
    c.fillStyle = k;
    c.fillRect(0, 0, 360, h);
    const ink = inkOn(k);
    if (!this.dest) {
      c.fillStyle = ink;
      block(c, 'Where to?', 32, 44, 296, 80, { weight: 800 });
      ['food', 'coffee', 'cinema', 'fashion', 'wash', 'lift'].forEach((id, i) => {
        const s = SHOPS.find((q) => q.id === id);
        this.button(32, 150 + i * 90, 296, 76, s.n, () => this.go(s), { bg: '#fff', ink: INK, size: 32, r: 20 });
      });
    } else {
      const p = this.path(this.dest);
      let len = 0;
      for (let i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      const m = Math.round(len / 9);
      c.fillStyle = ink;
      block(c, this.dest.n, 32, 44, 296, 110, { weight: 800, max: 62 });
      this.text(`${m} m, about ${Math.max(1, Math.round(m / 70))} min`, 32, 200, 32, { col: ink });
      const steps = ['Walk straight to the main corridor', this.dest.d[1] < 500 ? 'Turn left, then right at the crossing' : 'Turn left and follow the corridor', `${this.dest.n} is right in front of you`];
      steps.forEach((s, i) => {
        c.fillStyle = mix(k, '#ffffff', 0.18);
        rr(c, 24, 232 + i * 100, 312, 88, 18);
        c.fill();
        c.fillStyle = ink;
        block(c, s, 44, 244 + i * 100, 272, 66, { weight: 550, valign: 'middle', max: 27, lead: 1.1 });
      });
      this.button(24, 548, 312, 68, this.phone ? 'Hide code' : 'Send to my phone', () => (this.phone = !this.phone), { bg: '#fff', ink: INK, size: 29, r: 20 });
      this.button(24, 628, 312, 60, 'New search', () => ((this.dest = null), (this.phone = false)), { bg: mix(k, '#000000', 0.22), ink: '#fff', size: 27, r: 20 });
      // lit path
      const total = len;
      const go = Math.min(1, (t - this.at) / 1.6) * total;
      c.lineJoin = c.lineCap = 'round';
      const trace = (L) => {
        c.beginPath();
        c.moveTo(...p[0]);
        let left = L;
        let end = p[0];
        for (let i = 1; i < p.length && left > 0; i++) {
          const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
          const q = Math.min(1, left / d);
          end = [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * q, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * q];
          c.lineTo(...end);
          left -= d;
        }
        return end;
      };
      trace(go);
      c.strokeStyle = '#ffffff';
      c.lineWidth = 24;
      c.stroke();
      trace(go);
      c.strokeStyle = k;
      c.lineWidth = 14;
      c.stroke();
      c.setLineDash([4, 26]);
      c.lineDashOffset = -t * 60;
      c.strokeStyle = '#ffffff';
      c.lineWidth = 6;
      const e = trace(go);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = k;
      c.beginPath();
      c.arc(e[0], e[1], 15, 0, 7);
      c.fill();
      if (this.phone) {
        c.fillStyle = '#17181cd9';
        rr(c, 388, 44, 866, 652, 26);
        c.fill();
        c.fillStyle = '#fff';
        rr(c, 621, 120, 400, 470, 40);
        c.fill();
        qr(c, 671, 170, 300);
        this.text('Scan to take the route', 821, 540, 31, { weight: 600, align: 'center' });
        this.hit(388, 44, 866, 652, 'Close code', () => (this.phone = false));
      }
    }
    if (!this.phone) {
      const [x, y] = this.me;
      c.fillStyle = k + '33';
      c.beginPath();
      c.arc(x, y, 26 + Math.sin(t * 3) * 6, 0, 7);
      c.fill();
      c.fillStyle = INK;
      c.beginPath();
      c.arc(x, y, 13, 0, 7);
      c.fill();
      this.text('You are here', x + 6, y + 46, 22, { weight: 650, align: 'center' });
    }
  }
  go(s) {
    this.dest = s;
    this.at = this.t;
    this.phone = false;
  }
}

/* ---------- teaching board ---------- */
export class BoardApp extends App {
  constructor() {
    super(1600, 900);
    this.strokes = [];
    this.col = '#c82026';
    this.tool = 'pen';
    this.lesson = 'earth';
    this.smart = true;
    this.demo = 0;
  }
  view(c, w, h, t) {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, w, h);
    if (this.lesson === 'earth') this.earth(c, t);
    else if (this.lesson === 'solar') this.solar(c, t);
    else {
      c.strokeStyle = '#e3e8f3';
      c.lineWidth = 2;
      for (let x = 50; x < w; x += 50) line(c, x, 0, x, h);
      for (let y = 50; y < h; y += 50) line(c, 0, y, w, y);
    }
    if (!this.strokes.length && this.lesson !== 'blank') {
      this.text('Write on me', w - 60, 90, 44, { col: '#9a9da6', align: 'right', weight: 500 });
    } else if (!this.strokes.length) {
      this.text('Draw a rough circle. It snaps to a perfect one.', w / 2, h / 2, 46, { col: '#9a9da6', align: 'center' });
    }
    for (const s of this.strokes) this.ink(c, s);
    // toolbar
    c.fillStyle = '#17181c';
    rr(c, 190, h - 118, w - 380, 92, 46);
    c.fill();
    const cols = ['#17181c', '#c82026', '#233e85', '#138a4b', '#f5a623'];
    cols.forEach((k, i) => {
      const x = 258 + i * 82;
      const on = this.tool === 'pen' && this.col === k;
      c.fillStyle = '#fff';
      c.beginPath();
      c.arc(x, h - 72, on ? 34 : 27, 0, 7);
      c.fill();
      c.fillStyle = k;
      c.beginPath();
      c.arc(x, h - 72, on ? 27 : 22, 0, 7);
      c.fill();
      this.hit(x - 40, h - 118, 80, 92, ['Black', 'Red', 'Blue', 'Green', 'Yellow'][i] + ' pen', () => ((this.col = k), (this.tool = 'pen')));
    });
    let x = 656;
    const b = (label, on, fn, bw) => {
      this.button(x, h - 104, bw, 64, label, fn, { bg: on ? '#c82026' : '#33353d', ink: '#fff', size: 27, r: 32 });
      x += bw + 10;
    };
    b('Duster', this.tool === 'rub', () => (this.tool = this.tool === 'rub' ? 'pen' : 'rub'), 122);
    b('Undo', false, () => this.strokes.pop(), 106);
    b('Clear', false, () => (this.strokes = []), 106);
    b('Earth', this.lesson === 'earth', () => this.set('earth'), 106);
    b('Planets', this.lesson === 'solar', () => this.set('solar'), 126);
    b('Blank', this.lesson === 'blank', () => this.set('blank'), 106);
  }
  set(l) {
    this.lesson = l;
    this.strokes = [];
  }
  ink(c, s) {
    c.lineCap = c.lineJoin = 'round';
    c.strokeStyle = s.col;
    c.lineWidth = s.wd;
    c.beginPath();
    if (s.circle) {
      c.arc(s.circle[0], s.circle[1], s.circle[2], 0, 7);
    } else {
      const p = s.p;
      c.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length - 1; i++) c.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
      const l = p[p.length - 1];
      c.lineTo(l[0] + 0.1, l[1]);
    }
    c.stroke();
  }
  down(x, y) {
    if (y > this.h - 126 && x > 180 && x < this.w - 180) return super.down(x, y);
    this.used = true;
    if (this.tool === 'rub') {
      this.rubbing = true;
      this.rub(x, y);
    } else {
      this.cur = { col: this.col, wd: 11, p: [[x, y]] };
      this.strokes.push(this.cur);
    }
    return 'draw';
  }
  rub(x, y) {
    this.strokes = this.strokes.filter((s) => (s.circle ? Math.abs(Math.hypot(x - s.circle[0], y - s.circle[1]) - s.circle[2]) > 34 : !s.p.some((q) => Math.hypot(q[0] - x, q[1] - y) < 38)));
  }
  move(x, y) {
    if (this.rubbing) return this.rub(x, y);
    if (this.cur) this.cur.p.push([x, y]);
  }
  up() {
    this.rubbing = false;
    const s = this.cur;
    this.cur = null;
    if (!s || s.p.length < 14) return;
    // snap a rough closed loop to a circle
    const n = s.p.length;
    const cx = s.p.reduce((a, q) => a + q[0], 0) / n;
    const cy = s.p.reduce((a, q) => a + q[1], 0) / n;
    const rs = s.p.map((q) => Math.hypot(q[0] - cx, q[1] - cy));
    const r = rs.reduce((a, b) => a + b, 0) / n;
    const dev = Math.sqrt(rs.reduce((a, b) => a + (b - r) ** 2, 0) / n) / r;
    const gap = Math.hypot(s.p[0][0] - s.p[n - 1][0], s.p[0][1] - s.p[n - 1][1]);
    if (r > 40 && dev < 0.17 && gap < r * 0.8) s.circle = [cx, cy, r];
  }
  earth(c, t) {
    const x = 640;
    const y = 400;
    const L = [[300, '#2f77c9', 'Crust'], [268, '#c2562d', 'Upper mantle'], [214, '#e07a2f', 'Lower mantle'], [136, '#f4a63a', 'Outer core'], [70, '#ffe07a', 'Inner core']];
    for (const [r, k] of L) {
      c.fillStyle = k;
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.fill();
    }
    // the outside of the globe, covering all but a cut-away
    c.save();
    c.beginPath();
    c.moveTo(x, y);
    c.arc(x, y, 302, Math.PI * 0.36, Math.PI * 1.64);
    c.closePath();
    c.clip();
    c.fillStyle = '#2f77c9';
    c.fillRect(300, 60, 700, 700);
    c.fillStyle = '#4ea35a';
    const s = ((t * 16) % 700) - 100;
    for (const o of [-700, 0]) {
      for (const [a, b, rx, ry, q] of [[180, 250, 90, 60, 0.4], [270, 400, 60, 95, 0.2], [430, 300, 110, 55, -0.3], [500, 480, 65, 55, 0], [120, 560, 110, 34, 0.1], [610, 190, 70, 30, 0.2]]) {
        c.beginPath();
        c.ellipse(300 + a + s + o, b, rx, ry, q, 0, 7);
        c.fill();
      }
    }
    c.fillStyle = '#ffffffcc';
    c.beginPath();
    c.ellipse(x - 30, 108, 150, 26, 0, 0, 7);
    c.fill();
    c.restore();
    L.forEach(([r, , n], i) => {
      const ly = 170 + i * 104;
      const a = -0.95 + i * 0.4;
      const px = x + Math.cos(a) * (r - 14);
      const py = y + Math.sin(a) * (r - 14);
      c.strokeStyle = INK;
      c.lineWidth = 3;
      line(c, px, py, 1050, ly - 12);
      c.fillStyle = INK;
      c.beginPath();
      c.arc(px, py, 7, 0, 7);
      c.fill();
      this.text(n, 1064, ly, 42, { weight: 600 });
    });
    this.text('Inside the Earth', 60, 90, 54, { weight: 750 });
  }
  solar(c, t) {
    c.fillStyle = '#0d1430';
    c.fillRect(0, 0, this.w, this.h);
    const x = 800;
    const y = 400;
    const P = [[90, 9, '#c8b7a4', 4.1], [134, 14, '#e8c07a', 1.6], [184, 15, '#5aa0e8', 1], [232, 12, '#d9633c', 0.53], [304, 34, '#d8ad84', 0.18], [384, 28, '#e6cf98', 0.1], [450, 20, '#9fdce0', 0.06], [508, 19, '#4d70e0', 0.04]];
    c.fillStyle = '#ffce3a';
    c.beginPath();
    c.arc(x, y, 54 + Math.sin(t * 2) * 2, 0, 7);
    c.fill();
    P.forEach(([r, s, k, v], i) => {
      c.strokeStyle = '#ffffff30';
      c.lineWidth = 2;
      c.beginPath();
      c.ellipse(x, y, r * 1.4, r * 0.68, 0, 0, 7);
      c.stroke();
      const a = t * v * 0.5 + i * 1.7;
      const px = x + Math.cos(a) * r * 1.4;
      const py = y + Math.sin(a) * r * 0.68;
      if (i === 5) {
        c.strokeStyle = '#e6cf98aa';
        c.lineWidth = 7;
        c.beginPath();
        c.ellipse(px, py, s * 1.9, s * 0.55, 0.3, 0, 7);
        c.stroke();
      }
      c.fillStyle = k;
      c.beginPath();
      c.arc(px, py, s, 0, 7);
      c.fill();
    });
    this.text('The solar system', 60, 90, 54, { weight: 750, col: '#fff' });
  }
}
function line(c, a, b, d, e) {
  c.beginPath();
  c.moveTo(a, b);
  c.lineTo(d, e);
  c.stroke();
}
