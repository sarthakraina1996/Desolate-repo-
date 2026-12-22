// The ruler, protractor and compass. They lie on the page in board units, so they zoom with it and
// measure in the same centimetres as graph paper. They are tools, not content: they are never
// saved, exported or shown to the audience; only what is drawn with them is.
import { useRef, useState } from 'react';
import { CM } from '@shared/units.js';
import { polar, screenAngle, norm360, cmText, stickyAngle, readAngle, snapPoint, sweepStep, RULER_DEPTH } from '@shared/geometry.js';

const INK = '#182742';
const clampR = (r) => Math.max(CM * 0.5, Math.min(CM * 24, r));

export function defaultInstrument(kind, frame) {
  const cx = frame.x + frame.w / 2, cy = frame.y + frame.h / 2;
  if (kind === 'ruler') return { x: cx - CM * 7.5, y: cy + CM * 1.2, angle: 0, len: CM * 15 };
  if (kind === 'protractor') return { x: cx, y: cy + CM * 1.5, angle: 0, r: CM * 4.5 };
  return { x: cx - CM * 1.5, y: cy, r: CM * 3, angle: 0 };
}

// Dragging one part of an instrument; the pointer belongs to that part until it is lifted.
function useDrag(toWorld) {
  const d = useRef(null);
  return (start, move, end) => ({
    onPointerDown: (e) => {
      if (e.button === 2 || d.current) return;
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      d.current = { id: e.pointerId, p0: toWorld(e), from: start?.(toWorld(e)) };
    },
    onPointerMove: (e) => { if (d.current?.id === e.pointerId) { e.stopPropagation(); move(toWorld(e), d.current); } },
    onPointerUp: (e) => { if (d.current?.id === e.pointerId) { e.stopPropagation(); const s = d.current; d.current = null; end?.(s); } },
    onPointerCancel: (e) => { if (d.current?.id === e.pointerId) { const s = d.current; d.current = null; end?.(s, true); } },
  });
}

// Keeps a turning handle within reach: at its usual place when that is on screen, else on the body
// as far along as can be seen.
const inside = (f, p, m) => !f || (p.x > f.x + m && p.x < f.x + f.w - m && p.y > f.y + m && p.y < f.y + f.h - m);
function handleAt(v, far, step, frame, z, depth) {
  const end = polar(v.x, v.y, far, v.angle);
  if (inside(frame, end, 20 / z)) return end;
  for (let t = far - step; t > step; t -= step) { const p = polar(v.x, v.y, t, v.angle); const q = polar(p.x, p.y, depth, v.angle + 90); if (inside(frame, q, 22 / z)) return q; }
  return end;
}

// Arrow keys nudge by a millimetre; Shift + left or right turns by a degree.
const nudge = (v, set) => (e) => {
  const step = CM / 10;
  const k = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (!k) return;
  e.preventDefault(); e.stopPropagation();
  if (e.shiftKey && k[0]) set({ ...v, angle: norm360(v.angle + Math.sign(k[0])) });
  else set({ ...v, x: v.x + k[0], y: v.y + k[1] });
};

function Handle({ x, y, z, label, drag, icon = 'turn', testid }) {
  const r = 17 / z;
  return (
    <g className="inst-handle" transform={`translate(${x} ${y})`} {...drag} aria-label={label} data-testid={testid}>
      <title>{label}</title>
      <circle r={24 / z} fill="transparent" />
      <circle r={r} className="inst-knob" strokeWidth={1.75 / z} />
      <g transform={`scale(${1 / z})`} fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        {icon === 'turn' ? <path d="M-6 1a6.2 6.2 0 1 1 2 4.6M-7 7l2.6-1.2L-3.4 3" transform="rotate(-10)" /> : <path d="M-6 0h12M-3 -3l-3 3 3 3M3 -3l3 3-3 3" />}
      </g>
    </g>
  );
}
function Tag({ x, y, z, children, strong }) {
  const s = String(children);
  const w = s.length * 7.6 + 18;
  return (
    <g transform={`translate(${x} ${y}) scale(${1 / z})`} pointerEvents="none" className="inst-tag" data-testid="inst-tag">
      <rect x={-w / 2} y={-13} width={w} height={26} rx={13} fill={strong ? '#C92026' : INK} />
      <text textAnchor="middle" y={4.8} fontSize={13} fontWeight={700} fill="#fff" fontFamily="Manrope, sans-serif">{s}</text>
    </g>
  );
}
export function SnapDot({ p, z }) {
  return <g pointerEvents="none" data-testid="snap-dot"><circle cx={p.x} cy={p.y} r={9 / z} fill="#C92026" fillOpacity="0.18" /><circle cx={p.x} cy={p.y} r={4 / z} fill="#C92026" /></g>;
}

