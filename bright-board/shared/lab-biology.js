// Biology experiments. Rates here are models with the right shape, and each says so.
import { n1, q, BLUE, RED, INK, GREEN, L, T, curve, range, pick, box, dot, shape, clamp, rnd, mix, tube, beaker, bubbles, axes } from './sim-draw.js';

const cap = (s) => s[0].toUpperCase() + s.slice(1);

// ---------- photosynthesis ----------
// The slowest of light, carbon dioxide and warmth sets the pace.
export function photo({ light, co2, temp }) {
  const warm = temp <= 30 ? clamp(2 ** ((temp - 30) / 10), 0, 1) : clamp(1 - ((temp - 30) / 15) ** 2, 0, 1), parts = { light: (light / 100) * 1.4, 'carbon dioxide': (co2 / 0.2) * 1.5, temperature: warm }, least = Math.min(1, ...Object.values(parts));
  return { rate: 60 * least, limit: light === 0 ? 'light' : Object.entries(parts).sort((a, b) => a[1] - b[1])[0][0] };
}
const photosynthesis = {
  id: 'photosynthesis', name: 'Photosynthesis in pondweed', subject: 'Class 7 and 10', note: 'A model of limiting factors. The bubble counts are made up to show the pattern.', moving: true,
  params: [range('light', 'Light', 0, 100, 1, '%', 60), range('co2', 'Carbon dioxide', 0, 0.2, 0.01, '%', 0.12), range('temp', 'Temperature', 0, 45, 1, '°C', 25)],
  read(p) { const r = photo(p); return [['Bubbles in a minute', q(r.rate, '', 0)], ['Held back by', cap(r.limit)], ['Gas in the bubbles', 'Mostly oxygen']]; },
  asks: [['Move the lamp away. What happens to the bubbles?', 'Fewer form. With less light, less oxygen is made.', { light: 15, co2: 0.12, temp: 25 }], ['More light stops helping after a while. Why?', 'Something else is then the slowest step, such as carbon dioxide or warmth.', { light: 100, co2: 0.04, temp: 30 }], ['Why does it stop near 45 °C?', 'The enzymes lose their shape.', { light: 100, co2: 0.2, temp: 45 }]],
  draw(p, t) {
    const r = photo(p), d = 60 + (100 - p.light) * 0.9;
    let s = p.light ? shape(`M${n1(d + 46)} 210L330 150V470L${n1(d + 46)} 270Z`, '#ffe58a', 'none', 0, `opacity="${n1(0.12 + p.light / 190)}"`) : '';
    s += shape(`M${n1(d - 20)} 200H${n1(d + 26)}L${n1(d + 46)} 176V304L${n1(d + 26)} 280H${n1(d - 20)}Z`, '#5b6a86', INK, 3) + dot(d + 44, 240, 22, p.light ? '#ffe28a' : '#e4e9f2', INK, 2.5) + L(d, 280, d, 500, '#5b6a86', 7) + L(d - 40, 500, d + 40, 500, '#5b6a86', 8);
    const plant = [0, 1, 2].map((i) => { const x = 410 + i * 45; return shape(`M${x} 492C${x - 12} 430 ${x + 14} 390 ${x} ${330 - i * 12}`, 'none', '#2d7a3d', 6) + Array.from({ length: 6 }, (_, k) => shape(`M${x + (k % 2 ? 3 : -3)} ${476 - k * 24}q${k % 2 ? 22 : -22} -14 ${k % 2 ? 34 : -34} 4q${k % 2 ? -18 : 18} 10 ${k % 2 ? -34 : 34} -4z`, '#4fa85a', '#2d7a3d', 1.5)).join(''); }).join('');
    s += beaker(330, 150, 240, 350, '#d9ecfb', 0.88, plant + bubbles(400, 520, 200, 430, r.rate / 2.5, t, 90, 6)) + T(450, 545, `${Math.round(r.rate)} bubbles a minute`, GREEN, 22);
    const g = axes({ x: 660, y: 90, w: 290, h: 380, xMax: 100, yMax: 70, xs: [0, 50, 100], ys: [0, 20, 40, 60], xName: 'Light (%)', yName: 'Bubbles in a minute' }), f = (o) => Array.from({ length: 51 }, (_, i) => g.at(i * 2, photo({ ...o, light: i * 2 }).rate));
    return s + g.svg + curve(f(p), GREEN, 5) + dot(...g.at(p.light, r.rate), 10, RED, '#fff', 3);
  },
};

