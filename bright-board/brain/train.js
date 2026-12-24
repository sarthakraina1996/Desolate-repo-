// Trains Bright Board's own small model and says how good it is.
//   node brain/train.js          learns from phrases.txt, writes shared/brain/model.js, checks with dev.txt
//   node brain/train.js --test   the same, and measures it on test.txt, which nothing was tuned on
// Always gives the same model from the same phrases: every random choice comes from one fixed seed.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { features, makeBrain } from '../shared/brain/brain.js';
import { GLOSSARY } from '../shared/brain/glossary.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
let seed = 20261224;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const list = (s) => s.split('|');
const words = JSON.parse(fs.readFileSync(here('words.json'), 'utf8'));

// ---------- the words that fill {name} ----------
const SYL = 'ba ka ro mi tu lo sen dra vi pol gan thi xe mor ur jin sha pre fol nic ter ab os cy ghu'.split(' ');
const made = () => Array.from({ length: 2 + Math.floor(rnd() * 3) }, () => pick(SYL)).join('');
const latin = GLOSSARY.flatMap((g) => g.names.filter((n) => /^[a-z ]+$/.test(n))), hindi = GLOSSARY.map((g) => g.hindi);
const N = () => String(2 + Math.floor(rnd() * 59));
const letter = () => pick(['x', 'x', 'x', 'y', 'a']);
const fill = {
  n: () => (rnd() < 0.8 ? N() : pick(list('two|three|four|five|six|eight|ten|twenty'))), nhi: () => pick([N(), ...list('दो|तीन|चार|पाँच|दस')]),
  time: () => `${fill.n()} ${pick(list('minute|minutes|min|mins|minutes|seconds|second|sec|hour'))}`, timehi: () => `${fill.nhi()} मिनट`,
  // A subject word can be anything, so some are the glossary's, some are others and some are made up.
  topic: () => (rnd() < 0.45 ? pick(latin) : rnd() < 0.65 ? pick(words.topics) : rnd() < 0.5 ? made() : `${made()} ${pick([...words.topics, made()])}`), topichi: () => pick([...hindi, ...words.topicshi]),
  element: () => pick(words.elements), sum: () => pick([() => `${N()} ${pick('+-*/x×÷'.split(''))} ${N()}`, () => `${N()} + ${N()} - ${N()}`, () => `(${N()} + ${N()}) * ${N()}`, () => `${N()} plus ${N()}`, () => `${N()} times ${N()}`, () => `${N()} minus ${N()}`, () => `${N()} divided by ${N()}`, () => `${N()}% of ${N()}0`, () => `${N()} percent of ${N()}`, () => `${N()} into ${N()}`, () => `sqrt(${N()})`, () => `${N()}^2`, () => `square root of ${N()}`, () => `${N()} squared`])(),
  sumhi: () => pick([() => `${N()} और ${N()} का जोड़`, () => `${N()} + ${N()}`, () => `${N()} गुणा ${N()}`])(),
  eq: () => { const v = letter(); return pick([() => `${N()}${v} + ${N()} = ${N()}`, () => `${v}^2 - ${N()}${v} + ${N()} = 0`, () => `${v}² = ${N()}`, () => `${N()}${v} = ${N()}`, () => `${v} + y = ${N()}, ${v} - y = ${N()}`, () => `${N()}(${v} - ${N()}) = ${N()}${v}`])(); },
  fn: () => pick([() => `y = x^2 - ${N()}`, () => `y = ${N()}x + ${N()}`, () => 'sin x', () => 'cos x', () => 'y = sin(x)', () => `x^2 + ${N()}`, () => 'y = x³', () => 'log x', () => 'tan x', () => 'y=mx+c'])(),
  rest: () => pick(words.rests), verb: () => pick(words.verbs), verbhg: () => pick(words.verbshg), appdo: () => pick(words.appdo), apptool: () => pick(words.apptool), apphg: () => pick(words.apphg), apphi: () => pick(words.apphi), remark: () => pick(words.remarks),
  colour: () => pick(words.colours), colourhi: () => pick(words.colourshi), shape: () => pick(words.shapes), shapehi: () => pick(words.shapeshi), sim: () => pick(words.sims), simhi: () => pick(words.simshi), subject: () => pick(words.subjects), subjecthi: () => pick(words.subjectshi), model3d: () => pick(words.models), paper: () => pick(words.papers), template: () => pick(words.templates), game: () => pick(words.games),
};
const say = (p) => {
  let s = p;
  while (/\([^()]*\)/.test(s.replace(/\{[^}]*\}/g, ''))) s = s.replace(/\(([^()]*)\)/, (_, a) => pick(a.split('|')));
  return s.replace(/\{(\w+)\}/g, (_, k) => { if (!fill[k]) throw new Error(`no words for {${k}} in "${p}"`); return fill[k](); }).replace(/\s+/g, ' ').trim();
};
// People are polite, hurry and slip.
const BEFORE = ['please ', 'can you ', 'could you ', 'astra ', 'hey astra ', 'i want you to ', 'now ', 'ok ', 'can you please ', 'zara ', 'pls ', 'just ', 'quickly ', 'i want to '], AFTER = [' please', ' now', ' for me', ' for my class', ' plz', ' na', ' ji', ' quickly', ' for class 8', ' for the students', ' abhi'];
const COMMON = new Set(['question', 'define', 'hello', 'about', 'none', 'help', 'calc']);
const slip = (s) => {
  const w = s.split(' '), i = Math.floor(rnd() * w.length), a = w[i];
  if (a.length < 4 || !/^[a-z]+$/.test(a)) return s;
  const j = 1 + Math.floor(rnd() * (a.length - 2));
  w[i] = pick([() => a.slice(0, j) + a.slice(j + 1), () => a.slice(0, j) + a[j + 1] + a[j] + a.slice(j + 2), () => a.slice(0, j) + a[j] + a.slice(j), () => a.slice(0, j) + pick('aeioustrn'.split('')) + a.slice(j + 1)])();
  return w.join(' ');
};

