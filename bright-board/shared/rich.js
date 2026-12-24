// Text as in a word processor: paragraphs made of runs, each with its own typeface, size, colour and
// style. An ordinary text object gains `rich`:
//   paras  what was written:  [{ a, l, d, s, r: [run] }]
//          a align l|c|r|j   l list b|n   d list level   s line spacing
//          run { t, b, i, u, s, v: sup|sub, c colour, h highlight, k size against the object's, f typeface }
//   w      the width lines are broken at, in ems of the object's size (none: only where Enter was pressed)
//   lay    where every piece stands, in ems, worked out once where the typefaces can be measured
// Because the places are kept, the board, the audience, exports and small previews all break lines
// the same way, and moving or resizing the object needs no new layout. `text` stays the plain words.
import { inkOn } from './paper.js';
import { contrast } from './color.js';

// Open typefaces that ship with the app. The familiar name says which common one it stands in for.
export const FONTS = {
  sans: { name: 'Manrope', family: 'Manrope', like: '', tail: 'Arial, sans-serif', w: [500, 800] },
  hand: { name: 'Handwriting', family: 'Caveat', like: '', tail: 'Segoe Print, cursive', w: [500, 700] },
  arial: { name: 'Arimo', family: 'Arimo', like: 'like Arial', tail: 'Arial, sans-serif', w: [400, 700] },
  calibri: { name: 'Carlito', family: 'Carlito', like: 'like Calibri', tail: 'Calibri, sans-serif', w: [400, 700] },
  times: { name: 'Tinos', family: 'Tinos', like: 'like Times New Roman', tail: 'Times New Roman, serif', w: [400, 700] },
  georgia: { name: 'Gelasio', family: 'Gelasio', like: 'like Georgia', tail: 'Georgia, serif', w: [400, 700] },
  comic: { name: 'Comic Neue', family: 'Comic Neue', like: 'like Comic Sans', tail: 'Comic Sans MS, cursive', w: [400, 700] },
  andika: { name: 'Andika', family: 'Andika', like: 'for early readers', tail: 'sans-serif', w: [400, 700] },
  baloo: { name: 'Baloo', family: 'Baloo 2', like: 'Hindi and English', tail: 'sans-serif', w: [400, 700] },
  mono: { name: 'Cousine', family: 'Cousine', like: 'like Courier New', tail: 'Courier New, monospace', w: [400, 700] },
};
export const fontOf = (f) => FONTS[f] || FONTS.hand;
export const familyOf = (f) => { const x = fontOf(f); return `'${x.family}', ${x.tail}`; };
export const SPACINGS = [1, 1.15, 1.3, 1.5, 2, 2.5];
export const SPACING = 1.3;
export const MAX_TEXT = 5000;
const FLAGS = ['b', 'i', 'u', 's'];
const KEYS = [...FLAGS, 'v', 'c', 'h', 'k', 'f'];
const SMALL = 0.65; // the size of a superscript or subscript
const HEX = /^#[0-9a-f]{6}$/i;
const r3 = (v) => Math.round(v * 1000) / 1000;
const num = (v, lo, hi, or) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);

// ---------- what may be stored ----------
const styleOf = (x) => {
  const o = {};
  for (const k of FLAGS) if (x[k]) o[k] = 1;
  if (x.v === 'sup' || x.v === 'sub') o.v = x.v;
  if (HEX.test(x.c)) o.c = x.c.toUpperCase();
  if (HEX.test(x.h)) o.h = x.h.toUpperCase();
  const k = num(x.k, 0.1, 20, 1);
  if (Math.abs(k - 1) > 0.004) o.k = r3(k);
  if (Object.hasOwn(FONTS, x.f)) o.f = x.f;
  return o;
};
const paraOf = (p) => {
  const o = { r: [] };
  if (['c', 'r', 'j'].includes(p.a)) o.a = p.a;
  if (p.l === 'b' || p.l === 'n') { o.l = p.l; const d = Math.round(num(p.d, 0, 5, 0)); if (d) o.d = d; }
  const s = num(p.s, 0.8, 4, SPACING);
  if (s !== SPACING) o.s = r3(s);
  return o;
};
const words = (t) => String(t ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u200b\n]/g, '');

