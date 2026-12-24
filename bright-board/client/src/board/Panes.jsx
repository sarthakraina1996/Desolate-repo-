import { useTogether } from './together.js';
import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../ui/icons.jsx';
import { Pic } from '../ui/pics.jsx';
import Surface, { ZOOM } from './Surface.jsx';
import { openPdf, readWorkbook } from './importers.js';
import { convertDocument } from './documents.js';
import { sectionText } from '@shared/documents.js';
import { Dialog } from '../ui/common.jsx';
import ClipLayer, { domWords } from './ClipLayer.jsx';
import { pdfPart, imagePart, domPart, loadImage } from './clip-draw.js';
import { unionBounds } from './ink.js';
import { pdfWords } from '@shared/clip.js';
import { MeasureLayer, measureObjects } from './FilePanes.jsx';
import { layerOf, newPage } from '@shared/board-model.js';
import { getter, displayCell, verifyCell, colName, refOf, parseRange, parseRef } from '@shared/workbook.js';

const PDF_SCALE = 1.5; // world units per PDF point
const TYPE_ICON = { board: 'pen', pdf: 'paper', image: 'image', workbook: 'data', document: 'book', slides: 'notes', drawing: 'ruler', model: 'model', sim: 'sim', game: 'game', empty: 'plus' };

const CUTS = ['pdf', 'image', 'document', 'slides', 'drawing'];
// Notes over a page with the room each takes, so that those inside a cut-out part can go along.
export const inkOf = (objects) => objects.map((object) => ({ object, box: unionBounds([object]) }));

// Pane frame: header with title, page controls and a menu; content below. A whiteboard that fills the
// screen has no frame: its pages and its menu are in the card beside the tools (`inDock` is that card,
// or null while it is away).
// What the board screen adds to a pane's bar: the way to the boards on the first one, the way back to a
// list, and a cross that closes what is not a whiteboard.
export const Lead = createContext({});