// ---------- osmosis ----------
const INSIDE = 0.3; // mol/L of sugar with the same pull on water as the cell sap
export const cell = ({ kind, out }) => { const gap = INSIDE - out, fill = clamp(1 + gap * (kind === 'plant' ? 0.9 : 1.6), 0.45, kind === 'plant' ? 1.12 : 1.5); return { gap, fill, way: Math.abs(gap) < 0.015 ? 'none' : gap > 0 ? 'in' : 'out', state: Math.abs(gap) < 0.015 ? 'Stays the same' : gap > 0 ? (kind === 'plant' ? 'Firm (turgid)' : fill > 1.42 ? 'Swells and may burst' : 'Swells') : kind === 'plant' ? (gap < -0.1 ? 'Shrinks from the wall (plasmolysed)' : 'Goes limp') : 'Shrinks and wrinkles' }; };
const osmosis = {
  id: 'osmosis', name: 'Osmosis in cells', subject: 'Class 9 and 11', note: 'Sugar solution outside. The cell sap is taken to match 0.3 mol/L. Sizes are a model.', moving: true,
  params: [pick('kind', 'Cell', ['plant', 'red blood'], 'plant'), range('out', 'Sugar outside', 0, 1, 0.01, 'mol/L', 0.6)],
  acts: [['Pure water', () => ({ out: 0 })], ['Same as the cell', () => ({ out: 0.3 })], ['Strong sugar', () => ({ out: 0.9 })]],
  read(p) { const c = cell(p); return [['Water moves', c.way === 'none' ? 'Both ways equally' : c.way === 'in' ? 'Into the cell' : 'Out of the cell'], ['The cell', c.state]]; },
  asks: [['Why do raisins swell in water?', 'There is less sugar outside than inside, so water moves in.', { kind: 'plant', out: 0 }], ['Why does a plant cell not burst in water, though a red blood cell can?', 'The plant cell has a strong wall that pushes back.', { kind: 'red blood', out: 0 }], ['Why does salt keep pickles from going bad?', 'It draws water out of the microbes, so they cannot grow.', { kind: 'plant', out: 0.9 }]],
  draw(p, t) {
    const c = cell(p), sugar = Array.from({ length: Math.round(p.out * 90) }, (_, i) => [30 + rnd(i) * 640, 40 + rnd(i + 300) * 500]).filter(([x, y]) => x < 175 || x > 525 || y < 130 || y > 460).map(([x, y]) => dot(x, y, 8, '#f0a63a', '#b9741a', 1.5)).join('');
    let s = '<rect x="10" y="20" width="680" height="540" rx="14" fill="#dcecfa"/>' + sugar;
    if (p.kind === 'plant') {
      const k = Math.min(1, c.fill), w = 300 * k, h = 290 * k;
      s += box(190, 140, 320, 310, '#e9f6df', '#5d9a4b', 14, 12) + box(350 - w / 2, 295 - h / 2, w, h, '#cfe9bd', '#3c7a3a', 4, 24 + (1 - k) * 90) + box(350 - w * 0.33, 295 - h * 0.31, w * 0.66, h * 0.62, '#bfe0f7', '#7fb0d8', 3, 30) + Array.from({ length: 12 }, (_, i) => { const a = i * 0.5236; return `<ellipse cx="${n1(350 + Math.cos(a) * w * 0.41)}" cy="${n1(295 + Math.sin(a) * h * 0.4)}" rx="13" ry="7.5" fill="#4fa85a" stroke="#2d7a3d" stroke-width="1.5"/>`; }).join('') + dot(350 - w * 0.36, 295 - h * 0.36, 17, '#b48ad0', '#7d57a0', 2);
    } else {
      const R0 = 128 * Math.cbrt(c.fill), wob = c.gap < -0.04 ? clamp(-c.gap * 32, 0, 15) : 0, pts = Array.from({ length: 73 }, (_, i) => { const a = (i / 72) * Math.PI * 2, r = R0 + wob * Math.cos(a * 11); return `${n1(350 + r * Math.cos(a))} ${n1(295 + r * Math.sin(a))}`; });
      s += shape(`M${pts.join('L')}Z`, '#e2574f', '#a92b26', 4) + (c.gap < 0.15 ? dot(350, 295, R0 * 0.45 * clamp(1 - c.gap * 3, 0, 1), '#cc403a') : '');
    }
    s += Array.from({ length: 18 }, (_, i) => dot(300 + rnd(i + 700) * 100, 250 + rnd(i + 800) * 90, 6, '#f0a63a', '#b9741a', 1.2)).join('');
    if (c.way !== 'none') { const many = 8, far = c.way === 'in' ? [230, 130] : [130, 230]; for (let i = 0; i < many; i++) { const a = (i / many) * Math.PI * 2 + 0.2, f = (t * 0.6 + rnd(i)) % 1, r = far[0] + (far[1] - far[0]) * f; s += dot(350 + r * Math.cos(a), 295 + r * Math.sin(a), 9, BLUE, '#fff', 2) + dot(350 + (r - (far[1] > far[0] ? 18 : -18)) * Math.cos(a), 295 + (r - (far[1] > far[0] ? 18 : -18)) * Math.sin(a), 5, BLUE, 'none', 0, 'opacity="0.45"'); } }
    s += [[BLUE, 'Water that moves'], ['#f0a63a', 'Sugar'], ...(p.kind === 'plant' ? [['#5d9a4b', 'Cell wall']] : [])].map(([k, l], i) => dot(732, 80 + i * 40, 10, k) + T(756, 87 + i * 40, l, INK, 19, 'start')).join('');
    const bar = (y, n, v, m, col) => T(720, y, n, INK, 18, 'start') + box(720, y + 12, 240, 24, '#eef2f9', '#c5cfe2', 2, 4) + box(720, y + 12, 240 * clamp(v / m, 0, 1), 24, col, 'none', 0, 4);
    return s + bar(230, 'Sugar outside', p.out, 1, '#f0a63a') + bar(310, 'Matches inside', INSIDE, 1, '#e8c892') + bar(390, 'Water in the cell', c.fill, 1.5, BLUE) + T(350, 592, c.state, GREEN, 23);
  },
};

