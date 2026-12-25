// What screens really show in different businesses: queues, departures, rates, job status, notices.
// Each sign is a canvas with draw(t), like a Feed. Every name and figure is a sample.
import { live, font, block, rr, mix, inkOn } from './content.js';
import { qr } from './apps.js';

const INK = '#14171f';
const NIGHT = '#0c1428';
const GREEN = '#1f9d62';
const AMBER = '#d58a12';

const now = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const say = (c, s, x, y, size, weight = 450, colour = INK, align = 'left') => {
  font(c, size, weight);
  c.fillStyle = colour;
  c.textAlign = align;
  c.textBaseline = 'alphabetic';
  c.fillText(s, x, y);
};
const pill = (c, s, x, y, size, colour) => {
  font(c, size, 600);
  const w = c.measureText(s).width + size * 1.3;
  c.fillStyle = colour;
  rr(c, x, y - size * 1.15, w, size * 1.75, size * 0.35);
  c.fill();
  c.textAlign = 'left';
  c.fillStyle = '#fff';
  c.fillText(s, x + size * 0.65, y + size * 0.09);
};

/* a table on a landscape wall: title, column names and rows. cols: [[name, x], ...] */
function table(c, w, h, { title, cols, rows, dark, colour, foot, status }) {
  const u = h / 720;
  const bg = dark ? NIGHT : '#ffffff';
  const ink = dark ? '#ffffff' : INK;
  const soft = dark ? '#9fb0d6' : '#5a6070';
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  c.fillStyle = colour;
  c.fillRect(0, 0, w, 112 * u);
  const on = inkOn(colour);
  say(c, title, 44 * u, 74 * u, 48 * u, 600, on);
  say(c, now(), w - 44 * u, 74 * u, 48 * u, 500, on, 'right');
  cols.forEach(([n, x]) => say(c, n, x * w, 160 * u, 24 * u, 500, soft));
  const top = 180 * u;
  const rh = (h - top - (foot ? 74 : 16) * u) / rows.length;
  rows.forEach((r, i) => {
    const y = top + i * rh;
    if (r.on) {
      c.fillStyle = dark ? '#1c2c55' : mix(colour, '#ffffff', 0.88);
      c.fillRect(0, y, w, rh);
    }
    c.fillStyle = dark ? '#ffffff1f' : '#e2e5ec';
    c.fillRect(44 * u, y, w - 88 * u, 1.5 * u);
    r.v.forEach((v, j) => {
      const x = cols[j][1] * w;
      const yy = y + rh * 0.5 + 13 * u;
      const st = status && j === r.v.length - 1 && status[v];
      if (st) pill(c, v, x, yy, 26 * u, st);
      else say(c, v, x, yy, 36 * u, j === 0 ? 600 : 450, ink);
    });
  });
  if (foot) {
    c.fillStyle = dark ? '#15224a' : '#f1f3f8';
    c.fillRect(0, h - 66 * u, w, 66 * u);
    say(c, foot, 44 * u, h - 23 * u, 27 * u, 480, dark ? '#dbe4fb' : INK);
  }
}

/* an upright notice: small line, headline, list of pairs, a line at the bottom */
function notice(c, w, h, { small, big, list, foot, colour, code, art }) {
  const m = w * 0.085;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, w, h);
  const head = h * (list ? 0.36 : 0.52);
  c.fillStyle = colour;
  c.fillRect(0, 0, w, head);
  c.save();
  c.beginPath();
  c.rect(0, 0, w, head);
  c.clip();
  art?.(c, w, head);
  c.restore();
  const on = inkOn(colour);
  say(c, live.brand, m, h * 0.062, w * 0.058, 620, on);
  say(c, small, m, head * 0.4, w * 0.05, 450, on);
  c.fillStyle = on;
  block(c, big, m, head * 0.45, w - 2 * m, head * 0.47, { weight: 600, max: w * 0.135, lead: 1.06 });
  let y = head;
  if (list) {
    const rh = (h * 0.87 - head) / list.length;
    list.forEach(([a, b], i) => {
      if (i) {
        c.fillStyle = '#e2e5ec';
        c.fillRect(m, y, w - 2 * m, 1.5);
      }
      say(c, a, m, y + rh * 0.6, w * 0.054, 450);
      if (b) say(c, b, w - m, y + rh * 0.6, w * 0.062, 620, mix(colour, '#000000', 0.12), 'right');
      y += rh;
    });
  }
  if (code) {
    const s = w * 0.44;
    qr(c, (w - s) / 2, head + (h * 0.88 - head - s) / 2, s, INK);
  }
  c.fillStyle = '#f1f3f8';
  c.fillRect(0, h * 0.89, w, h * 0.11);
  font(c, w * 0.044, 480);
  c.fillStyle = INK;
  c.textAlign = 'left';
  block(c, foot, m, h * 0.9, w - 2 * m, h * 0.09, { weight: 480, max: w * 0.046, lead: 1.2, valign: 'middle' });
}