export function PaneFrame({ pane, clip, active, maximised, onActivate, menu, controls, children, slotLabel, inDock }) {
  const bare = inDock !== undefined;
  const lead = useContext(Lead);
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const opener = useRef(null), list = useRef(null);
  useEffect(() => {
    if (!open) return;
    list.current?.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => {
      if (e.key === 'Escape') { setOpen(false); opener.current?.focus(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = [...(list.current?.querySelectorAll('button:not(:disabled)') || [])], at = items.indexOf(document.activeElement);
      if (at < 0) return;
      e.preventDefault();
      items[(at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', esc); };
  }, [open]);
  const options = (face, now) => (
    <div className="pane-menu" ref={ref}>
      <button ref={opener} className={bare ? 'page-count' : 'btn ghost icon-only'} aria-label={`${pane.title} options${now ? `, page ${now}` : ''}`} aria-expanded={open} title={bare ? 'Pages and background' : undefined} onClick={() => setOpen(!open)}>{face}</button>
      {open && <div ref={list} className="menu" role="group" aria-label={`${pane.title} options`} onClick={() => { setOpen(false); opener.current?.focus(); }}>{menu}</div>}
    </div>
  );
  const lock = pane.locked && <span className="pane-lock" title="Locked: you can scroll and zoom, but not write here."><Icon name="lock" size={16} />Locked</span>;
  if (bare) {
    return (
      <section className={`pane bare${active ? ' active' : ''}`} onPointerDownCapture={onActivate} aria-label={slotLabel}>
        {inDock && createPortal(<header className="pane-head in-dock"><h2 className="sr-only pane-title">{pane.title}</h2>{controls(options)}</header>, inDock)}
        <div className="pane-body">{children}{lock}</div>
      </section>
    );
  }
  return (
    <section className={`pane${active ? ' active' : ''}${maximised ? ' maximised' : ''}`} onPointerDownCapture={onActivate} aria-label={slotLabel}>
      <header className="pane-head">
        {lead.before}
        {lead.back && <button className="btn back" title={pane.type === 'model' ? 'Back to the 3D models' : pane.type === 'game' ? 'Back to the games' : 'Back to the experiments'} onClick={lead.back}><Icon name="back" size={20} />Back</button>}
        <Icon name={TYPE_ICON[pane.type]} size={22} />
        <h2 className="pane-title" title={pane.title}>{pane.title}</h2>
        {lock}
        {typeof controls === 'function' ? controls() : controls}
        {clip && CUTS.includes(pane.type) && <button className="btn ghost icon-only" aria-label="Cut out" aria-pressed={clip.on} title="Cut out a sentence or a part (C)" onClick={() => (clip.on ? clip.stop() : clip.start())}><Icon name="cut" size={20} /></button>}
        {options(<Icon name="dots" size={20} />)}
        {lead.close && pane.type !== 'board' && <button className="btn ghost icon-only" aria-label={`Close ${pane.title}`} title="Close" onClick={lead.close}><Icon name="close" size={20} /></button>}
      </header>
      <div className="pane-body">{children}</div>
    </section>
  );
}

export function PageControls({ page, count, onPage, onAdd, options }) {
  const number = <span className="page-num" aria-live="polite">{page + 1} of {count}</span>;
  return (
    <div className={`page-controls${count < 2 ? ' one' : ''}`}>
      <button className="btn ghost icon-only sm" aria-label="Previous page" disabled={page <= 0} onClick={() => onPage(page - 1)}><Icon name="prev" size={18} /></button>
      {options ? options(<><Pic name="layers" size={26} />{number}</>, `${page + 1} of ${count}`) : number}
      <button className="btn ghost icon-only sm" aria-label="Next page" disabled={page >= count - 1} onClick={() => onPage(page + 1)}><Icon name="forward" size={18} /></button>
      {onAdd && <button className="btn ghost icon-only sm" aria-label="Add page" title="Add page" onClick={onAdd}><Icon name="plus" size={18} /></button>}
    </div>
  );
}

// Observes an element's size; re-attaches if the ref starts pointing at a different element
// (for example after a loading state is replaced by the real content).
export function useSize(ref) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const observed = useRef({ el: null, ro: null });
  useEffect(() => {
    const el = ref.current;
    if (el === observed.current.el) return;
    observed.current.ro?.disconnect();
    observed.current = { el, ro: null };
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ width: Math.round(e.contentRect.width), height: Math.round(e.contentRect.height) }));
    ro.observe(el);
    observed.current.ro = ro;
  });
  useEffect(() => () => observed.current.ro?.disconnect(), []);
  return size;
}

export function fitView(content, box, pad = 24) {
  if (!content?.width || !box.width) return { x: 0, y: 0, zoom: 1 };
  const z = Math.min(ZOOM.max, Math.max(ZOOM.min, Math.min((box.width - 2 * pad) / content.width, (box.height - 2 * pad) / content.height)));
  return { zoom: z, x: (box.width - content.width * z) / 2, y: Math.max(pad, (box.height - content.height * z) / 2) };
}

// Fits a page when it opens, and again when the pane changes size, unless the person has zoomed or
// moved it since.
export function useFit(size, box, view, setView) {
  const last = useRef(null);
  useEffect(() => {
    if (!size || !box.width) return;
    const same = view && last.current && ['x', 'y', 'zoom'].every((k) => Math.abs(view[k] - last.current[k]) < 1e-6);
    if (view && !same) return;
    const v = fitView(size, box);
    if (view && v.zoom === view.zoom && v.x === view.x && v.y === view.y) return;
    last.current = v;
    setView(v);
  }, [size, box.width, box.height, view, setView]); // eslint-disable-line react-hooks/exhaustive-deps
}

// ---------- whiteboard ----------
export function BoardPane(props) {
  const { pane, store, tool, active, onActivate, views, setViews, toast, menuExtra, openCard } = props;
  const together = useTogether();
  const page = pane.pages[pane.page];
  const key = `${pane.id}:${page.id}`;
  const view = views[key] || { x: 0, y: 0, zoom: 1 };
  const setView = useCallback((v) => setViews((s) => ({ ...s, [key]: v })), [key, setViews]);
  const goPage = (n) => store.change(() => { pane.page = n; });
  const addPage = () => store.apply({ kind: 'page.add', pane: pane.id, index: pane.page + 1, page: newPage(page.background) });
  const menu = (
    <>
      <button className="menu-item" onClick={() => openCard('pages', pane.id)}>All pages</button>
      <button className="menu-item" onClick={() => openCard('paper', pane.id)}>Board background</button>
      <hr />
      <button className="menu-item" onClick={addPage}>Add page after this</button>
      <button className="menu-item" disabled={pane.pages.length < 2} onClick={() => store.apply({ kind: 'page.remove', pane: pane.id, index: pane.page })}>Delete this page</button>
      <button className="menu-item" onClick={() => setView({ x: 0, y: 0, zoom: 1 })}>Reset view</button>
      {menuExtra}
    </>
  );
  return (
    <PaneFrame {...props} menu={menu} controls={(options) => <PageControls page={pane.page} count={pane.pages.length} onPage={goPage} onAdd={addPage} options={options} />}>
      <Surface paneId={pane.id} page={pane.page} objects={page.objects} view={view} setView={setView} tool={tool}
        apply={store.apply} paper={page.background} active={active} onActivate={onActivate} toast={toast} mediaUrl={store.mediaUrl} readOnly={!!pane.locked || store.board?.remoteAccess === 'view'}
        onLiveInk={props.presenting?.onLiveInk} onLaser={props.presenting?.onLaser} sharable />
      {together.pane !== pane.id && (!props.quiet || view.zoom !== 1 || tool.tool === 'hand') && <ZoomChip view={view} setView={setView} />}
    </PaneFrame>
  );
}

export function ZoomChip({ view, setView, onFit }) {
  return (
    <div className="zoom-chip" onPointerDown={(e) => e.stopPropagation()}>
      <button aria-label="Zoom out" onClick={() => setView({ ...view, zoom: Math.max(ZOOM.min, view.zoom / 1.25) })}>−</button>
      <button data-zoom aria-label={`${Math.round(view.zoom * 100)}%, reset zoom`} title="Reset zoom" onClick={onFit || (() => setView({ ...view, zoom: 1 }))}>{Math.round(view.zoom * 100)}%</button>
      <button aria-label="Zoom in" onClick={() => setView({ ...view, zoom: Math.min(ZOOM.max, view.zoom * 1.25) })}>+</button>
    </div>
  );
}

// ---------- documents (text, Markdown, Word, EPUB) ----------
const DOC_W = 760; // reading column in world units

export function DocumentPane(props) {
  const { pane, store, tool, active, onActivate, views, setViews, toast, menuExtra } = props;
  const body = useRef(null);
  const box = useSize(body);
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState('');
  const [height, setHeight] = useState(0);
  const [contents, setContents] = useState(false);
  const key = `${pane.id}:${pane.page}`;
  const view = views[key];
  const setView = useCallback((v) => setViews((s) => ({ ...s, [key]: v })), [key, setViews]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const m = await store.mediaUrl(pane.source.hash);
      if (!m) throw new Error('The original document is not on this device.');
      const bytes = new Uint8Array(await (await fetch(m)).arrayBuffer());
      return convertDocument(pane.source.hash, bytes, pane.source.name);
    })().then((d) => alive && setDoc(d), (e) => alive && setError(e.message || 'This document could not be opened.'));
    return () => { alive = false; };
  }, [pane.source.hash, store.mediaUrl]);

  const section = doc?.sections[Math.min(pane.page, doc.sections.length - 1)];
  const size = { width: DOC_W, height: Math.max(height, 400) };
  const fitWidth = useCallback(() => setView({ zoom: Math.min(1.6, Math.max(ZOOM.min, (box.width - 48) / DOC_W)), x: Math.max(24, (box.width - DOC_W * Math.min(1.6, (box.width - 48) / DOC_W)) / 2), y: 24 }), [box.width, setView]);
  useEffect(() => { if (section && box.width && !view) fitWidth(); }, [section, box.width, view, fitWidth]);

  const goPage = (n) => store.change(() => { pane.page = n; });
  const docEl = () => body.current.querySelector('.doc-page');
  const objects = layerOf(pane, pane.page);
  const menu = (
    <>
      <button className="menu-item" disabled={!doc} onClick={() => setContents(true)}>Contents and search</button>
      <button className="menu-item" onClick={fitWidth}>Fit width</button>
      <button className="menu-item" disabled={!objects.length} onClick={() => store.apply({ kind: 'remove', pane: pane.id, page: pane.page, ids: objects.map((o) => o.id) })}>Clear notes in this section</button>
      {menuExtra}
    </>
  );
  return (
    <PaneFrame {...props} menu={menu} controls={<>
      {doc?.warnings?.length > 0 && <span className="pane-lock conv" title={doc.warnings.join(' ')}><Icon name="warning" size={16} /><span>Converted</span></span>}
      <PageControls page={pane.page} count={doc?.sections.length || pane.pageCount || 1} onPage={goPage} />
    </>}>
      <div ref={body} className="fill">
        {error ? <PaneError message={error} /> : !section || !view ? <div className="pane-loading"><div className="spinner" /></div> : (
          <>
            <Surface onPage={props.clip?.from} paneId={pane.id} page={pane.page} objects={objects} view={view} setView={setView} tool={tool}
              apply={store.apply} paper="plain" active={active} onActivate={onActivate} toast={toast} mediaUrl={store.mediaUrl} readOnly={!!pane.locked || store.board?.remoteAccess === 'view'}
              contentSize={size} underlay={<DocPage html={section.html} lang={doc.language} onHeight={setHeight} />} />
            {props.clip?.on && <ClipLayer clip={props.clip} view={view} setView={setView} box={box} size={size} notes={inkOf(objects)} toast={toast} wordsKey={`${pane.page}:${height}`}
              source={{ id: pane.id, title: pane.title, where: section.title && section.title !== pane.title ? section.title.slice(0, 80) : doc.sections.length > 1 ? `section ${pane.page + 1}` : '' }} getWords={() => domWords(docEl())} picture={(r) => domPart(docEl(), r, pane.title)} />}
            <ZoomChip view={view} setView={setView} onFit={fitWidth} />
          </>
        )}
      </div>
      {contents && doc && <DocContents doc={doc} current={pane.page} onGo={(i) => { goPage(i); setContents(false); }} onClose={() => setContents(false)} />}
    </PaneFrame>
  );
}

