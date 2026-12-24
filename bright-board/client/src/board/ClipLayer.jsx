// Cutting out part of a page. Over a PDF, a document, a slide, a drawing or a picture: a tap takes
// the sentence under it, a drag takes an area, and what was taken can go on the whiteboard, be shown
// large, or be looked up. The page itself is never changed. Words come from the page's own text; a
// scan has none, so its words are read on this device and checked by the person first.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../ui/icons.jsx';
import { ZOOM } from './Surface.jsx';
import { script as scripted, textOf, sentencesOf, wordAt, wordsIn, linesOf, boxOf, rectOf, within } from '@shared/clip.js';

const PAD = 5;

// clip: { on, stop(), put(part), show(part), look({ words } or { picture }), looking }. size: the page in page units.
// getWords(): the words on the page, or [] if it has none. picture(rect): the area as a File.
export default function ClipLayer({ clip, view, setView, box, size, getWords, picture, notes = [], source, wordsKey, toast }) {
  const [words, setWords] = useState(null);
  const [pick, setPick] = useState(null); // { from, to } in sentences, or { rect }
  const [drawing, setDrawing] = useState(null);
  const [busy, setBusy] = useState('');
  const [draft, setDraft] = useState(null); // words read from a picture, being checked
  const [said, setSaid] = useState('');
  const [held, setHeld] = useState(null); // where the chosen part is being dragged
  const host = useRef(null);
  const ptrs = useRef(new Map());
  const g = useRef(null);
  const now = useRef({}); now.current = { view, setView };
  const { zoom } = view;

  useEffect(() => { host.current.focus({ preventScroll: true }); }, []);
  // Chosen with the Select tool before this opened: a place on the page, or a part of it. A tap
  // where no words are was no choice, so the page is left alone.
  const begin = (list) => {
    setWords(list);
    const first = clip.first?.current;
    if (!first) return;
    clip.first.current = null;
    if (first.rect) { const r = within(first.rect, size); if (r.w * zoom > 12 && r.h * zoom > 12) setPick({ rect: r }); else clip.stop(); return; }
    const all = list.length ? sentencesOf(list) : [], i = list.length ? wordAt(list, first.at, 18 / zoom) : -1, n = i < 0 ? -1 : all.findIndex(([a, b]) => i >= a && i < b);
    if (n < 0) clip.stop(); else setPick({ from: n, to: n });
  };
  useEffect(() => {
    let alive = true;
    setWords(null); setPick(null); setDraft(null);
    // Once the page is drawn: a document is measured where it stands.
    const t = setTimeout(() => Promise.resolve(getWords()).then((w) => alive && begin(w || []), () => alive && begin([])), 60);
    return () => { alive = false; clearTimeout(t); };
  }, [wordsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const sentences = useMemo(() => (words?.length ? sentencesOf(words) : []), [words]);
  const run = pick && !pick.rect ? words.slice(sentences[pick.from][0], sentences[pick.to][1]) : null;
  const inArea = useMemo(() => (pick?.rect && words ? wordsIn(words, pick.rect) : []), [pick, words]);
  const chosen = run || inArea;
  const text = useMemo(() => (chosen.length ? textOf(chosen, words) : ''), [chosen, words]); // eslint-disable-line react-hooks/exhaustive-deps
  const area = pick ? pick.rect || within(boxOf(run, PAD * 2), size) : null;

  // While the Google section is open, it follows the sentence or the part that is chosen here.
  useEffect(() => { if (clip.looking && text) clip.look({ words: text }); }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  const at = (e) => { const r = host.current.getBoundingClientRect(), v = now.current.view; return { x: (e.clientX - r.left - v.x) / v.zoom, y: (e.clientY - r.top - v.y) / v.zoom }; };
  const sentenceOf = (i) => sentences.findIndex(([a, b]) => i >= a && i < b);

  // One finger, a pen or the mouse chooses; two fingers, or the wheel, move and zoom the page.
  const down = (e) => {
    if (e.button > 0) return;
    e.stopPropagation(); e.preventDefault();
    host.current.focus({ preventScroll: true });
    host.current.setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 1) g.current = { kind: 'pick', from: at(e), sx: e.clientX, sy: e.clientY, shift: e.shiftKey };
    else if (ptrs.current.size === 2) { const [a, b] = [...ptrs.current.values()]; g.current = { kind: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, v: now.current.view }; setDrawing(null); }
  };
  const move = (e) => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const s = g.current;
    if (s?.kind === 'pinch' && ptrs.current.size >= 2) {
      const [a, b] = [...ptrs.current.values()], r = host.current.getBoundingClientRect();
      const z = Math.min(ZOOM.max, Math.max(ZOOM.min, s.v.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, s.d)))), k = z / s.v.zoom;
      setView({ zoom: z, x: (a.x + b.x) / 2 - r.left - (s.mx - r.left - s.v.x) * k, y: (a.y + b.y) / 2 - r.top - (s.my - r.top - s.v.y) * k });
    } else if (s?.kind === 'pick') {
      if (!s.moved && Math.hypot(e.clientX - s.sx, e.clientY - s.sy) < 8) return;
      s.moved = true;
      setDrawing(within(rectOf(s.from, at(e)), size));
    }
  };
  const up = (e) => {
    if (!ptrs.current.delete(e.pointerId)) return;
    const s = g.current;
    if (ptrs.current.size) { if (s?.kind === 'pinch') g.current = { kind: 'done' }; return; }
    g.current = null;
    setDrawing(null);
    if (s?.kind !== 'pick' || e.type === 'pointercancel') return;
    setDraft(null);
    if (s.moved) {
      const r = within(rectOf(s.from, at(e)), size);
      setPick(r.w * zoom > 12 && r.h * zoom > 12 ? { rect: r } : null);
      return;
    }
    const i = words?.length ? wordAt(words, s.from, 18 / zoom) : -1, n = i < 0 ? -1 : sentenceOf(i);
    if (n < 0) { setPick(null); return; }
    if (s.shift && pick && !pick.rect) setPick({ from: Math.min(pick.from, n), to: Math.max(pick.to, n) });
    else setPick(pick && !pick.rect && pick.from === n && pick.to === n ? null : { from: n, to: n });
  };
  useEffect(() => {
    const el = host.current;
    const wheel = (e) => {
      e.preventDefault();
      const v = now.current.view, r = el.getBoundingClientRect();
      if (!(e.ctrlKey || e.metaKey)) { now.current.setView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }); return; }
      const z = Math.min(ZOOM.max, Math.max(ZOOM.min, v.zoom * Math.exp(-e.deltaY * 0.0025))), k = z / v.zoom, x = e.clientX - r.left, y = e.clientY - r.top;
      now.current.setView({ zoom: z, x: x - (x - v.x) * k, y: y - (y - v.y) * k });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  const step = (from, to) => {
    setPick({ from, to }); setDraft(null);
    const run2 = words.slice(sentences[from][0], sentences[to][1]), b = boxOf(run2, 12);
    setSaid(textOf(run2, words));
    // Keep what the keyboard is on in sight, above the bar.
    const top = b.y * zoom + view.y, bottom = (b.y + b.h) * zoom + view.y, room = box.height - 150;
    if (top < 12 || bottom > room) setView({ ...view, y: view.y - (top < 12 || b.h * zoom > room ? top - 24 : bottom - room) });
  };
  const more = pick && !pick.rect && pick.to < sentences.length - 1 ? () => step(pick.from, pick.to + 1) : null;
  const whole = () => { setDraft(null); setPick({ rect: { x: size.x || 0, y: size.y || 0, w: size.width, h: size.height } }); };
  const keys = (e) => {
    if (e.target !== host.current) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (d && sentences.length) {
      if (!pick || pick.rect) step(d > 0 ? 0 : sentences.length - 1, d > 0 ? 0 : sentences.length - 1);
      else if (e.shiftKey && d > 0) more?.();
      else if (e.shiftKey) step(pick.from, Math.max(pick.from, pick.to - 1));
      else { const n = Math.max(0, Math.min(sentences.length - 1, (d > 0 ? pick.to : pick.from) + d)); step(n, n); }
    } else if (e.key === 'Enter' && pick) (run ? putWords : putPicture)();
    else if (e.key.toLowerCase() === 'w') whole();
    else if (e.key === 'Escape') { if (pick) { setPick(null); setDraft(null); } else clip.stop(); }
    else if (e.key !== 'Tab') return;
    else return;
    e.preventDefault(); e.stopPropagation();
  };

  // ---------- what to do with it ----------
  const doing = async (label, fn) => { setBusy(label); try { await fn(); } catch (e) { toast(e.message || 'That did not work.'); } finally { setBusy(''); } };
  const ink = () => notes.filter((o) => { const b = o.box; return b && b.x >= area.x && b.y >= area.y && b.x + b.w <= area.x + area.w && b.y + b.h <= area.y + area.h; }).map((o) => o.object);
  const asPicture = async () => ({ kind: 'picture', file: await picture(area), rect: area, notes: ink(), words: text, source });
  const asWords = (t = text) => ({ kind: 'words', text: t, source });
  // Ready for the next part once this one is on the board.
  const put = async (part) => { await clip.put(part); setPick(null); setDraft(null); };
  const putWords = () => put(asWords());
  const putPicture = () => doing('Cutting it out…', async () => put(await asPicture()));
  const show = () => (run ? clip.show(asWords()) : doing('Cutting it out…', async () => clip.show(await asPicture())));
  const read = () => doing('Preparing the text reader on this device…', async () => {
    const { recogniseImage } = await import('../astra/ocr.js');
    const r = await recogniseImage(await picture(area), { onProgress: setBusy });
    if (!r.text) { toast('No words could be read there.'); return; }
    setDraft(r.text);
  });

  // Held and dragged, the chosen part is dropped where it should go.
  const carry = (e) => {
    e.stopPropagation(); e.preventDefault();
    const el = e.currentTarget, from = { x: e.clientX, y: e.clientY };
    el.setPointerCapture(e.pointerId);
    let far = false;
    const go = (ev) => { if (!far && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 8) return; far = true; setHeld({ x: ev.clientX, y: ev.clientY }); };
    const end = (ev) => {
      el.removeEventListener('pointermove', go); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end);
      setHeld(null);
      if (ev.type === 'pointercancel') return;
      if (!far) { toast('Hold Move and drag it to where you want it.'); return; }
      doing('Moving it…', async () => { const done = await clip.drop(run ? asWords() : await asPicture(), ev.clientX, ev.clientY); if (done !== false) clip.stop(); });
    };
    el.addEventListener('pointermove', go); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  };

  const S = (r) => ({ x: r.x * zoom + view.x, y: r.y * zoom + view.y, width: r.w * zoom, height: r.h * zoom });
  const marks = run ? linesOf(run).map((l) => ({ x: l.x - PAD, y: l.y - 2, w: l.w + PAD * 2, h: l.h + 4 })) : area ? [area] : [];
  const holes = drawing ? [drawing] : marks;
  const id = `clip-${source.id}`;
  const hint = words === null ? 'Reading the page…' : words.length ? 'Tap a sentence, or drag over the part you want' : 'Drag over the part you want';

  return (
    <div className="clip" data-testid="clip-layer">
      <div ref={host} className="clip-touch" tabIndex={0} role="application" aria-label={`Cut out part of ${source.title || 'the picture'}`} aria-describedby={`${id}-how`} onKeyDown={keys}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}>
        <span id={`${id}-how`} className="sr-only">The arrow keys choose a sentence, Shift and an arrow key take more, W takes the whole page, Enter puts it on the board, Escape ends.</span>
        <svg width={box.width} height={box.height} aria-hidden="true">
          <defs><mask id={id}><rect width="100%" height="100%" fill="#fff" />{holes.map((r, i) => <rect key={i} {...S(r)} rx={run && !drawing ? 5 : 3} fill="#000" />)}</mask></defs>
          {holes.length > 0 && <rect className="clip-dim" width="100%" height="100%" mask={`url(#${id})`} />}
          {!drawing && run && marks.map((r, i) => <rect key={i} className="clip-line" {...S(r)} rx={5} />)}
          {(drawing || (area && !run)) && <rect className="clip-area" {...S(drawing || area)} rx={3} />}
        </svg>
      </div>
      <span className="sr-only" role="status">{said}</span>
      {held && createPortal(<span className="text-ghost carried" style={{ left: held.x, top: held.y }}>{run ? (text.length > 70 ? `${text.slice(0, 70)}…` : text) : 'Picture'}</span>, document.body)}
      <div className={`clip-bar${pick ? ' chosen' : ''}`} role="group" aria-label="Cut out">
        {busy ? <p className="clip-hint" role="status"><span className="spinner sm" />{busy}</p> : draft !== null ? (
          <>
            <label className="clip-check">Read from a picture. Check it before you use it.
              <textarea autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} rows={4} /></label>
            <div className="row">
              <button className="btn primary" disabled={!draft.trim()} onClick={() => put(asWords(draft.trim()))}><Icon name="quote" size={20} />Put words on the board</button>
              <button className="btn" onClick={() => setDraft(null)}>Back</button>
            </div>
          </>
        ) : !pick ? (
          <div className="row">
            <p className="clip-hint"><Icon name="cut" size={20} />{hint}</p>
            <button className="btn" onClick={whole}>Whole page</button>
            <button className="btn" onClick={clip.stop}>Done</button>
          </div>
        ) : (
          <>
            {text && <p className="clip-text" tabIndex={0} data-testid="clip-text">{text}</p>}
            <div className="row">
              {run ? <button className="btn primary" onClick={putWords}><Icon name="quote" size={20} />Put on the board</button>
                : <button className="btn primary" onClick={putPicture}><Icon name="image" size={20} />Put on the board</button>}
              {clip.show && <button className="btn" onClick={show}><Icon name="maximize" size={20} />Show large</button>}
              {more && <button className="btn" onClick={more}><Icon name="plus" size={20} />Next sentence</button>}
              {run ? <button className="btn" onClick={putPicture}><Icon name="image" size={20} />As a picture</button>
                : text ? <button className="btn" onClick={putWords}><Icon name="quote" size={20} />Only the words</button>
                  : <button className="btn" onClick={read}><Icon name="text" size={20} />Read the words</button>}
              {clip.drop && <button className="btn" style={{ touchAction: 'none', cursor: 'grab' }} onPointerDown={carry}><Icon name="move" size={20} />Move</button>}
              {clip.look && <button className="btn" onClick={() => (text ? clip.look({ words: text }) : doing('Cutting it out…', async () => clip.look({ picture: { file: await picture(area) } })))}><Icon name="search" size={20} />Google</button>}
              <button className="btn ghost icon-only" aria-label="Choose again" title="Choose again" onClick={() => { setPick(null); host.current.focus(); }}><Icon name="close" size={20} /></button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------- words and pictures of a page drawn as HTML ----------
const INLINE = /^(inline|contents|ruby)/;
const blockOf = (node, root) => { let e = node.parentElement; while (e !== root && INLINE.test(getComputedStyle(e).display)) e = e.parentElement; return e; };
// Where every word of an element stands, in page units. `mark` gives each word its element, for drawing.
export function domWords(root, mark = false) {
  const o = root.getBoundingClientRect(), k = o.width / root.offsetWidth || 1;
  const out = [], blocks = new Map(), range = document.createRange();
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let last = null; // { block, open }: did the text before end without a space?
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const s = n.data;
    if (!s) continue;
    const el = blockOf(n, root);
    if (!blocks.has(el)) blocks.set(el, blocks.size);
    if (!s.trim()) { if (last) last.open = false; continue; }
    const kind = n.parentElement.closest('sup') ? 'sup' : n.parentElement.closest('sub') ? 'sub' : null;
    for (const m of s.matchAll(/\S+/g)) {
      range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
      const r = range.getBoundingClientRect();
      if (!r.width) continue;
      const glue = m.index === 0 && last?.open && last.el === el;
      out.push({ t: kind && !mark ? scripted(m[0], kind) : m[0], x: (r.left - o.left) / k, y: (r.top - o.top) / k, w: r.width / k, h: r.height / k, block: blocks.get(el), ...(glue ? { glue: true } : {}), ...(mark ? { el: n.parentElement } : {}) });
    }
    last = { el, open: !/\s$/.test(s) };
  }
  return out;
}