// ---------- a genetic cross ----------
const TRAITS = { 'pea height': ['T', 'tall', 'short'], 'pea seed colour': ['Y', 'yellow', 'green'], 'pea flower colour': ['P', 'purple', 'white'] };
export function cross(a, b) {
  const boxes = [a[0], a[1]].flatMap((x) => [b[0], b[1]].map((y) => (x < y ? x + y : y + x).replace(/^([a-z])([A-Z])$/, '$2$1'))), n = {};
  for (const g of boxes) n[g] = (n[g] || 0) + 1;
  return { boxes, n, shows: boxes.filter((g) => /[A-Z]/.test(g)).length };
}
const GENES = ['pure dominant', 'mixed', 'pure recessive'], letters = (l, g) => [l + l, l + l.toLowerCase(), l.toLowerCase() + l.toLowerCase()][GENES.indexOf(g)];
const genetics = {
  id: 'genetics', name: 'Crossing pea plants', subject: 'Class 10 heredity', note: 'One gene with a dominant and a recessive form, as Mendel studied.',
  params: [pick('trait', 'Trait', Object.keys(TRAITS), 'pea height'), pick('a', 'First parent', GENES, 'mixed'), pick('b', 'Second parent', GENES, 'mixed'), range('seeds', 'Seeds grown', 4, 400, 4, '', 100)],
  read(p) { const [l, dom, rec] = TRAITS[p.trait], r = cross(letters(l, p.a), letters(l, p.b)); return [['Genes', Object.entries(r.n).map(([g, k]) => `${g} ${k} of 4`).join(', ')], ['Looks', r.shows === 4 ? `All ${dom}` : r.shows ? `${r.shows} ${dom} to ${4 - r.shows} ${rec}` : `All ${rec}`], ['Expected from the seeds', `${(p.seeds * r.shows) / 4} ${dom}, ${(p.seeds * (4 - r.shows)) / 4} ${rec}`]]; },
  asks: [['Two tall plants have a short one among their young. How?', 'Both parents were mixed (Tt). One in four gets t from each.', { trait: 'pea height', a: 'mixed', b: 'mixed' }], ['Cross a pure tall plant with a short one. What do the young look like?', 'All tall, and all of them carry the hidden t.', { trait: 'pea height', a: 'pure dominant', b: 'pure recessive' }]],
  draw(p) {
    const [l, dom, rec] = TRAITS[p.trait], a = letters(l, p.a), b = letters(l, p.b), r = cross(a, b), c = 128, X = 190, Y = 150;
    const look = (g, x, y, z) => { const on = /[A-Z]/.test(g); if (l === 'T') { const h = on ? 62 : 28; return L(x, y + 26 * z, x, y + (26 - h) * z, '#2d7a3d', 5 * z) + Array.from({ length: on ? 4 : 2 }, (_, i) => `<ellipse cx="${n1(x + (i % 2 ? 11 : -11) * z)}" cy="${n1(y + (18 - i * 14) * z)}" rx="${n1(10 * z)}" ry="${n1(5 * z)}" fill="#4fa85a"/>`).join(''); } if (l === 'Y') return dot(x, y, 24 * z, on ? '#f2cf3f' : '#6fb04c', '#5d6b35', 2); return [0, 1, 2, 3, 4].map((i) => dot(x + 14 * z * Math.cos(i * 1.2566 - 1.571), y + 14 * z * Math.sin(i * 1.2566 - 1.571), 11 * z, on ? '#9b5fc0' : '#ffffff', '#6d4a86', 1.5)).join('') + dot(x, y, 7 * z, '#f2cf3f', '#a5793c', 1.5); };
    let s = T(X + c, 60, `Second parent: ${b}`, BLUE, 22) + T(80, Y + c - 40, 'First', RED, 20) + T(80, Y + c - 16, 'parent', RED, 20) + T(80, Y + c + 12, a, RED, 22);
    [0, 1].forEach((i) => { s += T(X + c * (i + 0.5), Y - 22, b[i], BLUE, 34) + T(X - 28, Y + c * (i + 0.5) + 12, a[i], RED, 34); });
    r.boxes.forEach((g, i) => { const x = X + (i % 2) * c, y = Y + Math.floor(i / 2) * c; s += box(x, y, c, c, /[A-Z]/.test(g) ? '#eef6e8' : '#fdf3e0', INK, 3, 0) + look(g, x + c / 2, y + 46, 0.95) + T(x + c / 2, y + 114, g, INK, 26); });
    s += T(750, 60, `From ${p.seeds} seeds, expect`, INK, 22) + [[dom, r.shows, '#4fa85a', l + l], [rec, 4 - r.shows, '#e2a13c', l.toLowerCase().repeat(2)]].map(([n, k, col, g], i) => { const x = 660 + i * 180, h = k * 80; return box(x - 55, 450 - h, 110, Math.max(2, h), col, 'none', 0, 4) + T(x, 436 - h, String((p.seeds * k) / 4), INK, 26) + look(g, x, 500, 0.9) + T(x, 560, cap(n), INK, 20); }).join('') + L(580, 452, 920, 452, INK, 3);
    return s + T(X + c, 452, `${cap(dom)} is dominant: one ${l} is enough to show it`, INK, 18) + T(X + c, 482, 'Real numbers vary by chance', '#5b6a86', 17);
  },
};

