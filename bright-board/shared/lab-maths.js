// Maths to take hold of, from the first class to the last: clocks, blocks, fractions, triangles, circles, graphs, chance.
import { rad, n1, q, BLUE, RED, INK, GREEN, SOFT, L, T, DASH, arrow, curve, range, pick, box, dot, shape, clamp } from './sim-draw.js';

const SKY = '#dbe8fb', SUN = '#ffe08a', MINT = '#cdeedd', ROSE = '#fbd5d3', LILAC = '#e2dafa';
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const line = (y, s, c = INK, size = 26) => T(500, y, s, c, size);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ---------- the clock ----------
const HOURS = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];
export function timeWords(h, m) {
  const now = HOURS[h % 12], next = HOURS[(h + 1) % 12], cap = (s) => s[0].toUpperCase() + s.slice(1);
  if (m === 0) return cap(`${now} o’clock`);
  if (m === 15) return `Quarter past ${now}`;
  if (m === 30) return `Half past ${now}`;
  if (m === 45) return `Quarter to ${next}`;
  return m < 30 ? `${plural(m, 'minute')} past ${now}` : `${plural(60 - m, 'minute')} to ${next}`;
}
const clock = {
  id: 'clock', name: 'Tell the time', subject: 'Class 1 to 4', note: 'The hour hand moves with the minutes, as on a real clock.',
  params: [range('hour', 'Hour', 1, 12, 1, '', 3), range('minute', 'Minutes', 0, 59, 1, '', 15), pick('half', 'Part of the day', ['morning', 'afternoon and evening'], 'morning'), pick('help', 'Minute numbers', ['shown', 'hidden'], 'shown')],
  acts: [['O’clock', () => ({ minute: 0 })], ['Quarter past', () => ({ minute: 15 })], ['Half past', () => ({ minute: 30 })], ['Quarter to', () => ({ minute: 45 })]],
  read(p) { const h24 = (p.hour % 12) + (p.half === 'morning' ? 0 : 12), mm = String(p.minute).padStart(2, '0'); return [['In words', timeWords(p.hour, p.minute)], ['On a digital clock', `${p.hour}:${mm} ${p.half === 'morning' ? 'am' : 'pm'}`], ['24-hour clock', `${String(h24).padStart(2, '0')}:${mm}`]]; },
  asks: [['Where is the short hand at half past six?', 'Half way between 6 and 7, because half the hour has gone.', { hour: 6, minute: 30 }], ['What do we call 45 minutes past 4?', 'Quarter to five.', { hour: 4, minute: 45 }], ['What is 3:15 in the afternoon on a 24-hour clock?', '15:15. Add twelve to the hour after noon.', { hour: 3, minute: 15, half: 'afternoon and evening' }]],
  // The long hand follows the finger in steps of five; past twelve the hour goes with it.
  drag(p, x, y) { const m = (Math.round((Math.atan2(x - 330, 300 - y) / Math.PI) * 6 + 12) % 12) * 5, on = p.minute >= 45 && m <= 10 ? 1 : p.minute <= 10 && m >= 45 ? -1 : 0; return { minute: m, hour: ((p.hour - 1 + on + 12) % 12) + 1 }; },
  draw(p) {
    const at = (r, turn) => [330 + r * Math.sin(turn * 2 * Math.PI), 300 - r * Math.cos(turn * 2 * Math.PI)];
    let s = dot(330, 300, 262, '#fff', BLUE, 12);
    if (p.minute) { const [x, y] = at(196, p.minute / 60); s += shape(`M330 300L330 104A196 196 0 ${p.minute > 30 ? 1 : 0} 1 ${n1(x)} ${n1(y)}Z`, SKY, 'none', 0); }
    for (let i = 0; i < 60; i++) { const [a, b] = at(i % 5 ? 238 : 228, i / 60), [c, d] = at(250, i / 60); s += L(a, b, c, d, i % 5 ? SOFT : INK, i % 5 ? 2.5 : 6); }
    for (let i = 1; i <= 12; i++) { const [x, y] = at(196, i / 12); s += T(x, y + 14, i, INK, 40); if (p.help === 'shown') { const [a, b] = at(286, i / 12); s += T(a, b + 7, String((i * 5) % 60).padStart(2, '0'), RED, 19); } }
    const [hx, hy] = at(120, ((p.hour % 12) + p.minute / 60) / 12), [mx, my] = at(178, p.minute / 60);
    s += L(330, 300, hx, hy, BLUE, 17) + L(330, 300, mx, my, RED, 10) + dot(330, 300, 15, INK);
    const w = timeWords(p.hour, p.minute), size = w.length > 22 ? 25 : 33;
    return s + box(668, 130, 290, 120, '#182742', 'none', 0, 20) + T(813, 212, `${p.hour}:${String(p.minute).padStart(2, '0')}`, '#fff', 68) + T(813, 320, w, INK, size) + L(700, 400, 756, 400, BLUE, 15) + T(776, 408, 'short hand: hours', INK, 21, 'start') + L(700, 450, 756, 450, RED, 9) + T(776, 458, 'long hand: minutes', INK, 21, 'start');
  },
};