function DocPage({ html, lang, onHeight }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    const ro = new ResizeObserver(() => onHeight(el.offsetHeight));
    ro.observe(el);
    onHeight(el.offsetHeight);
    return () => ro.disconnect();
  }, [html, onHeight]);
  // html was sanitised when the document was converted (see documents.js).
  return <article ref={ref} className="doc-page" lang={lang || undefined} style={{ width: DOC_W }} dangerouslySetInnerHTML={{ __html: html }} />;
}

function DocContents({ doc, current, onGo, onClose }) {
  const [q, setQ] = useState('');
  const texts = useMemo(() => doc.sections.map(sectionText), [doc]);
  const needle = q.trim().toLowerCase();
  const rows = doc.sections.map((s, i) => {
    if (!needle) return { i, title: s.title, hits: 0 };
    const t = texts[i].toLowerCase();
    let hits = 0;
    for (let k = t.indexOf(needle); k !== -1 && hits < 999; k = t.indexOf(needle, k + needle.length)) hits++;
    const at = t.indexOf(needle);
    return { i, title: s.title, hits, snippet: at >= 0 ? '…' + texts[i].slice(Math.max(0, at - 40), at + needle.length + 60) + '…' : '' };
  }).filter((r) => !needle || r.hits);
  return createPortal(
    <Dialog title={doc.title || 'Contents'} onClose={onClose}>
      {doc.warnings?.map((w) => <p key={w} className="notice warn small" style={{ marginBottom: '0.75rem' }}><Icon name="warning" size={18} /><span>{w}</span></p>)}
      <input className="input" type="search" placeholder="Search this document" aria-label="Search this document" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      <p className="small muted" style={{ margin: '0.5rem 0' }}>{needle ? `${rows.reduce((n, r) => n + r.hits, 0)} matches in ${rows.length} section${rows.length === 1 ? '' : 's'}` : `${doc.sections.length} sections`}</p>
      <ol className="doc-toc">
        {rows.slice(0, 200).map((r) => (
          <li key={r.i}>
            <button className="menu-item" aria-current={r.i === current ? 'true' : undefined} onClick={() => onGo(r.i)}>
              <span className="n">{r.i + 1}</span><span><b>{r.title}</b>{r.snippet && <span className="snip">{r.snippet}</span>}</span>{r.hits > 0 && <span className="hits">{r.hits}</span>}
            </button>
          </li>
        ))}
      </ol>
    </Dialog>,
    document.body,
  );
}

