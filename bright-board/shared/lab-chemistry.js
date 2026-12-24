// Chemistry experiments. What is seen and every equation is for dilute solutions in a school laboratory.
import { n1, q, BLUE, RED, INK, GREEN, SOFT, L, T, DASH, arrow, curve, range, pick, box, dot, shape, clamp, rnd, mix, GLASS, tube, beaker, bubbles, axes } from './sim-draw.js';
import { ELEMENTS, KINDS } from './elements.js';

const CLEAR = '#e8f1fa', cap = (s) => s[0].toUpperCase() + s.slice(1);

// ---------- pH and indicators ----------
const UNIVERSAL = ['#c81e1e', '#d8302a', '#dd4028', '#ea6c28', '#f3a02a', '#f2c632', '#c9cf3c', '#4fae4a', '#2f9e78', '#2787a6', '#2c67b8', '#3a4fae', '#4a3a9f', '#542c8f', '#5a2282'];
const along = (list, pH) => { const v = clamp(pH, 0, 14), i = Math.min(13, Math.floor(v)); return mix(list[i], list[i + 1], v - i); };
export const INDICATORS = {
  phenolphthalein: { from: 8.2, to: 10, low: '#f3f6fb', high: '#e0338f', names: ['colourless', 'pink'] },
  'methyl orange': { from: 3.1, to: 4.4, low: '#e2412f', high: '#f5c63a', names: ['red', 'yellow'] },
  'bromothymol blue': { from: 6, to: 7.6, low: '#f2cf3f', high: '#2f6fd0', names: ['yellow', 'blue'] },
  litmus: { from: 5, to: 8, low: '#d8465a', high: '#4a62c4', names: ['red', 'blue'] },
};
export function indicatorColour(name, pH) {
  if (name === 'universal') return along(UNIVERSAL, pH);
  const i = INDICATORS[name]; return mix(i.low, i.high, (pH - i.from) / (i.to - i.from));
}
const said = (name, pH) => { if (name === 'universal') return pH < 3 ? 'red' : pH < 5 ? 'orange' : pH < 6.4 ? 'yellow' : pH < 7.6 ? 'green' : pH < 10 ? 'green-blue' : pH < 12 ? 'blue' : 'violet'; const i = INDICATORS[name]; return pH <= i.from ? i.names[0] : pH >= i.to ? i.names[1] : `between ${i.names[0]} and ${i.names[1]}`; };

const HOUSE = { 'lemon juice': 2.3, vinegar: 2.8, 'orange juice': 3.7, 'black coffee': 5, milk: 6.6, 'pure water': 7, 'sea water': 8.1, 'baking soda in water': 8.3, 'soap in water': 9.8, 'lime water': 12.4, 'drain cleaner': 13.8 };
const ph = {
  id: 'ph', name: 'Acids, bases and indicators', subject: 'Class 7 and 10', note: 'Typical values: real food and soap vary.',
  params: [pick('what', 'Test', Object.keys(HOUSE), 'lemon juice')],
  read(p) { const v = HOUSE[p.what]; return [['pH, about', q(v, '', 1)], ['It is', v < 6.9 ? (v < 3 ? 'Strongly acidic' : 'Weakly acidic') : v > 7.1 ? (v > 11 ? 'Strongly alkaline' : 'Weakly alkaline') : 'Neutral'], ['H⁺ ions, next to pure water', v === 7 ? 'The same' : v < 7 ? `${Math.round(10 ** (7 - v)).toLocaleString('en-IN')} times as many` : `1 for every ${Math.round(10 ** (v - 7)).toLocaleString('en-IN')}`]]; },
  asks: [
    ['Which is more acidic: vinegar or orange juice?', 'Vinegar. Its pH is about 1 lower, so it has close to ten times as many hydrogen ions.', { what: 'vinegar' }],
    ['What colour is phenolphthalein in lemon juice?', 'Colourless. It turns pink only above about pH 8.2.', { what: 'lemon juice' }],
    ['Why is milk of magnesia or baking soda used for acidity?', 'They are weak bases. They neutralise some of the acid in the stomach.', { what: 'baking soda in water' }],
  ],
  draw(p) {
    const v = HOUSE[p.what], names = ['universal', 'litmus', 'phenolphthalein', 'methyl orange', 'bromothymol blue'];
    let s = T(500, 48, cap(p.what), INK, 28);
    names.forEach((n, i) => { const x = 130 + i * 185, c = indicatorColour(n, v); s += tube(x, 90, 74, 250, c, 0.66) + T(x, 376, cap(n), INK, 18) + T(x, 402, said(n, v), BLUE, 17); });
    for (let i = 0; i < 140; i++) s += `<rect x="${n1(60 + i * 6.285)}" y="462" width="7" height="44" fill="${along(UNIVERSAL, i / 10)}"/>`;
    for (let i = 0; i <= 14; i++) s += T(60 + i * 62.85, 534, String(i), INK, 18);
    const x = 60 + v * 62.85;
    return s + shape(`M${n1(x)} 458l-13 -20h26z`, INK, INK, 1) + T(clamp(x, 60, 940), 430, `pH ${v}`, INK, 20) + T(60, 570, 'More acidic', RED, 18, 'start') + T(500, 570, 'Neutral', GREEN, 18) + T(940, 570, 'More alkaline', BLUE, 18, 'end');
  },
};