// ---------- blocks for hundreds, tens and ones ----------
const digits = (n) => [Math.floor(n / 1000), Math.floor(n / 100) % 10, Math.floor(n / 10) % 10, n % 10];
const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'], TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
export function numberWords(n) {
  if (!n) return 'Zero';
  const small = (k) => (k < 20 ? ONES[k] : TENS[Math.floor(k / 10)] + (k % 10 ? `-${ONES[k % 10]}` : '')), [t, h] = digits(n), rest = n % 100;
  const s = [t && `${ONES[t]} thousand`, h && `${ONES[h]} hundred`].filter(Boolean).join(' ') + (rest ? `${n > 99 ? ' and ' : ''}${small(rest)}` : '');
  return s[0].toUpperCase() + s.slice(1);
}
const place = {
  id: 'place', name: 'Hundreds, tens and ones', subject: 'Class 1 to 5', note: 'Ten of one kind make one of the next.',
  params: [range('n', 'Number', 0, 9999, 1, '', 243)],
  acts: [['Add 1', (p) => ({ n: p.n + 1 })], ['Take 1', (p) => ({ n: p.n - 1 })], ['Add 10', (p) => ({ n: p.n + 10 })], ['Take 10', (p) => ({ n: p.n - 10 })], ['Add 100', (p) => ({ n: p.n + 100 })], ['Take 100', (p) => ({ n: p.n - 100 })]],
  read(p) { const d = digits(p.n), v = d.map((x, i) => x * 10 ** (3 - i)).filter(Boolean); return [['In words', numberWords(p.n)], ['Taken apart', v.length ? v.join(' + ') : '0']]; },
  asks: [['What happens to 199 when one more comes?', 'Ten ones make a ten, ten tens make a hundred: 200.', { n: 200 }], ['In 405, why is there a 0?', 'There are no tens. The 0 keeps the 4 in the hundreds place.', { n: 405 }], ['Which is more, 312 or 321?', '321. The hundreds are the same, and it has more tens.', { n: 321 }]],
  draw(p) {
    const d = digits(p.n), cols = [['Thousands', '#7a56c4', LILAC, 20, 240], ['Hundreds', GREEN, MINT, 270, 270], ['Tens', BLUE, SKY, 550, 240], ['Ones', RED, ROSE, 800, 180]];
    return cols.map(([name, c, soft, x, w], i) => {
      let s = box(x, 20, w, 560, soft, 'none', 0, 18) + T(x + w / 2, 56, name, c, 23) + T(x + w / 2, 556, d[i], c, 58);
      for (let k = 0; k < d[i]; k++) {
        const col = k % 3, row = Math.floor(k / 3);
        if (i === 0) { const a = x + 14 + col * 74, b = 100 + row * 130; s += shape(`M${a} ${b + 18}l18 -18h44v44l-18 18z`, '#c4b2ee', c, 2) + box(a, b + 18, 44, 44, '#a78be0', c, 2, 2) + L(a + 44, b + 18, a + 62, b, c, 2); }
        if (i === 1) { const a = x + 16 + col * 82, b = 88 + row * 130; s += box(a, b, 74, 74, '#7fcfb0', c, 2.5, 2) + Array.from({ length: 9 }, (_, j) => L(a + 7.4 * (j + 1), b, a + 7.4 * (j + 1), b + 74, c, 0.8) + L(a, b + 7.4 * (j + 1), a + 74, b + 7.4 * (j + 1), c, 0.8)).join(''); }
        if (i === 2) { const a = x + 18 + k * 23; s += box(a, 110, 17, 260, '#8fb1ee', c, 2, 2) + Array.from({ length: 9 }, (_, j) => L(a, 110 + 26 * (j + 1), a + 17, 110 + 26 * (j + 1), c, 1.2)).join(''); }
        if (i === 3) s += box(x + 34 + col * 42, 110 + row * 46, 27, 27, '#f19a96', c, 2, 3);
      }
      return s;
    }).join('');
  },
};

// ---------- jumps on a number line ----------
const jumps = {
  id: 'jumps', name: 'Jumps on a number line', subject: 'Class 1 to 7', note: 'Whole numbers, below zero as well.',
  params: [range('from', 'Start at', -20, 20, 1, '', 0), range('step', 'Each jump', -10, 10, 1, '', 3), range('many', 'Jumps', 0, 10, 1, '', 4)],
  read(p) { const end = p.from + p.step * p.many, m = (v) => String(v).replace('-', '−'); return [['Ends at', m(end)], ['As a sum', `${m(p.from)} ${p.step < 0 ? '−' : '+'} ${p.many === 1 ? '' : `${p.many} × `}${Math.abs(p.step)} = ${m(end)}`]]; },
  asks: [['Four jumps of 3 from zero. Where do you land?', '12. That is 4 × 3.', { from: 0, step: 3, many: 4 }], ['Start at 5 and take away 8. Where are you?', 'At −3, three steps below zero.', { from: 5, step: -8, many: 1 }], ['How many jumps of 5 reach 20 from zero?', 'Four, because 20 ÷ 5 = 4.', { from: 0, step: 5, many: 4 }]],
  draw(p) {
    const end = p.from + p.step * p.many, lo = Math.min(0, p.from, end) - 1, hi = Math.max(10, p.from, end) + 1, k = 900 / (hi - lo), X = (v) => 50 + (v - lo) * k, wide = hi - lo, each = wide <= 32 ? 1 : wide <= 70 ? 5 : 10, m = (v) => String(v).replace('-', '−');
    let s = arrow(500, 400, 985, 400, INK, 5) + arrow(500, 400, 15, 400, INK, 5);
    for (let v = Math.ceil(lo); v <= hi; v++) { const big = v % each === 0; s += L(X(v), big ? 384 : 392, X(v), big ? 416 : 408, v === 0 ? RED : INK, v === 0 ? 5 : 2.5) + (big ? T(X(v), 450, m(v), v === 0 ? RED : INK, wide <= 24 ? 25 : 18) : ''); }
    for (let i = 0; i < p.many && p.step; i++) { const a = X(p.from + p.step * i), b = X(p.from + p.step * (i + 1)), h = Math.min(230, 70 + Math.abs(b - a) * 0.5), c = p.step < 0 ? RED : GREEN, w = p.step < 0 ? 1 : -1; s += shape(`M${n1(a)} 384Q${n1((a + b) / 2)} ${n1(384 - h)} ${n1(b)} 380`, 'none', c, 5) + shape(`M${n1(b + w * 13)} 366L${n1(b)} 382L${n1(b + w * 2)} 361`, 'none', c, 5) + (Math.abs(b - a) > 34 ? T((a + b) / 2, 384 - h / 2 - 14, `${p.step < 0 ? '−' : '+'}${Math.abs(p.step)}`, c, 22) : ''); }
    return s + dot(X(p.from), 400, 13, BLUE, '#fff', 3) + T(X(p.from), 494, 'start', BLUE, 20) + dot(X(end), 400, 13, RED, '#fff', 3) + (end === p.from ? '' : T(X(end), 494, 'end', RED, 20)) + line(100, `${m(p.from)} ${p.step < 0 ? '−' : '+'} ${p.many === 1 ? '' : `${p.many} × `}${Math.abs(p.step)} = ${m(end)}`, INK, 42);
  },
};

