import { useEffect, useRef, useState } from 'react';
import { QUICK_COLOURS, SWATCHES, hexToHsv, hsvToHex, parseColour, colourName } from '@shared/color.js';
import { inkOn } from '@shared/paper.js';
import { Icon } from '../ui/icons.jsx';

// Pen settings: which pen, how wide, its colour and strength, and whether shapes are tidied. Every
// change is made at once, so the next stroke already shows it.
const PENS = [['pen', 'Pen'], ['pencil', 'Pencil'], ['fountain', 'Fountain'], ['marker', 'Marker'], ['highlighter', 'Highlight']];

// The five pens, drawn point up, with the ink they hold.
function PenArt({ kind, ink }) {
  const barrel = <><path d="M13 34h22v26H13z" fill="url(#pen-barrel)" /><path d="M13 43h22v6H13z" fill={ink} /></>;
  const tip = {
    pen: <><path d="M13 34 21 10h6l8 24z" fill="#dfe6f4" stroke="#8394ba" strokeWidth="1.2" strokeLinejoin="round" /><path d="M21.6 10 24 3l2.4 7z" fill={ink} stroke="#5d6c92" strokeWidth="0.8" /></>,
    pencil: <><path d="M13 34 24 5l11 29-3.7-3-3.6 3-3.7-3-3.7 3-3.6-3z" fill="#f3cf97" stroke="#c99a56" strokeWidth="1" strokeLinejoin="round" /><path d="M20.6 14 24 5l3.4 9z" fill={ink} stroke="#5d6c92" strokeWidth="0.8" /></>,
    fountain: <><path d="M14 34c1-12 5-20 10-30 5 10 9 18 10 30z" fill="#c9d6ee" stroke="#45598a" strokeWidth="1.3" strokeLinejoin="round" /><path d="M24 6v14" stroke={ink} strokeWidth="1.6" strokeLinecap="round" /><circle cx="24" cy="22" r="2.4" fill={ink} /></>,
    marker: <><path d="M15 34V22h18v12z" fill="#e8edf7" stroke="#8394ba" strokeWidth="1.2" /><path d="M17 22V12L31 5v17z" fill={ink} stroke="#5d6c92" strokeWidth="0.8" strokeLinejoin="round" /></>,
    highlighter: <><path d="M14 34 16 21h16l2 13z" fill={ink} fillOpacity="0.35" stroke="#8394ba" strokeWidth="1.2" strokeLinejoin="round" /><path d="M17 21v-9l14-6v15z" fill={ink} fillOpacity="0.55" stroke="#5d6c92" strokeWidth="0.8" strokeLinejoin="round" /></>,
  }[kind];
  return <svg viewBox="0 0 48 60" width="48" height="60" aria-hidden="true">{barrel}{tip}</svg>;
}