// ---------- titration ----------
// The pH where the charges balance: no rule of thumb, so it is right before, at and after the end point.
export function titrate({ acid, ca, v, cb = 0.1, va = 25 }) {
  const total = va + v, A = (ca * va) / total, Na = (cb * v) / total, Ka = acid.startsWith('ethanoic') ? 1.75e-5 : Infinity;
  let lo = 0, hi = 14;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2, H = 10 ** -m, base = Ka === Infinity ? A : (A * Ka) / (Ka + H); if (Na + H - 1e-14 / H - base > 0) lo = m; else hi = m; }
  return { pH: (lo + hi) / 2, end: (ca * va) / cb };
}
const ACIDS = ['hydrochloric acid', 'ethanoic acid'];
const titration = {
  id: 'titration', name: 'Titration', subject: 'Class 11 and 12', note: '25 mL of acid at 25 °C, with 0.1 mol/L sodium hydroxide in the burette.',
  params: [pick('acid', 'Acid in the flask', ACIDS, 'hydrochloric acid'), pick('ind', 'Indicator', Object.keys(INDICATORS).filter((x) => x !== 'litmus'), 'phenolphthalein'), range('ca', 'Acid strength', 0.05, 0.18, 0.005, 'mol/L', 0.1), range('v', 'Alkali added', 0, 50, 0.05, 'mL', 0)],
  acts: [['1 drop', (p) => ({ v: p.v + 0.05 })], ['1 mL', (p) => ({ v: p.v + 1 })], ['5 mL', (p) => ({ v: p.v + 5 })], ['Fill again', () => ({ v: 0 })]],
  read(p) { const r = titrate(p); return [['pH in the flask', q(r.pH, '', 2)], ['Colour', cap(said(p.ind, r.pH))], ['Neutralised at', q(r.end, 'mL', 2)]]; },
  asks: [
    ['What volume of alkali neutralises 25 mL of acid of the same strength?', '25 mL. One HCl reacts with one NaOH, so equal strengths need equal volumes.', { acid: 'hydrochloric acid', ca: 0.1, v: 25 }],
    ['Why is methyl orange a poor choice for ethanoic acid?', 'It has turned yellow by pH 4.4, long before the end point, which is near pH 8.7.', { acid: 'ethanoic acid', ind: 'methyl orange', ca: 0.1, v: 14 }],
    ['How much does one drop matter near the end point?', 'A great deal. Within a drop or two the pH jumps by several units, so add it drop by drop.', { acid: 'hydrochloric acid', ca: 0.1, v: 24.95, ind: 'phenolphthalein' }],
  ],
  draw(p) {
    const r = titrate(p), c = indicatorColour(p.ind, r.pH), full = p.v / 50, y0 = 40 + full * 250, lvl = 505 - 46 - p.v * 0.75;
    let s = L(70, 30, 70, 545, '#5b6a86', 9) + box(30, 545, 330, 14, '#5b6a86', 'none', 0, 4) + L(70, 150, 200, 150, '#5b6a86', 8);
    s += box(186, y0, 28, 290 - y0 + 0.01, CLEAR, 'none', 0, 0) + shape('M186 26V290H214V26', 'none', GLASS, 3) + Array.from({ length: 11 }, (_, i) => L(200, 40 + i * 25, 214, 40 + i * 25, INK, 1.5) + (i % 2 ? '' : T(222, 46 + i * 25, String(i * 5), INK, 15, 'start'))).join('');
    s += box(182, 290, 36, 16, '#c9d4e8', GLASS, 2, 3) + L(200, 306, 200, 334, GLASS, 6) + (p.v < 50 ? shape('M200 340q-6 11 0 15q6 -4 0 -15z', '#bcd6f2', '#7f9fcb', 1.5) : '');
    const half = (y) => clamp(18 + (y - 405) * 0.93, 18, 100), w = half(lvl);
    s += shape(`M${n1(200 - w)} ${n1(lvl)}L108 496Q104 510 118 512H282Q296 510 292 496L${n1(200 + w)} ${n1(lvl)}Z`, c, 'none', 0) + shape('M182 368V405L104 494Q100 512 118 512H282Q300 512 296 494L218 405V368M174 368H226', 'none', GLASS, 4) + box(100, 518, 200, 10, '#fff', '#c5cfe2', 2, 2) + T(200, 590, `${p.v.toFixed(2)} mL added`, INK, 19);
    const g = axes({ x: 480, y: 70, w: 460, h: 420, xMax: 50, yMax: 14, xs: [0, 10, 20, 30, 40, 50], ys: [0, 2, 4, 6, 8, 10, 12, 14], xName: 'Alkali added (mL)', yName: 'pH' }), i = INDICATORS[p.ind];
    const [, ya] = g.at(0, i.to), [, yb] = g.at(0, i.from), [ex] = g.at(clamp(r.end, 0, 50), 0);
    s += g.svg + `<rect x="480" y="${n1(ya)}" width="460" height="${n1(yb - ya)}" fill="${i.high}" opacity="0.18"/>` + T(934, (ya + yb) / 2 + 6, 'Indicator changes', INK, 15, 'end') + (r.end <= 50 ? L(ex, 70, ex, 490, SOFT, 2, DASH) : '');
    s += curve(Array.from({ length: 251 }, (_, k) => g.at(k / 5, titrate({ ...p, v: k / 5 }).pH)).slice(0, Math.max(2, Math.ceil(p.v * 5) + 1)), BLUE, 4) + dot(...g.at(p.v, r.pH), 9, RED, '#fff', 3);
    return s;
  },
};

// ---------- mixing two solutions ----------
const none = (why) => ({ see: 'No change', why });
const ppt = (colour, name, eq, see, extra = {}) => ({ solid: colour, see: see || `A ${name} solid forms`, eq, kind: 'Precipitation', ...extra });
const SOL = { 'copper(II) sulfate': '#4f9be6', 'iron(II) sulfate': '#cfe6c4', 'iron(III) chloride': '#e0a13c', 'silver nitrate': CLEAR, 'lead(II) nitrate': CLEAR, 'barium chloride': CLEAR, 'sodium hydrogencarbonate': CLEAR };
const ADD = ['sodium hydroxide', 'sodium chloride', 'potassium iodide', 'sodium sulfate', 'sodium carbonate', 'hydrochloric acid'];
const SAME = 'Every ion stays dissolved: no new solid, gas or water.';
export const MIXES = {
  'copper(II) sulfate': [ppt('#5aa9ee', 'pale blue', 'CuSO₄ + 2NaOH → Cu(OH)₂↓ + Na₂SO₄'), none(SAME), ppt('#efe6d8', 'white', '2CuSO₄ + 4KI → 2CuI↓ + I₂ + 2K₂SO₄', 'It turns brown, with an off-white solid', { liquid: '#a8642a', kind: 'Redox' }), none(SAME), ppt('#6fc0b8', 'blue-green', '2CuSO₄ + 2Na₂CO₃ + H₂O → Cu₂(OH)₂CO₃↓ + 2Na₂SO₄ + CO₂↑', 'A blue-green solid and a few bubbles', { gas: 5 }), none(SAME)],
  'iron(II) sulfate': [ppt('#6f8f6a', 'dirty green', 'FeSO₄ + 2NaOH → Fe(OH)₂↓ + Na₂SO₄', 'A dirty green solid; it browns at the top in air'), none(SAME), none(SAME), none(SAME), ppt('#b5c4a4', 'pale green', 'FeSO₄ + Na₂CO₃ → FeCO₃↓ + Na₂SO₄'), none(SAME)],
  'iron(III) chloride': [ppt('#a4501f', 'red-brown', 'FeCl₃ + 3NaOH → Fe(OH)₃↓ + 3NaCl'), none(SAME), { see: 'It turns dark brown: iodine forms', eq: '2FeCl₃ + 2KI → 2FeCl₂ + I₂ + 2KCl', kind: 'Redox', liquid: '#7a3f16' }, none(SAME), ppt('#a4501f', 'red-brown', '2FeCl₃ + 3Na₂CO₃ + 3H₂O → 2Fe(OH)₃↓ + 6NaCl + 3CO₂↑', 'A red-brown solid, and bubbles', { gas: 14 }), none(SAME)],
  'silver nitrate': [ppt('#6b4a33', 'brown', '2AgNO₃ + 2NaOH → Ag₂O↓ + 2NaNO₃ + H₂O'), ppt('#ffffff', 'white', 'AgNO₃ + NaCl → AgCl↓ + NaNO₃', 'A white solid; it darkens in light'), ppt('#efe08a', 'pale yellow', 'AgNO₃ + KI → AgI↓ + KNO₃'), ppt('#ffffff', 'white', '2AgNO₃ + Na₂SO₄ → Ag₂SO₄↓ + 2NaNO₃', 'A little white solid: it is slightly soluble', { little: true }), ppt('#f3ecc0', 'cream', '2AgNO₃ + Na₂CO₃ → Ag₂CO₃↓ + 2NaNO₃'), ppt('#ffffff', 'white', 'AgNO₃ + HCl → AgCl↓ + HNO₃', 'A white solid; it darkens in light')],
  'lead(II) nitrate': [ppt('#ffffff', 'white', 'Pb(NO₃)₂ + 2NaOH → Pb(OH)₂↓ + 2NaNO₃', 'A white solid; it dissolves in more alkali'), ppt('#ffffff', 'white', 'Pb(NO₃)₂ + 2NaCl → PbCl₂↓ + 2NaNO₃', 'A white solid; it dissolves when hot'), ppt('#f7cf1d', 'bright yellow', 'Pb(NO₃)₂ + 2KI → PbI₂↓ + 2KNO₃'), ppt('#ffffff', 'white', 'Pb(NO₃)₂ + Na₂SO₄ → PbSO₄↓ + 2NaNO₃'), ppt('#ffffff', 'white', 'Pb(NO₃)₂ + Na₂CO₃ → PbCO₃↓ + 2NaNO₃'), ppt('#ffffff', 'white', 'Pb(NO₃)₂ + 2HCl → PbCl₂↓ + 2HNO₃', 'A white solid; it dissolves when hot')],
  'barium chloride': [none('Barium hydroxide dissolves, so nothing is seen in dilute solution.'), none(SAME), none(SAME), ppt('#ffffff', 'white', 'BaCl₂ + Na₂SO₄ → BaSO₄↓ + 2NaCl'), ppt('#ffffff', 'white', 'BaCl₂ + Na₂CO₃ → BaCO₃↓ + 2NaCl'), none(SAME)],
  'sodium hydrogencarbonate': [{ see: 'Nothing to see, though it reacts', eq: 'NaHCO₃ + NaOH → Na₂CO₃ + H₂O', kind: 'Neutralisation' }, none(SAME), none(SAME), none(SAME), none(SAME), { see: 'It fizzes: carbon dioxide', eq: 'NaHCO₃ + HCl → NaCl + H₂O + CO₂↑', kind: 'Acid with a carbonate', gas: 26 }],
};
const mixing = {
  id: 'mixing', name: 'Mix two solutions', subject: 'Class 10 reactions', note: 'Dilute solutions at room temperature. Lead, silver and barium salts are poisonous: here they can be tried safely.', moving: true,
  params: [pick('a', 'Take', Object.keys(SOL), 'lead(II) nitrate'), pick('b', 'Add', ADD, 'potassium iodide')],
  read(p) { const r = MIXES[p.a][ADD.indexOf(p.b)]; return [['You see', r.see], ['Why', r.eq || r.why], ...(r.kind ? [['Kind of reaction', r.kind]] : [])]; },
  asks: [
    ['Two clear liquids can make a bright yellow solid. Which?', 'Lead(II) nitrate and potassium iodide. The yellow solid is lead(II) iodide.', { a: 'lead(II) nitrate', b: 'potassium iodide' }],
    ['How do you test for a sulfate?', 'Add barium chloride. A sulfate gives a white solid, barium sulfate.', { a: 'barium chloride', b: 'sodium sulfate' }],
    ['How can sodium hydroxide tell iron(II) from iron(III)?', 'Iron(II) gives a dirty green solid, iron(III) a red-brown one.', { a: 'iron(III) chloride', b: 'sodium hydroxide' }],
  ],
  draw(p, t) {
    const r = MIXES[p.a][ADD.indexOf(p.b)], k = clamp((t - 0.6) / 4, 0, 1), start = t ? k : 1, liquid = r.liquid || (r.solid ? mix(SOL[p.a], CLEAR, r.eq.includes('Cu') || r.eq.includes('Fe') ? 0.8 : 0) : SOL[p.a]);
    let s = tube(150, 90, 84, 330, SOL[p.a], 0.52) + T(150, 462, cap(p.a), INK, 19) + tube(370, 90, 84, 330, CLEAR, 0.52) + T(370, 462, cap(p.b), INK, 19) + T(260, 270, '+', INK, 44) + arrow(470, 262, 560, 262, INK, 5);
    let inside = '';
    if (r.solid) { const deep = (r.little ? 14 : 46) * start; inside += Array.from({ length: r.little ? 14 : 60 }, (_, i) => { const y0 = 225 + rnd(i) * 180, y = Math.min(436 - rnd(i + 5) * deep, y0 + start * 210 * (0.5 + rnd(i + 3))); return dot(697 + rnd(i + 9) * 86, y, 5 + 4 * rnd(i + 2), r.solid, mix(r.solid, '#5b6a86', 0.35), 1.2, `opacity="${n1(clamp(start * 4, 0, 1))}"`); }).join(''); if (deep > 6) inside += shape(`M691 ${n1(436 - deep)}Q740 ${n1(428 - deep)} 789 ${n1(436 - deep)}V438A49 49 0 0 1 691 438Z`, r.solid, mix(r.solid, '#5b6a86', 0.35), 1.5); }
    if (r.gas) inside += bubbles(700, 780, 196, 440, r.gas, t, 110, 7);
    s += tube(740, 90, 104, 400, mix(SOL[p.a], liquid, start), 0.73, inside);
    return s + T(740, 540, r.see, r.see === 'No change' ? '#5b6a86' : GREEN, 21) + (r.eq ? T(500, 588, r.eq, INK, 21) : '');
  },
};

