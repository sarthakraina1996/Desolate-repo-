// The whiteboard on the start page. It is a real one: what is written here goes into the new board.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { strokePath } from '../board/ink.js';
import { QUICK_COLOURS } from '@shared/color.js';
import { uid } from '@shared/board-model.js';

const keyFor = (id) => `bb-start-ink:${id}`;
export const forgetStartInk = (id) => sessionStorage.removeItem(keyFor(id));
const read = (id) => { try { const s = JSON.parse(sessionStorage.getItem(keyFor(id))); return Array.isArray(s) ? s : []; } catch { return []; } };
export const startInk = read;
const narrow = () => matchMedia('(max-width: 48rem)').matches;

// A marker as it lies on the tray: cap on when it is put down, off while it is in use.
export function Marker({ colour, open }) {
  return (
    <svg className="marker" viewBox="0 0 92 24" aria-hidden="true" focusable="false">
      {open
        ? <><path d="M76 9 L87 11 Q89 12 87 13 L76 15 Z" fill={colour} /><path d="M66 6 L77 8 V16 L66 18 Z" fill="#8d9ab4" /></>
        : <path d="M62 4 H86 Q90 4 90 8 V16 Q90 20 86 20 H62 Z" fill={colour} />}
      <rect x="3" y="4" width="63" height="16" rx="4" fill="#fff" stroke="#b9c4d8" />
      <rect x="3" y="4" width="9" height="16" rx="3" fill={colour} />
      <rect x="22" y="10.5" width="30" height="3" rx="1.5" fill={colour} opacity="0.5" />
    </svg>
  );
}

export default function StartBoard({ user, busy, onOpen, toast }) {
  const [ink, setInk] = useState(() => read(user));
  const [colour, setColour] = useState(QUICK_COLOURS[0].hex);
  const [, draw] = useState(0);
  const live = useRef(new Map()); // pointerId → the stroke it is writing, so several people can
  const done = useRef(ink); // two people can lift their pens before the next draw
  const pen = useRef(false);
  const frame = useRef(0);
  const box = useRef(null);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const keep = (next) => {
    done.current = next;
    setInk(next);
    try { if (next.length) sessionStorage.setItem(keyFor(user), JSON.stringify(next)); else forgetStartInk(user); } catch { /* it still stays until the page is left */ }
  };
  const at = (e, t0) => {
    const r = box.current.getBoundingClientRect();
    return [Math.round((e.clientX - r.left) * 10) / 10, Math.round((e.clientY - r.top) * 10) / 10, e.pointerType === 'mouse' ? 0.5 : e.pressure || 0.5, Math.round(e.timeStamp - t0)];
  };
  const down = (e) => {
    if (e.button !== 0 || busy) return;
    if (e.pointerType === 'pen') pen.current = true;
    else if (e.pointerType === 'touch' && (pen.current || narrow())) return; // a resting hand, or a finger scrolling
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    live.current.set(e.pointerId, { t0: e.timeStamp, stroke: { id: uid('s'), type: 'stroke', tool: 'pen', color: colour, width: 5, opacity: 1, points: [at(e, e.timeStamp)] } });
    draw((n) => n + 1);
  };
  const move = (e) => {
    const mine = live.current.get(e.pointerId);
    if (!mine) return;
    const evs = e.nativeEvent.getCoalescedEvents?.() || [];
    const points = mine.stroke.points.concat((evs.length ? evs : [e]).map((v) => at(v, mine.t0)));
    mine.stroke = { ...mine.stroke, points };
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => draw((n) => n + 1));
  };
  const up = (e) => {
    const mine = live.current.get(e.pointerId);
    if (!mine) return;
    live.current.delete(e.pointerId);
    if (e.type === 'pointercancel') draw((n) => n + 1);
    else keep([...done.current, mine.stroke]);
  };
  const wipe = () => { const was = ink; keep([]); toast('Board wiped', { label: 'Undo', run: () => keep(was) }); };
  const all = [...ink, ...[...live.current.values()].map((m) => m.stroke)];
  const written = all.length > 0;

  return (
    <div className="sb">
      <div className={`sb-face${written ? ' written' : ''} can`} ref={box}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-testid="start-board">
        <p className="sb-date">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <div className="sb-title">
          <p className="sb-hello">Pick up a pen</p>
          <svg className="sb-line" viewBox="0 0 400 24" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M4 14 C70 5 150 4 214 9 S340 17 396 7" /></svg>
        </div>
        <p className="sb-hint">Start here. Your writing goes with you onto the full board.</p>
        <svg className="sb-ink" aria-hidden="true">{all.map((s) => <path key={s.id} d={strokePath(s)} fill={s.color} />)}</svg>
      </div>
        <div className="sb-tray">
          <div className="sb-pens" role="group" aria-label="Pens">
            {QUICK_COLOURS.map((c) => (
              <button key={c.hex} className="sb-pen" style={{ '--c': c.hex }} aria-pressed={colour === c.hex} aria-label={`${c.name} pen`} title={`${c.name} pen`} onClick={() => setColour(c.hex)}>
                <Marker colour={c.hex} open={colour === c.hex} />
              </button>
            ))}
            <button className="btn ghost sb-wipe" disabled={!ink.length} onClick={wipe}><Icon name="eraser" />Wipe</button>
          </div>
          <button className="btn sb-new" disabled={busy || !ink.length} aria-label="Continue full screen" title="Continue full screen" onClick={() => onOpen(ink)}><Icon name="maximize" /><span className="lbl">Continue full screen</span></button>
        </div>
    </div>
  );
}
