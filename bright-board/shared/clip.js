// Choosing part of a page: which words stand where, which sentence a tap means, and what a chosen
// part says. A word is { t, x, y, w, h, block, glue? } in page units, in reading order. `block` is
// its paragraph; `glue` means that no space stood before it. Nothing here changes a word: a chosen
// part is the page's own text, character for character.
import { textWidth } from './cards.js';

const SUP = Object.fromEntries([...'0123456789+-=()ni'].map((c, i) => [c, [...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ'][i]]));
const SUB = Object.fromEntries([...'0123456789+-=()'].map((c, i) => [c, [...'₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎'][i]]));
// A raised 2 stays raised: x² must not come out as x2. What has no raised letter is written ^(…).
export function script(t, kind) {
  const map = kind === 'sup' ? SUP : SUB, plain = t.replace(/[−–]/g, '-');
  if ([...plain].every((c) => map[c])) return [...plain].map((c) => map[c]).join('');
  const mark = kind === 'sup' ? '^' : '_';
  return [...t].length > 1 ? `${mark}(${t})` : `${mark}${t}`;
}

// ---------- the words of a PDF page ----------
// `items` are PDF.js text items with their place already in page units:
// { str, x, y (baseline), w, size, turned? }. A PDF has no paragraphs, only pieces of lines.
// `measure(text, item)` gives the width of a text at size 1, as near as is known.
const SPACED = /^\p{L}{1,2}(?: \p{L}{1,2}){2,}$/u;
export function pdfWords(items, measure = (t) => textWidth(t, 1)) {
  const out = [];
  let last = null, block = 0; // last: the piece before { x2, y, size, open }
  for (const given of items) {
    let it = given;
    if (it.turned || !it.str) continue;
    if (!it.str.trim()) { if (last) last.open = false; continue; }
    // A heading set with space between its letters reads as single letters. Where the gaps are
    // narrower than a space, it is one word.
    if (SPACED.test(it.str.trim())) {
      const bare = it.str.replace(/ /g, ''), gaps = bare.length - 1;
      if ((it.w / it.size - measure(bare, it)) / gaps < 0.22) it = { ...it, str: bare };
    }
    let glue = false, kind = null;
    if (last) {
      const drop = it.y - last.y, big = Math.max(it.size, last.size), near = Math.abs(it.x - last.x2) < big * 0.14;
      const small = it.size < last.size * 0.82 && near && Math.abs(drop) < last.size * 0.75;
      const sameLine = Math.abs(drop) < big * 0.35 || small;
      if (small && Math.abs(drop) > last.size * 0.08) kind = drop < 0 ? 'sup' : 'sub';
      glue = sameLine && near && last.open && !/^\s/.test(it.str);
      if (!sameLine && (drop < -big * 0.6 || drop > big * 1.85 || Math.abs(it.size - last.size) > last.size * 0.14)) block++;
    }
    const total = measure(it.str, it) || 1;
    for (const m of it.str.matchAll(/\S+/g)) {
      const x = it.x + (measure(it.str.slice(0, m.index), it) / total) * it.w, w = (measure(m[0], it) / total) * it.w;
      out.push({ t: kind ? script(m[0], kind) : m[0], x, y: it.y - it.size * 0.82, w, h: it.size * 1.08, block, ...(m.index === 0 && glue ? { glue: true } : {}) });
    }
    // A raised or lowered figure hangs on its line; the line goes on from there.
    last = { x2: it.x + it.w, y: kind ? last.y : it.y, size: kind ? last.size : it.size, open: !/\s$/.test(it.str) };
  }
  return out;
}

// ---------- what words say ----------
const lineBreak = (a, b) => b.y > a.y + a.h * 0.5;
// The words as text. A word split at the end of a line is put together only when the page itself
// has it whole somewhere else; otherwise its hyphen stays, as printed.
export function textOf(words, all = words) {
  let s = '', whole = null;
  words.forEach((w, i) => {
    const p = words[i - 1];
    if (!p) { s = w.t; return; }
    if (w.block !== p.block) { s += `\n${w.t}`; return; }
    if (w.glue) { s += w.t; return; }
    if (lineBreak(p, w) && /\p{L}[-\u00ad]$/u.test(p.t) && /^\p{Ll}/u.test(w.t)) {
      const head = p.t.replace(/[-\u00ad]$/, ''), bare = (t) => t.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
      whole ||= new Set(all.map((x) => bare(x.t)));
      s = (p.t.endsWith('\u00ad') || whole.has(bare(head + w.t)) ? s.slice(0, -1) : s) + w.t;
      return;
    }
    s += ` ${w.t}`;
  });
  return s;
}

const SHORT = /(?:^|[\s(])(?:e\.g|i\.e|cf|vs|etc|Fig|Figs|Eq|No|Nos|Vol|Ch|Sec|pp?|Dr|Mr|Mrs|Ms|Prof|St|Jr|Sr|Inc|Ltd|Co|approx|al|[A-Z])\.\s*$/;
// Where sentences begin and end in a text: [[from, to], …], ends trimmed.
export function sentenceSpans(text) {
  const out = [];
  let from = 0;
  const parts = typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(text)].map((s) => s.index + s.segment.length)
    : [...text.matchAll(/[.!?।]+["”’)]*\s+|\n+|$/g)].map((m) => m.index + m[0].length);
  for (const end of parts) {
    const s = text.slice(from, end);
    // “Fig. 3”, “Dr. Rao”, “e.g. glass” and the number of a question do not end a sentence.
    if (end < text.length && !/\n\s*$/.test(s) && (SHORT.test(s) || /^\s*\(?(?:\d{1,3}|[a-zA-Z]|[ivx]{1,4})[.)]\s*$/.test(s))) continue;
    const a = from + (s.length - s.trimStart().length), b = from + s.trimEnd().length;
    if (b > a) out.push([a, b]);
    from = end;
  }
  return out;
}
export const splitSentences = (text) => sentenceSpans(text).map(([a, b]) => text.slice(a, b));

// The sentences of a page as runs of words: [[from, to), …].
export function sentencesOf(words) {
  const out = [];
  for (let i = 0; i < words.length;) {
    let j = i;
    while (j < words.length && words[j].block === words[i].block) j++;
    let text = '';
    const at = []; // where each word begins in the text
    for (let k = i; k < j; k++) { if (k > i && !words[k].glue) text += ' '; at.push(text.length); text += words[k].t; }
    let k = 0;
    for (const [, end] of sentenceSpans(text)) {
      const a = k;
      while (k < at.length && at[k] < end) k++;
      // Glued pieces are one word: a sentence never ends inside one.
      while (k < at.length && words[i + k].glue) k++;
      if (k > a) out.push([i + a, i + k]);
    }
    if (k < at.length) out.push([i + k, j]);
    i = j;
  }
  return out;
}

// ---------- places ----------
export const rectOf = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
export function within(r, area) {
  const x = Math.max(area.x || 0, Math.min(r.x, (area.x || 0) + area.width)), y = Math.max(area.y || 0, Math.min(r.y, (area.y || 0) + area.height));
  return { x, y, w: Math.max(0, Math.min(r.x + r.w, (area.x || 0) + area.width) - x), h: Math.max(0, Math.min(r.y + r.h, (area.y || 0) + area.height) - y) };
}
// The word at a point, or the nearest one within reach of a fingertip.
export function wordAt(words, p, reach = 0) {
  let best = -1, near = reach;
  words.forEach((w, i) => {
    const dx = Math.max(w.x - p.x, 0, p.x - w.x - w.w), dy = Math.max(w.y - p.y, 0, p.y - w.y - w.h), d = Math.hypot(dx, dy);
    if (d < near || (d === 0 && best < 0)) { best = i; near = d; }
  });
  return best;
}
// The words in an area: those whose middle is in it.
export const wordsIn = (words, r) => words.filter((w) => { const x = w.x + w.w / 2, y = w.y + w.h / 2; return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; });
// One box for each line of the words, for the marker over them.
export function linesOf(words) {
  const out = [];
  for (const w of words) {
    const l = out.at(-1);
    if (l && w.y < l.y + l.h * 0.6 && w.y + w.h > l.y + l.h * 0.4 && w.x >= l.x - 1) {
      const y = Math.min(l.y, w.y);
      l.h = Math.max(l.y + l.h, w.y + w.h) - y; l.y = y; l.w = Math.max(l.x + l.w, w.x + w.w) - l.x;
    } else out.push({ x: w.x, y: w.y, w: w.w, h: w.h });
  }
  return out;
}
export function boxOf(list, pad = 0) {
  if (!list.length) return null;
  const x = Math.min(...list.map((w) => w.x)) - pad, y = Math.min(...list.map((w) => w.y)) - pad;
  return { x, y, w: Math.max(...list.map((w) => w.x + w.w)) + pad - x, h: Math.max(...list.map((w) => w.y + w.h)) + pad - y };
}

// ---------- looking up and bringing back ----------
const PLACES = { web: '', pictures: '&udm=2', videos: '&udm=7', books: '&udm=36', meaning: '' };
// Hindi and other scripts are translated into English, everything else into Hindi.
export const isLatin = (words) => (words.match(/\p{Script=Latin}/gu) || []).length * 2 >= (words.match(/\p{L}/gu) || []).length;
// The address of a search. Safe search is asked for each time, because a class may be watching.
export function lookUpUrl(words, where = 'web') {
  const w = [...words.trim().replace(/\s+/g, ' ')].slice(0, 300).join('').trim();
  if (where === 'translate') return `https://translate.google.com/?sl=auto&tl=${isLatin(w) ? 'hi' : 'en'}&text=${encodeURIComponent(w)}&op=translate`;
  return `https://www.google.com/search?q=${encodeURIComponent(where === 'meaning' ? `${w} meaning` : w)}${PLACES[where] || ''}&safe=active`;
}
// The words of a selection one by one, without the punctuation round them, for a finger to choose from.
export const wordsToPick = (text) => String(text || '').split(/\s+/).map((w) => w.replace(/^[\p{P}]+|[\p{P}]+$/gu, '')).filter(Boolean).slice(0, 60);
// An address on its own, as copied from a browser's address bar. Only web addresses.
export function asLink(text) {
  const t = String(text || '').trim();
  if (!/^https?:\/\/\S+$/i.test(t) || t.length > 1000) return null;
  try { const u = new URL(t); return u.username || u.password ? null : u.href; } catch { return null; }
}
export const siteOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