/* large touch buttons on a tilted screen */
function choices(c, w, h, { title, items, colour }, t) {
  c.fillStyle = '#f1f3f8';
  c.fillRect(0, 0, w, h);
  c.fillStyle = colour;
  c.fillRect(0, 0, w, h * 0.2);
  say(c, title, w * 0.04, h * 0.128, h * 0.078, 580, '#fff');
  const cw = (w * 0.92 - w * 0.04) / 3;
  const ch = h * 0.31;
  const lit = Math.floor(t / 2.4) % items.length;
  items.forEach((s, i) => {
    const x = w * 0.04 + (i % 3) * (cw + w * 0.02);
    const y = h * 0.265 + Math.floor(i / 3) * (ch + h * 0.045);
    c.fillStyle = i === lit ? colour : '#ffffff';
    rr(c, x, y, cw, ch, h * 0.02);
    c.fill();
    c.fillStyle = i === lit ? '#ffffff' : INK;
    block(c, s, x + cw * 0.09, y + ch * 0.12, cw * 0.82, ch * 0.76, { weight: 540, max: h * 0.066, lead: 1.14, valign: 'middle' });
  });
}

const DRAW = {
  // a bank or service counter
  queue(c, w, h, t) {
    const k = Math.floor(t / 5);
    const u = h / 720;
    const cur = 47 + k;
    c.fillStyle = NIGHT;
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#1d6f5c';
    c.fillRect(0, 0, w * 0.52, h);
    say(c, 'Now serving', 56 * u, 104 * u, 42 * u, 480, '#d3efe7');
    c.globalAlpha = Math.min(1, 0.35 + ((t / 5) % 1) * 4);
    say(c, 'A ' + cur, 48 * u, 384 * u, 250 * u, 560, '#fff');
    c.globalAlpha = 1;
    say(c, `Counter ${1 + (k % 4)}`, 56 * u, 510 * u, 76 * u, 560, '#fff');
    say(c, 'Please keep your passbook ready', 56 * u, 646 * u, 32 * u, 450, '#d3efe7');
    say(c, 'Next', w * 0.57, 104 * u, 42 * u, 480, '#9fb0d6');
    say(c, now(), w - 50 * u, 104 * u, 42 * u, 480, '#9fb0d6', 'right');
    [1, 2, 3, 4].forEach((n, i) => {
      const y = (196 + i * 112) * u;
      c.fillStyle = '#ffffff1f';
      c.fillRect(w * 0.57, y - 66 * u, w * 0.43 - 50 * u, 1.5 * u);
      say(c, 'A ' + (cur + n), w * 0.57, y + 10 * u, 62 * u, 540, '#fff');
      say(c, ['Deposits', 'Loans', 'New account', 'Cards'][(k + n) % 4], w - 50 * u, y + 8 * u, 36 * u, 450, '#cbd6f2', 'right');
    });
    say(c, 'About 4 minutes for each person', w * 0.57, 646 * u, 32 * u, 450, '#9fb0d6');
  },
  rates: (c, w, h) => notice(c, w, h, { small: 'Fixed deposits', big: 'Today’s rates', colour: '#1d6f5c', list: [['7 to 45 days', '4.00%'], ['46 to 179 days', '5.50%'], ['1 year', '6.80%'], ['2 to 3 years', '7.10%'], ['Senior citizens', '+0.50%']], foot: 'Sample rates. Ask at counter 2.' }),
  departures(c, w, h, t) {
    const k = Math.floor(t / 6) % 3;
    const S = { 'On time': GREEN, Boarding: '#2f6fe0', Delayed: AMBER, 'Last call': '#c82026' };
    const rows = [['10:20', 'Jaipur', '4', ['Boarding', 'Last call', 'Last call'][k]], ['10:35', 'Chandigarh', '1', ['On time', 'Boarding', 'Boarding'][k]], ['10:50', 'Lucknow', '6', 'Delayed'], ['11:05', 'Dehradun', '2', 'On time'], ['11:15', 'Agra', '5', 'On time']];
    table(c, w, h, { title: 'Departures', cols: [['Time', 0.035], ['To', 0.19], ['Platform', 0.53], ['Status', 0.72]], rows: rows.map((v, i) => ({ v, on: i === 0 })), dark: true, colour: '#1b3f8f', status: S, foot: 'Please keep your luggage with you.' });
  },
  platform(c, w, h, t) {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#1b3f8f';
    c.fillRect(0, 0, w, h * 0.31);
    const m = w * 0.085;
    say(c, 'You are at the main gate', m, h * 0.075, w * 0.054, 450, '#d5e0fb');
    say(c, 'Platform 4', m, h * 0.17, w * 0.145, 600, '#fff');
    say(c, '3 minutes’ walk, by the lift', m, h * 0.245, w * 0.06, 480, '#fff');
    // the way there, drawn step by step
    const p = [[0.2, 0.86], [0.2, 0.68], [0.62, 0.68], [0.62, 0.5], [0.82, 0.5], [0.82, 0.4]].map(([x, y]) => [x * w, y * h]);
    c.fillStyle = '#eef1f7';
    for (const [x, y, a, b] of [[0.3, 0.74, 0.62, 0.13], [0.09, 0.38, 0.42, 0.24], [0.72, 0.56, 0.2, 0.12]]) (rr(c, x * w, y * h, a * w, b * h, w * 0.02), c.fill());
    say(c, 'Tickets', 0.35 * w, 0.815 * h, w * 0.05, 480, '#5a6070');
    say(c, 'Food court', 0.13 * w, 0.51 * h, w * 0.05, 480, '#5a6070');
    say(c, 'Lift', 0.755 * w, 0.63 * h, w * 0.05, 480, '#5a6070');
    c.lineWidth = w * 0.03;
    c.lineJoin = c.lineCap = 'round';
    c.strokeStyle = '#c9d6f3';
    c.beginPath();
    p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
    const len = p.slice(1).reduce((s, [x, y], i) => s + Math.hypot(x - p[i][0], y - p[i][1]), 0);
    c.strokeStyle = '#2f6fe0';
    c.setLineDash([len * Math.min(1, ((t % 7) / 4)), len * 2]);
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = '#c82026';
    c.beginPath();
    c.arc(p[0][0], p[0][1], w * 0.035, 0, 7);
    c.fill();
    say(c, 'You are here', 0.09 * w, 0.93 * h, w * 0.05, 540);
    pill(c, '4', 0.79 * w, 0.375 * h, w * 0.06, '#1b3f8f');
  },
  // a car workshop's waiting lounge
  service(c, w, h, t) {
    const k = Math.floor(t / 6) % 3;
    const S = { Ready: GREEN, Washing: '#2f6fe0', 'In service': AMBER, 'Final check': '#6a5acd' };
    const rows = [['DL 3C •• 4821', 'Regular service', '15:30', ['Washing', 'Final check', 'Ready'][k]], ['HR 26 •• 0917', 'Brake pads', '16:00', 'In service'], ['UP 16 •• 7750', 'Wheel balance', '14:45', 'Ready'], ['DL 8C •• 2204', 'Air conditioning', '17:15', 'In service'], ['DL 1C •• 6638', 'Battery check', '15:50', ['Final check', 'Final check', 'Washing'][k]]];
    table(c, w, h, { title: 'Your car today', cols: [['Car', 0.035], ['Work', 0.32], ['Expected', 0.59], ['Now', 0.75]], rows: rows.map((v, i) => ({ v, on: i === 0 })), colour: '#26303f', status: S, foot: 'Coffee is on us. We will call your name when the car is ready.' });
  },
  carmenu: (c, w, h, t) => choices(c, w, h, { title: 'How can we help?', colour: '#26303f', items: ['Drop a car for service', 'Collect my car', 'Book a test drive', 'Tyres and accessories', 'Insurance claim', 'Talk to an adviser'] }, t),
  testdrive: (c, w, h) => notice(c, w, h, { small: 'New model', big: 'Book a test drive', colour: '#26303f', code: true, foot: 'Scan and choose a time' }),
  // a shared office building
  building(c, w, h, t) {
    const k = Math.floor(t / 7) % 2;
    if (k) return table(c, w, h, { title: 'Work in the building', cols: [['When', 0.035], ['What', 0.27], ['Where', 0.7]], rows: [['Today, 14:00', 'Fire drill, 20 minutes', 'All floors'], ['Tomorrow', 'Lift 2 service', 'Tower A'], ['Friday', 'Water tank cleaning', 'Basement'], ['Saturday', 'Window cleaning', 'Floors 4 to 9']].map((v, i) => ({ v, on: i === 0 })), colour: '#3b5a49', foot: 'Help desk: dial 100 from any desk phone.' });
    table(c, w, h, { title: 'Who is where', cols: [['Floor', 0.035], ['Company', 0.2], ['Lift', 0.78]], rows: [['9', 'Northwind Design'], ['7', 'Halden Advisors'], ['5', 'Orlena Foods'], ['3', 'Pivota Health'], ['1', 'Cafeteria and meeting rooms']].map(([a, b], i) => ({ v: [a, b, i % 2 ? 'B' : 'A'] })), colour: '#3b5a49', foot: 'Help desk: dial 100 from any desk phone.' });
  },
  visitor: (c, w, h) => notice(c, w, h, { small: 'Visitors', big: 'Scan to sign in', colour: '#3b5a49', code: true, foot: 'Your host gets a message' }),
  // a property launch
  flats: (c, w, h) => notice(c, w, h, { small: 'Tower B is open', big: 'Homes by the park', colour: '#8a4b2c', list: [['2 BHK, 1,080 sq ft', '14 left'], ['3 BHK, 1,540 sq ft', '9 left'], ['4 BHK, 2,210 sq ft', '3 left']], foot: 'See a show flat today, 10 to 6' }),
  // a phone shop
  plans: (c, w, h, t) => notice(c, w, h, { small: 'Charge here, free', big: ['5G plans from ₹299', 'New phones, no-cost EMI'][Math.floor(t / 5) % 2], colour: '#5a2a86', list: [['1.5 GB a day', '₹299'], ['2.5 GB a day', '₹399'], ['Family of four', '₹999']], foot: 'Change your plan at the counter' }),
  claims: (c, w, h) => notice(c, w, h, { small: 'Making a claim?', big: 'Bring these three', colour: '#0f5c7a', list: [['Policy number', '1'], ['Photo ID', '2'], ['Bills or photos', '3']], foot: 'Counter 2 is for claims' }),
  welcome: (c, w, h) => notice(c, w, h, { small: 'Good morning', big: 'Welcome, Halden team', colour: '#193175', list: [['Board room', 'Floor 5'], ['Starts at', '10:00'], ['Host', 'Ritika']], foot: 'Please sign in at the desk' }),
};

export class Sign {
  /* seam: [across, down] draws the thin lines of a wall made from several screens */
  constructor(kind, w, h, seam) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    this.c = this.canvas.getContext('2d');
    this.kind = kind;
    this.seam = seam;
  }
  draw(t) {
    const { c, canvas: { width: w, height: h } } = this;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    DRAW[this.kind](c, w, h, t);
    if (this.seam) {
      c.fillStyle = '#07080b';
      const s = Math.max(2, w * 0.0022);
      for (let i = 1; i < this.seam[0]; i++) c.fillRect((w * i) / this.seam[0] - s / 2, 0, s, h);
      for (let i = 1; i < this.seam[1]; i++) c.fillRect(0, (h * i) / this.seam[1] - s / 2, w, s);
    }
  }
}
export const signs = Object.keys(DRAW);
