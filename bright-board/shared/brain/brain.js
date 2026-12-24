// Bright Board's own small model. It reads one short request and says which of the things Bright Board can do
// is being asked for, and how sure it is. It is a linear softmax classifier over the words, word pairs and
// letter groups of the request, trained by brain/train.js on the phrases in brain/phrases.txt. It runs where the
// board runs: no service, no key, and nothing that is typed leaves the device or is kept.
// It chooses among the kinds below and nothing else. It does not write, chat or know facts.

const NUM_WORDS = 'one two three four five six seven eight nine ten eleven twelve fifteen twenty thirty forty fifty sixty hundred ek do teen char chaar paanch panch chhe chhah saat aath nau das barah pandrah bees tees एक दो तीन चार पाँच पांच छह छः सात आठ नौ दस बारह पंद्रह बीस तीस'.split(' ');
const NUMS = new Set(NUM_WORDS.filter((w) => w !== 'do' && w !== 'दो')); // "do" is also "give"
const MATHS = /(?:(?:sin|cos|tan|log|ln|sqrt|√)\s*\(?\s*)?[(\d.]*[\d(xyzab)²³]+(?:\s*(?:[-+*/×÷^=<>]|\*\*)\s*-?\s*(?:(?:sin|cos|tan|log|ln|sqrt|√)\s*\(?\s*)?[\d.(xyzabπ)²³]+)+/gi;

// A sum, an equation and a function each become one word, so that the figures in them do not matter.
export function mathsIn(text) {
  const t = String(text).normalize('NFC').replace(/−/g, '-');
  for (const m of t.matchAll(MATHS)) {
    const s = m[0].trim();
    if (!/\d|[xy]\s*[\^²³=]/i.test(s) || /^\d+\s*[-/]\s*\d+\s*[-/]\s*\d+$/.test(s)) continue;
    // A word that ends in x, y, z, a or b is not a letter of the sum: "lab + 2" is not maths.
    if (m.index > 0 && /\p{L}/u.test(t[m.index - 1]) && /^[a-z]/i.test(s)) continue;
    const kind = /^(y|f\s*\(\s*x\s*\))\s*=/i.test(s) && /x/i.test(s.split('=').slice(1).join('=')) ? 'function' : /[=<>]/.test(s) ? (/[xyzab]/i.test(s) ? 'equation' : 'sum') : /[xyzab]/i.test(s) ? 'function' : 'sum';
    return { kind, text: s, at: m.index };
  }
  return null;
}

export function words(text) {
  let t = String(text).normalize('NFKC').toLowerCase().replace(/[’‘'`]/g, '');
  const m = mathsIn(t);
  if (m) t = `${t.slice(0, m.at)} 0${m.kind} ${t.slice(m.at + m.text.length)}`;
  return [...t.matchAll(/0(?:function|equation|sum)|\d+(?:[.:]\d+)?|\p{L}[\p{L}\p{M}]*/gu)].slice(0, 40)
    .map(([w]) => (/^\d/.test(w) && !/^0[fes]/.test(w) ? '0n' : NUMS.has(w) ? '0n' : w.replace(/\u093c/g, '')));
}

const hash = (s, size) => { let h = 2166136261; for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % size; };
// Which numbered features a request has, and how strongly; together they have length 1.
export function features(text, size) {
  const list = words(text), f = new Map(), add = (k, v) => { const i = hash(k, size); f.set(i, (f.get(i) || 0) + v); };
  list.forEach((w, i) => {
    add(`w${w}`, 1);
    add(`p${list[i - 1] || '^'} ${w}`, 0.8);
    if (i === list.length - 1) add(`p${w} $`, 0.8);
    if (w[0] === '0') return;
    const c = `<${w}>`;
    for (const n of [3, 4]) for (let j = 0; j + n <= c.length; j += 1) add(`${n}${c.slice(j, j + n)}`, 0.35);
  });
  const len = Math.hypot(...f.values()) || 1;
  return [...f].map(([i, v]) => [i, v / len]);
}

const bytes = (b64) => (typeof Buffer === 'undefined' ? Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) : Uint8Array.from(Buffer.from(b64, 'base64')));
// data: what brain/train.js writes. Weights are one signed byte each, with one scale for each kind.
export function makeBrain(data) {
  const { kinds, size, scale, bias } = data, w = new Int8Array(bytes(data.weights).buffer), n = kinds.length;
  return function understand(text) {
    const f = features(text, size);
    if (!f.length) return [];
    const s = bias.map((b, k) => { let v = 0; for (const [i, x] of f) v += w[i * n + k] * x; return b + v * scale[k]; });
    const top = Math.max(...s), e = s.map((v) => Math.exp(v - top)), sum = e.reduce((a, b) => a + b, 0);
    return e.map((v, k) => ({ kind: kinds[k], p: v / sum })).sort((a, b) => b.p - a.p);
  };
}
