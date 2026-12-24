// What Shapes offers: draw it yourself and the board corrects it, or choose a shape and draw that one.
import { useEffect, useRef } from 'react';
import { FORM_LIST, GROUPS, formIn } from '@shared/forms.js';
import { linesPath, shapeLines } from '@shared/shapes.js';
import { Icon } from '../ui/icons.jsx';

// A shape as its own picture, fitted into a square.
const pictures = {};
function pictureOf(f) {
  if (pictures[f.id]) return pictures[f.id];
  const r = f.line ? 1.5 : Math.max(0.34, f.ratio || f.tap || 1), w = r >= 1 ? 32 : 32 * r, h = w / r, box = { x: 20 - w / 2, y: 20 - h / 2, w, h };
  const s = f.line ? { ...f.line, x1: 5, y1: 31, x2: 35, y2: 9 } : formIn(f.id, box);
  return (pictures[f.id] = linesPath(f.line?.head ? headed(s) : f.line?.dash ? [[[5, 31], [11, 26.6]], [[17, 22.2], [23, 17.8]], [[29, 13.4], [35, 9]]] : shapeLines(s, f.group === 'solid' ? -2 : 2)));
}
const headed = (s) => [[[s.x1, s.y1], [s.x2, s.y2]], [[26, 8], [35, 9], [31.5, 17.5]], ...(s.head === 'both' ? [[[14, 32], [5, 31], [8.5, 22.5]]] : [])];
export function FormPic({ id, size = 34 }) {
  const f = FORM_LIST.find((x) => x.id === id);
  return <svg className="form-pic" viewBox="0 0 40 40" width={size} height={size} aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d={pictureOf(f)} /></svg>;
}

export default function ShapesPanel({ form, onPick, onClose, focusIn }) {
  const ref = useRef(null);
  useEffect(() => {
    const away = (e) => { if (!ref.current?.contains(e.target) && !e.target.closest?.('[data-shapes-toggle]')) onClose(); };
    const esc = (e) => { if (e.key === 'Escape') onClose(ref.current?.contains(document.activeElement)); };
    window.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc); };
  }, [onClose]);
  useEffect(() => { if (focusIn) ref.current?.querySelector('[aria-checked="true"]')?.focus(); }, [focusIn]);
  // The arrow keys walk over the shapes as they lie; Enter takes the one they stand on.
  const walk = (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step || e.target.getAttribute('role') !== 'radio') return;
    e.preventDefault(); e.stopPropagation();
    const all = [...ref.current.querySelectorAll('[role=radio]')], i = all.indexOf(e.target);
    if (step[0]) { all[(i + step[0] + all.length) % all.length].focus(); return; }
    const mid = (b) => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, [x, y] = mid(e.target);
    const next = all.map((b) => ({ b, at: mid(b) })).filter(({ at }) => (at[1] - y) * step[1] > 8).sort((a, b) => Math.abs(a.at[1] - y) - Math.abs(b.at[1] - y) || Math.abs(a.at[0] - x) - Math.abs(b.at[0] - x))[0];
    next?.b.focus();
  };
  const radio = (id) => ({ role: 'radio', 'aria-checked': (form || null) === id, tabIndex: (form || null) === id ? 0 : -1, onClick: (e) => onPick(id, e.detail === 0) });
  return (
    <div className="palette shapes-panel" ref={ref} role="dialog" aria-label="Shapes" onKeyDown={walk}>
      <div className="spread"><h2 className="h2">Shapes</h2><button className="btn icon-only round" onClick={() => onClose(true)} aria-label="Close"><Icon name="close" size={20} /></button></div>
      <div role="radiogroup" aria-label="Shapes">
        <button className="free-hand" {...radio(null)}>
          <svg viewBox="0 0 92 40" width="92" height="40" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round"><path className="rough" d="M19 5C9 5 3 13 4 21s8 15 17 14 15-9 13-18S26 3 16 7" /><path className="step" d="M43 20h9m-4-4 4 4-4 4" /><circle className="neat" cx="74" cy="20" r="15" /></svg>
          <span><b>Draw it yourself</b><span className="small">The board corrects your shape when you lift the pen</span></span>
        </button>
        <p className="or">Or choose a shape, then draw it on the board</p>
        {GROUPS.map(([g, name]) => (
          <section key={g} role="group" aria-label={name}>
            <h3>{name}</h3>
            <div className="form-grid">{FORM_LIST.filter((f) => f.group === g).map((f) => <button key={f.id} {...radio(f.id)} aria-label={f.name} title={f.name}><FormPic id={f.id} /></button>)}</div>
          </section>
        ))}
      </div>
    </div>
  );
}