// ---------- fractions side by side ----------
export function fractions({ a, b, c, d }) { const x = Math.min(a, b), y = Math.min(c, d), g = gcd(x, b) || 1, k = gcd(y, d) || 1, l = (b * d) / gcd(b, d); return { x, y, l, first: [x / g, b / g], second: [y / k, d / k], sign: x * d === y * b ? '=' : x * d > y * b ? '>' : '<' }; }
const fraction = {
  id: 'fraction', name: 'Fractions side by side', subject: 'Class 3 to 6', note: 'Both bars are the same whole.',
  params: [range('a', 'First: parts taken', 0, 12, 1, '', 1), range('b', 'First: equal parts', 1, 12, 1, '', 2), range('c', 'Second: parts taken', 0, 12, 1, '', 3), range('d', 'Second: equal parts', 1, 12, 1, '', 4)],
  read(p) { const r = fractions(p); return [['Compare', `${r.x}/${p.b} ${r.sign} ${r.y}/${p.d}`], ['Simplest form', `${r.first.join('/')} and ${r.second.join('/')}`], ['With the same parts', `${(r.x * r.l) / p.b}/${r.l} and ${(r.y * r.l) / p.d}/${r.l}`]]; },
  asks: [['Which is more, 1/2 or 2/4?', 'They are equal: the coloured parts are the same length.', { a: 1, b: 2, c: 2, d: 4 }], ['Is 1/3 more than 1/4?', 'Yes. Fewer parts means that each part is bigger.', { a: 1, b: 3, c: 1, d: 4 }], ['Which is more, 2/3 or 3/5?', '2/3. In fifteenths they are 10/15 and 9/15.', { a: 2, b: 3, c: 3, d: 5 }]],
  draw(p) {
    const r = fractions(p), bar = (y, n, of, c, soft) => Array.from({ length: of }, (_, i) => box(180 + (640 / of) * i, y, 640 / of, 120, i < n ? soft : '#fff', c, 3, 3)).join('') + T(90, y + 48, n, c, 48) + L(58, y + 62, 122, y + 62, c, 5) + T(90, y + 108, of, c, 48);
    const mark = (v, c) => L(180 + 640 * v, 92, 180 + 640 * v, 472, c, 3, DASH);
    return bar(110, r.x, p.b, BLUE, '#a9c4f5') + bar(330, r.y, p.d, RED, '#f5b0ad') + mark(r.x / p.b, BLUE) + mark(r.y / p.d, RED) + T(910, 305, r.sign, INK, 90) + line(548, r.sign === '=' ? 'The same amount' : `The ${r.sign === '>' ? 'first' : 'second'} is more`, GREEN, 32);
  },
};

// ---------- rows and columns ----------
const array = {
  id: 'array', name: 'Times tables in rows', subject: 'Class 2 to 5', note: 'Splitting a table into two easier ones gives the same answer.',
  params: [range('r', 'Rows', 1, 12, 1, '', 4), range('c', 'In each row', 1, 12, 1, '', 7), range('cut', 'Split after', 0, 11, 1, '', 5)],
  acts: [['Turn it', (p) => ({ r: p.c, c: p.r, cut: 0 })], ['No split', () => ({ cut: 0 })]],
  read(p) { const k = p.cut < p.c ? p.cut : 0; return [['Altogether', `${p.r} × ${p.c} = ${p.r * p.c}`], ['Split', k ? `${p.r} × ${k} + ${p.r} × ${p.c - k} = ${p.r * k} + ${p.r * (p.c - k)}` : 'Not split'], ['The other way', `${p.r * p.c} ÷ ${p.r} = ${p.c}`]]; },
  asks: [['Is 3 × 5 the same as 5 × 3?', 'Yes. Turning the rows into columns changes nothing.', { r: 5, c: 3, cut: 0 }], ['How can 5s help you with 6 × 8?', '6 × 5 = 30 and 6 × 3 = 18, so 48.', { r: 6, c: 8, cut: 5 }]],
  draw(p) {
    const k = p.cut < p.c ? p.cut : 0, g = Math.min(560 / p.c, 430 / p.r, 62), x0 = 390 - (g * p.c) / 2, y0 = 300 - (g * p.r) / 2; let s = '';
    for (let i = 0; i < p.r; i++) for (let j = 0; j < p.c; j++) s += dot(x0 + g * (j + 0.5) + (k && j >= k ? 16 : 0), y0 + g * (i + 0.5), g * 0.38, k && j >= k ? '#f08d88' : '#7da2ee', k && j >= k ? RED : BLUE, 2.5);
    s += T(x0 - 30, 310, p.r, INK, 34) + T(390, y0 - 18, p.c, INK, 34);
    if (k) s += L(x0 + g * k + 8, y0 - 6, x0 + g * k + 8, y0 + g * p.r + 6, GREEN, 4, DASH) + T(x0 + (g * k) / 2, y0 + g * p.r + 40, `${p.r} × ${k}`, BLUE, 25) + T(x0 + 16 + g * (k + (p.c - k) / 2), y0 + g * p.r + 40, `${p.r} × ${p.c - k}`, RED, 25);
    return s + T(850, 250, `${p.r} × ${p.c}`, INK, 54) + T(850, 335, `= ${p.r * p.c}`, GREEN, 66);
  },
};

