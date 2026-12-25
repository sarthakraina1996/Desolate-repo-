// What the same touch board does in an office: a report to write on, ideas to sort, a call and notes to take away.
import { live, font, rr } from './content.js';
import { App, qr } from './apps.js';

const INK = '#17181c';
const SOFT = '#5d616c';
const LINE = '#dfe2ea';
const MAIN = '#2b4fa3';
const PENS = [['Black', '#17181c'], ['Blue', '#1d4ed8'], ['Red', '#d4212b']];
const CITIES = [['Delhi', 124], ['Mumbai', 138], ['Pune', 62], ['Jaipur', 46], ['Kochi', 38]];
const TARGET = 450;
const COLS = ['To decide', 'This month', 'Done'];
const NOTES = [['Open a second counter in Pune?', 0], ['New price list for Kochi', 0], ['Train the Jaipur team', 1], ['Photos for the winter menu', 1], ['Move billing to one system', 1], ['Screens for the Delhi lobby', 2]];
const OFFICES = [['Mumbai office', 'Meeting room 2'], ['Pune office', 'Front desk'], ['Dubai office', 'Boardroom']];
const PAPER = ['#fff1b8', '#dce8ff', '#d9f2e1'];
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

export class MeetApp extends App {
  constructor() {
    super(1600, 900);
    this.reset();
  }
  reset() {
    this.at = 'report';
    this.sales = CITIES.map((c) => c[1]);
    this.show = [...this.sales];
    this.notes = NOTES.map(([text, col], i) => ({ text, col, i, x: null, y: null }));
    this.ink = { report: [], ideas: [], board: [] };
    this.pen = 2;
    this.rubber = false;
    this.call = 0; // 0 off, otherwise the time it was started
    this.side = 0;
    this.share = false;
    this.play = null;
  }
  get right() {
    return 1600 - 372 * this.side;
  }
  get total() {
    return this.sales.reduce((a, b) => a + b, 0);
  }
  /* ---------- drawing ---------- */
  view(c, w, h, t) {
    const dt = Math.min(0.1, Math.max(0, t - (this.was ?? t)));
    this.was = t;
    const k = 1 - Math.exp(-dt * 9);
    this.side += ((this.call ? 1 : 0) - this.side) * k;
    if (this.call && this.side > 0.995) this.side = 1;
    this.sales.forEach((v, i) => (this.show[i] += (v - this.show[i]) * k));
    this.play?.(t);
    c.fillStyle = '#fff';
    c.fillRect(0, 0, w, h);
    this[this.at](c, t, k);
    c.save();
    c.beginPath();
    c.rect(0, 92, this.right, 696);
    c.clip();
    for (const s of this.ink[this.at]) {
      const by = this.slid(s);
      c.translate(by, 0);
      this.stroke(c, s);
      c.translate(-by, 0);
    }
    c.restore();
    if (this.side > 0.01) this.panel(c, t);
    this.head(c);
    this.dock(c);
    if (this.share) this.sheet(c);
  }
  head(c) {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, 1600, 91);
    c.fillStyle = LINE;
    c.fillRect(0, 91, 1600, 1.5);
    this.text(live.brand, 56, 58, 34, { weight: 620, max: 420 });
    font(c, 34, 620);
    const x = 56 + Math.min(420, c.measureText(live.brand).width) + 18;
    this.text('Monday review', x, 58, 34, { col: SOFT, weight: 420 });
    this.text('10:30', 1544, 58, 34, { col: SOFT, weight: 420, align: 'right' });
  }
  dock(c) {
    c.fillStyle = '#f3f5f9';
    c.fillRect(0, 788, 1600, 112);
    c.fillStyle = LINE;
    c.fillRect(0, 788, 1600, 1.5);
    const y = 806;
    const tab = (id, label, x, w) => this.button(x, y, w, 76, label, () => this.go(id), { bg: this.at === id && !this.share ? '#ffffff' : '#f3f5f9', ink: INK, size: 32, r: 10, weight: this.at === id ? 600 : 450 });
    tab('report', 'Report', 48, 158);
    tab('ideas', 'Ideas', 212, 136);
    tab('board', 'Whiteboard', 354, 214);
    if (this.at !== 'ideas') {
      PENS.forEach(([name, col], i) => {
        const x = 676 + i * 76;
        const on = this.pen === i && !this.rubber;
        c.fillStyle = col;
        c.beginPath();
        c.arc(x, y + 38, 20, 0, 7);
        c.fill();
        if (on) {
          c.strokeStyle = col;
          c.lineWidth = 4;
          c.beginPath();
          c.arc(x, y + 38, 29, 0, 7);
          c.stroke();
        }
        this.hit(x - 38, y, 76, 76, name + ' pen', () => ((this.pen = i), (this.rubber = false)));
      });
      this.button(888, y, 130, 76, 'Erase', () => (this.rubber = !this.rubber), { bg: this.rubber ? '#ffffff' : '#f3f5f9', ink: INK, size: 32, r: 10, weight: this.rubber ? 600 : 450 });
      const s = this.ink[this.at];
      this.button(1022, y, 126, 76, 'Undo', () => s.pop(), { bg: '#f3f5f9', ink: INK, size: 32, r: 10, weight: 450, off: !s.length });
    }
    this.button(1220, y, 158, 76, this.call ? 'Hang up' : 'Call', () => this.ring(), { bg: this.call ? '#c2202a' : '#ffffff', ink: this.call ? '#fff' : INK, size: 32, r: 10, weight: 550 });
    this.button(1394, y, 158, 76, 'Share', () => (this.share = true), { bg: MAIN, size: 32, r: 10, weight: 550 });
  }
  report(c) {
    const R = this.right;
    this.text('Sales by city', 56, 178, 56, { weight: 600 });
    this.text('July to September, in lakh rupees', 56, 226, 30, { col: SOFT, weight: 420 });
    const x0 = 56;
    const span = R * 0.62;
    const step = span / CITIES.length;
    const bw = Math.min(118, step * 0.62);
    const base = 716;
    this.bars = [];
    CITIES.forEach(([city], i) => {
      const v = this.show[i];
      const bh = (v / 200) * 410;
      const x = x0 + i * step;
      const y = base - bh;
      c.fillStyle = this.held === i ? '#3c66c4' : MAIN;
      rr(c, x, y, bw, bh, 8);
      c.fill();
      c.fillRect(x, base - 10, bw, 10);
      // the grip that shows a bar can be pulled
      c.fillStyle = '#ffffffb0';
      rr(c, x + bw / 2 - 22, y + 15, 44, 6, 3);
      c.fill();
      this.text(String(Math.round(v)), x + bw / 2, y - 16, 38, { weight: 600, align: 'center' });
      this.text(city, x + bw / 2, base + 42, 30, { align: 'center', weight: 450 });
      this.bars.push([x - 12, y - 58, bw + 24, bh + 58]);
    });
    c.fillStyle = '#aeb4c2';
    c.fillRect(x0, base, step * 4 + bw, 2);
    // total against the target
    const tx = x0 + span + 36;
    const tw = R - tx - 56;
    this.spots = [...this.bars.map(([x, , w]) => x + w / 2), tx + tw / 2];
    const sum = this.show.reduce((a, b) => a + b, 0);
    this.text('All cities', tx, 300, 32, { col: SOFT, weight: 450 });
    this.text(`₹${Math.round(sum)} lakh`, tx, 372, 66, { weight: 600, max: tw });
    c.fillStyle = '#e6e9f0';
    rr(c, tx, 408, tw, 18, 9);
    c.fill();
    c.fillStyle = Math.round(sum) >= TARGET ? '#1b8a55' : MAIN;
    rr(c, tx, 408, tw * Math.min(1, sum / TARGET), 18, 9);
    c.fill();
    const gap = TARGET - Math.round(sum);
    this.text(gap > 0 ? `${gap} lakh to the target` : 'Target reached', tx, 474, 34, { weight: 500, col: gap > 0 ? INK : '#14693f', max: tw });
    this.text(`Target ₹${TARGET} lakh`, tx, 520, 30, { col: SOFT, weight: 420, max: tw });
  }
  ideas(c, t, k) {
    const gap = 26;
    const W = (this.right - 112 - gap * 2) / 3;
    const H = 150;
    this.lanes = COLS.map((name, i) => {
      const x = 56 + i * (W + gap);
      c.fillStyle = '#f3f5f9';
      rr(c, x, 120, W, 640, 14);
      c.fill();
      const list = this.notes.filter((n) => n.col === i && n !== this.lift);
      this.text(name, x + 26, 178, 34, { weight: 600 });
      this.text(String(list.length), x + W - 26, 178, 34, { col: SOFT, weight: 450, align: 'right' });
      list.forEach((n, j) => {
        const to = [x + 20, 208 + j * (H + 16)];
        n.w = W - 40;
        n.x = n.x === null ? to[0] : n.x + (to[0] - n.x) * k;
        n.y = n.y === null ? to[1] : n.y + (to[1] - n.y) * k;
      });
      return [x, W];
    });
    const paint = (n, up) => {
      c.save();
      if (up) {
        c.shadowColor = '#16203d40';
        c.shadowBlur = 40;
        c.shadowOffsetY = 18;
      } else {
        c.shadowColor = '#16203d1f';
        c.shadowBlur = 8;
        c.shadowOffsetY = 3;
      }
      c.fillStyle = PAPER[n.col];
      rr(c, n.x, n.y, n.w, H, 8);
      c.fill();
      c.restore();
      font(c, 32, 500);
      c.fillStyle = INK;
      c.textAlign = 'left';
      const rows = [];
      let row = '';
      for (const word of n.text.split(' ')) {
        if (row && c.measureText(row + ' ' + word).width > n.w - 48) (rows.push(row), (row = word));
        else row = row ? row + ' ' + word : word;
      }
      rows.push(row);
      const top = n.y + H / 2 + 11 - ((rows.length - 1) * 40) / 2;
      rows.forEach((r, i) => c.fillText(r, n.x + 24, top + i * 40));
    };
    this.noteH = H;
    this.notes.filter((n) => n !== this.lift).forEach((n) => paint(n));
    if (this.lift) paint(this.lift, true);
  }
  board(c) {
    c.fillStyle = '#d3d8e4';
    for (let y = 140; y < 780; y += 48) for (let x = 40; x < this.right; x += 48) c.fillRect(x, y, 3, 3);
    if (!this.ink.board.length && !this.cur) {
      this.text('Write here with a finger or a pen', this.right / 2, 440, 44, { col: SOFT, weight: 450, align: 'center' });
      this.text('A rough circle turns into a clean one', this.right / 2, 500, 32, { col: SOFT, weight: 420, align: 'center' });
    }
  }
  panel(c, t) {
    const x = this.right;
    c.fillStyle = '#10131c';
    c.fillRect(x, 92, 373, 696);
    const since = this.call ? t - this.call : 9;
    const joined = Math.max(0, Math.floor((since - 0.7) / 0.55) + 1);
    OFFICES.forEach(([name, room], i) => {
      const y = 116 + i * 222;
      const on = i < joined;
      const talk = on && Math.floor(t / 3.2) % 3 === i;
      c.fillStyle = on ? ['#2b3a63', '#31524c', '#57413a'][i] : '#1e2230';
      rr(c, x + 24, y, 324, 204, 12);
      c.fill();
      if (talk) {
        c.strokeStyle = '#7fd8ac';
        c.lineWidth = 5;
        c.stroke();
      }
      c.fillStyle = '#ffffff26';
      c.beginPath();
      c.arc(x + 186, y + 74, 42, 0, 7);
      c.fill();
      this.text(name[0], x + 186, y + 90, 44, { col: '#fff', weight: 600, align: 'center' });
      this.text(name, x + 186, y + 156, 30, { col: '#fff', weight: 550, align: 'center' });
      this.text(on ? room : 'Calling', x + 186, y + 188, 25, { col: '#d4d9e6', weight: 420, align: 'center' });
      if (talk)
        for (let b = 0; b < 4; b++) {
          const s = 8 + Math.abs(Math.sin(t * 7 + b * 1.7)) * 22;
          c.fillStyle = '#7fd8ac';
          c.fillRect(x + 292 + b * 11, y + 42 - s / 2, 6, s);
        }
    });
  }
  sheet(c) {
    c.fillStyle = '#10131cb8';
    c.fillRect(0, 0, 1600, 900);
    this.hit(0, 0, 1600, 900, 'Close', () => (this.share = false));
    c.fillStyle = '#fff';
    rr(c, 260, 180, 1080, 520, 18);
    c.fill();
    this.hit(260, 180, 1080, 520, 'Notes', () => {});
    qr(c, 326, 250, 380);
    this.text('Take the notes', 772, 320, 56, { weight: 600 });
    this.text('with you', 772, 384, 56, { weight: 600 });
    ['Scan the code to open the report', 'with everything written on it.'].forEach((l, i) => this.text(l, 772, 446 + i * 42, 30, { col: SOFT, weight: 420 }));
    this.button(772, 552, 190, 78, 'Close', () => (this.share = false), { bg: MAIN, size: 32, r: 10, weight: 550 });
  }
  stroke(c, s) {
    c.lineCap = c.lineJoin = 'round';
    c.strokeStyle = s.col;
    c.lineWidth = 8;
    c.beginPath();
    if (s.circle) c.arc(...s.circle, 0, 7);
    else {
      const p = s.p;
      c.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length - 1; i++) c.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
      const l = p[p.length - 1];
      c.lineTo(l[0] + 0.1, l[1]);
    }
    c.stroke();
  }
  // what is written stays with the bar or total it is about, also when a call takes part of the screen
  pin(s) {
    if (this.at !== 'report') return s;
    const [x, y] = s.p[0];
    const last = this.ink.report[this.ink.report.length - 1];
    const beside = last?.spot && last.p.some((q) => Math.hypot(q[0] + this.slid(last) - x, q[1] - y) < 130);
    s.spot = beside ? last.spot : this.spots.reduce((a, q, i) => (Math.abs(q - x) < Math.abs(this.spots[a - 1] - x) ? i + 1 : a), 1);
    s.from = this.spots[s.spot - 1];
    return s;
  }
  slid(s) {
    return s.spot ? this.spots[s.spot - 1] - s.from : 0;
  }
  /* ---------- touch ---------- */
  go(id) {
    this.at = id;
    this.share = false;
    this.play = null;
  }
  ring() {
    this.call = this.call ? 0 : Math.max(0.001, this.t);
  }
  down(x, y) {
    this.play = null;
    if (this.share || y > 788 || y < 92 || x > this.right) return super.down(x, y);
    this.used = true;
    if (this.at === 'report') {
      const i = this.bars.findIndex(([bx, by, w, h]) => x >= bx && x <= bx + w && y >= by && y <= by + h);
      if (i >= 0 && !this.rubber && y < this.bars[i][1] + 130) {
        this.held = i;
        this.grab = y - this.bars[i][1] - 58;
        return CITIES[i][0];
      }
    }
    if (this.at === 'ideas') {
      const n = [...this.notes].reverse().find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + this.noteH);
      if (n) {
        this.lift = n;
        this.off = [x - n.x, y - n.y];
      }
      return n ? n.text : null;
    }
    if (this.rubber) {
      this.rubbing = true;
      this.rub(x, y);
      return 'erase';
    }
    this.cur = this.pin({ col: PENS[this.pen][1], p: [[x, y]] });
    this.ink[this.at].push(this.cur);
    return 'draw';
  }
  move(x, y) {
    if (this.held !== undefined) {
      const v = ((716 - (y - this.grab)) / 410) * 200;
      this.sales[this.held] = this.show[this.held] = Math.round(Math.max(8, Math.min(190, v)));
    } else if (this.lift) {
      this.lift.x = x - this.off[0];
      this.lift.y = y - this.off[1];
    } else if (this.rubbing) this.rub(x, y);
    else if (this.cur) this.cur.p.push([x, Math.min(780, Math.max(98, y))]);
  }
  up() {
    this.held = undefined;
    this.rubbing = false;
    if (this.lift) {
      const mid = this.lift.x + this.lift.w / 2;
      const to = this.lanes.findIndex(([x, w]) => mid >= x - 13 && mid <= x + w + 13);
      if (to >= 0) this.drop(this.lift, to);
      this.lift = null;
    }
    const s = this.cur;
    this.cur = null;
    if (s) this.tidy(s);
  }
  drop(n, col) {
    n.col = col;
    // it lands where it was let go, above or below the notes already there
    this.notes.sort((a, b) => a.y + (a === n ? 1 : 0) - b.y);
  }
  rub(x, y) {
    this.ink[this.at] = this.ink[this.at].filter((s) => {
      const at = x - this.slid(s);
      return s.circle ? Math.abs(Math.hypot(at - s.circle[0], y - s.circle[1]) - s.circle[2]) > 34 : !s.p.some((q) => Math.hypot(q[0] - at, q[1] - y) < 36);
    });
  }
  tidy(s) {
    if (s.p.length < 14) return;
    const n = s.p.length;
    const cx = s.p.reduce((a, q) => a + q[0], 0) / n;
    const cy = s.p.reduce((a, q) => a + q[1], 0) / n;
    const rs = s.p.map((q) => Math.hypot(q[0] - cx, q[1] - cy));
    const r = rs.reduce((a, b) => a + b, 0) / n;
    const dev = Math.sqrt(rs.reduce((a, b) => a + (b - r) ** 2, 0) / n) / r;
    if (r > 36 && dev < 0.17 && Math.hypot(s.p[0][0] - s.p[n - 1][0], s.p[0][1] - s.p[n - 1][1]) < r * 0.9) s.circle = [cx, cy, r];
  }
  /* ---------- guided steps, for the buttons under the picture ---------- */
  // draws a stroke the way a hand would; done() runs once it is finished
  hand(path, secs, col, done, home) {
    let from = null;
    const s = this.pin({ col, p: [path[0]] });
    if (home) Object.assign(s, { spot: 3, from: home });
    const page = this.at;
    this.ink[page].push(s);
    this.play = (t) => {
      from ??= t;
      const k = Math.min(1, (t - from) / secs);
      s.p = path.slice(0, Math.max(2, Math.round(path.length * k)));
      if (k === 1) {
        this.play = null;
        done?.(s);
      }
    };
  }
  write() {
    this.go('report');
    const [x, y, w] = this.bars[2];
    const home = this.spots[2];
    const cx = x + w / 2;
    const cy = y + 40;
    const loop = Array.from({ length: 46 }, (_, i) => {
      const a = -2.2 + (i / 45) * 6.35;
      const r = 78 + Math.sin(a * 3.1) * 7;
      return [cx + Math.cos(a) * r * 1.05, cy + Math.sin(a) * r];
    });
    // "why?" in one line per letter
    const at = (pts) => pts.map(([u, v]) => [cx + 10 + u * 74, cy - 210 + v * 74]);
    const word = [
      [[-1, 0], [-0.88, 0.62], [-0.74, 0.8], [-0.6, 0.25], [-0.46, 0.8], [-0.3, 0.6], [-0.2, 0]],
      [[0.08, -0.55], [0.06, 0.2], [0.06, 0.82], [0.1, 0.35], [0.3, 0.1], [0.48, 0.28], [0.5, 0.82]],
      [[0.8, 0.05], [0.86, 0.55], [1.02, 0.66], [1.2, 0.05], [1.18, 0.7], [1.04, 1.25], [0.82, 1.2]],
      [[1.62, -0.28], [1.78, -0.55], [2.06, -0.4], [1.98, -0.05], [1.8, 0.2], [1.8, 0.46]],
      [[1.8, 0.78], [1.81, 0.8]],
    ].map((l) => {
      const p = at(l);
      const out = [];
      for (let i = 0; i < p.length - 1; i++) for (let j = 0; j < 5; j++) out.push([p[i][0] + ((p[i + 1][0] - p[i][0]) * j) / 5, p[i][1] + ((p[i + 1][1] - p[i][1]) * j) / 5]);
      return [...out, p[p.length - 1]];
    });
    const red = PENS[2][1];
    this.ink.report = [];
    this.hand(loop, 0.9, red, (s) => {
      this.tidy(s);
      const next = (i) => i < word.length && this.hand(word[i], 0.22, red, () => next(i + 1), home);
      next(0);
    }, home);
  }
  change() {
    this.go('report');
    this.ink.report = [];
    let from = null;
    const a = CITIES[2][1];
    CITIES.forEach((q, i) => (this.sales[i] = q[1]));
    this.play = (t) => {
      from ??= t;
      const k = ease((t - from - 0.5) / 1.8);
      this.held = t - from < 2.4 ? 2 : undefined;
      this.sales[2] = Math.round(a + (104 - a) * k);
      if (t - from > 2.5) this.play = null;
    };
  }
  sort() {
    this.go('ideas');
    const n = this.notes.find((q) => q.col === 1) || this.notes[0];
    const to = n.col === 1 ? 2 : 1;
    let from = null;
    let a = null;
    this.play = (t) => {
      if (n.x === null) return;
      from ??= t;
      a ??= [n.x, n.y];
      const k = ease((t - from - 0.5) / 1.1);
      const [lx] = this.lanes[to];
      this.lift = n;
      n.x = a[0] + (lx + 20 - a[0]) * k;
      n.y = a[1] - Math.sin(k * Math.PI) * 40 + (560 - a[1]) * k;
      if (k === 1) {
        this.lift = null;
        this.drop(n, to);
        this.play = null;
      }
    };
  }
  dial() {
    this.share = false;
    if (!this.call) this.ring();
  }
  send() {
    this.play = null;
    this.share = true;
  }
}