function Ruler({ v, set, z, prims, toWorld, frame }) {
  const drag = useDrag(toWorld);
  const [turning, setTurning] = useState(null);
  const mm = CM / 10;
  let small = '', mid = '', big = '';
  for (let i = 0; i <= v.len / mm + 0.01; i++) { const x = i * mm; if (i % 10 === 0) big += `M${x} 0v18`; else if (i % 5 === 0) mid += `M${x} 0v13`; else small += `M${x} 0v8`; }
  const move = drag(() => v, (p, d) => set({ ...d.from, x: d.from.x + p.x - d.p0.x, y: d.from.y + p.y - d.p0.y }));
  const turn = drag(() => v, (p, d) => {
    // Turns about its zero mark, so a ruler put on a point stays on it.
    const a0 = screenAngle(d.from.x, d.from.y, d.p0.x, d.p0.y);
    const s = stickyAngle(d.from.angle + screenAngle(d.from.x, d.from.y, p.x, p.y) - a0, prims, d.from, 30 / z);
    set({ ...d.from, angle: s.angle });
    setTurning(s);
  }, () => setTurning(null));
  return (
    <g data-testid="ruler">
      <g transform={`translate(${v.x} ${v.y}) rotate(${v.angle})`} className="inst" tabIndex={0} role="group" aria-label={`Ruler, ${readAngle(v.angle)} degrees. Arrow keys move it, Shift with left or right turns it.`} onKeyDown={nudge(v, set)}>
        <rect x={-14} y={0} width={v.len + 28} height={RULER_DEPTH} rx={8} className="inst-body" pointerEvents="none" />
        <path d={small} className="tick" strokeWidth="0.8" /><path d={mid} className="tick" strokeWidth="1" /><path d={big} className="tick" strokeWidth="1.4" />
        {Array.from({ length: Math.round(v.len / CM) + 1 }, (_, i) => <text key={i} x={i * CM} y={32} className="inst-num">{i}</text>)}
        <text x={v.len} y={52} className="inst-unit" textAnchor="end">board cm</text>
        <path d={`M0 0H${v.len}`} stroke="#C92026" strokeWidth="1.6" />
        {/* The strip by the edge is left free, so a pen can start right on it. */}
        <rect x={-14} y={14} width={v.len + 28} height={RULER_DEPTH - 14} fill="transparent" className="inst-grab" {...move} data-testid="ruler-body" />
      </g>
      <Handle {...handleAt(v, v.len + 14 + 30 / z, 12, frame, z, RULER_DEPTH * 0.72)} z={z} label="Turn the ruler" drag={turn} testid="ruler-turn" />
      {turning && <Tag {...polar(v.x, v.y, v.len / 2, v.angle)} z={z} strong={!!turning.why}>{`${readAngle(turning.angle)}°${turning.why && turning.why !== 'level' ? ` · ${turning.why}` : ''}`}</Tag>}
    </g>
  );
}

