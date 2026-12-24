// Text on the board, as in a word processor. Three parts: laying out (the typefaces are measured
// here, see shared/rich.js), the bar with every choice, and the editor to type in. The browser's own
// editor is only used for its caret, selection and keyboards: what is written is kept as our own
// paragraphs and runs, and the page is drawn from those.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { uid } from '@shared/board-model.js';
import { SWATCHES, QUICK_COLOURS, hexToHsv, hsvToHex, colourName } from '@shared/color.js';
import { inkOn } from '@shared/paper.js';
import { lookUpUrl } from '@shared/clip.js';
import {
  FONTS, SPACINGS, SPACING, MAX_TEXT, fontOf, familyOf, cssFont, layOut, plain, parasOf, tidy, lengthOf, numbers,
  restyle, reparagraph, sliceOf, without, insertAt, wordAround, styleAt, styleAll, nextSize, richBounds,
} from '@shared/rich.js';

// ---------- measuring ----------
let pen = null;
const kept = new Map();
document.fonts?.addEventListener?.('loadingdone', () => kept.clear());
const measurer = (base) => (text, run) => {
  const font = cssFont(run, base), key = `${font}|${text}`;
  let m = kept.get(key);
  if (!m) {
    pen ||= document.createElement('canvas').getContext('2d');
    pen.font = font;
    const r = pen.measureText(text);
    m = { w: r.width / 100, a: r.fontBoundingBoxAscent / 100, d: r.fontBoundingBoxDescent / 100 };
    if (kept.size > 6000) kept.clear();
    kept.set(key, m);
  }
  return m;
};
// Fetches the typefaces some words need. A text is measured again once they are here.
export async function facesFor(paras, base) {
  const want = new Map();
  for (const x of [{ t: 'x' }, ...paras.flatMap((p) => p.r)]) { const f = cssFont(x, base); want.set(f, (want.get(f) || '') + x.t); }
  await Promise.all([...want].map(([f, t]) => document.fonts.load(f, t.slice(0, 400)).catch(() => [])));
}
export const compose = (o, paras, w) => { const { rich, dark, ...base } = o; return { ...base, text: plain(paras), rich: { ...(w ? { w } : {}), paras, lay: layOut(paras, measurer(o.font), w) } }; };
// Text from before there were styles was drawn in one weight. It opens looking the same.
export const openParas = (o) => (o.rich ? o.rich.paras : parasOf(o).map((p) => ({ ...p, r: p.r.map((x) => (o.font === 'hand' ? { ...x, b: 1 } : x)) })));
const natural = (o, paras) => layOut(paras, measurer(o.font)).w;
const endOf = (paras) => paras.reduce((n, p) => n + lengthOf(p) + 1, -1);

// ---------- what a press on the bar does ----------
// press: { b: 1 }… for words, { size } | { grow } | { c } | { f } | { h }, { pa } | { pl } | { ps } | { pd } for
// paragraphs, { clear }, { width }. From `from` to `to`; all of it when nothing less is chosen.
export function format(doc, press, from, to, room) {
  const { o, paras, w } = doc, all = from <= 0 && to >= endOf(paras);
  if (press.clear) return { ...doc, paras: paras.map((p) => p).length ? tidy(reparagraph(restyle(paras, from, to, Object.fromEntries(['b', 'i', 'u', 's', 'v', 'c', 'h', 'k', 'f'].map((k) => [k, null]))), from, to, { a: null, l: null, d: null, s: null })) : paras };
  if (press.width) {
    if (press.width === 'fit') return { ...doc, w: null };
    const now = w || Math.max(natural(o, paras), 3);
    return { ...doc, w: Math.min(400, Math.max(2, now * press.width)) };
  }
  if ('pa' in press || 'pl' in press || 'ps' in press || 'pd' in press) {
    const patch = 'pa' in press ? { a: press.pa } : 'pl' in press ? { l: press.pl } : 'ps' in press ? { s: press.ps } : (p) => ({ d: Math.min(5, Math.max(0, (p.d || 0) + press.pd)), ...(press.pd > 0 && !p.l ? { l: 'b' } : {}) });
    const next = reparagraph(paras, from, to, patch);
    // The middle and the right need a width to be the middle and the right of.
    return { ...doc, paras: next, w: w || (press.pa && press.pa !== 'l' ? Math.max(natural(o, next), room / o.size) : w) };
  }
  if (all) { const r = styleAll(o, paras, w, press); return { o: { ...o, ...r.base }, paras: r.paras, w: r.w }; }
  const patch = press.size ? { k: press.size / o.size } : press.grow ? (x) => ({ k: (x.k || 1) * press.grow }) : press;
  return { ...doc, paras: restyle(paras, from, to, patch) };
}
// The same for a text that is selected but not being typed in.
export function formatObject(o, press, room) {
  const paras = openParas(o), d = format({ o, paras, w: o.rich?.w }, press, 0, Infinity, room);
  return compose(d.o, d.paras, d.w);
}
export const styleOf = (o) => ({ ...styleAt(openParas(o), 0, Infinity), size: o.size, color: o.color, font: o.font });

