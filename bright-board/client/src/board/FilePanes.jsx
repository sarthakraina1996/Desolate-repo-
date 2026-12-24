// Slides and drawings: read on this device, shown under the same ink layer as every other page.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import Surface from './Surface.jsx';
import ClipLayer, { domWords } from './ClipLayer.jsx';
import { imagePart, loadImage } from './clip-draw.js';
import { PaneFrame, PageControls, PaneError, ZoomChip, useSize, useFit, fitView, inkOf } from './Panes.jsx';
import { layerOf, uid } from '@shared/board-model.js';
import { LENGTH_UNITS } from '@shared/pane-extra.js';

const cache = new Map();
const once = (key, make) => { if (!cache.has(key)) cache.set(key, make().catch((e) => { cache.delete(key); throw e; })); return cache.get(key); };
const bytesOf = async (store, pane) => { const u = await store.mediaUrl(pane.source.hash); if (!u) throw new Error('The original file is not on this device.'); return new Uint8Array(await (await fetch(u)).arrayBuffer()); };
export const openSlides = (hash, bytes) => once(`s${hash}`, async () => (await import('@shared/pptx.js')).readPptx(bytes, { imageUrl: (b, mime) => URL.createObjectURL(new Blob([b], { type: mime })) }));
export const openDrawing = (hash, bytes) => once(`d${hash}`, async () => (await import('@shared/dxf.js')).readDxf(bytes));

function useFile(store, pane, open) {
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    bytesOf(store, pane).then((b) => open(pane.source.hash, b)).then((d) => alive && setDoc(d), (e) => alive && setError(e.message || 'This file could not be opened.'));
    return () => { alive = false; };
  }, [pane.source.hash, store.mediaUrl]); // eslint-disable-line react-hooks/exhaustive-deps
  return [doc, error];
}

// ---------- measuring ----------
// Lengths on a drawing, a PDF plan or a picture. `scale` says how many units one page unit is; a
// page without one is calibrated first by marking a length that is known. Never guessed.
export function MeasureLayer({ view, box, scale, snaps, onScale, onKeep, onClose }) {
  const [pts, setPts] = useState([]);
  const [known, setKnown] = useState('');
  const [unit, setUnit] = useState(scale?.unit || 'm');
  const [setting, setSetting] = useState(!scale);
  const [hover, setHover] = useState(null);
  const at = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const p = { x: (e.clientX - r.left - view.x) / view.zoom, y: (e.clientY - r.top - view.y) / view.zoom };
    let best = 13 / view.zoom, hit = null;
    for (const s of snaps || []) { const d = Math.hypot(s[0] - p.x, s[1] - p.y); if (d < best) { best = d; hit = { x: s[0], y: s[1], snap: true }; } }
    return hit || p;
  };
  const S = (p) => ({ x: p.x * view.zoom + view.x, y: p.y * view.zoom + view.y });
  const all = pts.length === 1 && hover ? [pts[0], hover] : pts;
  const d = all.length === 2 ? Math.hypot(all[1].x - all[0].x, all[1].y - all[0].y) : 0;
  const text = scale && d ? lengthText(d * scale.k, scale.unit) : '';
  const mid = all.length === 2 ? S({ x: (all[0].x + all[1].x) / 2, y: (all[0].y + all[1].y) / 2 }) : null;
  return (
    <>
      <svg className="measure-layer" width={box.width} height={box.height} data-testid="measure-layer" onPointerMove={(e) => setHover(at(e))}
        onPointerDown={(e) => { e.stopPropagation(); const p = at(e); setPts((l) => (l.length === 2 ? [p] : [...l, p])); }}>
        {all.length === 2 && <path d={`M${S(all[0]).x} ${S(all[0]).y}L${S(all[1]).x} ${S(all[1]).y}`} />}
        {[...all, ...(all.length ? [] : hover ? [hover] : [])].map((p, i) => <circle key={i} cx={S(p).x} cy={S(p).y} r={p.snap ? 7 : 4} className={p.snap ? 'snap' : ''} />)}
      </svg>
      {text && !setting && <output className="model-dist" style={{ left: mid.x, top: mid.y }} data-testid="measured">{text}</output>}
      <div className="measure-bar">
        {setting ? (pts.length < 2 ? <span>Mark a length you know</span> : (
          <form onSubmit={(e) => { e.preventDefault(); const v = Number(known.replace(',', '.')); if (!(v > 0)) return; onScale({ k: v / d, unit }); setSetting(false); }}>
            <span>That length is</span><input autoFocus inputMode="decimal" aria-label="Known length" value={known} onChange={(e) => setKnown(e.target.value)} />
            <select aria-label="Unit" value={unit} onChange={(e) => setUnit(e.target.value)}>{Object.keys(LENGTH_UNITS).map((u) => <option key={u}>{u}</option>)}</select>
            <button className="btn primary sm" disabled={!(Number(known.replace(',', '.')) > 0)}>Set scale</button>
          </form>
        )) : <><span>{pts.length === 1 ? 'Mark the other end' : 'Mark two points'}</span>
          {pts.length === 2 && <button className="btn sm" onClick={() => { onKeep(pts, text); setPts([]); }}>Keep on page</button>}
          {onScale && <button className="btn ghost sm" onClick={() => { setSetting(true); setPts([]); }}>Change scale</button>}</>}
        <button className="btn ghost sm" onClick={onClose}>Done</button>
      </div>
    </>
  );
}
export function lengthText(v, unit) {
  if (unit === 'mm' && v >= 1000) return `${+(v / 1000).toFixed(3)} m`;
  return `${v >= 100 ? +v.toFixed(1) : +v.toFixed(2)} ${unit}`;
}
export const measureObjects = ([a, b], text, zoom = 1) => {
  const size = Math.max(12, 18 / zoom), up = Math.abs(b.y - a.y) > Math.abs(b.x - a.x);
  return [{ id: uid('sh'), type: 'shape', shape: { kind: 'arrow', x1: a.x, y1: a.y, x2: b.x, y2: b.y, head: 'both' }, color: '#C92026', width: Math.max(1.5, 2.5 / zoom) },
    { id: uid('t'), type: 'text', x: (a.x + b.x) / 2 + (up ? size * 0.5 : -text.length * size * 0.28), y: (a.y + b.y) / 2 - (up ? 0 : size * 0.5), text, size, color: '#C92026', font: 'sans' }];
};

