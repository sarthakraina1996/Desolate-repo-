import { useEffect, useRef, useState } from 'react';
import { QUICK_COLOURS, SWATCHES, hexToHsv, hsvToHex, parseColour, colourName } from '@shared/color.js';
import { Icon } from '../ui/icons.jsx';

// Ink colour: four quick colours, a saturation/value field with hue strip, hex entry, swatches,
// recent colours, opacity and width, and the auto-shape mode.
export default function Palette({ tool, setTool, recent, onApply, onClose }) {
  const [hsv, setHsv] = useState(() => hexToHsv(tool.color));
  const [hex, setHex] = useState(tool.color);
  const [bad, setBad] = useState(false);
  const field = useRef(null);
  const hue = useRef(null);
  const ref = useRef(null);
  const current = hsvToHex(hsv);

  useEffect(() => {
    const close = (e) => { if (!ref.current?.contains(e.target) && !e.target.closest?.('[data-palette-toggle]')) onClose(); };
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', esc); };
  }, [onClose]);

  const pick = (h) => { setHsv(hexToHsv(h)); setHex(h); setBad(false); };
  const dragOn = (el, fn) => (e) => {
    e.preventDefault();
    el.current.setPointerCapture(e.pointerId);
    const at = (ev) => { const r = el.current.getBoundingClientRect(); fn(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))); };
    at(e);
    const move = (ev) => at(ev);
    const up = () => { el.current.removeEventListener('pointermove', move); el.current.removeEventListener('pointerup', up); };
    el.current.addEventListener('pointermove', move);
    el.current.addEventListener('pointerup', up);
  };
  const setSV = (x, y) => { const n = { ...hsv, s: x, v: 1 - y }; setHsv(n); setHex(hsvToHex(n)); };
  const setH = (x) => { const n = { ...hsv, h: x * 360 }; setHsv(n); setHex(hsvToHex(n)); };
  const keySV = (e) => {
    const d = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key];
    if (d) { e.preventDefault(); setSV(Math.min(1, Math.max(0, hsv.s + d[0])), Math.min(1, Math.max(0, 1 - hsv.v + d[1]))); }
  };

  return (
    <div className="palette" ref={ref} role="dialog" aria-label="Ink colour">
      <div className="spread"><h2 className="h3">Ink colour</h2><button className="btn ghost icon-only sm" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button></div>
      <p className="small muted" style={{ margin: '0.5rem 0 0.625rem' }}>Quick colours</p>
      <div className="swatch-row">
        {QUICK_COLOURS.map((c) => <button key={c.hex} className="swatch lg" style={{ background: c.hex }} aria-label={c.name} aria-pressed={current.toUpperCase() === c.hex} onClick={() => pick(c.hex)} />)}
        <span className="swatch lg rainbow" aria-hidden="true" />
      </div>
      <div ref={field} className="sv-field" tabIndex={0} role="slider" aria-label={`Saturation and brightness, ${colourName(current)}`} aria-valuetext={current}
        style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h} 100% 50%))` }}
        onPointerDown={dragOn(field, setSV)} onKeyDown={keySV}>
        <span className="sv-thumb" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: current }} />
      </div>
      <div ref={hue} className="hue-strip" role="slider" tabIndex={0} aria-label="Hue" aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round(hsv.h)}
        onPointerDown={dragOn(hue, setH)} onKeyDown={(e) => { const d = { ArrowLeft: -4, ArrowRight: 4 }[e.key]; if (d) { e.preventDefault(); setH(((hsv.h + d + 360) % 360) / 360); } }}>
        <span className="hue-thumb" style={{ left: `${(hsv.h / 360) * 100}%` }} />
      </div>
      <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr', gap: '0.875rem', marginTop: '1rem' }}>
        <label className="field small">HEX / RGB
          <input className="input" style={{ minHeight: '2.75rem' }} value={hex} aria-invalid={bad}
            onChange={(e) => { setHex(e.target.value); const p = parseColour(e.target.value); setBad(!p); if (p) setHsv(hexToHsv(p)); }} />
        </label>
        <label className="field small">Opacity {Math.round(tool.opacity * 100)}%
          <input type="range" min={10} max={100} value={Math.round(tool.opacity * 100)} onChange={(e) => setTool({ opacity: Number(e.target.value) / 100 })} />
        </label>
        <label className="field small">Pen width {tool.width}px
          <input type="range" min={1} max={40} value={tool.width} onChange={(e) => setTool({ width: Number(e.target.value) })} />
        </label>
        <label className="field small">Pen
          <select className="select" style={{ minHeight: '2.75rem' }} value={tool.penKind} onChange={(e) => setTool({ penKind: e.target.value })}>
            <option value="pen">Ballpoint</option><option value="fountain">Fountain</option><option value="pencil">Pencil</option><option value="marker">Marker</option>
          </select>
        </label>
      </div>
      <div className="swatch-row wrap" style={{ marginTop: '1rem' }}>
        {SWATCHES.map((c) => <button key={c} className="swatch" style={{ background: c }} aria-label={colourName(c)} onClick={() => pick(c)} />)}
      </div>
      {recent.length > 0 && (
        <>
          <p className="small muted" style={{ margin: '0.75rem 0 0.5rem' }}>Recent</p>
          <div className="swatch-row">{recent.map((c) => <button key={c} className="swatch" style={{ background: c }} aria-label={`Recent ${colourName(c)}`} onClick={() => pick(c)} />)}</div>
        </>
      )}
      <div className="spread" style={{ marginTop: '1.125rem' }}>
        <span className="small" style={{ fontWeight: 700 }}>Auto shape</span>
        <select className="select" style={{ width: 'auto', minHeight: '2.75rem' }} value={tool.autoShape} onChange={(e) => setTool({ autoShape: e.target.value })} aria-label="Auto shape">
          <option value="hold">Hold to correct</option><option value="off">Off</option>
        </select>
      </div>
      <button className="btn primary block" style={{ marginTop: '1rem' }} disabled={bad} onClick={() => onApply(current.toUpperCase())}>
        <span className="swatch" style={{ background: current, width: '1.25rem', height: '1.25rem', border: '2px solid #fff' }} />Apply colour
      </button>
    </div>
  );
}