// ---------- the bar ----------
const ALIGN = [['l', 'alignLeft', 'Left'], ['c', 'alignCentre', 'Centre'], ['r', 'alignRight', 'Right'], ['j', 'alignFull', 'Justify']];
// One of each name, so that a colour can be asked for by name.
const INKS = [...QUICK_COLOURS.map((q) => q.hex), ...SWATCHES].filter((c, i, all) => all.findIndex((x) => colourName(x) === colourName(c)) === i).slice(0, 21);
const HILITES = ['#FFF176', '#B9F6CA', '#B3E5FC', '#F8BBD0', '#FFCC80', '#D1C4E9'];

// style: what the words have now; a value they do not share is undefined. words: what Google is asked.
export function TextBar({ box, room, style, dark, part, words, onPress, onMove, onEdit, onCopy, onDelete, onDone, onLook }) {
  const [open, setOpen] = useState(null);
  const ref = useRef(null);
  const [size, setSize] = useState({ w: 640, h: 112 });
  useLayoutEffect(() => { const e = ref.current; if (e && (e.offsetWidth !== size.w || e.offsetHeight !== size.h)) setSize({ w: e.offsetWidth, h: e.offsetHeight }); });
  // Above the words when there is room, so that an on-screen keyboard does not cover it.
  const side = useRef(null);
  if (!side.current || !onDone) side.current = box.y - size.h - 16 >= room.top ? 'above' : 'below';
  const top = Math.max(room.top, Math.min(room.h - size.h - 8, side.current === 'above' ? box.y - size.h - 16 : box.y + box.h + (onDone ? 20 : 52)));
  const left = Math.max(8, Math.min(room.w - size.w - 8, box.x + box.w / 2 - size.w / 2));
  const up = top > room.h - top - size.h;
  const k = style.k === undefined ? undefined : Math.round(style.size * (style.k || 1));
  const font = style.f === undefined ? undefined : style.f || style.font, ink = style.c === undefined ? null : inkOn(style.c || style.color, dark);
  const btn = (icon, label, on, run, extra = {}) => <button type="button" className="btn ghost icon-only" aria-label={label} title={label} aria-pressed={on} onClick={run} {...extra}><Icon name={icon} size={22} /></button>;
  const flag = (key, icon, label) => btn(icon, label, !!style[key], () => onPress({ [key]: style[key] ? null : 1 }));
  const more = (key, label, children, extra = {}) => <button type="button" className="btn ghost pick" aria-label={label} title={label} aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)} {...extra}>{children}<Icon name="down" size={14} /></button>;
  const hsv = hexToHsv(ink || style.color);
  const pickInk = (c, merge) => onPress({ c: c.toUpperCase() }, merge);
  const pop = {
    font: () => <div className="fonts" role="group" aria-label="Font">{Object.entries(FONTS).map(([key, f]) => <button type="button" key={key} aria-pressed={font === key} onClick={() => { onPress({ f: key }); setOpen(null); }}><span style={{ fontFamily: familyOf(key) }}>{f.name}</span>{f.like && <small>{f.like}</small>}</button>)}</div>,
    ink: () => <>
      <div className="inks" role="group" aria-label="Text colour">{INKS.map((c) => <button type="button" key={c} aria-label={colourName(c)} title={colourName(c)} aria-pressed={ink?.toUpperCase() === inkOn(c, dark).toUpperCase()} onClick={() => pickInk(c)}><i style={{ background: inkOn(c, dark) }} /></button>)}</div>
      <label className="slide">Any colour<input type="range" className="hues" min="0" max="359" value={Math.round(hsv.h)} onChange={(e) => pickInk(hsvToHex({ h: Number(e.target.value), s: Math.max(0.75, hsv.s), v: Math.max(0.6, hsv.v) }), 'ink')} /></label>
      <label className="slide">Lighter or darker<input type="range" min="10" max="100" value={Math.round(hsv.v * 100)} onChange={(e) => pickInk(hsvToHex({ ...hsv, v: Number(e.target.value) / 100 }), 'ink')} /></label>
    </>,
    mark: () => <div className="inks" role="group" aria-label="Highlight">{HILITES.map((c) => <button type="button" key={c} aria-label={`Highlight ${colourName(c).toLowerCase()}`} aria-pressed={style.h?.toUpperCase() === c} onClick={() => { onPress({ h: c }); setOpen(null); }}><i style={{ background: c }} /></button>)}
      <button type="button" className="btn ghost" onClick={() => { onPress({ h: null }); setOpen(null); }}>No highlight</button></div>,
    align: () => <div className="row" role="group" aria-label="Alignment">{ALIGN.map(([a, icon, label]) => <button type="button" key={a} className="btn ghost" aria-pressed={style.pa === a} onClick={() => { onPress({ pa: a }); setOpen(null); }}><Icon name={icon} size={22} />{label}</button>)}</div>,
    list: () => <div className="row" role="group" aria-label="List">
      <button type="button" className="btn ghost" aria-pressed={style.pl === 'b'} onClick={() => onPress({ pl: style.pl === 'b' ? null : 'b' })}><Icon name="bullets" size={22} />Bullets</button>
      <button type="button" className="btn ghost" aria-pressed={style.pl === 'n'} onClick={() => onPress({ pl: style.pl === 'n' ? null : 'n' })}><Icon name="numbers" size={22} />Numbers</button>
      {btn('outdent', 'Move the list out', undefined, () => onPress({ pd: -1 }))}{btn('indent', 'Move the list in', undefined, () => onPress({ pd: 1 }))}</div>,
    more: () => <>
      <div className="row" role="group" aria-label="Line spacing"><span className="tag"><Icon name="spacing" size={20} />Line spacing</span>{SPACINGS.map((s) => <button type="button" key={s} className="btn ghost" aria-pressed={(style.ps ?? null) === s} onClick={() => onPress({ ps: s })}>{s}</button>)}</div>
      <div className="row" role="group" aria-label="More styles">{btn('superscript', 'Superscript, as in x²', style.v === 'sup', () => onPress({ v: style.v === 'sup' ? null : 'sup' }))}{btn('subscript', 'Subscript, as in H₂O', style.v === 'sub', () => onPress({ v: style.v === 'sub' ? null : 'sub' }))}
        <button type="button" className="btn ghost" onClick={() => { onPress({ clear: true }); setOpen(null); }}><Icon name="plainText" size={22} />Clear formatting</button></div>
      <div className="row" role="group" aria-label="Width of the text"><span className="tag">Width</span><button type="button" className="btn ghost" onClick={() => onPress({ width: 1 / 1.15 })}>Narrower</button><button type="button" className="btn ghost" onClick={() => onPress({ width: 1.15 })}>Wider</button><button type="button" className="btn ghost" onClick={() => onPress({ width: 'fit' })}>Fit the words</button></div>
    </>,
  };
  // Escape puts an open list away first, wherever the keys are going; a second one ends the writing.
  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(null); } };
    document.addEventListener('keydown', esc, true);
    return () => document.removeEventListener('keydown', esc, true);
  }, [open]);
  const stop = (e) => e.stopPropagation();
  return (
    <div className="text-bar" ref={ref} role="toolbar" aria-label="Text tools" data-testid="text-bar" style={{ left, top, maxWidth: room.w - 16 }}
      onPointerDown={stop} onPointerMove={stop} onPointerUp={stop} onDoubleClick={stop} onWheel={stop}
      onKeyDown={stop}
      onMouseDown={(e) => { if (!e.target.closest('input')) e.preventDefault(); }}>
      <div className="row acts">
        <button type="button" className="btn ghost" onPointerDown={onMove} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onMove(e); } }} style={{ touchAction: 'none', cursor: 'grab' }}><Icon name="move" size={20} />{part ? 'Move these words' : 'Move'}</button>
        {words && <a className="btn ghost" href={lookUpUrl(words)} target="_blank" rel="noopener noreferrer" onClick={() => onLook(words)}><Icon name="search" size={20} />Google</a>}
        {onEdit && <button type="button" className="btn ghost" onClick={onEdit}><Icon name="text" size={20} />Edit</button>}
        <button type="button" className="btn ghost" onClick={onCopy}><Icon name="copy" size={20} />Copy</button>
        {btn('trash', 'Delete', undefined, onDelete)}
        {onDone && <button type="button" className="btn primary" onClick={onDone}><Icon name="check" size={20} />Done</button>}
      </div>
      <div className="row styles" role="group" aria-label="Style">
        {more('font', `Font: ${font ? fontOf(font).name : 'several'}`, <span className="now" style={font ? { fontFamily: familyOf(font) } : undefined}>{font ? fontOf(font).name : 'Several'}</span>)}
        <span className="size">{btn('minus', 'Smaller', undefined, () => onPress(k ? { size: nextSize(k, false) } : { grow: 1 / 1.15 }))}<output aria-label="Size">{k ?? '–'}</output>{btn('plus', 'Larger', undefined, () => onPress(k ? { size: nextSize(k, true) } : { grow: 1.15 }))}</span>
        {flag('b', 'bold', 'Bold')}{flag('i', 'italic', 'Italic')}{flag('u', 'underline', 'Underline')}{flag('s', 'strike', 'Strikethrough')}
        {more('ink', 'Text colour', <span className="ink-letter">A<i style={{ background: ink || 'conic-gradient(#ff3b30,#ffcc00,#34c759,#007aff,#ff3b30)' }} /></span>)}
        {more('mark', 'Highlight', <Icon name="highlight" size={22} />)}
        {more('align', 'Alignment', <Icon name={(ALIGN.find((a) => a[0] === style.pa) || ALIGN[0])[1]} size={22} />)}
        {more('list', 'Lists', <Icon name={style.pl === 'n' ? 'numbers' : 'bullets'} size={22} />)}
        {more('more', 'More styles', <Icon name="dots" size={22} />)}
      </div>
      {open && <div className={`pop of-${open} ${up ? 'up' : 'down'}`} style={{ maxHeight: Math.max(120, (up ? top : room.h - top - size.h) - 12) }}>{pop[open]()}</div>}
    </div>
  );
}

