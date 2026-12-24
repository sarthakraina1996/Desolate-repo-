// A countdown or a stopwatch on the board. It keeps time by the clock, so a sleeping tab does not slow it down.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';

// Two soft notes, made here; no sound file and nothing louder than the device is set to.
function chime() {
  try {
    const c = new AudioContext();
    [[660, 0], [880, 0.28], [660, 0.9], [880, 1.18]].forEach(([f, at]) => { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7); o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.75); });
    setTimeout(() => c.close(), 2500);
  } catch { /* no sound here: the words on the screen say it */ }
}
const face = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// start: { s, up } when it was asked for in words: it runs at once.
export default function Timer({ start, onClose, onDone }) {
  const [up, setUp] = useState(!!start?.up); // a stopwatch
  const [big, setBig] = useState(false);
  const [total, setTotal] = useState(start?.s || 300);
  const [end, setEnd] = useState(() => (start?.up ? Date.now() : start?.s ? Date.now() + start.s * 1000 : null)); // clock time it reaches zero; for the stopwatch, clock time it began
  const [left, setLeft] = useState(start?.up ? 0 : start?.s || 300);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!end) return;
    const tick = () => { if (up) { setLeft(Math.floor((Date.now() - end) / 1000)); return; } const s = Math.max(0, Math.ceil((end - Date.now()) / 1000)); setLeft(s); if (!s) { setEnd(null); chime(); done.current(); } };
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [end, up]);
  const set = (s) => { setTotal(s); setLeft(s); setEnd(null); };
  const run = () => setEnd(end ? null : up ? Date.now() - left * 1000 : Date.now() + (left || total) * 1000);
  return (
    <div className={`board-timer${left <= 10 && end && !up ? ' soon' : ''}${big ? ' big' : ''}`} role="timer" aria-label={up ? 'Stopwatch' : 'Timer'} data-testid="board-timer">
      {!up && <span className="t-ring" style={{ '--p': total ? left / total : 0 }} aria-hidden="true" />}
      <output>{face(left)}</output>
      <div className="t-keys">
        <button className="btn ghost icon-only" aria-label={end ? (up ? 'Stop stopwatch' : 'Pause timer') : up ? 'Start stopwatch' : 'Start timer'} onClick={run}><Icon name={end ? 'pause' : 'play'} size={24} /></button>
        {!end && !up && [60, 300, 600].map((s) => <button key={s} className="btn ghost sm" aria-pressed={total === s} onClick={() => set(s)}>{s / 60} min</button>)}
        {!up && <button className="btn ghost icon-only" aria-label="One minute less" title="One minute less" disabled={left < 61} onClick={() => (end ? setEnd(end - 60000) : set(left - 60))}><Icon name="minus" size={20} /></button>}
        {!up && <button className="btn ghost icon-only" aria-label="One minute more" title="One minute more" disabled={left > 7140} onClick={() => (end ? setEnd(end + 60000) : set(left + 60))}><Icon name="plus" size={20} /></button>}
        {up && <button className="btn ghost sm" onClick={() => { setLeft(0); setEnd(end ? Date.now() : null); }}>From 0</button>}
        {!end && <button className="btn ghost sm" aria-pressed={up} onClick={() => { setUp(!up); setEnd(null); setLeft(up ? total : 0); }}>Stopwatch</button>}
        <button className="btn ghost icon-only" aria-label={big ? 'Make it small' : 'Make it large'} aria-pressed={big} onClick={() => setBig(!big)}><Icon name={big ? 'restore' : 'expand'} size={20} /></button>
        <button className="btn ghost icon-only" aria-label="Close timer" onClick={onClose}><Icon name="close" size={20} /></button>
      </div>
    </div>
  );
}
