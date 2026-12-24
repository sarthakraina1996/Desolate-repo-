// Living graphs: when one graph is selected, its letters appear under it as sliders. Moving one
// redraws the curve, its formula, its key points and the audience's copy together. A whole slide
// is one step for Undo.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { askPart } from '../board/selection.js';
import { searchWords } from '@shared/describe.js';

const nice = (v) => Math.round(v * 100) / 100;
export function Letters({ graph, change, compact }) {
  const run = useRef(0); // each slide or play is its own undo step
  const [playing, setPlaying] = useState(null);
  const latest = useRef(graph);
  latest.current = graph;
  const changeRef = useRef(change);
  changeRef.current = change;
  const set = (k, v) => changeRef.current({ ...latest.current, params: { ...latest.current.params, [k]: nice(v) } }, `${graph.id}:${k}:${run.current}`);
  useEffect(() => {
    if (!playing) return;
    run.current++;
    // Starts where the letter is now and sweeps between -5 and 5.
    const from = Math.max(-1, Math.min(1, (latest.current.params[playing] || 0) / 5));
    const t0 = performance.now(), phase = Math.asin(from);
    const t = setInterval(() => set(playing, 5 * Math.sin(phase + (performance.now() - t0) / 1600)), 66);
    return () => clearInterval(t);
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps
  const letters = Object.entries(graph.params || {});
  useEffect(() => { if (playing && !(playing in (graph.params || {}))) setPlaying(null); }, [graph.params, playing]);
  if (!letters.length) return null;
  return (
    <div className={`letters${compact ? ' compact' : ''}`}>
      {letters.map(([k, v]) => {
        const max = Math.max(10, Math.ceil(Math.abs(v)));
        return (
          <div className="letter" key={k}>
            <b className="letter-name">{k}</b>
            <input type="range" min={-max} max={max} step={0.1} value={v} aria-label={`Value of ${k}`} data-testid={`letter-${k}`}
              style={{ '--at': `${((v + max) / (2 * max)) * 100}%` }}
              onPointerDown={() => { run.current++; setPlaying(null); }} onChange={(e) => set(k, Number(e.target.value))} />
            <output data-testid={`letter-${k}-value`}>{String(v).replace('-', '−')}</output>
            <button className="btn ghost icon-only" aria-pressed={playing === k} aria-label={playing === k ? `Stop ${k}` : `Play ${k}`} title={playing === k ? 'Stop' : `Let ${k} move by itself`} onClick={() => setPlaying(playing === k ? null : k)}><Icon name={playing === k ? 'pause' : 'play'} size={22} /></button>
          </div>
        );
      })}
    </div>
  );
}

export default function GraphScrub({ graph, view, height, change, onEdit }) {
  const w = Math.max(280, Math.min(460, graph.w * view.zoom));
  // Under the graph, or as low as the page allows when the graph runs past the bottom.
  const tall = Math.max(1, Object.keys(graph.params || {}).length) * 50 + 14;
  const style = { left: view.x + graph.x * view.zoom + (graph.w * view.zoom - w) / 2, top: Math.min(view.y + (graph.y + graph.h) * view.zoom + 18, height - tall - 12), width: w };
  const stop = (e) => e.stopPropagation();
  return (
    <div className="graph-scrub" style={style} onPointerDown={stop} onPointerMove={stop} onPointerUp={stop} data-testid="graph-scrub">
      <Letters graph={graph} change={change} compact />
      <button className="btn ghost" onClick={onEdit}><Icon name="graph" size={20} />{Object.keys(graph.params || {}).length ? 'Edit' : 'Edit graph'}</button>
      <button className="btn ghost" onClick={() => askPart('look', { words: searchWords([graph]) })}><Icon name="search" size={20} />Google</button>
    </div>
  );
}
