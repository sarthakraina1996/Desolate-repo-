// An experiment in a pane: change a value, or drag on the drawing, and read the result.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { PaneFrame, PaneError } from '../board/Panes.jsx';
import { svgPicture } from '../board/FilePanes.jsx';
import { simById, simParams } from '@shared/sims.js';

export default function SimPane(props) {
  const { pane, store, menuExtra, toBoard } = props;
  const sim = simById(pane.sim);
  const p = useMemo(() => (sim ? simParams(sim, pane.params) : null), [sim, pane.params, store.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const readOnly = !!pane.locked || store.board?.remoteAccess === 'view';
  const [t, setT] = useState(0);
  const [run, setRun] = useState(() => !!sim?.moving && !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [slow, setSlow] = useState(false);
  const [ask, setAsk] = useState(null); // { i, open }
  const svg = useRef(null);
  useEffect(() => {
    if (!run || !sim?.moving) return undefined;
    let id, last = performance.now();
    const go = (now) => { const d = Math.min(0.1, (now - last) / 1000) * (slow ? 0.25 : 1); last = now; setT((x) => { const n = x + d, end = sim.loop?.(p); return end && n > end ? 0 : n; }); id = requestAnimationFrame(go); };
    id = requestAnimationFrame(go);
    return () => cancelAnimationFrame(id);
  }, [run, slow, sim, p]);
  if (!sim) return <PaneFrame {...props} menu={menuExtra}><PaneError message="This experiment is not in this version of Bright Board." /></PaneFrame>;
  const set = (patch) => store.change((b) => { const x = b.panes.find((y) => y.id === pane.id); x.params = simParams(sim, { ...p, ...patch }); });
  const drag = (e) => {
    if (!sim.drag || readOnly || !(e.buttons & 1)) return;
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current.getScreenCTM().inverse());
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture?.(e.pointerId);
    set(sim.drag(p, q.x, q.y));
  };
  const body = sim.draw(p, t);
  const picture = async () => toBoard(await svgPicture(`<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="1200" viewBox="0 0 1000 600">${body}</svg>`, 2000, 1200, pane.title), { width: 1000, height: 600 });
  const menu = (
    <>
      <button className="menu-item" onClick={picture}>Put this picture on a whiteboard</button>
      <button className="menu-item" disabled={readOnly} onClick={() => { set(Object.fromEntries(sim.params.map((c) => [c.key, c.def]))); setT(0); }}>Reset values</button>
      {menuExtra}
    </>
  );
  const q = ask && sim.asks[ask.i];
  return (
    <PaneFrame {...props} menu={menu} controls={<span className="pane-lock conv" title={`${sim.note} Not yet reviewed by an outside subject expert.`}><Icon name="warning" size={16} />Model</span>}>
      <div className="sim" data-testid="sim"><div className="sim-in">
        <div className="sim-stage">
          <svg ref={svg} viewBox="0 0 1000 600" role="img" aria-label={`${sim.name}. ${sim.read(p, 0).map((r) => r.join(': ')).join('. ')}`} className={sim.drag ? 'drag' : ''} onPointerDown={drag} onPointerMove={drag} dangerouslySetInnerHTML={{ __html: body }} />
          <dl className="sim-read">{sim.read(p, t).map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
        </div>
        <div className="sim-side">
          {sim.params.filter((c) => !sim.uses || sim.uses(p, c.key)).map((c) => (c.options ? (
            <label key={c.key} className="sim-c"><span>{c.label}</span><select className="input" disabled={readOnly} value={p[c.key]} onChange={(e) => { set({ [c.key]: e.target.value }); setT(0); }}>{c.options.map((o) => <option key={o} value={o}>{o[0].toUpperCase() + o.slice(1)}</option>)}</select></label>
          ) : (
            <label key={c.key} className="sim-c"><span>{c.label}<output>{+p[c.key].toFixed(2)}{c.unit === '°' || c.unit === '%' ? c.unit : ` ${c.unit}`}</output></span><input type="range" min={c.min} max={c.max} step={c.step} disabled={readOnly} value={p[c.key]} aria-label={c.label} onChange={(e) => set({ [c.key]: Number(e.target.value) })} /></label>
          )))}
          {sim.acts && <div className="sim-acts">{sim.acts.map(([l, f]) => <button key={l} className="btn sm" disabled={readOnly} onClick={() => set(f(p))}>{l}</button>)}</div>}
          {sim.moving && <div className="row sim-play"><button className="btn sm" onClick={() => setRun(!run)}><Icon name={run ? 'pause' : 'play'} size={20} />{run ? 'Pause' : 'Play'}</button><button className="btn ghost sm" onClick={() => setT(0)}>Restart</button><button className="btn ghost sm" aria-pressed={slow} onClick={() => setSlow(!slow)}>Slow</button></div>}
          <div className="sim-ask">
            <b>Think first</b>
            {q ? <><p>{q[0]}</p>{ask.open ? <p className="ans">{q[1]}</p> : <button className="btn primary sm" onClick={() => { if (!readOnly) set(q[2]); setT(0); setAsk({ ...ask, open: true }); }}>Show me</button>}
              <button className="btn ghost sm" onClick={() => setAsk({ i: (ask.i + 1) % sim.asks.length, open: false })}>Next question</button></>
              : <><p className="muted">Predict the answer, then see it happen.</p><button className="btn sm" onClick={() => setAsk({ i: 0, open: false })}>Ask a question</button></>}
          </div>
        </div>
      </div></div>
    </PaneFrame>
  );
}