// ---------- area and perimeter ----------
const area = {
  id: 'area', name: 'Area and perimeter', subject: 'Class 3 to 7', note: 'Whole centimetres. Drag the corner.',
  params: [range('w', 'Length', 1, 12, 1, 'cm', 6), range('h', 'Breadth', 1, 8, 1, 'cm', 4)],
  read(p) { return [['Area', `${p.w * p.h} cm²`], ['Perimeter', `${2 * (p.w + p.h)} cm`], ['How', `${p.w} × ${p.h}, and 2 × (${p.w} + ${p.h})`]]; },
  asks: [['Can two rectangles have the same area and different perimeters?', 'Yes. 6 × 4 and 12 × 2 both cover 24 cm², but the long one has 28 cm around it, not 20.', { w: 12, h: 2 }], ['Double both sides. What happens to the area?', 'It becomes four times as big.', { w: 12, h: 8 }]],
  drag: (p, x, y) => ({ w: (x - 90) / 56, h: (y - 60) / 56 }),
  draw(p) {
    const g = 56; let s = '';
    for (let i = 0; i < 12; i++) for (let j = 0; j < 8; j++) s += box(90 + i * g, 60 + j * g, g, g, i < p.w && j < p.h ? '#bcd2f8' : '#fff', i < p.w && j < p.h ? '#6d93e0' : '#dfe6f3', 1.5, 0);
    return s + box(90, 60, g * p.w, g * p.h, 'none', RED, 7, 2) + dot(90 + g * p.w, 60 + g * p.h, 15, RED, '#fff', 4) + T(90 + (g * p.w) / 2, 44, `${p.w} cm`, RED, 26) + T(44, 68 + (g * p.h) / 2, `${p.h} cm`, RED, 26) + box(856, 120, 28, 28, '#bcd2f8', '#6d93e0', 2, 0) + T(870, 190, 'Area', BLUE, 24) + T(870, 236, `${p.w * p.h} cm²`, BLUE, 34) + L(840, 320, 900, 320, RED, 7) + T(870, 362, 'Perimeter', RED, 24) + T(870, 408, `${2 * (p.w + p.h)} cm`, RED, 34);
  },
};

// ---------- a balance for equations ----------
export const balanceSides = ({ a, b, x }) => ({ left: a * x + b, right: a * x + b });
const balance = {
  id: 'scales', name: 'Equations on a balance', subject: 'Class 6 to 8', note: 'Each bag holds the same number. What you do to one side, do to the other.',
  params: [range('x', 'In each bag (secret)', 1, 9, 1, '', 3), range('a', 'Bags', 1, 5, 1, '', 2), range('b', 'Loose weights', 0, 9, 1, '', 4), pick('open', 'Bags', ['closed', 'open'], 'closed')],
  uses: (p, k) => k !== 'x' || p.open === 'open',
  acts: [['Take loose ones off both sides', () => ({ b: 0 })], ['Share between the bags', (p) => (p.b ? {} : { a: 1 })], ['Open the bags', () => ({ open: 'open' })], ['New puzzle', (p) => { const n = p.x * 7 + p.a * 3 + p.b + 5; return { x: (n % 9) + 1, a: (n % 4) + 2, b: (n * 5) % 9 + 1, open: 'closed' }; }]],
  read(p) { const r = p.a * p.x + p.b; return [['Equation', `${p.a === 1 ? '' : p.a}x${p.b ? ` + ${p.b}` : ''} = ${r}`], ['Next step', p.b ? `Take ${p.b} from both sides` : p.a > 1 ? `Divide both sides by ${p.a}` : `x = ${r}`]]; },
  asks: [['2x + 4 = 10. What comes off first?', 'The 4 loose weights, from both sides. Then 2x = 6.', { x: 3, a: 2, b: 0, open: 'closed' }], ['3x = 12. What is in one bag?', 'Share 12 between 3 bags: 4 in each.', { x: 4, a: 1, b: 0, open: 'closed' }]],
  draw(p) {
    const r = p.a * p.x + p.b, pan = (x) => L(x - 165, 395, x + 165, 395, BLUE, 10) + L(x, 150, x - 150, 392, SOFT, 3) + L(x, 150, x + 150, 392, SOFT, 3);
    const pile = (cx, base, n, per, c, soft) => Array.from({ length: n }, (_, i) => box(cx + (i % per) * 27, base - 26 - Math.floor(i / per) * 27, 24, 24, soft, c, 2, 4)).join('');
    let s = L(250, 150, 750, 150, INK, 10) + shape('M500 145L460 540H540Z', SKY, BLUE, 4) + dot(500, 150, 14, RED, '#fff', 3) + pan(250) + pan(750);
    for (let i = 0; i < p.a; i++) { const x = 122 + i * 56 - (p.a > 4 ? i * 5 : 0); s += shape(`M${x - 24} 388Q${x - 32} 330 ${x - 9} 314L${x - 14} 298H${x + 14}L${x + 9} 314Q${x + 32} 330 ${x + 24} 388Z`, SUN, '#a87910', 3) + T(x, 365, p.open === 'open' ? p.x : 'x', '#6b4a00', 28); }
    const free = p.a > 3 ? 1 : 0; s += pile(free ? 170 : 122 + p.a * 56 - 24, free ? 292 : 390, p.b, free ? 6 : Math.max(1, 5 - p.a), GREEN, MINT) + pile(615, 390, r, 10, GREEN, MINT);
    return s + T(250, 460, `${p.a === 1 ? '' : p.a}x${p.b ? ` + ${p.b}` : ''}`, INK, 42) + T(500, 80, '=', INK, 60) + T(750, 460, r, INK, 42) + line(585, p.b ? `Take ${p.b} from both sides` : p.a > 1 ? `Share both sides between ${p.a} bags` : `x = ${r}`, GREEN, 28);
  },
};