// ---------- the editor ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const own = (x) => { const { t, r, ...s } = x; return esc(JSON.stringify(s)); };
const spanCss = (x, o, dark) => {
  const f = fontOf(x.f || o.font), k = (x.k || 1) * (x.v ? 0.65 : 1), line = [x.u && 'underline', x.s && 'line-through'].filter(Boolean).join(' ');
  return `font-family:${familyOf(x.f || o.font)};font-weight:${f.w[x.b ? 1 : 0]};${x.i ? 'font-style:italic;' : ''}${k !== 1 ? `font-size:${k}em;` : ''}${x.c ? `color:${inkOn(x.c, dark)};` : ''}${x.h ? `background:${x.h};${dark ? `color:${inkOn(x.c || o.color, false)};` : ''}` : ''}${line ? `text-decoration:${line};` : ''}${x.v ? `position:relative;line-height:0;top:${x.v === 'sup' ? -0.554 : 0.246}em;` : ''}`;
};
function markup(paras, o, dark) {
  const nums = numbers(paras);
  return paras.map((p, i) => {
    const pad = p.l ? 1.5 * ((p.d || 0) + 1) : 0, mark = p.l === 'b' ? ['•', '◦', '▪'][(p.d || 0) % 3] : nums[i];
    return `<div data-p="${own(p)}"${mark ? ` data-mark="${esc(mark)}"` : ''} style="line-height:${p.s || SPACING};${p.a ? `text-align:${{ c: 'center', r: 'right', j: 'justify' }[p.a]};` : ''}${pad ? `padding-left:${pad}em;` : ''}">${p.r.map((x) => `<span data-r="${own(x)}" style="${esc(spanCss(x, o, dark))}">${esc(x.t)}</span>`).join('') || '<br>'}</div>`;
  }).join('');
}
// What stands in the editor now, whoever put it there: a soft keyboard changes the page itself.
function readBack(root) {
  const out = []; let now = null;
  const parse = (s) => { try { return JSON.parse(s); } catch { return {}; } };
  const begin = (el) => { now = { ...(el?.dataset?.p ? parse(el.dataset.p) : now ? { ...now } : {}), r: [] }; out.push(now); };
  const walk = (n, style) => {
    if (n.nodeType === 3) { if (!now) begin(); n.data.split('\n').forEach((t, i) => { if (i) begin(); if (t) now.r.push({ ...style, t: t.replace(/\u00a0/g, ' ') }); }); return; }
    if (n.nodeType !== 1) return;
    if (n.tagName === 'BR') { if (n.nextSibling && n.parentNode !== root) begin(); return; }
    const block = n.dataset.p !== undefined || /^(DIV|P|LI|H[1-6])$/.test(n.tagName);
    if (block) begin(n);
    for (const c of [...n.childNodes]) walk(c, n.dataset.r ? parse(n.dataset.r) : style);
  };
  for (const c of [...root.childNodes]) walk(c, {});
  return tidy(out.length ? out : [{ r: [] }]);
}
function offsetOf(root, node, at) {
  if (!root.contains(node)) return null;
  let n = 0;
  const kids = [...root.children];
  if (node === root) { for (let i = 0; i < Math.min(at, kids.length); i++) n += kids[i].textContent.length + 1; return Math.max(0, at >= kids.length ? n - 1 : n); }
  for (const p of kids) {
    if (p.contains(node)) { const r = document.createRange(); r.selectNodeContents(p); r.setEnd(node, at); return n + r.toString().length; }
    n += p.textContent.length + 1;
  }
  return null;
}
function spotAt(root, at) {
  let left = at;
  const kids = [...root.children];
  for (const [i, p] of kids.entries()) {
    const len = p.textContent.length;
    if (left <= len || i === kids.length - 1) {
      const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode()) { if (left <= t.data.length) return [t, left]; left -= t.data.length; }
      return [p, 0];
    }
    left -= len + 1;
  }
  return [root, 0];
}