// ---------- metals and the reactivity series ----------
const SERIES = ['potassium', 'sodium', 'calcium', 'magnesium', 'aluminium', 'zinc', 'iron', 'lead', '(hydrogen)', 'copper', 'silver', 'gold'];
const METALS = { magnesium: ['Mg', 2, '#c9ced6'], zinc: ['Zn', 2, '#a9b4c0'], iron: ['Fe', 2, '#8d8f96'], copper: ['Cu', 2, '#c8743c'], silver: ['Ag', 1, '#dfe3ea'] };
const BATHS = { 'hydrochloric acid': '(hydrogen)', 'magnesium sulfate': 'magnesium', 'zinc sulfate': 'zinc', 'iron(II) sulfate': 'iron', 'copper(II) sulfate': 'copper', 'silver nitrate': 'silver' };
const ION = { magnesium: CLEAR, zinc: CLEAR, iron: '#cfe6c4', copper: '#4f9be6', silver: CLEAR, '(hydrogen)': CLEAR };
export function displace(metal, bath) {
  const out = BATHS[bath], goes = SERIES.indexOf(metal) < SERIES.indexOf(out), [m, val] = METALS[metal];
  if (!goes) return { goes, out };
  if (out === '(hydrogen)') return { goes, out, eq: `${m} + 2HCl → ${m}Cl₂ + H₂↑` };
  const [o] = METALS[out];
  if (out === 'silver') return { goes, out, eq: `${m} + 2AgNO₃ → ${m}(NO₃)₂ + 2Ag` };
  return { goes, out, eq: val === 2 ? `${m} + ${o}SO₄ → ${m}SO₄ + ${o}` : '' };
}
const metals = {
  id: 'metals', name: 'Metals and the reactivity series', subject: 'Class 10 metals', note: 'Clean metal in a dilute solution. Side reactions with water are left out.', moving: true,
  params: [pick('metal', 'Metal', Object.keys(METALS), 'zinc'), pick('bath', 'Put it in', Object.keys(BATHS), 'copper(II) sulfate')],
  read(p) { const r = displace(p.metal, p.bath); return [['You see', !r.goes ? 'No reaction' : r.out === '(hydrogen)' ? `Bubbles of hydrogen, ${p.metal === 'magnesium' ? 'very fast' : p.metal === 'zinc' ? 'steadily' : 'slowly'}` : `${cap(r.out)} coats the ${p.metal}`], ['Why', r.goes ? r.eq : p.metal === r.out ? 'It is the same metal' : `${cap(p.metal)} is less reactive than ${r.out.replace(/[()]/g, '')}`]]; },
  asks: [
    ['What happens to an iron nail in copper sulfate?', 'It gets a brown coat of copper and the blue fades, because iron is more reactive.', { metal: 'iron', bath: 'copper(II) sulfate' }],
    ['Will copper give hydrogen from dilute acid?', 'No. Copper is below hydrogen in the series.', { metal: 'copper', bath: 'hydrochloric acid' }],
    ['Copper in silver nitrate: what colour does the liquid turn?', 'Blue. Copper goes into solution, and silver grows on the metal.', { metal: 'copper', bath: 'silver nitrate' }],
  ],
  draw(p, t) {
    const r = displace(p.metal, p.bath), k = r.goes ? (t ? clamp(t / 9, 0, 1) : 0.6) : 0, colour = mix(ION[r.out], ION[p.metal] === CLEAR ? '#dfeaf6' : ION[p.metal], k * 0.9), body = METALS[p.metal][2];
    let inside = box(300, 120, 60, 330, body, mix(body, '#20304f', 0.4), 2, 5);
    if (r.goes && r.out !== '(hydrogen)') { const c = METALS[r.out][2]; inside += Array.from({ length: Math.round(150 * k) }, (_, i) => dot(294 + rnd(i) * 72, 236 + rnd(i + 40) * 212, 4 + 6 * rnd(i + 80), c, mix(c, '#20304f', 0.35), 1)).join(''); }
    if (r.goes && r.out === '(hydrogen)') inside += bubbles(270, 390, 210, 450, { magnesium: 60, zinc: 26, iron: 9 }[p.metal], t, p.metal === 'magnesium' ? 190 : 100, 6);
    let s = beaker(170, 130, 320, 360, colour, 0.8, inside) + T(330, 532, `${cap(p.metal)} in ${p.bath}`, INK, 21);
    if (r.eq) s += T(330, 572, r.eq, GREEN, 21);
    s += T(760, 58, 'Reactivity series', INK, 20) + SERIES.map((m, i) => { const mine = m === p.metal, other = m === r.out; return box(650, 76 + i * 38, 220, 34, mine ? BLUE : other ? '#ffe3b0' : '#fff', mine ? BLUE : '#c5cfe2', 2, 6) + T(760, 100 + i * 38, m, mine ? '#fff' : INK, 18); }).join('');
    return s + arrow(910, 520, 910, 90, RED, 4) + T(910, 556, 'More reactive', RED, 17);
  },
};

