// A countdown on the board. It keeps time by the clock, so a sleeping tab does not slow it down.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';

export default function Timer({ onClose, onDone }) {
  const [total, setTotal] = useState(300);
  const [end, setEnd] = useState(null); // clock time it reaches zero
  const [left, setLeft] = useState(300);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!end) return;
    const tick = () => { const s = Math.max(0, Math.ceil((end - Date.now()) / 1000)); setLeft(s); if (!s) { setEnd(null); done.current(); } };
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [end]);
  const set = (s) => { setTotal(s); setLeft(s); setEnd(null); };
  return (
    <div className={`board-timer${left <= 10 && end ? ' soon' : ''}`} role="timer" aria-label="Timer" data-testid="board-timer">
      <span className="t-ring" style={{ '--p': total ? left / total : 0 }} aria-hidden="true" />
      <output>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</output>
      <button className="btn ghost icon-only" aria-label={end ? 'Pause timer' : 'Start timer'} onClick={() => (end ? setEnd(null) : setEnd(Date.now() + (left || total) * 1000))}><Icon name={end ? 'pause' : 'play'} size={24} /></button>
      {!end && [60, 300, 600].map((s) => <button key={s} className="btn ghost sm" aria-pressed={total === s} onClick={() => set(s)}>{s / 60} min</button>)}
      {end && <button className="btn ghost sm" onClick={() => setEnd((e) => e + 60000)}>+1 min</button>}
      <button className="btn ghost icon-only" aria-label="Close timer" onClick={onClose}><Icon name="close" size={20} /></button>
    </div>
  );
}