export function cleanRich(rich) {
  if (!rich || !Array.isArray(rich.paras) || !Array.isArray(rich.lay?.p)) return null;
  let left = MAX_TEXT;
  const paras = [];
  for (const p of rich.paras.slice(0, 500)) {
    if (!p || !Array.isArray(p.r)) continue;
    const o = paraOf(p);
    for (const x of p.r.slice(0, 1000)) { const t = words(x?.t).slice(0, left); if (t) { left -= t.length; o.r.push({ t, ...styleOf(x) }); } }
    paras.push(o);
  }
  if (!paras.length) return null;
  let room = MAX_TEXT * 2;
  const p = [];
  for (const x of rich.lay.p.slice(0, 6000)) {
    const t = words(x?.t).slice(0, room), at = [x?.x, x?.y, x?.w];
    if (!t || !at.every(Number.isFinite)) continue;
    room -= t.length;
    p.push({ t, x: r3(num(at[0], -2000, 2000, 0)), y: r3(num(at[1], -5000, 5000, 0)), w: r3(num(at[2], 0, 2000, 0)), ...styleOf(x) });
  }
  const w = num(rich.w, 1, 2000, null);
  return { ...(w ? { w: r3(w) } : {}), paras: tidy(paras), lay: { w: r3(num(rich.lay.w, 0, 2000, 1)), h: r3(num(rich.lay.h, 0, 5000, 1)), p } };
}

// ---------- editing ----------
const same = (a, b) => KEYS.every((k) => a[k] === b[k]);
// Neighbouring runs of one style become one; a paragraph always has a run to type in.
export const tidy = (paras) => paras.map((p) => {
  const r = [];
  for (const x of p.r) { if (!x.t) continue; const z = r[r.length - 1]; if (z && same(z, x)) r[r.length - 1] = { ...z, t: z.t + x.t }; else r.push(x); }
  return { ...p, r };
});
export const lengthOf = (p) => p.r.reduce((n, x) => n + x.t.length, 0);
export const plain = (paras) => paras.map((p) => p.r.map((x) => x.t).join('')).join('\n');
export const fromPlain = (text, style = {}) => String(text ?? '').split('\n').map((t) => ({ r: t ? [{ t: words(t), ...style }] : [] }));
// The paragraphs of a text object, whether or not it was ever formatted.
export const parasOf = (o) => (o.rich ? o.rich.paras : fromPlain(o.text));