// ---------- a page with ink over it ----------
export function PaperPage({ props, size, underlay, page = 0, fitKey, extra, measure, cut, busy, error }) {
  const { pane, store, tool, active, onActivate, views, setViews, toast } = props;
  const body = useRef(null);
  const box = useSize(body);
  const key = `${pane.id}:${fitKey ?? page}`;
  const view = views[key];
  const setView = useCallback((v) => setViews((s) => ({ ...s, [key]: v })), [key, setViews]);
  useFit(size, box, view, setView);
  return (
    <div ref={body} className="fill">
      {error ? <PaneError message={error} /> : busy || !size || !view ? <div className="pane-loading"><div className="spinner" /></div> : (
        <>
          <Surface onPage={cut ? props.clip?.from : undefined} paneId={pane.id} page={page} objects={layerOf(pane, page)} view={view} setView={setView} tool={tool} apply={store.apply}
            paper="plain" active={active} onActivate={onActivate} toast={toast} mediaUrl={store.mediaUrl} readOnly={!!pane.locked || store.board?.remoteAccess === 'view'} contentSize={size} underlay={typeof underlay === 'function' ? underlay(view) : underlay} />
          {measure && <MeasureLayer view={view} box={box} {...measure} onKeep={(pts, text) => store.apply({ kind: 'add', pane: pane.id, page, objects: measureObjects(pts, text, view.zoom) })} />}
          {props.clip?.on && cut && <ClipLayer clip={props.clip} view={view} setView={setView} box={box} size={size} notes={inkOf(layerOf(pane, page))} toast={toast} wordsKey={page}
            source={{ id: pane.id, title: pane.title, where: cut.where }} getWords={() => (cut.words ? domWords(body.current.querySelector(cut.words)) : [])} picture={cut.picture} />}
          {extra}
          <ZoomChip view={view} setView={setView} onFit={() => setView(fitView(size, box))} />
        </>
      )}
    </div>
  );
}