// ---------- the angles of a triangle ----------
const TA = [150, 480], TB = [850, 480];
export function triangle({ x, y }) { const ang = (p, a, b) => { const u = [a[0] - p[0], a[1] - p[1]], v = [b[0] - p[0], b[1] - p[1]]; return (Math.acos(clamp((u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v)), -1, 1)) * 180) / Math.PI; }, C = [x, 480 - y]; const A = Math.round(ang(TA, TB, C)), B = Math.round(ang(TB, TA, C)); return { A, B, C: 180 - A - B }; }
const angles = {
  id: 'angles', name: 'Angles of a triangle', subject: 'Class 6 to 9', note: 'Whole degrees. Drag the top corner.',
  params: [range('x', 'Top corner, sideways', 60, 940, 1, '', 420), range('y', 'Top corner, height', 60, 430, 1, '', 330)],
  acts: [['Right angle', () => ({ x: 150, y: 300 })], ['Two equal sides', () => ({ x: 500, y: 330 })]],
  read(p) { const t = triangle(p), m = Math.max(t.A, t.B, t.C); return [['Sum', `${t.A}° + ${t.B}° + ${t.C}° = 180°`], ['By its angles', m === 90 ? 'Right-angled' : m > 90 ? 'Obtuse-angled' : 'Acute-angled'], ['By its sides', t.A === t.B && t.B === t.C ? 'All equal' : t.A === t.B || t.B === t.C || t.A === t.C ? 'Two equal' : 'All different']]; },
  asks: [['Can a triangle have two right angles?', 'No. Two right angles are already 180°, which leaves nothing for the third.', { x: 150, y: 420 }], ['Two sides are equal. What about the angles?', 'The angles opposite them are equal as well.', { x: 500, y: 300 }]],
  drag: (p, x, y) => ({ x, y: 480 - y }),
  draw(p) {
    const t = triangle(p), C = [p.x, 480 - p.y], arc = (P, Q, R, c) => { const a = Math.atan2(Q[1] - P[1], Q[0] - P[0]), b = Math.atan2(R[1] - P[1], R[0] - P[0]), r = 58; let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return shape(`M${P[0]} ${n1(P[1])}L${n1(P[0] + r * Math.cos(a))} ${n1(P[1] + r * Math.sin(a))}A${r} ${r} 0 0 ${d > 0 ? 1 : 0} ${n1(P[0] + r * Math.cos(b))} ${n1(P[1] + r * Math.sin(b))}Z`, c, 'none', 0); };
    const lab = (P, v, c, dx, dy) => T(P[0] + dx, P[1] + dy, `${v}°`, c, 30);
    // Through the top corner, a line beside the base: the same three angles stand on it.
    return shape(`M${TA}L${TB}L${C[0]} ${C[1]}Z`, '#f2f6ff', INK, 5) + arc(TA, TB, C, '#a9c4f5') + arc(TB, TA, C, '#f5b0ad') + arc(C, TA, TB, '#a8dcc6') + arc(C, TA, [C[0] - 100, C[1]], '#d3e1fb') + arc(C, TB, [C[0] + 100, C[1]], '#fad6d4') + L(Math.max(30, C[0] - 260), C[1], Math.min(970, C[0] + 260), C[1], SOFT, 3, DASH) + lab(TA, t.A, BLUE, -52, 40) + lab(TB, t.B, RED, 52, 40) + lab(C, t.C, GREEN, 0, C[1] > 90 ? -22 : 100) + dot(...C, 14, GREEN, '#fff', 4) + dot(...TA, 8, BLUE) + dot(...TB, 8, RED) + line(570, 'The three angles make a straight line: 180°', INK, 27);
  },
};

// ---------- Pythagoras ----------
const pythagoras = {
  id: 'pythagoras', name: 'Pythagoras’ theorem', subject: 'Class 7 to 10', note: 'A square stands on each side.',
  params: [range('a', 'Side a', 1, 6, 0.5, 'cm', 3), range('b', 'Side b', 1, 6, 0.5, 'cm', 4)],
  acts: [['3, 4, 5', () => ({ a: 3, b: 4 })], ['Equal sides', () => ({ a: 4, b: 4 })]],
  read(p) { const c2 = p.a ** 2 + p.b ** 2; return [['a² + b²', `${q(p.a ** 2)} + ${q(p.b ** 2)} = ${q(c2)}`], ['c²', q(c2)], ['Longest side c', q(Math.sqrt(c2), 'cm', 2)]]; },
  asks: [['A ladder stands 3 m from a wall and reaches 4 m up. How long is it?', '5 m, because 9 + 16 = 25.', { a: 3, b: 4 }], ['Both short sides are 4. Is the long side 8?', 'No. It is √32, about 5.66. Lengths do not add up here, the squares do.', { a: 4, b: 4 }]],
  draw(p) {
    const k = Math.min(36, 560 / (2 * p.b + p.a + 0.6), 820 / (2 * p.a + p.b)), a = p.a * k, b = p.b * k, ox = 330 - (a - b) / 2, oy = 300 + (b + 0.0) / 2 + (b - a) / 4 + 10; // right angle here: a along the bottom, b upwards
    const grid = (P, u, v, n, c) => Array.from({ length: Math.max(0, Math.ceil(n) - 1) }, (_, i) => { const f = (i + 1) / n; return L(P[0] + u[0] * f, P[1] + u[1] * f, P[0] + u[0] * f + v[0], P[1] + u[1] * f + v[1], c, 1) + L(P[0] + v[0] * f, P[1] + v[1] * f, P[0] + v[0] * f + u[0], P[1] + v[1] * f + u[1], c, 1); }).join('');
    const sq = (P, u, v, soft, c, n, t) => shape(`M${n1(P[0])} ${n1(P[1])}l${n1(u[0])} ${n1(u[1])}l${n1(v[0])} ${n1(v[1])}l${n1(-u[0])} ${n1(-u[1])}Z`, soft, c, 4) + grid(P, u, v, n, c) + T(P[0] + (u[0] + v[0]) / 2, P[1] + (u[1] + v[1]) / 2 + 9, t, c, 27, 'middle', 'stroke="#fff" stroke-width="6" paint-order="stroke"');
    const O = [ox, oy], A = [ox + a, oy], B = [ox, oy - b], c = Math.hypot(p.a, p.b);
    return sq(O, [a, 0], [0, a], '#d6e4fc', BLUE, p.a, `a² = ${q(p.a ** 2)}`) + sq(O, [0, -b], [-b, 0], '#fbdcda', RED, p.b, `b² = ${q(p.b ** 2)}`) + sq(B, [a, b], [b, -a], '#d2efe2', GREEN, c, `c² = ${q(c * c)}`) + shape(`M${O}L${A}L${B}Z`, '#fff6d8', INK, 5) + box(ox, oy - 17, 17, 17, 'none', INK, 2.5, 0) + T(820, 420, `${q(p.a ** 2)} + ${q(p.b ** 2)}`, INK, 38) + T(820, 475, `= ${q(c * c)}`, GREEN, 44) + T(820, 530, `c = ${q(c, 'cm')}`, GREEN, 30);
  },
};