// Positions count characters, with one for the end of each paragraph but the last, as in `plain`.
const eachPara = (paras, from, to, fn) => {
  let at = 0;
  return paras.map((p) => { const a = at, n = lengthOf(p); at += n + 1; return from <= a + n && to >= a ? fn(p, Math.max(0, from - a), Math.min(n, to - a), a) : p; });
};
// Runs cut so that a range starts and ends at the edge of one.
const cut = (r, from, to) => {
  const out = []; let at = 0;
  for (const x of r) {
    const n = x.t.length;
    for (const [a, b, on] of [[0, from - at, false], [from - at, to - at, true], [to - at, n, false]]) {
      const t = x.t.slice(Math.max(0, a), Math.max(0, Math.min(n, b)));
      if (t) out.push({ on, x: { ...x, t } });
    }
    at += n;
  }
  return out;
};
const put = (x, patch) => { const o = { ...x, ...patch }; for (const k of KEYS) if (o[k] === undefined || o[k] === null || o[k] === false || o[k] === 0) delete o[k]; return o; };
export const restyle = (paras, from, to, patch) => tidy(eachPara(paras, from, to, (p, a, b) => (a === b ? p : { ...p, r: cut(p.r, a, b).map(({ on, x }) => (on ? put(x, typeof patch === 'function' ? patch(x) : patch) : x)) })));
export const reparagraph = (paras, from, to, patch) => eachPara(paras, from, to, (p) => {
  const o = { ...p, ...(typeof patch === 'function' ? patch(p) : patch) };
  for (const k of ['a', 'l', 'd', 's']) if (!o[k] || (k === 'a' && o[k] === 'l') || (k === 's' && o[k] === SPACING)) delete o[k];
  if (!o.l) delete o.d;
  return o;
});
export function sliceOf(paras, from, to) {
  let at = 0; const out = [];
  for (const p of paras) { const n = lengthOf(p); if (from <= at + n && to >= at) out.push({ ...p, r: cut(p.r, Math.max(0, from - at), Math.min(n, to - at)).filter((c) => c.on).map((c) => c.x) }); at += n + 1; }
  return tidy(out);
}
export function without(paras, from, to) {
  const end = paras.reduce((n, p) => n + lengthOf(p) + 1, -1);
  if (from <= 0 && to >= end) return [{ ...paras[0], r: [] }];
  const a = from > 0 ? sliceOf(paras, 0, from) : [], b = to < end ? sliceOf(paras, to, end) : [];
  if (!a.length) return b;
  if (!b.length) return a;
  const z = a[a.length - 1];
  return tidy([...a.slice(0, -1), { ...z, r: [...z.r, ...b[0].r] }, ...b.slice(1)]);
}
// The word a caret stands inside, as [from, to], or null between words.
export function wordAround(paras, at) {
  const t = plain(paras), is = (c) => !!c && /[^\s]/.test(c);
  if (!is(t[at - 1]) || !is(t[at])) return null;
  let a = at, b = at;
  while (is(t[a - 1])) a--;
  while (is(t[b])) b++;
  return [a, b];
}
// The style of a range: a value where all of it agrees, undefined where it does not.
export function styleAt(paras, from, to) {
  const runs = [], ps = [];
  let near = null;
  eachPara(paras, from, to, (p, a, b) => {
    ps.push(p);
    if (a !== b) cut(p.r, a, b).forEach(({ on, x }) => on && runs.push(x));
    else if (from === to) { let n = 0; for (const x of p.r) { near = x; n += x.t.length; if (n >= a) break; } }
    return p;
  });
  const list = runs.length ? runs : [near || {}], out = {};
  for (const k of KEYS) { const v = list[0][k]; out[k] = list.every((x) => x[k] === v) ? v ?? null : undefined; }
  for (const [k, d] of [['a', 'l'], ['l', null], ['s', SPACING]]) { const v = ps[0]?.[k] ?? d; out[`p${k}`] = ps.every((p) => (p[k] ?? d) === v) ? v : undefined; }
  return out;
}
// Words put in at a place. Each new line starts a paragraph like the one it is typed in.
export function insertAt(paras, at, text, style = {}) {
  const lines = fromPlain(String(text).replace(/\r\n?/g, '\n'), style);
  let n = 0;
  return tidy(paras.flatMap((p) => {
    const a = n, len = lengthOf(p); n += len + 1;
    if (at < a || at > a + len) return [p];
    const parts = cut(p.r, at - a, at - a), head = [], tail = []; let k = 0;
    for (const { x } of parts) { (k < at - a ? head : tail).push(x); k += x.t.length; }
    return lines.map((l, i) => ({ ...p, r: [...(i ? [] : head), ...l.r, ...(i === lines.length - 1 ? tail : [])] }));
  }));
}
// What is chosen for all the words belongs to the object itself, so nothing stands in its way:
// its colour, typeface and size. The first line stays where it is, and so does the width in the page.
export function styleAll(o, paras, w, patch) {
  const base = {}, rest = {}, drop = {};
  if (patch.c !== undefined) { base.color = patch.c; drop.c = null; }
  if (patch.f !== undefined) { base.font = patch.f; drop.f = null; }
  if (patch.size) { base.size = Math.min(400, Math.max(6, patch.size)); drop.k = null; }
  if (patch.grow) base.size = Math.min(400, Math.max(6, o.size * patch.grow));
  for (const k of [...FLAGS, 'v', 'h']) if (patch[k] !== undefined) rest[k] = patch[k];
  if (base.size) base.y = o.y - o.size + base.size;
  return { base, w: w && base.size ? w * (o.size / base.size) : w, paras: tidy(paras.map((p) => ({ ...p, r: p.r.map((x) => put(x, { ...drop, ...rest })) }))) };
}
export const SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 80, 96, 120, 160, 200, 300, 400];
export const nextSize = (s, up) => (up ? SIZES.find((x) => x > s + 0.5) || 400 : [...SIZES].reverse().find((x) => x < s - 0.5) || 6);