function Protractor({ v, set, z, prims, toWorld, frame }) {
  const drag = useDrag(toWorld);
  const [turning, setTurning] = useState(null);
  const [snap, setSnap] = useState(null);
  const R = v.r;
  const at = (deg, r) => { const p = polar(0, 0, r, -deg); return `${p.x.toFixed(2)} ${p.y.toFixed(2)}`; };
  let small = '', big = '';
  for (let d = 0; d <= 180; d++) { const l = d % 10 === 0 ? 16 : d % 5 === 0 ? 11 : 6; const s = `M${at(d, R)}L${at(d, R - l)}`; if (d % 10 === 0) big += s; else small += s; }
  const move = drag(() => v, (p, d) => {
    const want = { x: d.from.x + p.x - d.p0.x, y: d.from.y + p.y - d.p0.y };
    const hit = snapPoint(prims, want, 14 / z);
    setSnap(hit);
    set({ ...d.from, x: hit?.x ?? want.x, y: hit?.y ?? want.y });
  }, () => setSnap(null));
  const turn = drag(() => v, (p, d) => {
    const a0 = screenAngle(d.from.x, d.from.y, d.p0.x, d.p0.y);
    const s = stickyAngle(d.from.angle + screenAngle(d.from.x, d.from.y, p.x, p.y) - a0, prims, d.from, 14 / z);
    set({ ...d.from, angle: s.angle });
    setTurning(s);
  }, () => setTurning(null));
  const right = polar(v.x, v.y, R + 8 + 28 / z, v.angle), left = polar(v.x, v.y, -(R + 8 + 28 / z), v.angle);
  return (
    <g data-testid="protractor">
      <g transform={`translate(${v.x} ${v.y}) rotate(${v.angle})`} className="inst" tabIndex={0} role="group" aria-label="Protractor. Arrow keys move it, Shift with left or right turns it. Draw from its centre to make an angle." onKeyDown={nudge(v, set)}>
        <path d={`M${-R - 8} 0A${R + 8} ${R + 8} 0 0 1 ${R + 8} 0V18H${-R - 8}Z`} className="inst-body" pointerEvents="none" />
        <path d={`M${-R + 62} -6A${R - 62} ${R - 62} 0 0 1 ${R - 62} -6Z`} fill="#fff" fillOpacity="0.35" stroke="#ACC0E8" strokeWidth="1" pointerEvents="none" />
        <path d={small} className="tick" strokeWidth="0.7" /><path d={big} className="tick" strokeWidth="1.2" />
        {Array.from({ length: 19 }, (_, i) => { const d = i * 10; const p = polar(0, 0, R - 26, -d), q = polar(0, 0, R - 45, -d); return (
          <g key={d}><text x={p.x} y={p.y} transform={`rotate(${90 - d} ${p.x} ${p.y})`} className="inst-num deg">{d}</text><text x={q.x} y={q.y} transform={`rotate(${90 - d} ${q.x} ${q.y})`} className="inst-num deg inner">{180 - d}</text></g>); })}
        <path d={`M${-R} 0H${R}`} stroke="#C92026" strokeWidth="1.4" /><path d="M0 -9V9" stroke="#C92026" strokeWidth="1.4" />
        <path d={`M${-R - 8} 0A${R + 8} ${R + 8} 0 0 1 ${R + 8} 0L${R - 56} 0A${R - 56} ${R - 56} 0 0 0 ${-R + 56} 0Z`} fill="transparent" className="inst-grab" {...move} data-testid="protractor-body" />
      </g>
      <Handle {...(inside(frame, right, 18 / z) || !inside(frame, left, 18 / z) ? right : left)} z={z} label="Turn the protractor" drag={turn} testid="protractor-turn" />
      {turning && <Tag {...polar(v.x, v.y, R * 0.3, v.angle - 90)} z={z} strong={!!turning.why}>{`${readAngle(turning.angle)}°${turning.why && turning.why !== 'level' ? ` · ${turning.why}` : ''}`}</Tag>}
      {snap && <SnapDot p={snap} z={z} />}
    </g>
  );
}