// ---------- PDF ----------
export function PdfPane(props) {
  const { pane, store, tool, active, onActivate, views, setViews, toast, menuExtra } = props;
  const body = useRef(null);
  const box = useSize(body);
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState('');
  const [size, setSize] = useState(null);
  const [measuring, setMeasuring] = useState(false);
  const key = `${pane.id}:${pane.page}`;
  const view = views[key];
  const setView = useCallback((v) => setViews((s) => ({ ...s, [key]: v })), [key, setViews]);

  useEffect(() => {
    let alive = true;
    store.mediaUrl(pane.source.hash).then((url) => {
      if (!url) throw new Error('The original PDF is not on this device.');
      return openPdf(pane.source.hash, url);
    }).then((d) => alive && setDoc(d), (e) => alive && setError(e.message || 'This PDF could not be opened.'));
    return () => { alive = false; };
  }, [pane.source.hash, store.mediaUrl]);

  useEffect(() => {
    if (!doc) return;
    let alive = true;
    doc.getPage(pane.page + 1).then((p) => {
      const vp = p.getViewport({ scale: PDF_SCALE });
      if (alive) setSize({ width: vp.width, height: vp.height, page: p });
    });
    return () => { alive = false; };
  }, [doc, pane.page]);

  useFit(size, box, view, setView);

  const goPage = (n) => store.change(() => { pane.page = n; });
  const objects = layerOf(pane, pane.page);
  const menu = (
    <>
      <button className="menu-item" onClick={() => setView(fitView(size, box))}>Fit page</button>
      <button className="menu-item" disabled={!size} onClick={() => setMeasuring(true)}>Measure on this plan</button>
      <button className="menu-item" disabled={!size} onClick={async () => { const vp = size.page.getViewport({ scale: PDF_SCALE * 2 }); const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; await size.page.render({ canvasContext: c.getContext('2d'), viewport: vp, canvas: c }).promise; const blob = await new Promise((r) => c.toBlob(r, 'image/png')); props.toBoard(new File([blob], `${pane.title} page ${pane.page + 1}.png`, { type: 'image/png' }), size, objects); }}>Put this page on a whiteboard</button>
      <button className="menu-item" onClick={() => size && setView({ zoom: (box.width - 48) / size.width, x: 24, y: 24 })}>Fit width</button>
      <button className="menu-item" disabled={!objects.length} onClick={() => store.apply({ kind: 'remove', pane: pane.id, page: pane.page, ids: objects.map((o) => o.id) })}>Clear notes on this page</button>
      {menuExtra}
    </>
  );
  return (
    <PaneFrame {...props} menu={menu} controls={<PageControls page={pane.page} count={pane.pageCount} onPage={goPage} />}>
      <div ref={body} className="fill">
        {error ? <PaneError message={error} /> : !size || !view ? <div className="pane-loading"><div className="spinner" /></div> : (
          <>
            <Surface onPage={props.clip?.from} paneId={pane.id} page={pane.page} objects={objects} view={view} setView={setView} tool={tool}
              apply={store.apply} paper="plain" active={active} onActivate={onActivate} toast={toast} mediaUrl={store.mediaUrl} readOnly={!!pane.locked || store.board?.remoteAccess === 'view'}
              contentSize={size} underlay={<PdfCanvas page={size.page} size={size} zoom={view.zoom} />} />
            {props.clip?.on && <ClipLayer clip={props.clip} view={view} setView={setView} box={box} size={size} notes={inkOf(objects)} toast={toast} wordsKey={size.page}
              source={{ id: pane.id, title: pane.title, where: `page ${pane.page + 1}` }} getWords={() => pageWords(size.page)} picture={(r) => pdfPart(size.page, PDF_SCALE, r, `${pane.title} page ${pane.page + 1}`)} />}
            {measuring && <Measuring pane={pane} store={store} view={view} box={box} close={() => setMeasuring(false)} />}
            <ZoomChip view={view} setView={setView} onFit={() => setView(fitView(size, box))} />
          </>
        )}
      </div>
    </PaneFrame>
  );
}