// ---------- electrolysis ----------
const FARADAY = 96485, MOLAR = 24.47; // C/mol; litres of a gas at 25 °C and 1 atmosphere
export const CELLS = {
  'water with a little acid': { minus: ['Hydrogen', 'gas', 2, '2H⁺ + 2e⁻ → H₂'], plus: ['Oxygen', 'gas', 4, '2H₂O → O₂ + 4H⁺ + 4e⁻'], colour: CLEAR },
  'salt water': { minus: ['Hydrogen', 'gas', 2, '2H₂O + 2e⁻ → H₂ + 2OH⁻'], plus: ['Chlorine', 'gas', 2, '2Cl⁻ → Cl₂ + 2e⁻'], colour: CLEAR },
  'copper sulfate, carbon rods': { minus: ['Copper', 63.546, 2, 'Cu²⁺ + 2e⁻ → Cu'], plus: ['Oxygen', 'gas', 4, '2H₂O → O₂ + 4H⁺ + 4e⁻'], colour: '#4f9be6', fades: true },
  'copper sulfate, copper rods': { minus: ['Copper', 63.546, 2, 'Cu²⁺ + 2e⁻ → Cu'], plus: ['Copper dissolves', -63.546, 2, 'Cu → Cu²⁺ + 2e⁻'], colour: '#4f9be6', copper: true },
};
export const made = ([, what, electrons], amps, minutes) => { const mol = (amps * minutes * 60) / FARADAY / electrons; return what === 'gas' ? { mL: mol * MOLAR * 1000 } : { g: mol * what }; };
const amount = (e, p) => { const m = made(e, p.amps, p.min); return m.mL !== undefined ? `${e[0]}, ${q(m.mL, 'mL', 1)}` : `${e[0]}, ${q(Math.abs(m.g), 'g', 3)}`; };
const electrolysis = {
  id: 'electrolysis', name: 'Electrolysis', subject: 'Class 10 and 12', note: 'Gas volumes at 25 °C, all of it collected. Some oxygen also forms in weak salt water.', moving: true,
  params: [pick('cell', 'In the cell', Object.keys(CELLS), 'water with a little acid'), range('amps', 'Current', 0, 2, 0.05, 'A', 0.5), range('min', 'Time passed', 0, 60, 1, 'min', 20)],
  read(p) { const c = CELLS[p.cell]; return [['At the cathode (−)', amount(c.minus, p)], ['At the anode (+)', amount(c.plus, p)], ['Charge passed', q(p.amps * p.min * 60, 'C', 0)]]; },
  asks: [
    ['How much hydrogen is there for each part of oxygen from water?', 'Twice as much. Water is H₂O, and each oxygen molecule needs four electrons, each hydrogen only two.', { cell: 'water with a little acid', amps: 1, min: 30 }],
    ['How is copper made pure?', 'Impure copper is the anode. It dissolves, and pure copper is laid down on the cathode.', { cell: 'copper sulfate, copper rods', amps: 1.5, min: 60 }],
    ['What happens if the current is doubled?', 'Twice as much is made in the same time: the amount follows the charge.', { cell: 'water with a little acid', amps: 2, min: 30 }],
  ],
  draw(p, t) {
    const c = CELLS[p.cell], on = p.amps > 0, sides = [[360, c.minus, '−', 'Cathode'], [640, c.plus, '+', 'Anode']], colour = c.fades ? mix(c.colour, CLEAR, clamp((p.amps * p.min) / 160, 0, 0.8)) : c.colour;
    let inside = '';
    sides.forEach(([x, e], i) => {
      const m = made(e, p.amps, p.min), rod = c.copper || (i === 0 && e[1] !== 'gas' && p.min > 0) ? '#c8743c' : '#4b5261', wide = c.copper ? 15 + (i ? -1 : 1) * clamp(Math.abs(m.g || 0) * 6, 0, 11) : 13;
      if (e[1] === 'gas') {
        const fill = clamp((m.mL / 900) * 235, 0, 235);
        inside += box(x - 42, 130, 84, 290, colour, 'none', 0, 8) + box(x - 42, 130, 84, fill, '#ffffff', 'none', 0, 8);
        if (on) inside += bubbles(x - 26, x + 26, 134 + fill, 470, e[2] === 4 ? p.amps * 9 : p.amps * 18, t, 80, 5, i * 200);
        inside += shape(`M${x - 42} 422V142Q${x - 42} 130 ${x - 30} 130H${x + 30}Q${x + 42} 130 ${x + 42} 142V422`, 'none', GLASS, 3.5) + (m.mL >= 1 ? T(x, Math.max(158, 122 + fill), q(m.mL, 'mL', 0), INK, 17) : '');
        inside += box(x - wide / 2, 400, wide, 150, rod, 'none', 0, 3);
      } else inside += box(x - wide / 2 - 6, 230, wide + 12, 320, rod, mix(rod, '#20304f', 0.4), 2, 3) + (i === 0 && on ? Array.from({ length: Math.round(clamp(p.amps * p.min, 0, 60)) }, (_, k) => dot(x - wide / 2 - 7 + rnd(k) * (wide + 14), 260 + rnd(k + 30) * 270, 4 + 3 * rnd(k + 60), '#c8743c', '#8a4a20', 1)).join('') : '');
    });
    let s = beaker(230, 180, 540, 330, colour, 0.84, inside);
    // The battery: its long thin line is +, its short thick one −, and each rod is wired to the pole it is named for.
    s += curve([[360, 550], [360, 572], [120, 572], [120, 334]], INK, 4) + curve([[640, 550], [640, 572], [880, 572], [880, 334]], INK, 4) + curve([[120, 286], [120, 50], [485, 50]], INK, 4) + curve([[880, 286], [880, 50], [515, 50]], INK, 4) + L(485, 34, 485, 66, INK, 10) + L(515, 18, 515, 82, INK, 4) + T(460, 34, '−', INK, 26) + T(540, 34, '+', INK, 26);
    s += dot(120, 310, 24, '#fff', BLUE, 4) + T(120, 317, 'A', BLUE, 22) + dot(880, 310, 24, on ? '#ffe28a' : '#fff', INK, 4) + shape('M863 293L897 327M897 293L863 327', 'none', INK, 3);
    return s + T(255, 160, `${sides[0][3]} (−)`, BLUE, 19, 'middle') + T(745, 160, `${sides[1][3]} (+)`, RED, 19, 'middle') + T(180, 598, c.minus[3], BLUE, 18, 'middle') + T(800, 598, c.plus[3], RED, 18, 'middle');
  },
};