// ---------- food tests ----------
const FOODS = { bread: { starch: 1, sugar: 0.15, protein: 0.4, fat: 0 }, potato: { starch: 1, sugar: 0.1, protein: 0, fat: 0 }, 'cooked rice': { starch: 1, sugar: 0, protein: 0.1, fat: 0 }, milk: { starch: 0, sugar: 0.8, protein: 0.7, fat: 0.6 }, 'egg white': { starch: 0, sugar: 0, protein: 1, fat: 0 }, grapes: { starch: 0, sugar: 1, protein: 0, fat: 0 }, groundnuts: { starch: 0.35, sugar: 0, protein: 0.9, fat: 1 }, 'cooking oil': { starch: 0, sugar: 0, protein: 0, fat: 1 } };
export const FOOD_TESTS = { starch: ['Iodine', '#d08a2c', '#1c2352', 'blue-black'], sugar: ['Benedict’s, heated', '#3f8fe0', '#c0451e', 'orange to brick red'], protein: ['Biuret', '#6fb0ee', '#8a4fc0', 'violet'], fat: ['Ethanol, then water', '#eaf2fa', '#ffffff', 'a cloudy white layer'] };
const food = {
  id: 'food', name: 'Food tests', subject: 'Class 6 and 11', note: 'Usual results. Benedict’s test finds reducing sugars, such as glucose, and needs heating.', moving: true,
  params: [pick('food', 'Food', Object.keys(FOODS), 'bread')],
  read(p) { const f = FOODS[p.food]; return Object.keys(FOOD_TESTS).map((k) => [cap(k), f[k] >= 0.6 ? 'Yes' : f[k] > 0.05 ? 'A little' : 'No']); },
  asks: [['Which food has starch, protein and fat together?', 'Groundnuts, of the foods here.', { food: 'groundnuts' }], ['Egg white turns one test violet. What does it hold?', 'Protein.', { food: 'egg white' }]],
  draw(p, t) {
    const f = FOODS[p.food], k = t ? clamp(t / 4, 0, 1) : 1;
    return T(500, 58, `Testing ${p.food}`, INK, 28) + Object.entries(FOOD_TESTS).map(([n, [reagent, from, to, word]], i) => {
      const x = 140 + i * 240, v = f[n], yes = v > 0.05, scale = n === 'sugar' ? ['#3f8fe0', '#5fae5a', '#d9b03a', '#c0451e'] : null, at = v * k, col = !yes ? from : scale ? mix(scale[Math.min(2, Math.floor(at * 3))], scale[Math.min(3, Math.floor(at * 3) + 1)], at * 3 - Math.min(2, Math.floor(at * 3))) : mix(from, to, Math.min(1, at * 1.4));
      const milky = n === 'fat' && yes ? `<rect x="${x - 45}" y="230" width="90" height="${n1(90 * Math.min(1, at + 0.2))}" fill="#ffffff" stroke="#c9d4e8" stroke-width="1.5"/>` : '';
      return tube(x, 110, 96, 330, n === 'fat' ? '#dbe8f5' : col, 0.64, milky) + T(x, 480, reagent, INK, 19) + T(x, 516, yes ? `${cap(n)}: ${v >= 0.6 ? 'yes' : 'a little'}` : `${cap(n)}: no`, yes ? GREEN : '#5b6a86', 22) + T(x, 546, yes ? (n === 'sugar' && v < 0.4 ? 'green' : word) : 'no change', INK, 17);
    }).join('');
  },
};