// The words of a PDF page where they are printed. Turned text is left out: it can be cut as a picture.
async function pageWords(page) {
  const { items, styles } = await page.getTextContent();
  const pen = document.createElement('canvas').getContext('2d');
  const measure = (t, i) => { pen.font = `100px ${i.family}`; return pen.measureText(t).width / 100; };
  const vp = page.getViewport({ scale: PDF_SCALE });
  return pdfWords(items.filter((i) => typeof i.str === 'string').map((i) => {
    const [a, b, , , e, f] = i.transform, [x, y] = vp.convertToViewportPoint(e, f), [x2, y2] = vp.convertToViewportPoint(e + a, f + b);
    return { str: i.str + (i.hasEOL && !/\s$/.test(i.str) ? ' ' : ''), x, y, w: i.width * PDF_SCALE, family: styles[i.fontName]?.fontFamily || 'sans-serif', size: Math.hypot(x2 - x, y2 - y) || i.height * PDF_SCALE, turned: Math.abs(y2 - y) > Math.abs(x2 - x) * 0.1 || x2 < x };
  }), measure);
}

function PdfCanvas({ page, size, zoom }) {
  const ref = useRef(null);
  const [renderZoom, setRenderZoom] = useState(zoom);
  // Re-render sharply after zooming settles; scale the last render in the meantime.
  useEffect(() => { const t = setTimeout(() => setRenderZoom(zoom), 160); return () => clearTimeout(t); }, [zoom]);
  useEffect(() => {
    const dpr = window.devicePixelRatio || 1;
    const k = Math.min(renderZoom * dpr, Math.sqrt(16e6 / (size.width * size.height)));
    const vp = page.getViewport({ scale: PDF_SCALE * k });
    const c = ref.current;
    c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    const task = page.render({ canvasContext: c.getContext('2d'), viewport: vp, canvas: c });
    task.promise.catch(() => {});
    return () => task.cancel();
  }, [page, size, renderZoom]);
  return <canvas ref={ref} className="pdf-page" style={{ width: size.width, height: size.height }} />;
}