// ---------- flame tests ----------
const FLAMES = { 'no salt': ['', '#5a9bff', 'pale blue'], lithium: ['Li⁺', '#d9203f', 'crimson red'], sodium: ['Na⁺', '#ffb31a', 'golden yellow'], potassium: ['K⁺', '#b48af0', 'lilac'], calcium: ['Ca²⁺', '#f0632d', 'orange-red'], strontium: ['Sr²⁺', '#e3182c', 'bright red'], barium: ['Ba²⁺', '#9fdc6a', 'apple green'], copper: ['Cu²⁺', '#1fb89a', 'blue-green'] };
const flame = {
  id: 'flame', name: 'Flame tests', subject: 'Class 11 and 12', note: 'Colours as seen by eye. A trace of sodium hides the others.', moving: true,
  params: [pick('salt', 'Salt on the wire', Object.keys(FLAMES), 'copper')],
  read(p) { const f = FLAMES[p.salt]; return [['Flame', cap(f[2])], ['Ion', f[0] || 'None'], ['Why', f[0] ? 'Hot electrons fall back and give out light of their own colours' : 'A clean wire does not colour the flame']]; },
  asks: [['Which metals give fireworks their red?', 'Mostly strontium. Lithium is red too.', { salt: 'strontium' }], ['A flame is golden yellow. Which ion is it?', 'Sodium. It is so bright that potassium is looked at through blue glass.', { salt: 'sodium' }]],
  draw(p, t) {
    const c = FLAMES[p.salt][1], w = 8 * Math.sin(t * 9) + 5 * Math.sin(t * 14.3), h = 6 * Math.sin(t * 11), f = (k, col, o) => shape(`M${n1(500 - 62 * k)} 400C${n1(500 - 96 * k)} ${n1(400 - 120 * k)} ${n1(500 - 34 * k + w * k)} ${n1(400 - 190 * k)} ${n1(500 + w * k)} ${n1(400 - 330 * k - h)}C${n1(500 + 34 * k + w * k)} ${n1(400 - 190 * k)} ${n1(500 + 96 * k)} ${n1(400 - 120 * k)} ${n1(500 + 62 * k)} 400Z`, col, 'none', 0, `opacity="${o}"`);
    return `<rect x="-1000" y="-600" width="3000" height="1800" fill="#131b30"/>` + f(1, c, 0.85) + f(0.66, mix(c, '#ffffff', 0.35), 0.7) + f(0.4, '#8fc0ff', 0.75) + box(455, 400, 90, 130, '#8d99ae', '#5b6a86', 3, 6) + box(480, 455, 40, 26, '#131b30', '#5b6a86', 2, 13) + box(390, 528, 220, 26, '#6d7a92', '#4a5672', 3, 8) + curve([[545, 505], [640, 505], [760, 545]], '#c98a4a', 14) + L(930, 210, 640, 236, '#7b5b3a', 16) + L(640, 236, 520, 246, '#d9dee8', 4) + dot(514, 247, 9, 'none', '#d9dee8', 4) + dot(514, 247, 6, c) + T(500, 592, `${p.salt === 'no salt' ? 'Clean wire' : cap(p.salt)}: ${FLAMES[p.salt][2]}`, '#fff', 24);
  },
};

// ---------- build an atom ----------
const STABLE = ['1 2', '3 4', '6 7', '9', '10 11', '12 13', '14 15', '16 17 18', '19', '20 21 22', '23', '24 25 26', '27', '28 29 30', '31', '32 33 34 36', '35 37', '36 38 40', '39 41', '40 42 43 44 46 48'].map((s) => s.split(' ').map(Number));
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹', sup = (n) => String(n).replace(/\d/g, (d) => SUP[d]);
export const charge = (n) => (n ? `${Math.abs(n) > 1 ? sup(Math.abs(n)) : ''}${n > 0 ? '⁺' : '⁻'}` : '');
const simpleShells = (e) => { const out = []; for (const c of [2, 8, 8, 18]) { if (e <= 0) break; out.push(Math.min(c, e)); e -= c; } return out; };
const atom = {
  id: 'atom', name: 'Build an atom', subject: 'Class 9 and 11', note: 'Electrons are drawn on rings to count them. Real electrons have no such paths, and the nucleus is far smaller.',
  params: [range('z', 'Protons', 1, 20, 1, '', 11), range('n', 'Neutrons', 0, 28, 1, '', 12), range('e', 'Electrons', 0, 20, 1, '', 11)],
  acts: [['Make it neutral', (p) => ({ e: p.z })], ['Common isotope', (p) => ({ n: Math.round(ELEMENTS[p.z - 1].mass) - p.z })]],
  read(p) { const el = ELEMENTS[p.z - 1], c = p.z - p.e, A = p.z + p.n; return [['Element', `${el.name} (${el.symbol}${charge(c)})`], ['Mass number', String(A)], ['Charge', c ? `${c > 0 ? '+' : '−'}${Math.abs(c)}: an ion` : 'Neutral'], ['Nucleus', STABLE[p.z - 1].includes(A) ? 'Stable' : 'Not stable']]; },
  asks: [
    ['What makes it a different element: protons, neutrons or electrons?', 'Only the number of protons.', { z: 12, n: 12, e: 12 }],
    ['How does sodium become Na⁺?', 'It loses the one electron in its outer shell, and is left with a full shell of 8.', { z: 11, n: 12, e: 10 }],
    ['What is an isotope?', 'The same element with a different number of neutrons, such as carbon-12 and carbon-14.', { z: 6, n: 8, e: 6 }],
  ],
  draw(p) {
    const sh = simpleShells(p.e), A = p.z + p.n, el = ELEMENTS[p.z - 1], c = p.z - p.e;
    let s = sh.map((n, i) => { const r = 120 + i * 48; return dot(390, 300, r, 'none', SOFT, 2) + Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2 - Math.PI / 2; return dot(390 + r * Math.cos(a), 300 + r * Math.sin(a), 11, BLUE, '#fff', 2) + T(390 + r * Math.cos(a), 306 + r * Math.sin(a), '−', '#fff', 18); }).join(''); }).join('');
    // Protons and neutrons packed from the middle out, and mixed.
    const kinds = Array.from({ length: A }, (_, i) => i).sort((a, b) => rnd(a) - rnd(b)), size = clamp(118 / Math.sqrt(A + 1), 13, 22);
    s += Array.from({ length: A }, (_, i) => { const r = size * 0.92 * Math.sqrt(i), a = i * 2.39996, pro = kinds[i] < p.z, x = 390 + r * Math.cos(a), y = 300 + r * Math.sin(a); return dot(x, y, size, pro ? RED : '#9aa7bd', '#fff', 2) + (pro ? T(x, y + size * 0.4, '+', '#fff', size * 1.25) : ''); }).reverse().join('');
    s += box(740, 60, 200, 210, '#fff', BLUE, 4, 14) + T(760, 104, String(p.z), INK, 26, 'start') + T(840, 180, `${el.symbol}${charge(c)}`, BLUE, 66) + T(840, 218, el.name, INK, 21) + T(840, 248, `Mass number ${A}`, INK, 17);
    s += [[RED, `Protons ${p.z}`], ['#9aa7bd', `Neutrons ${p.n}`], [BLUE, `Electrons ${p.e}`]].map(([k, l], i) => dot(762, 326 + i * 42, 12, k) + T(786, 333 + i * 42, l, INK, 20, 'start')).join('');
    return s + T(740, 482, `Shells: ${sh.join(', ') || 'none'}`, INK, 20, 'start') + (p.e === 0 ? '' : T(740, 516, [2, 10, 18].includes(p.e) ? 'The outer shell is full' : `Outer electrons: ${sh.at(-1)}`, GREEN, 18, 'start'));
  },
};

