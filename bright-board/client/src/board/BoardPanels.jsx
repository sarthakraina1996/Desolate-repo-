// The cards that open over a board: its background, its pages, and what an empty board offers first.
import { useEffect, useRef, useState } from 'react';
import { clone, newPage, uid } from '@shared/board-model.js';
import { SURFACES, PATTERNS, paperName, paperOf } from '@shared/paper.js';
import { Icon } from '../ui/icons.jsx';
import { Pic } from '../ui/pics.jsx';
import { paperArt } from './ink.js';
import { pageThumb } from './exports.js';

export function SideCard({ title, onClose, children, foot }) {
  const ref = useRef(null);
  useEffect(() => {
    const was = document.activeElement;
    ref.current.focus({ preventScroll: true });
    const esc = (e) => { if (e.key === 'Escape' && ref.current?.contains(document.activeElement)) { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', esc, true);
    return () => { window.removeEventListener('keydown', esc, true); if (!document.activeElement || document.activeElement === document.body) was?.focus?.({ preventScroll: true }); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="side-card" ref={ref} tabIndex={-1} role="dialog" aria-label={title}>
      <header className="spread"><h2 className="h2">{title}</h2><button className="btn icon-only round" aria-label={`Close ${title.toLowerCase()}`} onClick={onClose}><Icon name="close" size={20} /></button></header>
      <div className="side-card-body">{children}</div>
      {foot && <footer>{foot}</footer>}
    </section>
  );
}

function Swatch({ background }) {
  const { bg, pat } = paperArt(background), id = `sw-${background}`;
  return (
    <svg className="paper-swatch" viewBox="0 0 140 84" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="140" height="84" fill={bg} />
      {pat && <><defs><pattern id={id} width={pat.size} height={pat.h} patternUnits="userSpaceOnUse" patternTransform="scale(0.62)" dangerouslySetInnerHTML={{ __html: pat.svg }} /></defs><rect width="140" height="84" fill={`url(#${id})`} /></>}
    </svg>
  );
}

// A surface and a pattern, each chosen on its own; the page changes at once, and Undo puts it back.
export function PaperPanel({ pane, apply, onClose }) {
  const [all, setAll] = useState(false);
  const now = paperOf(pane.pages[pane.page].background);
  const use = (surface, pattern, everywhere = all) => {
    const after = paperName(surface, pattern);
    const ops = pane.pages.map((p, index) => ({ kind: 'page.background', pane: pane.id, index, before: p.background, after })).filter((o) => o.before !== after && (everywhere || o.index === pane.page));
    if (ops.length) apply(ops.length === 1 ? ops[0] : { kind: 'batch', pane: pane.id, page: pane.page, ops });
  };
  const group = (label, list, value, pick) => (
    <div className="paper-group" role="radiogroup" aria-label={label}>
      {list.map(([k, text, bg]) => (
        <button key={k} role="radio" aria-checked={value === k} className="paper-choice" onClick={() => pick(k)}>
          <Swatch background={bg} /><span>{text}</span>{value === k && <i className="tick"><Icon name="check" size={14} /></i>}
        </button>
      ))}
    </div>
  );
  return (
    <SideCard title="Board background" onClose={onClose}
      foot={pane.pages.length > 1 && <label className="switch-row"><span>Use on all {pane.pages.length} pages</span><input type="checkbox" role="switch" checked={all} onChange={(e) => { setAll(e.target.checked); if (e.target.checked) use(now.surface, now.pattern, true); }} /></label>}>
      <p className="menu-label">Board</p>
      {group('Board', Object.entries(SURFACES).map(([k, s]) => [k, s.label, paperName(k, 'plain')]), now.surface, (k) => use(k, now.pattern))}
      <p className="menu-label">Lines</p>
      {group('Lines', Object.entries(PATTERNS).map(([k, l]) => [k, l, paperName(now.surface, k)]), now.pattern, (k) => use(now.surface, k))}
      {now.dark && <p className="small muted">On a dark board the four pens write in chalk. Dark ink already on the page is shown light, and is itself again on white.</p>}
    </SideCard>
  );
}

export function PagesPanel({ pane, version, store, onClose }) {
  const [thumbs, setThumbs] = useState([]);
  // Drawn when the panel opens and shortly after each change, not while someone is writing.
  useEffect(() => { const t = setTimeout(() => setThumbs(pane.pages.map((p) => { try { return { id: p.id, src: pageThumb(p, { places: true }), bg: paperOf(p.background).bg }; } catch { return { id: p.id, bg: paperOf(p.background).bg }; } })), thumbs.length ? 250 : 0); return () => clearTimeout(t); }, [version, pane]); // eslint-disable-line react-hooks/exhaustive-deps
  const page = pane.pages[pane.page], n = pane.pages.length;
  const add = (p) => store.apply({ kind: 'page.add', pane: pane.id, index: pane.page + 1, page: p });
  const move = (to) => store.apply({ kind: 'page.move', pane: pane.id, from: pane.page, to });
  return (
    <SideCard title="Pages" onClose={onClose} foot={
      <div className="row">
        <button className="btn lite" onClick={() => add({ ...clone(page), id: uid('pg') })}><Icon name="copy" size={20} />Duplicate</button>
        <button className="btn primary" onClick={() => add(newPage(page.background))}><Icon name="plus" size={20} />Add page</button>
      </div>}>
      <ol className="page-grid">
        {pane.pages.map((p, i) => {
          const t = thumbs.find((x) => x.id === p.id);
          return (
            <li key={p.id}>
              <button aria-current={i === pane.page ? 'page' : undefined} aria-label={`Page ${i + 1}${p.objects.length ? '' : ', empty'}`} onClick={() => store.change(() => { pane.page = i; })}>
                <span className="page-thumb" style={{ background: t?.bg }}>{t?.src && <img src={t.src} alt="" />}</span><b>{i + 1}</b>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="row page-moves">
        <button className="btn ghost sm" disabled={pane.page === 0} onClick={() => move(pane.page - 1)}><Icon name="back" size={18} />Earlier</button>
        <button className="btn ghost sm" disabled={pane.page === n - 1} onClick={() => move(pane.page + 1)}>Later<Icon name="next" size={18} /></button>
        <button className="btn ghost sm" disabled={n < 2} onClick={() => store.apply({ kind: 'page.remove', pane: pane.id, index: pane.page })}><Icon name="trash" size={18} />Delete</button>
      </div>
    </SideCard>
  );
}

// An empty board asks what it is for. The words never get in the way of a pen: a stroke that starts
// on one of them is handed to the board from the point where it began.
export function Starters({ items, onGone }) {
  const pressed = useRef(new Map()); // pointerId → where it came down
  const gone = useRef(onGone);
  gone.current = onGone;
  const hand = () => {
    const surface = document.querySelector('.stage .surface'), all = [...pressed.current.values()];
    pressed.current.clear();
    gone.current();
    for (const e of all) surface?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, button: 0, buttons: 1, pressure: e.pressure, width: e.width, height: e.height, clientX: e.clientX, clientY: e.clientY }));
  };
  // A second finger or pen, wherever it lands, means that this is no press of a button either.
  useEffect(() => {
    const other = (e) => {
      if (!e.isTrusted || !pressed.current.size) return;
      const onOne = e.target.closest?.('.starter');
      if (onOne) { pressed.current.set(e.pointerId, e); e.stopPropagation(); e.preventDefault(); }
      hand();
    };
    window.addEventListener('pointerdown', other, true);
    return () => window.removeEventListener('pointerdown', other, true);
  }, []);
  const down = (e) => { if (e.button === 0) pressed.current.set(e.pointerId, e.nativeEvent); };
  const move = (e) => { const p = pressed.current.get(e.pointerId); if (p && Math.hypot(e.clientX - p.clientX, e.clientY - p.clientY) >= 6) hand(); };
  const up = (e) => pressed.current.delete(e.pointerId);
  return (
    <div className="starters">
      <p className="hand">What are we working on?</p>
      <div className="starter-row">
        {items.map((it) => (
          <button key={it.label} className={`starter ${it.tint}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={it.run}>
            <span><Pic name={it.icon} size={44} /></span>{it.label}
          </button>
        ))}
      </div>
    </div>
  );
}