// A plan's scale is set by marking a known length on it, page by page.
function Measuring({ pane, store, view, box, close }) {
  const page = pane.page || 0;
  const scale = pane.scale && (pane.scale.page || 0) === page ? pane.scale : null;
  return <MeasureLayer key={page} view={view} box={box} scale={scale} onClose={close} onScale={(s) => store.change((b) => { b.panes.find((p) => p.id === pane.id).scale = page ? { ...s, page } : s; })}
    onKeep={(pts, text) => store.apply({ kind: 'add', pane: pane.id, page, objects: measureObjects(pts, text, view.zoom) })} />;
}

// ---------- image ----------
export function ImagePane(props) {
  const { pane, store, tool, active, onActivate, views, setViews, toast, menuExtra } = props;
  const body = useRef(null);
  const box = useSize(body);
  const [img, setImg] = useState(null);
  const [measuring, setMeasuring] = useState(false);
  const [error, setError] = useState('');
  const key = `${pane.id}:0`;
  const view = views[key];
  const setView = useCallback((v) => setViews((s) => ({ ...s, [key]: v })), [key, setViews]);
  useEffect(() => {
    let alive = true;
    store.mediaUrl(pane.source.hash).then((url) => {
      if (!url) return setError('The original image is not on this device.');
      const i = new Image();
      i.onload = () => alive && setImg({ url, width: i.naturalWidth || 800, height: i.naturalHeight || 600 });
      i.onerror = () => alive && setError('This image could not be displayed.');
      i.src = url;
    });
    return () => { alive = false; };
  }, [pane.source.hash, store.mediaUrl]);
  useFit(img, box, view, setView);
  const objects = layerOf(pane, 0);
  const menu = (
    <>
      <button className="menu-item" onClick={() => setView(fitView(img, box))}>Fit image</button>
      <button className="menu-item" disabled={!img} onClick={() => setMeasuring(true)}>Measure on this picture</button>
      <button className="menu-item" disabled={!img} onClick={async () => props.toBoard(new File([await (await fetch(img.url)).blob()], pane.source.name, { type: pane.source.mime }), img, objects)}>Put this picture on a whiteboard</button>
      <button className="menu-item" disabled={!objects.length} onClick={() => store.apply({ kind: 'remove', pane: pane.id, page: 0, ids: objects.map((o) => o.id) })}>Clear notes</button>
      {menuExtra}
    </>
  );
  return (
    <PaneFrame {...props} menu={menu}>
      <div ref={body} className="fill">
        {error ? <PaneError message={error} /> : !img || !view ? <div className="pane-loading"><div className="spinner" /></div> : (
          <>
            <Surface onPage={props.clip?.from} paneId={pane.id} page={0} objects={objects} view={view} setView={setView} tool={tool} apply={store.apply}
              paper="plain" active={active} onActivate={onActivate} toast={toast} mediaUrl={store.mediaUrl} readOnly={!!pane.locked || store.board?.remoteAccess === 'view'}
              contentSize={img} underlay={<img src={img.url} alt={pane.title} draggable={false} style={{ width: img.width, height: img.height, display: 'block' }} />} />
            {props.clip?.on && <ClipLayer clip={props.clip} view={view} setView={setView} box={box} size={img} notes={inkOf(objects)} toast={toast} wordsKey={'picture'}
              source={{ id: pane.id, title: pane.title }} getWords={() => []} picture={async (r) => imagePart(await loadImage(img.url), r, pane.title)} />}
            {measuring && <Measuring pane={pane} store={store} view={view} box={box} close={() => setMeasuring(false)} />}
            <ZoomChip view={view} setView={setView} onFit={() => setView(fitView(img, box))} />
          </>
        )}
      </div>
    </PaneFrame>
  );
}

export function PaneError({ message }) {
  return <div className="pane-loading"><div className="notice warn" style={{ maxWidth: '26rem' }}><Icon name="warning" /><span>{message}</span></div></div>;
}

// ---------- workbook ----------
const ROW_H = 32;
const HEAD_W = 52;