// ---------- the periodic table ----------
const CW = 53, CH = 48, X0 = 24, Y0 = 26, rowY = (r) => Y0 + (r - 1) * CH + (r > 7 ? -14 : 0);
const elements = {
  id: 'elements', name: 'Periodic table', subject: 'Class 8 to 12', note: 'Atomic masses: IUPAC abridged values. In brackets, the mass number of a long-lived isotope.',
  params: [range('z', 'Atomic number', 1, 118, 1, '', 26)],
  read(p) { const e = ELEMENTS[p.z - 1]; return [['Element', `${e.name} (${e.symbol})`], ['Atomic mass', e.mass], ['Group and period', `${e.group ? `Group ${e.group}` : e.kind}, period ${e.period}`], ['Electrons in shells', e.shells.join(', ')]]; },
  asks: [['Which elements are in the same group as sodium, and why?', 'Lithium, potassium, rubidium, caesium and francium. Each has one outer electron, so they react alike.', { z: 11 }], ['Which metal is liquid at room temperature?', 'Mercury.', { z: 80 }], ['Which non-metal is liquid at room temperature?', 'Bromine.', { z: 35 }]],
  drag(p, x, y) { const c = Math.floor((x - X0) / CW) + 1, r = [1, 2, 3, 4, 5, 6, 7, 9, 10].find((k) => y >= rowY(k) && y < rowY(k) + CH), e = ELEMENTS.find((v) => v.column === c && v.row === r); return e ? { z: e.z } : {}; },
  draw(p) {
    const sel = ELEMENTS[p.z - 1];
    let s = ELEMENTS.map((e) => { const x = X0 + (e.column - 1) * CW, y = rowY(e.row), on = e.z === p.z; return box(x + 1.5, y + 1.5, CW - 3, CH - 3, on ? BLUE : KINDS[e.kind], on ? BLUE : '#ffffff', 1, 4) + T(x + 6, y + 15, String(e.z), on ? '#fff' : INK, 11, 'start') + T(x + CW / 2, y + 36, e.symbol, on ? '#fff' : INK, 20); }).join('');
    for (let g = 1; g <= 18; g++) s += T(X0 + (g - 0.5) * CW, 18, String(g), '#5b6a86', 13);
    s += box(X0 + 2 * CW + 14, Y0 + 4, 9 * CW + 14, 2.8 * CH, '#fff', '#c5cfe2', 2, 10) + T(X0 + 2 * CW + 34, Y0 + 84, sel.symbol, BLUE, 74, 'start') + T(X0 + 2 * CW + 34, Y0 + 118, `${sel.z}`, INK, 20, 'start') + T(X0 + 5 * CW, Y0 + 46, sel.name, INK, 28, 'start') + T(X0 + 5 * CW, Y0 + 78, `Atomic mass ${sel.mass}`, INK, 19, 'start') + T(X0 + 5 * CW, Y0 + 106, sel.kind, INK, 19, 'start');
    return s + T(X0 + 2.5 * CW, rowY(6) + 30, '57–71', INK, 13) + T(X0 + 2.5 * CW, rowY(7) + 30, '89–103', INK, 13) + Object.entries(KINDS).map(([k, c], i) => box(X0 + (i % 5) * 190, 514 + Math.floor(i / 5) * 36, 22, 22, c, '#9fb0cc', 1, 4) + T(X0 + 30 + (i % 5) * 190, 532 + Math.floor(i / 5) * 36, k, INK, 16, 'start')).join('');
  },
};

// ---------- balance an equation ----------
export const EQUATIONS = {
  'Hydrogen burns': [['H₂', 'O₂'], ['H₂O'], [2, 1, 2]],
  'Methane burns': [['CH₄', 'O₂'], ['CO₂', 'H₂O'], [1, 2, 1, 2]],
  'Making ammonia': [['N₂', 'H₂'], ['NH₃'], [1, 3, 2]],
  'Iron rusts': [['Fe', 'O₂'], ['Fe₂O₃'], [4, 3, 2]],
  'Magnesium and acid': [['Mg', 'HCl'], ['MgCl₂', 'H₂'], [1, 2, 1, 1]],
  'Photosynthesis': [['CO₂', 'H₂O'], ['C₆H₁₂O₆', 'O₂'], [6, 6, 1, 6]],
  'Aluminium and oxygen': [['Al', 'O₂'], ['Al₂O₃'], [4, 3, 2]],
  'Propane burns': [['C₃H₈', 'O₂'], ['CO₂', 'H₂O'], [1, 5, 3, 4]],
};
const down = (s) => s.replace(/[₀-₉]/g, (c) => c.charCodeAt(0) - 0x2080);
export function atomsIn(formula) {
  const stack = [{}], f = down(formula).replace(/[↓↑]/g, '');
  for (const [t] of f.matchAll(/[A-Z][a-z]?\d*|\(|\)\d*/g)) {
    const num = Number(t.match(/\d+$/)?.[0] || 1);
    if (t === '(') stack.push({});
    else if (t[0] === ')') { const top = stack.pop(); for (const k in top) stack.at(-1)[k] = (stack.at(-1)[k] || 0) + top[k] * num; } else { const k = t.match(/^[A-Z][a-z]?/)[0]; stack.at(-1)[k] = (stack.at(-1)[k] || 0) + num; }
  }
  return stack[0];
}
const count = (list, coef) => { const out = {}; list.forEach((f, i) => { const a = atomsIn(f); for (const k in a) out[k] = (out[k] || 0) + a[k] * coef[i]; }); return out; };
const ATOM = { H: ['#ffffff', 11], O: ['#e0463c', 16], C: ['#40454f', 16], N: ['#3f63d6', 16], Fe: ['#b9693a', 19], Mg: ['#8fb39a', 19], Cl: ['#5fbf57', 18], Al: ['#a9b2c4', 19] };
const balance = {
  id: 'balance', name: 'Balance an equation', subject: 'Class 10 reactions', note: 'Atoms are counted, never made or lost.',
  params: [pick('eq', 'Reaction', Object.keys(EQUATIONS), 'Methane burns'), range('a', 'First number', 1, 8, 1, '', 1), range('b', 'Second number', 1, 8, 1, '', 1), range('c', 'Third number', 1, 8, 1, '', 1), range('d', 'Fourth number', 1, 8, 1, '', 1)],
  uses: (p, key) => key !== 'd' || EQUATIONS[p.eq].slice(0, 2).flat().length === 4,
  acts: [['Show the answer', (p) => Object.fromEntries('abcd'.split('').map((k, i) => [k, EQUATIONS[p.eq][2][i] || 1]))], ['Start again', () => ({ a: 1, b: 1, c: 1, d: 1 })]],
  read(p) { const [l, r] = EQUATIONS[p.eq], k = [p.a, p.b, p.c, p.d], L1 = count(l, k), R1 = count(r, k.slice(l.length)), ok = Object.keys(L1).every((x) => L1[x] === R1[x]); const g = (a, b) => (b ? g(b, a % b) : a), common = k.slice(0, l.length + r.length).reduce(g); return [['Result', ok ? (common > 1 ? `Balanced, but every number can be divided by ${common}` : 'Balanced') : 'Not balanced yet'], ...Object.keys(L1).map((x) => [ELEMENTS.find((e) => e.symbol === x).name, `${L1[x]} before, ${R1[x]} after`])]; },
  asks: [['Why may you not change the small numbers in a formula?', 'They say what the substance is. H₂O₂ is not water. Only the numbers in front may change.', { eq: 'Hydrogen burns', a: 2, b: 1, c: 2 }], ['How many oxygen molecules does one methane need?', 'Two: one carbon needs O₂, and four hydrogens need another.', { eq: 'Methane burns', a: 1, b: 2, c: 1, d: 2 }]],
  draw(p) {
    const [l, r] = EQUATIONS[p.eq], k = [p.a, p.b, p.c, p.d], all = [...l, ...r], n = all.length, w = 940 / n, L1 = count(l, k), R1 = count(r, k.slice(l.length));
    const mol = (f, cx, cy, z) => { const list = Object.entries(atomsIn(f)).sort((a, b) => ATOM[b[0]][1] - ATOM[a[0]][1]).flatMap(([e, m]) => Array(m).fill(e)); return list.map((e, i) => { const [c, rr] = ATOM[e], R0 = i === 0 && list.length !== 2 ? 0 : list.length === 2 ? 12 : 13 + 5.4 * Math.sqrt(i), a = list.length === 2 ? i * Math.PI : i * 2.39996 + 0.5; return dot(cx + z * R0 * Math.cos(a), cy + z * R0 * Math.sin(a), rr * z, c, '#45516b', 1.5); }).reverse().join(''); };
    let s = '';
    all.forEach((f, i) => {
      const cx = 30 + w * (i + 0.5), many = Object.values(atomsIn(f)).reduce((a, b) => a + b), wide = many === 1 ? 42 : many === 2 ? 58 : 54 + 11 * Math.sqrt(many);
      const cols = k[i] === 1 ? 1 : k[i] <= 4 ? 2 : 3, rows = Math.ceil(k[i] / cols), step = Math.min((w - 24) / cols, 330 / rows, 130), z = Math.min(1.9, (step * 0.92) / wide);
      s += T(cx, 80, `${k[i] > 1 ? k[i] : ''}${f}`, i < l.length ? BLUE : GREEN, n === 4 ? 40 : 48) + Array.from({ length: k[i] }, (_, j) => mol(f, cx + ((j % cols) - (cols - 1) / 2) * step, 290 + (Math.floor(j / cols) - (rows - 1) / 2) * step, z)).join('');
      if (i < n - 1) s += i === l.length - 1 ? arrow(30 + w * (i + 1) - 26, 66, 30 + w * (i + 1) + 26, 66, INK, 5) : T(30 + w * (i + 1), 80, '+', INK, 40);
    });
    const els = Object.keys(L1), cw = Math.min(280, 940 / els.length);
    return s + els.map((e, i) => { const x = 500 - (cw * els.length) / 2 + cw * (i + 0.5), ok = L1[e] === R1[e]; return box(x - cw / 2 + 8, 490, cw - 16, 86, ok ? '#e3f4ec' : '#fdeceb', ok ? GREEN : RED, 3, 12) + T(x, 524, `${e} atoms`, INK, 20) + T(x, 560, `${L1[e]}  ${ok ? '=' : '≠'}  ${R1[e]}`, ok ? GREEN : RED, 28); }).join('');
  },
};