// ---------- layout ----------
export const cssFont = (x, base, px = 100) => { const f = fontOf(x.f || base); return `${x.i ? 'italic ' : ''}${f.w[x.b ? 1 : 0]} ${px}px "${f.family}", ${f.tail}`; };
const indentOf = (p) => (p.l ? 1.5 * ((p.d || 0) + 1) : 0);
const bullet = (p) => ['•', '◦', '▪'][(p.d || 0) % 3];
// The number each numbered paragraph shows: counted per level, and again from one after a break.
export function numbers(paras) {
  const at = [];
  return paras.map((p) => {
    if (p.l !== 'n') { if (!p.l) at.length = 0; else at.length = Math.min(at.length, p.d || 0); return null; }
    const d = p.d || 0; at.length = d + 1; at[d] = (at[d] || 0) + 1;
    return d % 3 === 1 ? `${String.fromCharCode(97 + ((at[d] - 1) % 26))}.` : d % 3 === 2 ? `${roman(at[d])}.` : `${at[d]}.`;
  });
}
const roman = (n) => { let s = ''; for (const [v, t] of [[50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) while (n >= v) { s += t; n -= v; } return s; };

// measure(text, run) gives { w, a, d } in ems of that run's own size: its width, and how far its
// typeface reaches above and below the line.
export function layOut(paras, measure, width) {
  const kOf = (x) => (x.k || 1) * (x.v ? SMALL : 1);
  const w = (t, x) => measure(t, x).w * kOf(x);
  const nums = numbers(paras), lines = [];
  paras.forEach((p, i) => {
    const pad = indentOf(p), room = width ? Math.max(1, width - pad) : Infinity, sp = p.s || SPACING;
    // Pieces that a line may end after: a word with the space behind it.
    const bits = p.r.flatMap((x) => (x.t.match(/\s+|[^\s]+\s*/g) || []).map((t) => ({ t, x })));
    let line = [], used = 0;
    const end = (last) => { lines.push({ p, pad, sp, room, last, bits: line, mark: lines.at(-1)?.p === p ? null : p.l === 'b' ? bullet(p) : nums[i] }); line = []; used = 0; };
    for (let j = 0; j < bits.length; j++) {
      const b = bits[j];
      // A word whose letters are in several styles is kept whole.
      let whole = w(b.t.trimEnd(), b.x);
      for (let n = j; !/\s$/.test(bits[n].t) && bits[n + 1] && !/^\s/.test(bits[n + 1].t); n++) whole += w(bits[n + 1].t.trimEnd(), bits[n + 1].x);
      const glued = j > 0 && !/\s$/.test(bits[j - 1].t) && !/^\s/.test(b.t);
      if (line.length && !glued && used + whole > room + 0.001) end(false);
      let t = b.t;
      while (w(t.trimEnd(), b.x) > room - used && t.trimEnd().length > 1) { // a word longer than the line
        let n = t.trimEnd().length - 1;
        while (n > 1 && used + w(t.slice(0, n), b.x) > room) n--;
        if (used + w(t.slice(0, n), b.x) > room && line.length) { end(false); continue; }
        line.push({ t: t.slice(0, n), x: b.x }); end(false); t = t.slice(n);
      }
      line.push({ t, x: b.x }); used += w(t, b.x);
    }
    end(true);
  });
  const wide = (l) => l.bits.reduce((n, b, i) => n + w(i === l.bits.length - 1 ? b.t.trimEnd() : b.t, b.x), 0);
  const own = lines.map(wide), full = width || Math.max(0.5, ...lines.map((l, i) => own[i] + l.pad));
  const out = []; let y = 0;
  lines.forEach((l, i) => {
    // As a browser stands a line: every run brings its own height, set around its own letters.
    let up = 0, down = 0;
    for (const x of [{}, ...l.bits.map((b) => b.x)]) { const m = measure('x', x), k = x.k || 1, gap = (l.sp - m.a - m.d) / 2; up = Math.max(up, (m.a + gap) * k); down = Math.max(down, (m.d + gap) * k); }
    const base = y + up, a = l.p.a, spare = full - l.pad - own[i];
    const gaps = l.bits.slice(0, -1).filter((b) => /\s$/.test(b.t)).length;
    const stretch = a === 'j' && !l.last && gaps && width ? Math.max(0, spare) / gaps : 0;
    let x = l.pad + (a === 'c' ? spare / 2 : a === 'r' ? spare : 0);
    if (l.mark) { const s = put(l.bits[0]?.x || {}, { u: 0, s: 0, h: null, v: null, t: undefined }); const mw = w(l.mark, s); out.push({ ...s, t: l.mark, x: x - mw - 0.4, y: base, w: mw }); }
    let piece = null;
    l.bits.forEach((b, n) => {
      const t = n === l.bits.length - 1 ? b.t.trimEnd() || (l.bits.length === 1 ? b.t : '') : b.t;
      if (!t) return;
      const more = stretch && n < l.bits.length - 1 && /\s$/.test(b.t) ? stretch : 0, bw = w(t, b.x) + more;
      if (piece && !stretch && same(piece, b.x)) { piece.t += t; piece.w = w(piece.t, b.x); x = piece.x + piece.w; } else { piece = { ...b.x, t, x, y: base - (b.x.v === 'sup' ? 0.36 : b.x.v === 'sub' ? -0.16 : 0) * (b.x.k || 1), w: bw }; out.push(piece); x += bw; }
    });
    y += up + down;
  });
  return { w: r3(full), h: r3(y), p: out.map((q) => ({ ...q, x: r3(q.x), y: r3(q.y), w: r3(q.w) })) };
}

// ---------- drawing ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const richBounds = (o) => ({ x: o.x, y: o.y - o.size, w: Math.max(0.3, o.rich.lay.w) * o.size, h: o.rich.lay.h * o.size });
// Writing over a highlight keeps the colour it was given, unless that cannot be read there.
const inkFor = (x, o) => { const c = x.c || o.color; if (!x.h) return inkOn(c, !!o.dark); const plainInk = inkOn(c, false); return (contrast(plainInk, x.h) || 21) >= 3 ? plainInk : '#182742'; };
export function richSvg(o) {
  const S = o.size, X = (v) => r3(o.x + v * S), Y = (v) => r3(o.y - S + v * S);
  let back = '', text = '', lines = '';
  for (const q of o.rich.lay.p) {
    const k = (q.k || 1) * (q.v ? SMALL : 1), f = fontOf(q.f || o.font), ink = inkFor(q, o);
    if (q.h) back += `<rect x="${X(q.x)}" y="${Y(q.y - 0.92 * k)}" width="${r3(q.w * S)}" height="${r3(1.2 * k * S)}" fill="${q.h}"/>`;
    text += `<text xml:space="preserve" x="${X(q.x)}" y="${Y(q.y)}" fill="${ink}" font-size="${r3(k * S)}" font-family="${familyOf(q.f || o.font)}" font-weight="${f.w[q.b ? 1 : 0]}"${q.i ? ' font-style="italic"' : ''}>${esc(q.t)}</text>`;
    const rule = (at) => { lines += `<rect x="${X(q.x)}" y="${Y(q.y + at * k)}" width="${r3(q.w * S)}" height="${r3(Math.max(0.05, 0.06 * k) * S)}" fill="${ink}"/>`; };
    if (q.u) rule(0.11);
    if (q.s) rule(-0.28);
  }
  return back + text + lines;
}