function Compass({ v, set, z, prims, toWorld, color, width, onArc }) {
  const drag = useDrag(toWorld);
  const [arc, setArc] = useState(null);
  const [snap, setSnap] = useState(null);
  const [opening, setOpening] = useState(false);
  const tip = polar(v.x, v.y, v.r, v.angle);
  const L = Math.max(CM * 3.4, v.r * 0.66);
  const up = norm360(v.angle) > 90 && norm360(v.angle) < 270 ? 90 : -90;
  const mid = { x: (v.x + tip.x) / 2, y: (v.y + tip.y) / 2 };
  const top = polar(mid.x, mid.y, Math.sqrt(Math.max(1, L * L - (v.r * v.r) / 4)), v.angle + up);
  const move = drag(() => v, (p, d) => {
    const want = { x: d.from.x + p.x - d.p0.x, y: d.from.y + p.y - d.p0.y };
    const hit = snapPoint(prims, want, 14 / z);
    setSnap(hit);
    set({ ...d.from, x: hit?.x ?? want.x, y: hit?.y ?? want.y });
  }, () => setSnap(null));
  const open = drag(() => ({ v, off: { x: tip.x, y: tip.y } }), (p, d) => {
    const want = { x: d.from.off.x + p.x - d.p0.x, y: d.from.off.y + p.y - d.p0.y };
    const hit = snapPoint(prims, want, 14 / z);
    const q = hit || want;
    const r = Math.hypot(q.x - v.x, q.y - v.y);
    setSnap(hit); setOpening(true);
    set({ ...d.from.v, r: clampR(hit ? r : Math.round(r / (CM / 10)) * (CM / 10)), angle: screenAngle(v.x, v.y, q.x, q.y) });
  }, () => { setSnap(null); setOpening(false); });
  const draw = drag(() => { const a = { start: v.angle, last: v.angle, sweep: 0 }; setArc(a); return a; }, (p, d) => {
    const a = screenAngle(v.x, v.y, p.x, p.y);
    d.from.sweep = sweepStep(d.from.sweep, d.from.last, a);
    d.from.last = a;
    setArc({ ...d.from });
    set({ ...v, angle: a });
  }, (d, cancelled) => { setArc(null); if (!cancelled && Math.abs(d.from.sweep) > 1) onArc({ kind: 'arc', cx: v.x, cy: v.y, r: v.r, start: norm360(d.from.start), sweep: d.from.sweep }); });
  const a1 = arc && polar(v.x, v.y, v.r, arc.start);
  return (
    <g data-testid="compass" className="inst" tabIndex={0} role="group" aria-label={`Compass open to ${cmText(v.r)}. Drag the pencil to draw, its leg to change the radius.`} onKeyDown={nudge(v, set)}>
      <circle cx={v.x} cy={v.y} r={v.r} fill="none" stroke="#223F86" strokeOpacity="0.28" strokeWidth={1.25 / z} strokeDasharray={`${3 / z} ${6 / z}`} pointerEvents="none" />
      {arc && Math.abs(arc.sweep) > 0.5 && (Math.abs(arc.sweep) >= 359.9 ? <circle cx={v.x} cy={v.y} r={v.r} fill="none" stroke={color} strokeWidth={width} />
        : <path d={`M${a1.x} ${a1.y}A${v.r} ${v.r} 0 ${Math.abs(arc.sweep) > 180 ? 1 : 0} ${arc.sweep > 0 ? 1 : 0} ${tip.x} ${tip.y}`} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" pointerEvents="none" />)}
      <path d={`M${top.x} ${top.y}L${v.x} ${v.y}`} className="leg" {...move} />
      <path d={`M${top.x} ${top.y}L${tip.x} ${tip.y}`} className="leg pencil" {...open} data-testid="compass-leg" />
      <path d={`M${top.x} ${top.y}L${tip.x} ${tip.y}`} stroke="transparent" strokeWidth={30 / z} {...open} className="inst-grab" />
      <circle cx={top.x} cy={top.y} r={10} className="inst-knob" pointerEvents="none" />
      <circle cx={top.x} cy={top.y} r={3} fill="#C92026" pointerEvents="none" />
      <g {...move} className="inst-grab" data-testid="compass-pin"><circle cx={v.x} cy={v.y} r={22 / z} fill="transparent" /><circle cx={v.x} cy={v.y} r={4.5 / z} fill={INK} /><circle cx={v.x} cy={v.y} r={11 / z} fill="none" stroke={INK} strokeWidth={1.5 / z} /></g>
      <g {...draw} className="inst-handle" data-testid="compass-pencil"><title>Drag round to draw an arc</title><circle cx={tip.x} cy={tip.y} r={26 / z} fill="transparent" /><circle cx={tip.x} cy={tip.y} r={13 / z} fill="#fff" stroke={color} strokeWidth={3.5 / z} /><circle cx={tip.x} cy={tip.y} r={4 / z} fill={color} /></g>
      <Tag {...polar(mid.x, mid.y, 24 / z, v.angle - up)} z={z} strong={opening && !!snap}>{arc && Math.abs(arc.sweep) > 0.5 ? `${Math.round(Math.abs(arc.sweep))}° · r ${cmText(v.r)}` : `r ${cmText(v.r)}`}</Tag>
      {snap && <SnapDot p={snap} z={z} />}
    </g>
  );
}

export default function Instruments({ kit, setKit, zoom, frame, prims, toWorld, color, width, onArc }) {
  const p = (k) => ({ v: kit[k], set: (v) => setKit(k, v), z: zoom, prims, toWorld, frame });
  return (
    <g className="instruments">
      {kit.protractor && <Protractor {...p('protractor')} />}
      {kit.ruler && <Ruler {...p('ruler')} />}
      {kit.compass && <Compass {...p('compass')} color={color} width={width} onArc={onArc} />}
    </g>
  );
}

// A line being drawn along the ruler or out from the protractor.
export function Guide({ g, z, color, width }) {
  return (
    <g pointerEvents="none" data-testid="guide">
      <path d={`M${g.x1} ${g.y1}L${g.x2} ${g.y2}`} stroke={color} strokeWidth={width} strokeLinecap="round" />
      {g.snaps?.map((s, i) => <SnapDot key={i} p={s} z={z} />)}
      <Tag x={(g.x1 + g.x2) / 2} y={(g.y1 + g.y2) / 2 - 30 / z} z={z}>{g.label}</Tag>
    </g>
  );
}