export function WorkbookPane(props) {
  const { pane, store, menuExtra } = props;
  const [wb, setWb] = useState(null);
  const [error, setError] = useState('');
  const [sel, setSel] = useState('A1');
  const body = useRef(null);
  const box = useSize(body);
  const [scroll, setScroll] = useState({ top: 0, left: 0 });

  useEffect(() => {
    let alive = true;
    (async () => {
      const url = await store.mediaUrl(pane.source.hash);
      if (!url) throw new Error('The original workbook is not on this device.');
      const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
      return readWorkbook(bytes, pane.source.name);
    })().then((r) => alive && setWb(r), (e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [pane.source.hash, pane.source.name, store.mediaUrl]);

  const sheets = wb?.sheets?.filter((s) => !s.hidden) || (wb?.cells ? [{ ...wb, name: pane.title }] : []);
  const sheet = sheets.find((s) => s.name === pane.sheet) || sheets[0];
  const get = useMemo(() => (sheet ? getter(sheet) : null), [sheet]);
  const cell = sheet?.cells[sel];
  const check = cell && get ? verifyCell(cell, get) : null;

  const merged = useMemo(() => {
    const hidden = new Set(); const spans = {};
    for (const m of sheet?.merges || []) {
      const r = parseRange(m);
      if (!r) continue;
      spans[refOf(r.r1, r.c1)] = { rows: r.r2 - r.r1 + 1, cols: r.c2 - r.c1 + 1 };
      for (let i = r.r1; i <= r.r2; i++) for (let j = r.c1; j <= r.c2; j++) if (i !== r.r1 || j !== r.c1) hidden.add(refOf(i, j));
    }
    return { hidden, spans };
  }, [sheet]);

  const menu = (
    <>
      <p className="menu-label">Sheets</p>
      {sheets.map((s) => <button key={s.name} className="menu-item" onClick={() => store.change(() => { pane.sheet = s.name; })}>{sheet?.name === s.name ? '✓ ' : ''}{s.name}</button>)}
      {menuExtra}
    </>
  );

  const cellId = (ref) => `cell-${pane.id}-${ref}`;
  let grid = null;
  if (sheet) {
    const rows = Math.max(sheet.rows + 20, 60), cols = Math.max(sheet.cols + 4, 12);
    const widths = Array.from({ length: cols }, (_, c) => sheet.widths?.[c] || 100);
    const lefts = widths.reduce((a, w, i) => { a.push((a[i - 1] ?? HEAD_W) + (i ? widths[i - 1] : 0)); return a; }, []);
    const totalW = HEAD_W + widths.reduce((a, b) => a + b, 0);
    const fr = sheet.frozen?.rows || 0;
    // Virtualised: only rows and columns in view are rendered.
    const r0 = Math.max(fr, Math.floor(scroll.top / ROW_H) - 2), r1 = Math.min(rows, r0 + Math.ceil(box.height / ROW_H) + 6);
    let c0 = 0; while (c0 < cols - 1 && lefts[c0 + 1] < scroll.left) c0++;
    let c1 = c0; while (c1 < cols && lefts[c1] < scroll.left + box.width + 200) c1++;
    const visRows = [...Array.from({ length: fr }, (_, i) => i), ...Array.from({ length: Math.max(0, r1 - r0) }, (_, i) => r0 + i)];
    const cellEl = (r, c) => {
      const ref = refOf(r, c);
      if (merged.hidden.has(ref)) return null;
      const cl = sheet.cells[ref];
      const span = merged.spans[ref];
      const w = span ? widths.slice(c, c + span.cols).reduce((a, b) => a + b, 0) : widths[c];
      const text = cl ? displayCell(cl) : '';
      const numeric = cl && typeof cl.v === 'number';
      return (
        <div key={ref} id={cellId(ref)} role="gridcell" aria-colindex={c + 2} aria-colspan={span?.cols > 1 ? span.cols : undefined} aria-selected={sel === ref} className={`wb-cell${sel === ref ? ' sel' : ''}${cl?.f ? ' formula' : ''}`}
          style={{ left: lefts[c], top: r < fr ? scroll.top + ROW_H + r * ROW_H : ROW_H + r * ROW_H, width: w, height: span ? span.rows * ROW_H : ROW_H,
            fontWeight: cl?.b ? 800 : undefined, fontStyle: cl?.i ? 'italic' : undefined, background: cl?.bg || undefined,
            textAlign: cl?.a || (numeric ? 'right' : 'left'), zIndex: r < fr ? 2 : undefined }}
          onPointerDown={() => setSel(ref)} title={cl?.f || undefined}>{text}</div>
      );
    };
    grid = (
      <div className="wb-scroll" onScroll={(e) => setScroll({ top: e.currentTarget.scrollTop, left: e.currentTarget.scrollLeft })} 
        role="grid" aria-label={`${sheet.name} cells`} aria-rowcount={rows + 1} aria-colcount={cols + 1} aria-readonly="true" tabIndex={0} aria-activedescendant={cellId(sel)} onKeyDown={(e) => {
          const at = parseRef(sel) || { r: 0, c: 0 };
          const page = Math.max(1, Math.floor(box.height / ROW_H) - 2);
          const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], PageUp: [-page, 0], PageDown: [page, 0], Home: [0, -at.c] }[e.key];
          if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
          e.preventDefault();
          // Step over cells a merged one covers.
          let r = at.r, c = at.c;
          do { r += d[0]; c += d[1]; } while (merged.hidden.has(refOf(r, c)) && r > 0 && c > 0);
          r = Math.min(rows - 1, Math.max(0, r)); c = Math.min(cols - 1, Math.max(0, c));
          if (merged.hidden.has(refOf(r, c))) return;
          setSel(refOf(r, c));
          const el = e.currentTarget, top = (r + 1) * ROW_H, low = (1 + fr) * ROW_H;
          if (r >= fr) { if (top < el.scrollTop + low) el.scrollTop = top - low; else if (top + ROW_H > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW_H - el.clientHeight; }
          if (lefts[c] < el.scrollLeft + HEAD_W) el.scrollLeft = lefts[c] - HEAD_W; else if (lefts[c] + widths[c] > el.scrollLeft + el.clientWidth) el.scrollLeft = lefts[c] + widths[c] - el.clientWidth;
        }}>
        <div style={{ width: totalW, height: ROW_H * (rows + 1), position: 'relative' }}>
          <div className="wb-colhead" role="row" aria-rowindex={1} style={{ top: scroll.top, width: totalW }}>
            {Array.from({ length: c1 - c0 }, (_, i) => c0 + i).map((c) => <div key={c} role="columnheader" aria-colindex={c + 2} style={{ left: lefts[c], width: widths[c] }}>{colName(c)}</div>)}
          </div>
          {visRows.map((r) => (
            <div key={r} role="row" aria-rowindex={r + 2}>
              <div className="wb-rowhead" role="rowheader" aria-colindex={1} style={{ top: r < fr ? scroll.top + ROW_H + r * ROW_H : ROW_H + r * ROW_H, left: scroll.left, zIndex: r < fr ? 4 : 3 }}>{r + 1}</div>
              {Array.from({ length: c1 - c0 }, (_, i) => cellEl(r, c0 + i))}
            </div>
          ))}
          <div className="wb-corner" style={{ top: scroll.top, left: scroll.left }} />
        </div>
      </div>
    );
  }

  return (
    <PaneFrame {...props} menu={menu} controls={sheet && <span className="chip grey">{sheets.length} sheet{sheets.length === 1 ? '' : 's'}</span>}>
      <div className="wb">
        {error ? <PaneError message={error} /> : !wb ? <div className="pane-loading"><div className="spinner" /></div> : (
          <>
            {wb.warnings?.map((w) => <div key={w} className="notice warn wb-warn"><Icon name="warning" size={20} /><span>{w}</span></div>)}
            <div className="wb-formula">
              <span className="wb-ref">{sel}</span>
              <span className="wb-fx">{cell?.f ? <><b>fx</b> {cell.f}</> : cell ? displayCell(cell) : ''}</span>
              {check && cell?.f && <span className={`chip ${check.status === 'verified' ? 'green' : check.status === 'stale' ? 'red' : 'grey'}`} title={check.note}>
                {check.status === 'verified' ? '✓ Verified' : check.status === 'stale' ? 'Differs from saved value' : 'Shown as saved'}</span>}
            </div>
            <div ref={body} className="wb-body">{grid}</div>
            <div className="wb-tabs" role="tablist">
              {sheets.map((s) => (
                <button key={s.name} role="tab" aria-selected={s.name === sheet?.name} className={s.name === sheet?.name ? 'on' : ''}
                  onClick={() => { store.change(() => { pane.sheet = s.name; }); setSel('A1'); }}>{s.name}</button>
              ))}
            </div>
          </>
        )}
      </div>
    </PaneFrame>
  );
}

// ---------- empty slot ----------
export function EmptyPane({ onWhiteboard, onFile, hidden, onShow }) {
  return (
    <section className="pane empty-pane">
      <div className="empty-inner">
        <p className="h3">Add to this pane</p>
        <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
          <button className="btn" onClick={onWhiteboard}><Icon name="pen" />Whiteboard</button>
          <button className="btn" onClick={onFile}><Icon name="files" />Open a file</button>
        </div>
        {hidden?.length > 0 && (
          <div className="stack" style={{ marginTop: '1rem', justifyItems: 'center' }}>
            <span className="small muted">Or bring back</span>
            {hidden.map((p) => <button key={p.id} className="linkbtn" onClick={() => onShow(p.id)}>{p.title}</button>)}
          </div>
        )}
      </div>
    </section>
  );
}