// ed: the text object, or where a new one starts. hold.current() gives what has been written.
export function TextEditor({ ed, view, dark, room, hold, onDone, onLook, onCopy, onDelete, onOut, onStyle, toast }) {
  const box = useRef(null), root = useRef(null), ghost = useRef(null);
  const start = useRef(null);
  if (!start.current) {
    const o = { id: ed.id, type: 'text', x: ed.x, y: ed.y, size: ed.size, color: ed.color, font: ed.font }, paras = ed.existing ? openParas(ed.existing) : [{ r: [] }];
    // Up to the edge of what is in view, unless the text is already wider than that.
    const edge = Math.max(200 / view.zoom, (room.w - view.x) / view.zoom - ed.x - 24 / view.zoom, ed.existing ? richBounds(compose(ed.existing, paras, ed.existing.rich?.w)).w + 2 : 0);
    start.current = { doc: { o, paras, w: ed.existing?.rich?.w || null }, edge, first: JSON.stringify(paras) };
  }
  const { edge } = start.current;
  const [doc, setDoc] = useState(start.current.doc);
  const [sel, setSel] = useState(() => { const n = endOf(doc.paras); return [n, n]; });
  const [next, setNext] = useState(null); // the style of what is typed next, when it differs
  const [, again] = useState(0);
  const now = useRef({}); now.current = { doc, sel, next };
  const past = useRef([]), future = useRef([]), last = useRef({ key: '', at: 0 });
  const lookAgain = useRef(null); // reads the selection now
  const typing = useRef(false), drawn = useRef(''), place = useRef(sel);
  const [a, b] = sel, len = endOf(doc.paras), part = a !== b && !(a === 0 && b >= len);
  const { o, paras, w } = doc;

  const commit = (d, at, { key = '', style = null } = {}) => {
    const t = Date.now(), was = now.current;
    if (!key || key !== last.current.key || t - last.current.at > 1200) past.current = [...past.current.slice(-99), { doc: was.doc, sel: was.sel }];
    last.current = { key, at: t };
    future.current = [];
    const to = at || was.sel;
    now.current = { doc: d, sel: to, next: style }; place.current = to;
    setDoc(d); setSel(to); setNext(style);
  };
  const travel = (from, to) => {
    const step = from.current.pop();
    if (!step) return;
    to.current.push({ doc: now.current.doc, sel: now.current.sel });
    last.current = { key: '', at: 0 };
    now.current = { ...step, next: null }; place.current = step.sel;
    setDoc(step.doc); setSel(step.sel); setNext(null);
  };

  // Drawn from the paragraphs, except while a keyboard is composing a word in the page itself.
  const html = markup(paras, o, dark);
  useLayoutEffect(() => {
    if (typing.current) return;
    const el = root.current, was = document.activeElement;
    if (drawn.current !== html) { el.innerHTML = html; drawn.current = html; }
    if (was !== el && !box.current.contains(was)) return;
    // A selection that is already right is left alone: it has a direction, and keys go on from its end.
    const [x, y] = place.current, s = getSelection(), ends = s.rangeCount ? [offsetOf(el, s.anchorNode, s.anchorOffset), offsetOf(el, s.focusNode, s.focusOffset)] : [null];
    if (ends[0] === null || ends[1] === null || Math.min(...ends) !== x || Math.max(...ends) !== y) s.setBaseAndExtent(...spotAt(el, x), ...spotAt(el, y));
    if (was !== el && was !== document.activeElement && box.current.contains(was)) was.focus({ preventScroll: true });
  }, [html, a, b]);
  useEffect(() => { let on = true; facesFor(paras, o.font).then(() => on && again((n) => n + 1)); return () => { on = false; }; }, [paras, o.font]);
  useEffect(() => { root.current.focus({ preventScroll: true }); }, []);

  useEffect(() => {
    const el = root.current;
    const chosen = (r) => {
      const s = getSelection(), at = r || (s.rangeCount ? s.getRangeAt(0) : null);
      if (!at) return null;
      const x = offsetOf(el, at.startContainer, at.startOffset), y = offsetOf(el, at.endContainer, at.endOffset);
      return x === null || y === null ? null : [Math.min(x, y), Math.max(x, y)];
    };
    const typed = (text, [x, y]) => {
      const { doc: d, next: n } = now.current;
      const { pa, pl, ps, ...near } = styleAt(d.paras, x, x === y ? x : y), style = n || Object.fromEntries(Object.entries(near).filter(([, v]) => v));
      const free = MAX_TEXT - 200 - (plain(d.paras).length - (y - x));
      if (text.length > free) { toast?.('This text is as long as it can be. Start another one beside it.'); return; }
      const ps2 = insertAt(x === y ? d.paras : without(d.paras, x, y), x, text, style), at = x + text.length;
      commit({ ...d, paras: ps2 }, [at, at], { key: x === y && text.length === 1 && text !== ' ' && text !== '\n' ? 'type' : '', style: text === '\n' ? style : null });
    };
    const before = (e) => {
      if (e.isComposing || !e.cancelable || e.inputType === 'insertCompositionText') return;
      e.preventDefault();
      const r = e.getTargetRanges?.()[0], at = chosen(r) || now.current.sel, d = now.current.doc, kind = e.inputType;
      if (kind === 'insertParagraph' || kind === 'insertLineBreak') {
        // Enter on an empty line of a list ends the list.
        let n = 0; const p = d.paras.find((q) => { const s = n; n += lengthOf(q) + 1; return at[0] >= s && at[0] < n; });
        if (p?.l && !lengthOf(p)) commit({ ...d, paras: reparagraph(d.paras, at[0], at[0], { l: null, d: null }) }, at);
        else typed('\n', at);
      } else if (kind.startsWith('insert')) {
        const text = (e.data ?? e.dataTransfer?.getData('text/plain') ?? '').replace(/\r\n?/g, '\n');
        if (text) typed(text, at);
      } else if (kind.startsWith('delete')) {
        const [x] = now.current.sel;
        if (kind === 'deleteContentBackward' && x === now.current.sel[1] && (x === 0 || plain(d.paras)[x - 1] === '\n') && styleAt(d.paras, x, x).pl) { commit({ ...d, paras: reparagraph(d.paras, x, x, { l: null, d: null }) }, [x, x]); return; }
        if (at[0] !== at[1]) commit({ ...d, paras: without(d.paras, at[0], at[1]) }, [at[0], at[0]], { key: at[1] - at[0] === 1 ? 'rub' : '' });
      } else if (kind === 'historyUndo') travel(past, future);
      else if (kind === 'historyRedo') travel(future, past);
    };
    // A keyboard that composes words writes into the page; what it wrote is read back.
    const input = () => {
      const was = now.current, got = readBack(el), at = chosen() || was.sel, more = plain(got).length - plain(was.doc.paras).length;
      typing.current = true;
      const from = was.sel[0], np = was.next && more > 0 ? restyle(got, from, from + more, was.next) : got;
      drawn.current = '';
      commit({ ...was.doc, paras: np }, at, { key: 'compose', style: was.next });
    };
    const settle = () => { typing.current = false; drawn.current = ''; again((n) => n + 1); };
    const chose = () => {
      if (typing.current || document.activeElement !== el) return;
      const at = chosen();
      if (!at || (at[0] === now.current.sel[0] && at[1] === now.current.sel[1])) return;
      now.current = { ...now.current, sel: at, next: null }; place.current = at;
      setSel(at); setNext(null);
    };
    el.addEventListener('beforeinput', before); el.addEventListener('input', input); el.addEventListener('compositionend', settle);
    document.addEventListener('selectionchange', chose); lookAgain.current = chose;
    return () => { el.removeEventListener('beforeinput', before); el.removeEventListener('input', input); el.removeEventListener('compositionend', settle); document.removeEventListener('selectionchange', chose); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- what is kept ----------
  const made = () => {
    const d = now.current.doc;
    let list = d.paras;
    while (list.length > 1 && !plain([list[list.length - 1]]).trim()) list = list.slice(0, -1);
    if (!plain(list).trim()) return null;
    const wide = d.w || (natural(d.o, list) * d.o.size > edge ? edge / d.o.size : null);
    return compose(d.o, list, wide);
  };
  hold.current = () => {
    const d = now.current.doc, e = ed.existing;
    const same = e && JSON.stringify(d.paras) === start.current.first && d.w === (e.rich?.w || null) && ['x', 'y', 'size', 'color', 'font'].every((k) => d.o[k] === e[k]);
    return same ? e : made();
  };

  // ---------- the bar ----------
  const press = (p, merge) => {
    // The browser tells of a new selection a moment late; keys pressed quickly are ahead of that.
    lookAgain.current?.();
    const { doc: d, sel: at, next: soon } = now.current, whole = endOf(d.paras);
    let [x, y] = at;
    if (p.toggle) p = { [p.toggle]: (x === y && soon ? soon : styleAt(d.paras, x, y))[p.toggle] ? null : 1 };
    const letters = ['b', 'i', 'u', 's', 'v'].some((k) => k in p), key = merge ? `press ${merge}` : '';
    const word = x === y ? wordAround(d.paras, x) : null;
    if (x === y && letters) {
      // As in a word processor: inside a word it is that word, elsewhere what is typed next.
      if (word) [x, y] = word;
      else { const { pa, pl, ps, ...near } = styleAt(d.paras, x, x), style = Object.fromEntries(Object.entries({ ...near, ...soon, ...p }).filter(([, v]) => v)); now.current = { ...now.current, next: style }; setNext(style); root.current.focus({ preventScroll: true }); return; }
    } else if (x === y && !('pa' in p || 'pl' in p || 'ps' in p || 'pd' in p)) { x = 0; y = Infinity; }
    commit(format(d, p, x, y, edge), at, { key, style: p.clear ? null : soon });
    if ((p.f || p.size) && x <= 0 && y >= whole) onStyle?.({ ...(p.f ? { font: p.f } : {}), ...(p.size ? { textSize: p.size } : {}) });
  };
  const near = styleAt(paras, a, b), style = { ...near, ...(next ? { b: null, i: null, u: null, s: null, v: null, ...next } : {}), size: o.size, color: o.color, font: o.font };
  const words = plain(part ? sliceOf(paras, a, b) : paras).replace(/\s+/g, ' ').trim();

  // Moving: all of it follows the finger. Chosen words come out as a text of their own, put where
  // they are dropped, or under the rest after a press.
  const move = (e) => {
    const z = view.zoom;
    if (e.type === 'keydown' || e.button > 0) { if (part) takeOut(); else toast?.('Drag to move it. With the keyboard: press Done, then use the arrow keys.'); return; }
    const el = e.currentTarget, from = { x: e.clientX, y: e.clientY, o: now.current.doc.o };
    el.setPointerCapture(e.pointerId);
    let far = false;
    const go = (ev) => {
      const dx = ev.clientX - from.x, dy = ev.clientY - from.y;
      if (!far && Math.hypot(dx, dy) < 6) return;
      far = true;
      if (part) { const r = box.current.parentElement.getBoundingClientRect(); ghost.current.style.display = 'block'; ghost.current.style.transform = `translate(${ev.clientX - r.left}px, ${ev.clientY - r.top}px)`; } else commit({ ...now.current.doc, o: { ...now.current.doc.o, x: from.o.x + dx / z, y: from.o.y + dy / z } }, null, { key: 'move' });
    };
    const end = (ev) => {
      el.removeEventListener('pointermove', go); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end);
      if (ghost.current) ghost.current.style.display = 'none';
      if (!part || ev.type === 'pointercancel') return;
      const r = box.current.parentElement.getBoundingClientRect();
      takeOut(far ? { x: (ev.clientX - r.left - view.x) / z, y: (ev.clientY - r.top - view.y) / z } : null);
    };
    el.addEventListener('pointermove', go); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  };
  const takeOut = (to) => {
    const d = now.current.doc, cutOut = sliceOf(d.paras, a, b), taken = cutOut.length === 1 ? cutOut.map(({ l, d: _, ...p }) => p) : cutOut, rest = without(d.paras, a, b);
    const all = made(), below = all.y - all.size + all.rich.lay.h * all.size;
    const piece = compose({ ...d.o, id: uid('t'), x: to ? to.x : d.o.x, y: to ? to.y + d.o.size * 0.4 : below + d.o.size * 1.25 }, taken, natural(d.o, taken) * d.o.size > edge ? edge / d.o.size : null);
    now.current.doc = { ...d, paras: rest };
    onOut(made(), piece);
  };

  const z = view.zoom, at = { x: view.x + o.x * z, y: view.y + (o.y - o.size) * z };
  const lay = layOut(paras, measurer(o.font), w || edge / o.size);
  const wide = (w || Math.min(edge / o.size, Math.max(natural(o, paras), 1.2))) * o.size * z;
  return (
    <div ref={box} className="text-edit" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) onDone(false); }}
      onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); onDone(true); } }}>
      <div ref={root} className="text-editor rich" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Text on board" spellCheck
        style={{ left: at.x, top: at.y, fontSize: o.size * z, color: inkOn(o.color, dark), fontFamily: familyOf(o.font), fontWeight: fontOf(o.font).w[0], ...(w ? { width: w * o.size * z } : { maxWidth: (edge * z) }) }}
        onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
        onPaste={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
          const flag = mod && !e.altKey ? (e.shiftKey ? { x: 's' }[k] : { b: 'b', i: 'i', u: 'u' }[k]) : null;
          if (flag) { e.preventDefault(); press({ toggle: flag }); } else if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) travel(future, past); else travel(past, future); } else if (mod && k === 'y') { e.preventDefault(); travel(future, past); } else if (e.key === 'Escape' || (e.key === 'Enter' && mod)) { e.preventDefault(); onDone(true); }
          e.stopPropagation();
        }} />
      <TextBar box={{ x: at.x, y: at.y, w: wide, h: lay.h * o.size * z }} room={room} style={style} dark={dark} part={part} words={words} onPress={press} onMove={move} onLook={onLook}
        onCopy={() => onCopy(part ? compose({ ...o, id: uid('t') }, sliceOf(paras, a, b), null) : made())} onDelete={() => (part ? commit({ ...doc, paras: without(paras, a, b) }, [a, a]) : onDelete())} onDone={() => onDone(true)} />
      <span ref={ghost} className="text-ghost" aria-hidden="true">{part ? (words.length > 60 ? `${words.slice(0, 60)}…` : words) : ''}</span>
    </div>
  );
}