// ---------- slides ----------
export function SlidesPane(props) {
  const { pane, store, menuExtra, toBoard, toast } = props;
  const [deck, error] = useFile(store, pane, openSlides);
  const [notes, setNotes] = useState(false);
  const [all, setAll] = useState(false);
  const slide = deck?.slides[Math.min(pane.page, deck.slides.length - 1)];
  const size = useMemo(() => (deck ? { width: deck.width, height: deck.height } : null), [deck]);
  const goPage = (n) => store.change((b) => { b.panes.find((p) => p.id === pane.id).page = n; });
  const objects = layerOf(pane, pane.page);
  const menu = (
    <>
      <button className="menu-item" disabled={!deck} onClick={() => setAll(!all)}>{all ? 'Close overview' : 'All slides'}</button>
      <button className="menu-item" disabled={!slide?.notes} onClick={() => setNotes(!notes)}>{notes ? 'Hide speaker notes' : 'Speaker notes'}</button>
      <button className="menu-item" disabled={!slide} onClick={() => slidePicture(deck, slide).then((f) => toBoard(f, size, objects)).catch(() => toast('This browser could not turn the slide into a picture.'))}>Put this slide on a whiteboard</button>
      <button className="menu-item" disabled={!objects.length} onClick={() => store.apply({ kind: 'remove', pane: pane.id, page: pane.page, ids: objects.map((o) => o.id) })}>Clear notes on this slide</button>
      {menuExtra}
    </>
  );
  return (
    <PaneFrame {...props} menu={menu} controls={<>
      {deck && <span className="pane-lock conv" title={deck.warnings.join(' ')}><Icon name="warning" size={16} /><span>Converted</span></span>}
      <PageControls page={pane.page} count={deck?.slides.length || pane.pageCount || 1} onPage={goPage} />
    </>}>
      <PaperPage props={props} size={size} page={pane.page} error={error} busy={!slide}
        underlay={slide && <div className="slide-page" data-testid="slide" dangerouslySetInnerHTML={{ __html: slide.html }} />}
        cut={{ words: '.slide-page', where: `slide ${pane.page + 1}`, picture: async (r) => { const u = URL.createObjectURL(await slidePicture(deck, slide)); try { return await imagePart(await loadImage(u), r, slide.title, 2); } finally { URL.revokeObjectURL(u); } } }}
        extra={<>
          {notes && slide?.notes && <aside className="speaker-notes" onPointerDown={(e) => e.stopPropagation()}><b>Speaker notes (only here)</b><p>{slide.notes}</p></aside>}
          {all && <div className="slide-sorter" onPointerDown={(e) => e.stopPropagation()}>{deck.slides.map((s, i) => (
            <div key={i} className="slide-one">
              <div className="th" aria-hidden="true" style={{ aspectRatio: `${deck.width} / ${deck.height}` }}><div style={{ transform: `scale(${200 / deck.width})` }} dangerouslySetInnerHTML={{ __html: s.html }} /></div>
              <button aria-current={i === pane.page || undefined} onClick={() => { goPage(i); setAll(false); }}>Slide {i + 1}: {s.title}{s.hidden ? ' (hidden)' : ''}</button>
            </div>
          ))}</div>}
        </>} />
    </PaneFrame>
  );
}

// The slide as a picture: its HTML drawn by the browser inside an SVG, with its images packed in.
async function slidePicture(deck, slide) {
  let html = slide.html;
  for (const u of new Set([...html.matchAll(/src="(blob:[^"]+)"/g)].map((m) => m[1]))) {
    const b = await (await fetch(u)).blob();
    const d = await new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(b); });
    html = html.split(u).join(d);
  }
  const div = new DOMParser().parseFromString(html, 'text/html').body.firstChild;
  const x = new XMLSerializer().serializeToString(div);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${deck.width * 2}" height="${deck.height * 2}" viewBox="0 0 ${deck.width} ${deck.height}"><style>*{box-sizing:content-box}p{margin:0}</style><foreignObject width="100%" height="100%">${x}</foreignObject></svg>`;
  return svgPicture(svg, deck.width * 2, deck.height * 2, slide.title);
}
export async function svgPicture(svg, w, h, name) {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  return new File([blob], `${name}.png`, { type: 'image/png' });
}

// ---------- drawings ----------
const WIDE = 1200;
const escT = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const drawingSvg = (d, hidden, scale) => d.layers.filter((l) => !hidden.has(l.name)).map((l) => l.paths.map((p) => `<path d="${p.d}" fill="none" stroke="${p.color}" stroke-width="${scale}"/>`).join('')
  + l.texts.map((t) => `<text x="${t.x}" y="${t.y}" font-size="${t.h * 1.33}" text-anchor="${t.anchor}" fill="${t.color}" font-family="Manrope, Arial, sans-serif"${t.rot ? ` transform="rotate(${t.rot} ${t.x} ${t.y})"` : ''}>${escT(t.t)}</text>`).join('')).join('');