// ---------- enzymes ----------
export const enzyme = ({ temp, ph }) => { const heat = 2 ** ((temp - 37) / 10), folded = 1 / (1 + Math.exp((temp - 47) / 2.2)), ref = 1 / (1 + Math.exp((37 - 47) / 2.2)); return Math.max(0, (heat * folded) / ref) * Math.exp(-(((ph - 6.8) / 1.3) ** 2)); };
const enzymes = {
  id: 'enzymes', name: 'Enzyme and temperature', subject: 'Class 10 and 11', note: 'A model of amylase from saliva breaking down starch. Real enzymes differ.', moving: true,
  params: [range('temp', 'Temperature', 0, 80, 1, '°C', 37), range('ph', 'pH', 3, 10, 0.1, '', 6.8)],
  read(p) { const r = enzyme(p); return [['Speed, next to 37 °C and pH 6.8', q(r * 100, '%', 0)], ['Starch gone in about', r > 0.02 ? q(3 / r, 'min', 1) : 'Never, in practice'], ['Enzyme', p.temp > 55 ? 'Has lost its shape' : 'Working shape']]; },
  asks: [['Why does it stop above about 55 °C?', 'Heat changes the shape of the enzyme, so starch no longer fits. Cooling does not mend it.', { temp: 65, ph: 6.8 }], ['Is an enzyme destroyed by cold?', 'No. It works slowly, and works again when warmed.', { temp: 5, ph: 6.8 }], ['Why does amylase stop in the stomach?', 'The stomach is too acidic for it.', { temp: 37, ph: 3 }]],
  draw(p, t) {
    const r = enzyme(p), bad = clamp((p.temp - 47) / 12, 0, 1), left = clamp(1 - (t * r) / 12, 0, 1);
    let s = T(230, 60, 'Starch and iodine', INK, 21) + tube(230, 90, 120, 380, mix('#e2a84c', '#1c2352', left), 0.66) + T(230, 520, left > 0.95 ? 'Starch is still there' : left < 0.05 ? 'All of the starch is gone' : 'Starch is going', GREEN, 21);
    const X = 490, Y = 300, e = bad > 0.5;
    s += T(X, 60, 'The enzyme', INK, 21) + (e ? shape(`M${X - 70} ${Y - 40}Q${X - 20} ${Y - 100} ${X + 30} ${Y - 50}Q${X + 96} ${Y - 60} ${X + 70} ${Y + 6}Q${X + 100} ${Y + 80} ${X + 14} ${Y + 66}Q${X - 50} ${Y + 100} ${X - 66} ${Y + 40}Q${X - 110} ${Y} ${X - 70} ${Y - 40}Z`, '#c9b3dd', '#7d57a0', 4) : shape(`M${X - 80} ${Y - 30}Q${X - 80} ${Y - 74} ${X - 36} ${Y - 74}L${X - 22} ${Y - 34}H${X + 22}L${X + 36} ${Y - 74}Q${X + 80} ${Y - 74} ${X + 80} ${Y - 30}V${Y + 30}Q${X + 80} ${Y + 74} ${X + 36} ${Y + 74}H${X - 36}Q${X - 80} ${Y + 74} ${X - 80} ${Y + 30}Z`, '#b9a0d6', '#7d57a0', 4));
    const f = e ? 0 : (t * clamp(r, 0, 1.2) * 0.8) % 1, sy = e ? Y - 150 : Y - 150 + 76 * clamp(f * 2, 0, 1), apart = e ? 0 : clamp((f - 0.55) * 160, 0, 60);
    s += dot(X - 14 - apart, sy - apart * 0.8, 17, '#f0a63a', '#b9741a', 2.5) + dot(X + 14 + apart, sy - apart * 0.8, 17, '#f0a63a', '#b9741a', 2.5) + T(X, 432, e ? 'Starch no longer fits' : 'Starch fits and is cut', INK, 19);
    const g = axes({ x: 690, y: 90, w: 260, h: 370, xMax: 80, yMax: 160, xs: [0, 20, 40, 60, 80], ys: [0, 50, 100, 150], xName: 'Temperature (°C)', yName: 'Speed (%)' });
    return s + g.svg + curve(Array.from({ length: 81 }, (_, i) => g.at(i, enzyme({ temp: i, ph: p.ph }) * 100)), BLUE, 5) + dot(...g.at(p.temp, r * 100), 10, RED, '#fff', 3);
  },
};

export const BIOLOGY = [photosynthesis, osmosis, genetics, enzymes, food];