// ---------- how fast a reaction goes ----------
const SIZE = { lumps: 1, chips: 2.6, powder: 9 };
// Marble in acid: rate follows the acid, the surface and the temperature (activation energy 50 kJ/mol).
export const gasAt = ({ conc, temp, size }, s) => { const k = 0.0035 * conc * SIZE[size] * Math.exp((50000 / 8.314) * (1 / 298.15 - 1 / (temp + 273.15))); return { k, mL: 49 * (1 - Math.exp(-k * s)) }; };
const rate = {
  id: 'rate', name: 'How fast a reaction goes', subject: 'Class 10 and 12', note: '0.2 g of marble in plenty of acid. The speeds are a model, not measured. One second here is 10 seconds in the experiment.', moving: true, loop: () => 32,
  params: [range('conc', 'Acid', 0.25, 2, 0.05, 'mol/L', 1), range('temp', 'Temperature', 5, 60, 1, '°C', 25), pick('size', 'Marble', Object.keys(SIZE), 'chips')],
  read(p, t) { const s = Math.min(300, (t || 0) * 10), g = gasAt(p, s); return [['Time', q(s, 's', 0)], ['Carbon dioxide', q(g.mL, 'mL', 1)], ['Half done in', q(Math.LN2 / g.k, 's', 0)]]; },
  asks: [['How do you get the same gas in less time?', 'Use powder, warmer acid or stronger acid. The curve is steeper but ends at the same height.', { conc: 1, temp: 25, size: 'powder' }], ['Why does the curve go flat?', 'The marble is used up. No more gas can form.', { conc: 2, temp: 45, size: 'chips' }], ['What does 10 °C warmer do?', 'It goes about twice as fast: more of the particles that meet have enough energy.', { conc: 1, temp: 35, size: 'chips' }]],
  draw(p, t) {
    const s0 = Math.min(300, t * 10), g = gasAt(p, s0), left = 1 - g.mL / 49, n = { lumps: 5, chips: 14, powder: 70 }[p.size], r = { lumps: 17, chips: 10, powder: 4 }[p.size], fast = clamp(g.k * left * 1400, 0, 60);
    const inside = Array.from({ length: n }, (_, i) => dot(120 + rnd(i) * 170, 486 - rnd(i + 20) * (p.size === 'powder' ? 26 : 34), r * Math.cbrt(Math.max(0, left)), '#f4f1ea', '#a79f8d', 2)).join('') + bubbles(112, 298, 330, 480, fast, t, 120, 5);
    let s = beaker(100, 250, 210, 250, mix('#e8f1fa', '#d6e6b8', p.conc / 4), 0.68, inside) + T(205, 540, `${cap(p.size)} in acid`, INK, 20) + curve([[205, 250], [205, 196], [340, 196]], GLASS, 9) + box(120, 238, 170, 16, '#c98a4a', '#8a5a28', 2, 4);
    s += box(340, 172, 130, 48, '#fff', GLASS, 3, 6) + box(342, 174, clamp(g.mL * 2.1, 0, 104), 44, '#e3edf8', 'none', 0, 4) + L(346 + g.mL * 2.1, 174, 346 + g.mL * 2.1, 218, INK, 8) + L(346 + g.mL * 2.1, 196, 480 + g.mL * 1.1, 196, INK, 5) + T(405, 158, q(g.mL, 'mL', 0), INK, 18);
    const a = axes({ x: 610, y: 80, w: 340, h: 400, xMax: 300, yMax: 60, xs: [0, 100, 200, 300], ys: [0, 20, 40, 60], xName: 'Time (s)', yName: 'Gas (mL)' }), line = (o, end) => Array.from({ length: 61 }, (_, i) => i * 5).filter((v) => v <= end).map((v) => a.at(v, gasAt(o, v).mL));
    return s + a.svg + curve(line({ conc: 1, temp: 25, size: 'chips' }, 300), SOFT, 3, DASH) + T(950, 60, 'Dashed: chips, 25 °C, 1 mol/L', '#5b6a86', 15, 'end') + curve(line(p, 300), '#cddaf2', 4) + (s0 >= 5 ? curve(line(p, s0), BLUE, 5) : '') + dot(...a.at(s0, g.mL), 9, RED, '#fff', 3);
  },
};