export default function Palette({ tool, setTool, dark, recent, onUsed, onClose }) {
  const seen = inkOn(tool.color, dark);
  const [hsv, setHsv] = useState(() => hexToHsv(seen));
  const [hex, setHex] = useState(seen);
  const [bad, setBad] = useState(false);
  const field = useRef(null);
  const hue = useRef(null);
  const ref = useRef(null);
  const used = useRef(null);
  const current = hsvToHex(hsv);
  const kind = tool.tool === 'highlighter' ? 'highlighter' : tool.penKind || 'pen';
  const hl = kind === 'highlighter';
  const width = hl ? tool.highlightWidth : tool.width, most = hl ? 60 : 40;

  useEffect(() => {
    const close = (e) => { if (!ref.current?.contains(e.target) && !e.target.closest?.('[data-palette-toggle]')) onClose(); };
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', esc); };
  }, [onClose]);
  const remember = useRef(onUsed);
  remember.current = onUsed;
  useEffect(() => () => { if (used.current) remember.current(used.current); }, []);

  const ink = (c) => {
    used.current = c.toUpperCase();
    setTool({ color: used.current, ...(['eraser', 'select', 'hand', 'laser'].includes(tool.tool) ? { tool: 'pen' } : {}) });
  };
  const pick = (h) => { setHsv(hexToHsv(h)); setHex(h); setBad(false); ink(h); };
  const mix = (n) => { setHsv(n); const h = hsvToHex(n); setHex(h); setBad(false); ink(h); };
  const dragOn = (el, fn) => (e) => {
    e.preventDefault();
    el.current.focus({ preventScroll: true });
    el.current.setPointerCapture(e.pointerId);
    const at = (ev) => { const r = el.current.getBoundingClientRect(); fn(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))); };
    at(e);
    const move = (ev) => at(ev);
    const up = () => { el.current?.removeEventListener('pointermove', move); el.current?.removeEventListener('pointerup', up); };
    el.current.addEventListener('pointermove', move);
    el.current.addEventListener('pointerup', up);
  };
  const now = useRef(hsv);
  now.current = hsv;
  const setSV = (x, y) => mix({ ...now.current, s: x, v: 1 - y });
  const setH = (x) => mix({ ...now.current, h: x * 360 });
  const keySV = (e) => {
    const d = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key];
    if (d) { e.preventDefault(); setSV(Math.min(1, Math.max(0, hsv.s + d[0])), Math.min(1, Math.max(0, 1 - hsv.v + d[1]))); }
  };
  const setWidth = (v) => setTool(hl ? { highlightWidth: v } : { width: v });

  return (
    <div className={`palette${dark ? ' on-dark' : ''}`} ref={ref} role="dialog" aria-label="Pen settings">
      <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}><defs><linearGradient id="pen-barrel"><stop offset="0" stopColor="#b9c6df" /><stop offset="0.3" stopColor="#f4f7fc" /><stop offset="0.7" stopColor="#dde5f3" /><stop offset="1" stopColor="#9fb0d0" /></linearGradient></defs></svg>
      <div className="spread"><h2 className="h2">Pen settings</h2><button className="btn icon-only round" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button></div>
      <div className="pen-row" role="radiogroup" aria-label="Pen">
        {PENS.map(([k, label]) => (
          <button key={k} role="radio" aria-checked={kind === k} onClick={() => setTool(k === 'highlighter' ? { tool: k } : { tool: 'pen', penKind: k })}>
            <PenArt kind={k} ink={current} />{label}
          </button>
        ))}
      </div>
      <div className="pal-line"><b>Stroke</b>
        <svg className="stroke-view" viewBox="0 0 150 34" aria-hidden="true"><path d="M8 20c22-16 40-14 62-4s44 10 72-6" fill="none" stroke={current} strokeOpacity={hl ? 0.35 : tool.opacity} strokeWidth={Math.min(26, width)} strokeLinecap={hl || kind === 'marker' ? 'butt' : 'round'} /></svg>
        <span className="chip">{width} px</span></div>
      <input type="range" className="slide" min={1} max={most} value={width} aria-label="Stroke width" onChange={(e) => setWidth(Number(e.target.value))} style={{ '--p': `${((width - 1) / (most - 1)) * 100}%` }} />
      <div className="pal-line"><b>Ink colour</b>
        <label className="hex"><Icon name="pick" size={18} /><span className="sr-only">HEX / RGB</span>
          <input value={hex} aria-invalid={bad} spellCheck="false" onChange={(e) => { setHex(e.target.value); const p = parseColour(e.target.value); setBad(!p); if (p) { setHsv(hexToHsv(p)); ink(p); } }} /></label></div>
      <div className="swatch-row">
        {[...QUICK_COLOURS.map((c) => inkOn(c.hex, dark)), ...['#783FBE', '#FF8528', '#FFDE20', '#38B9F4'].map((c) => inkOn(c, dark))].map((c) => <button key={c} className="swatch lg" style={{ background: c }} aria-label={colourName(c)} aria-pressed={current.toUpperCase() === c.toUpperCase()} onClick={() => pick(c)} />)}
      </div>
      <div ref={field} className="sv-field" tabIndex={0} role="slider" aria-label={`Saturation and brightness, ${colourName(current)}`} aria-valuenow={Math.round(hsv.s * 100)} aria-valuemin={0} aria-valuemax={100} aria-valuetext={current}
        style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h} 100% 50%))` }}
        onPointerDown={dragOn(field, setSV)} onKeyDown={keySV}>
        <span className="sv-thumb" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: current }} />
      </div>
      <div ref={hue} className="hue-strip" role="slider" tabIndex={0} aria-label="Hue" aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round(hsv.h)}
        onPointerDown={dragOn(hue, setH)} onKeyDown={(e) => { const d = { ArrowLeft: -4, ArrowRight: 4 }[e.key]; if (d) { e.preventDefault(); setH(((hsv.h + d + 360) % 360) / 360); } }}>
        <span className="hue-thumb" style={{ left: `${(hsv.h / 360) * 100}%` }} />
      </div>
      {!hl && <label className="pal-line"><b>Opacity</b><input type="range" className="slide" min={10} max={100} value={Math.round(tool.opacity * 100)} onChange={(e) => setTool({ opacity: Number(e.target.value) / 100 })} style={{ '--p': `${((tool.opacity * 100 - 10) / 90) * 100}%` }} /><span className="num">{Math.round(tool.opacity * 100)}%</span></label>}
      <details className="more-inks">
        <summary>More inks</summary>
        <div className="swatch-row wrap">{SWATCHES.map((c) => <button key={c} className="swatch" style={{ background: c }} aria-label={`${colourName(c)}, ${c}`} onClick={() => pick(c)} />)}</div>
        {recent.length > 0 && <><p className="small muted">Recent</p><div className="swatch-row wrap">{recent.map((c) => <button key={c} className="swatch" style={{ background: c }} aria-label={`Recent ${colourName(c)}, ${c}`} onClick={() => pick(c)} />)}</div></>}
      </details>
      <label className="switch-row"><span>Hold to straighten shapes</span><input type="checkbox" role="switch" checked={tool.autoShape !== 'off'} onChange={(e) => setTool({ autoShape: e.target.checked ? 'hold' : 'off' })} /></label>
    </div>
  );
}