// ---------- a circle laid flat ----------
const slices = {
  id: 'slices', name: 'Why the area is πr²', subject: 'Class 7 to 10', note: 'More slices come closer to a rectangle.',
  params: [range('n', 'Slices', 4, 64, 4, '', 12), range('r', 'Radius', 1, 10, 0.5, 'cm', 5), range('open', 'Laid out', 0, 100, 1, '%', 100)],
  read(p) { return [['Half way round, πr', q(Math.PI * p.r, 'cm')], ['Height, r', q(p.r, 'cm')], ['Area, πr × r', q(Math.PI * p.r ** 2, 'cm²')]]; },
  asks: [['Cut a circle into slices and lay them head to tail. What shape appears?', 'Nearly a rectangle: half the way round is its length, the radius its height.', { n: 12, open: 100 }], ['What do more slices do?', 'The bumps flatten, and it comes as close to a rectangle as you like.', { n: 64, open: 100 }]],
  draw(p) {
    const R = 150, a = (2 * Math.PI) / p.n, f = p.open / 100, w = 2 * R * Math.sin(a / 2), hh = R * Math.cos(a / 2), x0 = 500 - (w * (p.n - 1)) / 4; let s = '';
    for (let i = 0; i < p.n; i++) {
      const up = i % 2 === 0, from = { x: 500, y: 165, t: a * i }, to = { x: x0 + (w / 2) * i, y: up ? 400 : 400 + hh, t: up ? Math.PI : 0 }, turn = ((to.t - from.t + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
      const g = clamp(f * 1.6 - (i / p.n) * 0.6, 0, 1), e = g * g * (3 - 2 * g), t = from.t + turn * e, x = from.x + (to.x - from.x) * e, y = from.y + (to.y - from.y) * e, P = (d) => `${n1(x + R * Math.sin(t + d))} ${n1(y - R * Math.cos(t + d))}`;
      s += shape(`M${n1(x)} ${n1(y)}L${P(-a / 2)}A${R} ${R} 0 0 1 ${P(a / 2)}Z`, up ? '#a9c4f5' : '#f5b0ad', up ? BLUE : RED, 1.5);
    }
    if (f === 1) { const l = x0 - w / 4, r = x0 + (w / 2) * (p.n - 1) + w / 4; s += arrow((l + r) / 2, 372, r, 372, GREEN, 4) + arrow((l + r) / 2, 372, l, 372, GREEN, 4) + T((l + r) / 2, 356, `πr = ${q(Math.PI * p.r, 'cm')}`, GREEN, 25) + T(r + 24, 400 + hh / 2, `r = ${q(p.r, 'cm')}`, GREEN, 25, 'start') + dot(500, 165, R, 'none', SOFT, 3, DASH) + T(500, 173, `Area = ${q(Math.PI * p.r ** 2, 'cm²')}`, INK, 26); }
    return s;
  },
};

// ---------- angle at the centre ----------
const circleAngle = {
  id: 'circle-angle', name: 'Angles in a circle', subject: 'Class 9 and 10', note: 'Drag the point round the circle.',
  params: [range('arc', 'Angle at the centre', 40, 180, 2, '°', 100), range('at', 'Point on the circle', 5, 95, 1, '%', 40)],
  acts: [['Half circle', () => ({ arc: 180 })]],
  read(p) { return [['At the centre', `${p.arc}°`], ['At the circle', `${p.arc / 2}°`], ['So', p.arc === 180 ? 'In a half circle it is a right angle' : 'Half the angle at the centre']]; },
  asks: [['Move the point along the arc. Does its angle change?', 'No. Angles standing on the same arc are equal.', { arc: 100, at: 80 }], ['What if the line below is a diameter?', 'The angle at the circle is 90°.', { arc: 180, at: 30 }]],
  drag(p, x, y) { let t = (Math.atan2(x - 400, 290 - y) * 180) / Math.PI; const half = p.arc / 2; t = clamp(t, -180 + half, 180 - half); return { at: ((t + 180 - half) / (360 - p.arc)) * 100 }; },
  draw(p) {
    const O = [400, 290], R = 235, P = (d) => [O[0] + R * Math.sin(rad(d)), O[1] - R * Math.cos(rad(d))], h = p.arc / 2, A = P(180 + h), B = P(180 - h), C = P(-180 + h + (360 - p.arc) * (p.at / 100));
    const wedge = (V, X, Y, r, c) => { const a = Math.atan2(X[1] - V[1], X[0] - V[0]), b = Math.atan2(Y[1] - V[1], Y[0] - V[0]); let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d <= -Math.PI) d += 2 * Math.PI; return shape(`M${V.map(n1).join(' ')}L${n1(V[0] + r * Math.cos(a))} ${n1(V[1] + r * Math.sin(a))}A${r} ${r} 0 0 ${d > 0 ? 1 : 0} ${n1(V[0] + r * Math.cos(b))} ${n1(V[1] + r * Math.sin(b))}Z`, c, 'none', 0); };
    const m = [(A[0] + B[0]) / 2 - C[0], (A[1] + B[1]) / 2 - C[1]], u = Math.hypot(...m);
    return dot(...O, R, '#f8faff', INK, 5) + wedge(O, A, B, 50, '#a9c4f5') + wedge(C, A, B, 62, '#f5b0ad') + shape(`M${A.map(n1).join(' ')}L${O}L${B.map(n1).join(' ')}`, 'none', BLUE, 5) + shape(`M${A.map(n1).join(' ')}L${C.map(n1).join(' ')}L${B.map(n1).join(' ')}`, 'none', RED, 5) + dot(...O, 7, BLUE) + dot(...A, 8, INK) + dot(...B, 8, INK) + dot(...C, 15, RED, '#fff', 4) + T(O[0], O[1] + 84, `${p.arc}°`, BLUE, 30) + T(C[0] + (m[0] / u) * 98, C[1] + (m[1] / u) * 98 + 9, `${p.arc / 2}°`, RED, 28) + T(820, 260, `${p.arc}° ÷ 2`, BLUE, 40) + T(820, 325, `= ${p.arc / 2}°`, RED, 50);
  },
};

// ---------- sine and cosine ----------
const unitCircle = {
  id: 'unit-circle', name: 'Sine and cosine', subject: 'Class 10 to 12', note: 'A circle of radius 1. Drag the point round.',
  params: [range('deg', 'Angle', 0, 360, 1, '°', 50)],
  acts: [30, 45, 60, 90].map((d) => [`${d}°`, () => ({ deg: d })]),
  read(p) { const s = Math.sin(rad(p.deg)), c = Math.cos(rad(p.deg)), z = (v) => q(Math.abs(v) < 1e-9 ? 0 : v, '', 3); return [['sin', z(s)], ['cos', z(c)], ['tan', Math.abs(c) < 1e-9 ? 'No value' : z(s / c)]]; },
  asks: [['When is the sine 1?', 'At 90°, when the point is at the top.', { deg: 90 }], ['Why is sin 30° exactly a half?', 'The point is then half the radius above the line.', { deg: 30 }], ['Where are sine and cosine equal?', 'At 45°, and again at 225°.', { deg: 45 }]],
  drag: (p, x, y) => ({ deg: ((Math.atan2(290 - y, x - 240) * 180) / Math.PI + 360) % 360 }),
  draw(p) {
    const R = 185, O = [240, 290], s = Math.sin(rad(p.deg)), c = Math.cos(rad(p.deg)), P = [O[0] + R * c, O[1] - R * s], X = (d) => 500 + (d / 360) * 460, wave = (f) => Array.from({ length: 121 }, (_, i) => [X(i * 3), 290 - R * f(rad(i * 3))]);
    return dot(...O, R, '#f8faff', INK, 4) + L(30, 290, 970, 290, SOFT, 2) + L(240, 80, 240, 500, SOFT, 2) + L(500, 80, 500, 500, SOFT, 2) + [90, 180, 270, 360].map((d) => L(X(d), 284, X(d), 296, INK, 2) + T(X(d), 526, `${d}°`, INK, 18)).join('') + shape(`M240 290L${n1(P[0])} 290L${n1(P[0])} ${n1(P[1])}Z`, '#fff6d8', 'none', 0) + L(...O, ...P, INK, 5) + L(240, 290, P[0], 290, BLUE, 7) + L(P[0], 290, ...P, RED, 7) + L(...P, X(p.deg), P[1], RED, 2, DASH) + curve(wave(Math.sin), RED, 4) + curve(wave(Math.cos), BLUE, 4) + dot(X(p.deg), 290 - R * s, 10, RED, '#fff', 3) + dot(X(p.deg), 290 - R * c, 10, BLUE, '#fff', 3) + dot(...P, 14, INK, '#fff', 4) + T(560, 60, 'sine', RED, 24) + T(660, 60, 'cosine', BLUE, 24) + T(240, 60, `${p.deg}°`, INK, 32) + T(240, 566, 'Up and down is the sine, sideways the cosine', INK, 19);
  },
};

// ---------- parabolas ----------
export function roots({ a, b, c }) { if (!a) return b ? [-c / b] : []; const D = b * b - 4 * a * c; if (D < 0) return []; const s = Math.sqrt(D); return D === 0 ? [-b / (2 * a)] : [(-b - s) / (2 * a), (-b + s) / (2 * a)].sort((x, y) => x - y); }
const sign = (v, t, first) => (v === 0 ? '' : `${first ? (v < 0 ? '−' : '') : v < 0 ? ' − ' : ' + '}${Math.abs(v) === 1 && t ? '' : +Math.abs(v).toFixed(2)}${t}`);
const parabola = {
  id: 'parabola', name: 'Quadratics and their roots', subject: 'Class 10', note: 'The curve is y = ax² + bx + c.',
  params: [range('a', 'a', -3, 3, 0.5, '', 1), range('b', 'b', -8, 8, 1, '', -2), range('c', 'c', -8, 8, 1, '', -3)],
  read(p) { const r = roots(p), D = p.b ** 2 - 4 * p.a * p.c; return [['b² − 4ac', q(D)], ['Roots', !p.a ? 'Not a quadratic: a is 0' : r.length ? r.map((x) => q(x)).join(' and ') + (r.length === 1 ? ' (equal)' : '') : 'None on this line'], ['Turning point', p.a ? `(${q(-p.b / (2 * p.a) || 0)}, ${q(p.c - p.b ** 2 / (4 * p.a) || 0)})` : 'None']]; },
  asks: [['When does the curve only touch the line?', 'When b² − 4ac is 0. Then both roots are the same.', { a: 1, b: -4, c: 4 }], ['Can a quadratic have no real roots?', 'Yes, when b² − 4ac is below 0. The curve never meets the line.', { a: 1, b: 2, c: 5 }], ['What does a negative a do?', 'It turns the curve upside down.', { a: -1, b: 2, c: 3 }]],
  draw(p) {
    const X = (x) => 330 + x * 40, Y = (y) => 300 - y * 25; let s = box(20, 20, 620, 560, '#fff', '#dfe6f3', 2, 10);
    for (let i = -7; i <= 7; i++) s += L(X(i), 20, X(i), 580, '#e8edf7', 1.5) + (i && i % 2 === 0 ? T(X(i), 322, String(i).replace('-', '−'), INK, 15) : ''); for (let j = -10; j <= 10; j += 2) s += L(20, Y(j), 640, Y(j), '#e8edf7', 1.5) + (j && j % 4 === 0 ? T(318, Y(j) + 5, String(j).replace('-', '−'), INK, 15, 'end') : '');
    s += L(20, 300, 640, 300, INK, 3) + L(330, 20, 330, 580, INK, 3);
    const pts = Array.from({ length: 311 }, (_, i) => -7.75 + i * 0.05).map((x) => [X(x), Y(p.a * x * x + p.b * x + p.c)]).filter(([, y]) => y >= 20 && y <= 580), run = []; for (const pt of pts) { const last = run.at(-1)?.at(-1); if (last && pt[0] - last[0] < 2.5) run.at(-1).push(pt); else run.push([pt]); }
    s += run.map((r) => curve(r, BLUE, 5)).join('') + roots(p).filter((x) => Math.abs(x) <= 7.7).map((x) => dot(X(x), 300, 11, RED, '#fff', 3)).join('');
    const vy = p.a ? p.c - p.b ** 2 / (4 * p.a) : NaN, vx = -p.b / (2 * p.a); if (Math.abs(vy) <= 11 && Math.abs(vx) < 7.7) s += dot(X(vx), Y(vy), 9, GREEN, '#fff', 3);
    const r = roots(p), eq = `${sign(p.a, 'x²', true)}${sign(p.b, 'x', !p.a)}${sign(p.c, '', !p.a && !p.b)}` || '0';
    return s + T(820, 150, `y = ${eq}`, BLUE, 29) + dot(700, 262, 10, RED) + T(720, 270, p.a ? (r.length === 2 ? 'Two roots' : r.length ? 'One root, twice' : 'No real roots') : 'A straight line', INK, 24, 'start') + (p.a ? dot(700, 312, 9, GREEN) + T(720, 320, 'Turning point', INK, 24, 'start') : '');
  },
};

// ---------- chance ----------
export const THINGS = { 'one coin': { faces: ['Heads', 'Tails'], each: (r) => (r() < 0.5 ? 0 : 1), odds: [1, 1] }, 'one die': { faces: ['1', '2', '3', '4', '5', '6'], each: (r) => Math.floor(r() * 6), odds: [1, 1, 1, 1, 1, 1] }, 'two dice, added': { faces: Array.from({ length: 11 }, (_, i) => String(i + 2)), each: (r) => Math.floor(r() * 6) + Math.floor(r() * 6), odds: [1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1] } };
export function throwAll({ what, n, go }) { const t = THINGS[what], out = t.faces.map(() => 0); let i = go * 7919; const r = () => { i += 1; let x = Math.imul(i ^ (i >>> 15), 0x2c1b3c6d); x = Math.imul(x ^ (x >>> 12), 0x297a2d39); return ((x ^ (x >>> 15)) >>> 0) / 4294967296; }; let last = 0; for (let k = 0; k < n; k++) { last = t.each(r); out[last] += 1; } return { out, last }; }
const chance = {
  id: 'chance', name: 'Coins, dice and chance', subject: 'Class 8 to 10', note: 'Throws are made up by the computer, each face as likely as the next.',
  params: [pick('what', 'Throw', Object.keys(THINGS), 'one die'), range('n', 'Throws', 1, 2000, 1, '', 60), range('go', 'Try', 1, 500, 1, '', 1)],
  acts: [['Throw again', (p) => ({ go: (p.go % 500) + 1 })], ['10 throws', () => ({ n: 10 })], ['100 throws', () => ({ n: 100 })], ['2000 throws', () => ({ n: 2000 })]],
  read(p) { const { out } = throwAll(p), t = THINGS[p.what], i = out.indexOf(Math.max(...out)); return [['Most often', `${t.faces[i]}, ${plural(out[i], 'time')}`], ['Its share', q((out[i] / p.n) * 100, '%', 1)], ['Expected share', q((t.odds[i] / t.odds.reduce((a, b) => a + b)) * 100, '%', 1)]]; },
  asks: [['Throw a coin 10 times. Must there be 5 heads?', 'No. Try several times: 5 is the most likely, but it often comes out differently.', { what: 'one coin', n: 10 }], ['What happens with very many throws?', 'The bars come close to the expected share.', { what: 'one die', n: 2000 }], ['With two dice, which sum comes most often?', '7. Six of the 36 ways give it.', { what: 'two dice, added', n: 2000 }]],
  draw(p) {
    const { out } = throwAll(p), t = THINGS[p.what], all = t.odds.reduce((a, b) => a + b), top = Math.max(...out.map((v) => v / p.n), ...t.odds.map((o) => o / all)) * 1.12, w = 900 / t.faces.length, H = 400;
    return L(40, 480, 960, 480, INK, 4) + t.faces.map((f, i) => { const h = (out[i] / p.n / top) * H, e = (t.odds[i] / all / top) * H, x = 50 + i * w; return box(x + w * 0.14, 480 - h, w * 0.72, h, i % 2 ? '#8fb1ee' : '#f3a5a1', i % 2 ? BLUE : RED, 3, 4) + L(x + w * 0.06, 480 - e, x + w * 0.94, 480 - e, GREEN, 5, DASH) + T(x + w / 2, 522, f, INK, 28) + T(x + w / 2, 470 - h, out[i], INK, 22, 'middle', 'stroke="#f8faff" stroke-width="6" paint-order="stroke"'); }).join('') + L(330, 566, 390, 566, GREEN, 5, DASH) + T(406, 574, 'expected if every throw is fair', GREEN, 22, 'start') + T(500, 44, `${p.n} throws of ${p.what}`, INK, 27);
  },
};

export const MATHS = [clock, place, jumps, fraction, array, area, balance, angles, pythagoras, slices, circleAngle, unitCircle, parabola, chance];