// ---------- heating ice ----------
const HEAT = [['Ice, warming', 2.1, -20, 0], ['Melting', 334], ['Water, warming', 4.18, 0, 100], ['Boiling', 2256], ['Steam, warming', 2.0, 100, 120]];
export function heated(joules, grams) {
  let left = joules;
  for (const [state, c, from, to] of HEAT) { const need = to === undefined ? c * grams : c * grams * (to - from); if (left <= need) return to === undefined ? { state, temp: state === 'Melting' ? 0 : 100, part: left / need } : { state, temp: from + left / (c * grams), part: left / need }; left -= need; }
  return { state: 'Steam, warming', temp: 120, part: 1 };
}
const states = {
  id: 'states', name: 'Heating ice to steam', subject: 'Class 9 matter', note: 'All the heat goes into the water, at normal air pressure.', moving: true,
  params: [range('min', 'Time', 0, 60, 0.25, 'min', 4), range('watts', 'Heater', 50, 500, 10, 'W', 100), range('grams', 'Mass', 50, 200, 10, 'g', 100)],
  read(p) { const h = heated(p.watts * p.min * 60, p.grams); return [['Temperature', q(h.temp, '°C', 1)], ['Now', h.state], ['Heat given', q((p.watts * p.min * 60) / 1000, 'kJ', 1)]]; },
  asks: [['Why does the temperature stop rising at 0 °C?', 'The heat is breaking the ice apart into water. It rises again when all of it has melted.', { min: 5, watts: 100, grams: 100 }], ['Which takes more heat: melting ice, or boiling the same water away?', 'Boiling. It takes nearly seven times as much.', { min: 30, watts: 100, grams: 100 }]],
  drag(p, x) { return x > 520 ? { min: ((x - 560) / 390) * 60 } : {}; },
  draw(p, t) {
    const h = heated(p.watts * p.min * 60, p.grams), ice = h.state === 'Ice, warming' ? 1 : h.state === 'Melting' ? 1 - h.part : 0, gas = h.state === 'Boiling' ? h.part : h.state === 'Steam, warming' ? 1 : 0;
    const N = 48, solid = Math.round(N * ice), steam = Math.round(N * gas), shake = 1.5 + (h.temp + 20) / 30;
    let s = L(120, 480, 400, 480, '#5b6a86', 8) + shape(`M226 560Q${n1(238 + 4 * Math.sin(t * 8))} ${n1(530 - p.watts / 14)} 260 ${n1(520 - p.watts / 12)}Q${n1(284 + 4 * Math.cos(t * 9))} ${n1(530 - p.watts / 14)} 294 560Z`, '#f39a2b', '#d56a16', 2) + box(210, 558, 100, 22, '#6d7a92', '#4a5672', 2, 5);
    const pts = Array.from({ length: N }, (_, i) => {
      if (i < solid) { const c = i % 8, r = Math.floor(i / 8); return [153 + c * 30 + shake * Math.sin(t * 14 + i), 452 - r * 26 + shake * Math.cos(t * 12 + i * 2)]; }
      if (i >= N - steam) { const v = 60 + 60 * rnd(i), y = (rnd(i) * 400 + t * v) % 400; return [140 + rnd(i + 5) * 240 + 14 * Math.sin(t * 2 + i), 440 - y]; }
      const depth = Math.ceil((N - solid - steam) / 9) * 25; return [146 + rnd(i + 3) * 228 + 7 * Math.sin(t * 2.2 + i * 1.7), 458 - rnd(i + 11) * depth + 6 * Math.cos(t * 2.7 + i)];
    });
    s += beaker(130, 210, 260, 266, '#ffffff', 0.99, pts.map(([x, y], i) => dot(x, y, 11, i < solid ? '#7fb2ec' : i >= N - steam ? '#c9d6ea' : '#3f7fd4', '#fff', 1.5)).join('')) + T(260, 60, h.state.split(',')[0], INK, 26) + T(260, 96, q(h.temp, '°C', 1), RED, 26);
    const a = axes({ x: 560, y: 70, w: 390, h: 420, xMax: 60, yMin: -20, yMax: 120, xs: [0, 15, 30, 45, 60], ys: [-20, 0, 20, 40, 60, 80, 100, 120], xName: 'Time (min)', yName: 'Temperature (°C)' });
    return s + a.svg + curve(Array.from({ length: 241 }, (_, i) => a.at(i / 4, heated(p.watts * (i / 4) * 60, p.grams).temp)), BLUE, 4) + dot(...a.at(p.min, h.temp), 10, RED, '#fff', 3);
  },
};

// ---------- gas in a cylinder ----------
export const pressure = ({ n, temp, vol }) => (n * 8.314 * temp) / vol; // kPa, with litres
const gas = {
  id: 'gas', name: 'Gas in a cylinder', subject: 'Class 11 gases', note: 'An ideal gas: its particles take no room and do not pull on each other.', moving: true,
  params: [range('vol', 'Volume', 1, 10, 0.1, 'L', 5), range('temp', 'Temperature', 100, 600, 5, 'K', 300), range('n', 'Amount of gas', 0.05, 0.5, 0.01, 'mol', 0.2)],
  read(p) { return [['Pressure', q(pressure(p), 'kPa', 1)], ['Next to the air outside', `${q(pressure(p) / 101.325, '', 2)} times`], ['Temperature', q(p.temp - 273.15, '°C', 0)]]; },
  asks: [['Halve the volume. What does the pressure do?', 'It doubles: the particles hit the walls twice as often. This is Boyle’s law.', { vol: 2.5, temp: 300, n: 0.2 }], ['Double the kelvin temperature at the same volume?', 'The pressure doubles. The particles are faster and hit harder.', { vol: 5, temp: 600, n: 0.2 }]],
  drag: (p, x, y) => ({ vol: (520 - y) / 42 }),
  draw(p, t) {
    const top = 520 - p.vol * 42, P = pressure(p), N = Math.round(p.n * 130), v = 90 * Math.sqrt(p.temp / 300), fold = (x, w) => { const m = ((x % (2 * w)) + 2 * w) % (2 * w); return m > w ? 2 * w - m : m; };
    let s = box(160, top, 280, 520 - top, mix('#dcebfb', '#fbdccf', (p.temp - 100) / 500), 'none', 0, 0) + Array.from({ length: N }, (_, i) => { const a = rnd(i) * 6.283, k = v * (0.6 + 0.8 * rnd(i + 8)), W = 262, H = Math.max(12, 520 - top - 18); return dot(169 + fold(rnd(i + 1) * W + Math.cos(a) * k * t, W), top + 9 + fold(rnd(i + 2) * H + Math.sin(a) * k * t, H), 7.5, BLUE); }).join('');
    s += shape('M160 60V520H440V60', 'none', GLASS, 6) + box(164, top - 22, 272, 22, '#8d99ae', '#4a5672', 3, 3) + box(284, 20, 32, Math.max(0, top - 42), '#b8c3d6', '#4a5672', 3, 3) + T(300, 566, `${q(p.vol, 'L', 1)}: drag the piston`, INK, 20);
    const a0 = Math.PI * 0.8, ang = a0 + clamp(P / 1200, 0, 1) * Math.PI * 1.4, C = [710, 290];
    s += dot(...C, 180, '#fff', '#5b6a86', 8) + Array.from({ length: 13 }, (_, i) => { const a = a0 + (i / 12) * Math.PI * 1.4; return L(C[0] + 158 * Math.cos(a), C[1] + 158 * Math.sin(a), C[0] + (i % 3 ? 144 : 134) * Math.cos(a), C[1] + (i % 3 ? 144 : 134) * Math.sin(a), INK, 3) + (i % 3 ? '' : T(C[0] + 108 * Math.cos(a), C[1] + 108 * Math.sin(a) + 7, String(i * 100), INK, 19)); }).join('') + L(...C, C[0] + 128 * Math.cos(ang), C[1] + 128 * Math.sin(ang), RED, 6) + dot(...C, 13, INK);
    return s + T(710, 412, 'kPa', INK, 18) + T(710, 530, `Pressure ${q(P, 'kPa', 0)}`, RED, 26);
  },
};

export const CHEMISTRY = [elements, atom, mixing, ph, titration, metals, balance, electrolysis, flame, rate, states, gas];