export function DrawingPane(props) {
  const { pane, store, menuExtra, toBoard } = props;
  const [d, error] = useFile(store, pane, openDrawing);
  const [side, setSide] = useState(false);
  const [measuring, setMeasuring] = useState(false);
  const size = useMemo(() => (d ? { width: WIDE, height: Math.max(80, (WIDE * d.box.h) / d.box.w) } : null), [d]);
  const k = d ? d.box.w / WIDE : 1; // drawing units in one page unit
  // Layers the file itself switches off start off; the person's own choices win after that.
  const hidden = useMemo(() => new Set(pane.hidden || (d ? d.layers.filter((l) => !l.on).map((l) => l.name) : [])), [pane.hidden, d]);
  const snaps = useMemo(() => (d ? d.snaps.map(([x, y]) => [(x - d.box.x) / k, (y - d.box.y) / k]) : []), [d, k]);
  const setHidden = (h) => store.change((b) => { b.panes.find((p) => p.id === pane.id).hidden = [...h]; });
  const own = d?.unit && LENGTH_UNITS[d.unit.name] ? { k, unit: d.unit.name } : null;
  const objects = layerOf(pane, 0);
  const inner = useMemo(() => (d ? (z) => drawingSvg(d, hidden, Math.max(k * 0.4, (1.4 * k) / z)) : null), [d, hidden, k]);
  const box = d && `${d.box.x} ${d.box.y} ${d.box.w} ${d.box.h}`;
  const menu = (
    <>
      <button className="menu-item" onClick={() => setSide(!side)}>Layers</button>
      <button className="menu-item" onClick={() => setMeasuring(true)}>Measure</button>
      <button className="menu-item" disabled={!d} onClick={async () => toBoard(await svgPicture(`<svg xmlns="http://www.w3.org/2000/svg" width="${size.width * 2}" height="${size.height * 2}" viewBox="${box}">${inner(1)}</svg>`, size.width * 2, size.height * 2, pane.title), size, objects)}>Put this drawing on a whiteboard</button>
      <button className="menu-item" disabled={!objects.length} onClick={() => store.apply({ kind: 'remove', pane: pane.id, page: 0, ids: objects.map((o) => o.id) })}>Clear notes</button>
      {menuExtra}
    </>
  );
  return (
    <PaneFrame {...props} menu={menu} controls={d && <>
      {d.warnings.length > 0 && <span className="pane-lock conv" title={d.warnings.join(' ')}><Icon name="warning" size={16} />{d.unit?.name || 'No units'}</span>}
      <button className="btn ghost icon-only sm" aria-label="Layers" aria-pressed={side} title="Layers" onClick={() => setSide(!side)}><Icon name="layers" size={20} /></button>
      <button className="btn ghost icon-only sm" aria-label="Measure" aria-pressed={measuring} title="Measure" onClick={() => setMeasuring(!measuring)}><Icon name="ruler" size={20} /></button>
    </>}>
      <PaperPage props={props} size={size} error={error} busy={!d}
        underlay={d && ((view) => <DrawingView key="d" size={size} box={box} inner={inner} zoom={view.zoom} />)}
        cut={{ picture: (r) => { const z = Math.min(4, 1800 / Math.max(r.w, r.h)); return svgPicture(`<svg xmlns="http://www.w3.org/2000/svg" width="${r.w * z}" height="${r.h * z}" viewBox="${d.box.x + r.x * k} ${d.box.y + r.y * k} ${r.w * k} ${r.h * k}">${inner(z)}</svg>`, r.w * z, r.h * z, pane.title); } }}
        measure={measuring && d ? { scale: own || pane.scale, snaps, onScale: own ? undefined : (s) => store.change((b) => { b.panes.find((p) => p.id === pane.id).scale = s; }), onClose: () => setMeasuring(false) } : null}
        extra={side && (
          <aside className="model-side" aria-label="Layers" onPointerDown={(e) => e.stopPropagation()}>
            <ul>{d.layers.map((l) => (
              <li key={l.name}><label className="nm"><span className="dot" style={{ background: l.color }} /><b>{l.name}</b></label>
                <input type="checkbox" aria-label={`Show ${l.name}`} checked={!hidden.has(l.name)} onChange={(e) => { const h = new Set(hidden); if (e.target.checked) h.delete(l.name); else h.add(l.name); setHidden(h); }} /></li>
            ))}</ul>
          </aside>
        )} />
    </PaneFrame>
  );
}
function DrawingView({ size, box, inner, zoom }) {
  // Line weight follows the zoom once it settles, so a large drawing is not rebuilt on every step.
  const [z, setZ] = useState(zoom);
  useEffect(() => { const t = setTimeout(() => setZ(zoom), 200); return () => clearTimeout(t); }, [zoom]);
  const html = useMemo(() => inner(z), [inner, z]);
  return <svg className="drawing-page" width={size.width} height={size.height} viewBox={box} data-testid="drawing" dangerouslySetInnerHTML={{ __html: html }} />;
}