const read = (file) => {
  const out = []; let kind = null;
  for (const l of fs.readFileSync(here(file), 'utf8').split('\n')) {
    const t = l.trim();
    if (!t || t[0] === '#') continue;
    if (t.startsWith('== ')) kind = t.slice(3); else out.push([kind, t]);
  }
  return out;
};
const patterns = read('phrases.txt'), kinds = [...new Set(patterns.map((p) => p[0]))], EACH = 700;
const samples = [];
kinds.forEach((kind, k) => {
  const own = patterns.filter((p) => p[0] === kind);
  for (let i = 0; i < EACH; i += 1) {
    let s = say(own[i % own.length][1]);
    if (/^[\x20-\x7e]/.test(s) && rnd() < (COMMON.has(kind) ? 0.12 : 0.35)) s = rnd() < 0.7 ? pick(BEFORE) + s : s + pick(AFTER);
    if (rnd() < 0.18) s = slip(s);
    samples.push([s, k]);
  }
});

// ---------- learning: softmax regression, Adam, on sparse features ----------
const SIZE = 4096, K = kinds.length, W = new Float32Array(SIZE * K), B = new Float32Array(K);
const M = new Float32Array(SIZE * K), V = new Float32Array(SIZE * K), DECAY = 2e-6, ROUNDS = 5;
const X = samples.map(([s, k]) => [features(s, SIZE), k]), p = new Float64Array(K);
const order = X.map((_, i) => i), t0 = Date.now(), SMOOTH = 0.08;
for (let round = 0; round < ROUNDS; round += 1) {
  for (let i = order.length - 1; i > 0; i -= 1) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const rate = 0.02 * (1 - round / ROUNDS) + 0.001; let loss = 0;
  for (const i of order) {
    const [f, y] = X[i]; let top = -Infinity, sum = 0;
    for (let k = 0; k < K; k += 1) { let v = B[k]; for (const [a, x] of f) v += W[a * K + k] * x; p[k] = v; if (v > top) top = v; }
    for (let k = 0; k < K; k += 1) { p[k] = Math.exp(p[k] - top); sum += p[k]; }
    for (let k = 0; k < K; k += 1) p[k] /= sum;
    loss -= Math.log(p[y] + 1e-12);
    for (let k = 0; k < K; k += 1) {
      const g = p[k] - (k === y ? 1 - SMOOTH : SMOOTH / (K - 1));
      B[k] -= rate * 0.1 * g;
      if (Math.abs(g) < 0.002) continue;
      for (const [a, x] of f) { const q = a * K + k, d = g * x + DECAY * W[q]; M[q] = 0.9 * M[q] + 0.1 * d; V[q] = 0.99 * V[q] + 0.01 * d * d; W[q] -= (rate * M[q]) / (Math.sqrt(V[q]) + 0.01); }
    }
  }
  console.log(`round ${round + 1}: average loss ${(loss / X.length).toFixed(3)}`);
}

// ---------- one signed byte for each weight ----------
const scale = Array.from({ length: K }, (_, k) => { let m = 1e-6; for (let a = 0; a < SIZE; a += 1) m = Math.max(m, Math.abs(W[a * K + k])); return m / 127; });
const small = new Int8Array(SIZE * K);
for (let a = 0; a < SIZE; a += 1) for (let k = 0; k < K; k += 1) small[a * K + k] = Math.round(W[a * K + k] / scale[k]);
const model = { kinds, size: SIZE, scale: scale.map((s) => +s.toPrecision(6)), bias: [...B].map((b) => +b.toPrecision(6)), weights: Buffer.from(small.buffer).toString('base64') };
fs.writeFileSync(here('../shared/brain/model.js'), `// Written by brain/train.js from brain/phrases.txt (${patterns.length} patterns, ${samples.length} sentences made from them). Do not edit by hand.\nexport default ${JSON.stringify(model)};\n`);
console.log(`${samples.length} sentences, ${K} kinds, ${((Date.now() - t0) / 1000).toFixed(0)} s, ${(small.length / 1024).toFixed(0)} KB`);

export function measure(file, understand, show) {
  const all = read(file), wrong = []; let right = 0, three = 0;
  for (const [kind, text] of all) {
    const r = understand(text);
    const ok = kind.split('/').includes(r[0].kind);
    if (ok) right += 1; else wrong.push(`  ${kind}: "${text}" → ${r.slice(0, 3).map((x) => `${x.kind} ${x.p.toFixed(2)}`).join(', ')}`);
    if (r.slice(0, 3).some((x) => kind.split('/').includes(x.kind))) three += 1;
  }
  console.log(`${file}: first answer right ${right} of ${all.length} (${((100 * right) / all.length).toFixed(1)}%), among the first three ${three} (${((100 * three) / all.length).toFixed(1)}%)`);
  if (show) console.log(wrong.join('\n'));
}
const understand = makeBrain(model);
measure('dev.txt', understand, true);
if (process.argv.includes('--test')) measure('test.txt', understand, true);
