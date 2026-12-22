// A 3D model in a pane: a file (GLB, STL, OBJ, IFC) or one from the built-in library.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { PaneFrame, PaneError, useSize } from '../board/Panes.jsx';
import { createViewer } from './engine.js';
import { uid } from '@shared/board-model.js';

const VIEWS = [['iso', 'Corner'], ['front', 'Front'], ['right', 'Side'], ['top', 'Top']];
const fmt = (d, unit) => (unit === 'm' ? (d < 1 ? `${+(d * 100).toPrecision(4)} cm` : `${+d.toPrecision(4)} m`) : `${+d.toPrecision(4)} units`);

export default function ModelPane(props) {
  const { pane, store, active, toast, menuExtra, toBoard } = props;
  const host = useRef(null);
  const box = useSize(host);
  const v = useRef(null);
  const [model, setModel] = useState(null); // { unit, warnings, parts, note }
  const [error, setError] = useState('');
  const [, redraw] = useState(0);
  const [mode, setMode] = useState(null); // 'measure' | 'pin'
  const [panel, setPanel] = useState(null); // 'parts' | 'cut' | 'quiz'
  const [chosen, setChosen] = useState(null);
  const [labels, setLabels] = useState(false);
  const [measure, setMeasure] = useState([]);
  const [cut, setCut] = useState({ axis: 'x', t: 0 });
  const [apart, setApart] = useState(0);
  const [spin, setSpin] = useState(false);
  const [quiz, setQuiz] = useState(null);
  const [q, setQ] = useState('');
  const [openPin, setOpenPin] = useState(null);
  const readOnly = !!pane.locked || store.board?.remoteAccess === 'view';
  const hidden = pane.hidden || [];

  useEffect(() => {
    let alive = true, viewer = null, loaded = null;
    (async () => {
      let m;
      if (pane.builtin) {
        const b = (await import('./library.js')).modelById(pane.builtin);
        if (!b) throw new Error('This built-in model is not in this version.');
        m = { root: b.build(), unit: null, note: b.note, builtin: true, warnings: [] };
      } else {
        const url = await store.mediaUrl(pane.source.hash);
        if (!url) throw new Error('The original model is not on this device.');
        const { loadModel } = await import('./load.js');
        m = await loadModel(new Uint8Array(await (await fetch(url)).arrayBuffer()), pane.source.name);
      }
      if (!alive) { m.close?.(); return; }
      loaded = m;
      viewer = createViewer(host.current, { onDraw: () => alive && redraw((n) => n + 1) });
      viewer.set(m, { upright: pane.upright });
      viewer.hide(pane.hidden || []);
      v.current = viewer;
      if (m.builtin) setLabels(true);
      setModel({ ...m, parts: viewer.parts(), size: viewer.size() });
    })().catch((e) => alive && setError(e.message || 'This model could not be opened.'));
    return () => { alive = false; viewer?.dispose(); loaded?.close?.(); v.current = null; };
  }, [pane.source?.hash, pane.builtin, pane.upright, store.mediaUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { v.current?.choose(quiz ? null : chosen); }, [chosen, model, quiz]);
  useEffect(() => { v.current?.section(panel === 'cut' || cut.t > 0 ? cut.axis : null, cut.t); }, [cut, panel, model]);
  useEffect(() => { v.current?.explode(apart); }, [apart, model]);
  useEffect(() => { v.current?.spin(spin); }, [spin, model]);
  const setHidden = (ids) => { v.current?.hide(ids); store.change((b) => { const p = b.panes.find((x) => x.id === pane.id); if (ids.length) p.hidden = ids; else delete p.hidden; }); };
  const setPins = (f) => store.change((b) => { const p = b.panes.find((x) => x.id === pane.id); p.pins = f(p.pins || []); if (!p.pins.length) delete p.pins; });

  // A press that does not drag is a choice; a drag turns the model.
  const down = useRef(null);
  const onDown = (e) => { if (e.target === v.current?.canvas) down.current = { x: e.clientX, y: e.clientY }; };
  const onUp = (e) => {
    const d = down.current; down.current = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return;
    const hit = v.current.pick(e.clientX, e.clientY, mode === 'measure');
    if (mode === 'measure') { if (hit) setMeasure((m) => (m.length === 2 ? [hit.at] : [...m, hit.at])); return; }
    if (mode === 'pin') {
      if (!hit) return;
      const id = uid('pin');
      setPins((p) => [...p, { id, x: hit.at[0], y: hit.at[1], z: hit.at[2], text: '' }]);
      setMode(null); setOpenPin(id); return;
    }
    if (quiz && !quiz.done) { if (hit?.part) answer(hit.part.id); return; }
    setOpenPin(null);
    setChosen(hit?.part?.id === chosen ? null : hit?.part?.id || null);
  };

  const parts = model?.parts || [];
  const asked = useMemo(() => parts.filter((p) => !p.ghost), [parts]);
  const startQuiz = () => { const order = [...asked].sort(() => Math.random() - 0.5).slice(0, 8); setPanel('quiz'); setLabels(false); setChosen(null); setMode(null); setQuiz({ order, at: 0, right: 0, tries: 0, say: '', done: false }); };
  const answer = (id) => setQuiz((s) => {
    const want = s.order[s.at];
    if (id !== want.id) { const got = parts.find((p) => p.id === id); return { ...s, tries: s.tries + 1, say: `That is the ${got?.name.toLowerCase()}. ${s.tries >= 1 ? want.info : 'Try again.'}` }; }
    const right = s.right + (s.tries === 0 ? 1 : 0), end = s.at + 1 >= s.order.length;
    return { ...s, right, tries: 0, at: end ? s.at : s.at + 1, done: end, say: s.tries === 0 ? 'Correct.' : 'Found it.' };
  });
  const isolate = (id) => { const others = parts.filter((p) => p.id !== id).map((p) => p.id); setHidden(hidden.length === others.length ? [] : others); };
  const part = parts.find((p) => p.id === chosen);
  const detail = useMemo(() => (part && model.describe ? model.describe(part) : []), [part, model]);
  const shown = parts.filter((p) => !q || `${p.name} ${p.kind || ''} ${p.group || ''}`.toLowerCase().includes(q.toLowerCase()));

  const picture = useCallback(async () => {
    const c = await v.current.picture();
    const g = c.getContext('2d'), k = c.width / host.current.clientWidth;
    g.scale(k, k); g.font = '700 14px Manrope, sans-serif'; g.textBaseline = 'middle';
    if (labels) for (const l of tags(v.current, parts.filter((p) => !hidden.includes(p.id)), box)) {
      g.strokeStyle = '#8fa3cc'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(l.ax, l.ay); g.lineTo(l.left ? l.x + l.w : l.x, l.y); g.stroke();
      g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(l.x, l.y - 13, l.w, 26, 8); g.fill(); g.strokeStyle = '#ced7e7'; g.stroke();
      g.fillStyle = '#182742'; g.fillText(l.name, l.x + 9, l.y + 1);
    }
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    await toBoard(new File([blob], `${pane.title}.png`, { type: 'image/png' }));
  }, [labels, parts, hidden, box, toBoard, pane.title]); // eslint-disable-line react-hooks/exhaustive-deps

  const menu = (
    <>
      <button className="menu-item" onClick={() => { v.current?.view('iso'); }}>Reset view</button>
      {!pane.builtin && <button className="menu-item" onClick={() => store.change((b) => { const p = b.panes.find((x) => x.id === pane.id); if (p.upright) delete p.upright; else p.upright = true; })}>Turn upright</button>}
      <button className="menu-item" disabled={!hidden.length} onClick={() => setHidden([])}>Show all parts</button>
      <button className="menu-item" disabled={!model} onClick={picture}>Put this view on a whiteboard</button>
      {menuExtra}
    </>
  );
  const tool = (icon, label, pressed, run, extra) => <button className="btn ghost mt" aria-pressed={pressed} title={label} aria-label={label} onClick={run} {...extra}><Icon name={icon} size={24} /></button>;
  const toggle = (k) => () => { setPanel(panel === k ? null : k); if (quiz) setQuiz(null); };
  const line = measure.length === 2 ? Math.hypot(...measure[0].map((x, i) => x - measure[1][i])) : null;
  const S = v.current ? measure.map((m) => v.current.project(m)) : [];
  return (
    <PaneFrame {...props} menu={menu} controls={model && <span className="pane-lock conv" title={[model.note, ...(model.warnings || []), pane.builtin && 'Made by Bright Board. Not yet reviewed by an outside subject expert.'].filter(Boolean).join(' ')}><Icon name="warning" size={16} />{pane.builtin ? 'Simplified' : 'About'}</span>}>
      <div className={`model-pane${mode ? ' picking' : ''}`} ref={host} onPointerDown={onDown} onPointerUp={onUp} data-testid="model-pane" data-size={model?.size.map((x) => +x.toFixed(3)).join(' ')} data-parts={parts.length}>
        {error ? <PaneError message={error} /> : !model && <div className="pane-loading"><div className="spinner" /></div>}
        {model && labels && !quiz && (
          <svg className="model-labels" width={box.width} height={box.height}>
            {tags(v.current, parts.filter((p) => !hidden.includes(p.id)), box).map((l) => <g key={l.id}><path d={`M${l.ax} ${l.ay}L${l.left ? l.x + l.w : l.x} ${l.y}`} /><circle cx={l.ax} cy={l.ay} r="3" /></g>)}
          </svg>
        )}
        {model && labels && !quiz && tags(v.current, parts.filter((p) => !hidden.includes(p.id)), box).map((l) => (
          <button key={l.id} className="model-tag" aria-pressed={chosen === l.id} style={{ left: l.x, top: l.y - 14, width: l.w }} onClick={() => setChosen(chosen === l.id ? null : l.id)}>{l.name}</button>
        ))}
        {S.length > 0 && (
          <svg className="model-labels measure" width={box.width} height={box.height}>
            {S.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="5" />)}
            {S.length === 2 && <path d={`M${S[0].x} ${S[0].y}L${S[1].x} ${S[1].y}`} />}
          </svg>
        )}
        {line !== null && <output className="model-dist" style={{ left: (S[0].x + S[1].x) / 2, top: (S[0].y + S[1].y) / 2 }} data-testid="model-distance">{fmt(line, model.unit)}</output>}
        {model && (pane.pins || []).map((p, i) => { const s = v.current?.project([p.x, p.y, p.z]); return s?.front && (
          <div key={p.id} className="model-pin" style={{ left: s.x, top: s.y }}>
            <button aria-label={`Comment ${i + 1}: ${p.text || 'empty'}`} onClick={() => setOpenPin(openPin === p.id ? null : p.id)}>{i + 1}</button>
            {openPin === p.id && <div className="pin-note"><textarea autoFocus placeholder="Write a comment" aria-label={`Comment ${i + 1}`} maxLength={500} readOnly={readOnly} value={p.text} onChange={(e) => setPins((l) => l.map((x) => (x.id === p.id ? { ...x, text: e.target.value } : x)))} />{!readOnly && <button className="btn ghost icon-only" aria-label="Delete comment" onClick={() => { setPins((l) => l.filter((x) => x.id !== p.id)); setOpenPin(null); }}><Icon name="trash" size={18} /></button>}</div>}
          </div>
        ); })}
        {mode && <div className="link-hint" role="status">{mode === 'pin' ? 'Choose a place on the model' : measure.length === 1 ? 'Choose the second point' : 'Choose two points. Corners snap.'}<button className="btn" onClick={() => { setMode(null); setMeasure([]); }}>Done</button></div>}
        {part && !quiz && !mode && panel !== 'parts' && (
          <aside className="model-info" aria-live="polite">
            <b>{part.name}</b><button className="btn ghost icon-only" aria-label="Close" onClick={() => setChosen(null)}><Icon name="close" size={18} /></button>
            <p>{[part.info, ...detail].filter(Boolean).join('\n')}</p>
            <div className="row"><button className="btn sm" onClick={() => { setHidden([...hidden, part.id]); setChosen(null); }} disabled={readOnly}>Hide</button><button className="btn sm" onClick={() => isolate(part.id)} disabled={readOnly || parts.length < 2}>{hidden.length ? 'Show all' : 'Only this'}</button></div>
          </aside>
        )}
        {panel === 'parts' && (
          <aside className="model-side" aria-label="Parts">
            <input className="input" type="search" placeholder={`Search ${parts.length} parts`} aria-label="Search parts" value={q} onChange={(e) => setQ(e.target.value)} />
            <ul>{shown.slice(0, 400).map((p) => (
              <li key={p.id} className={chosen === p.id ? 'on' : ''}>
                <button className="nm" onClick={() => setChosen(chosen === p.id ? null : p.id)}><b>{p.name}</b>{p.kind && <span>{p.kind} · {p.group}</span>}</button>
                <input type="checkbox" checked={!hidden.includes(p.id)} disabled={readOnly} aria-label={`Show ${p.name}`} onChange={(e) => setHidden(e.target.checked ? hidden.filter((x) => x !== p.id) : [...hidden, p.id])} />
              </li>
            ))}</ul>
            {part && <p className="small part-info">{[part.info, ...detail].filter(Boolean).join('\n')}</p>}
          </aside>
        )}
        {panel === 'cut' && (
          <div className="model-slide" aria-label="Cut through">
            {[['x', 'Side'], ['y', 'Top'], ['z', 'Front']].map(([a, l]) => <button key={a} className="btn ghost sm" aria-pressed={cut.axis === a} onClick={() => setCut({ axis: a, t: cut.t || 0.5 })}>{l}</button>)}
            <input type="range" min="0" max="1" step="0.005" value={cut.t} aria-label="How far to cut" onChange={(e) => setCut({ ...cut, t: Number(e.target.value) })} />
            <button className="btn ghost sm" onClick={() => { setCut({ axis: 'x', t: 0 }); setPanel(null); }}>Clear</button>
          </div>
        )}
        {quiz && (
          <div className="model-quiz" role="status">
            {quiz.done ? <><b>{quiz.right} of {quiz.order.length} right first time</b><button className="btn sm" onClick={startQuiz}>Again</button><button className="btn sm" onClick={() => { setQuiz(null); setPanel(null); setLabels(true); }}>Finish</button></>
              : <><span className="muted">{quiz.at + 1} of {quiz.order.length}</span><b>Tap the {quiz.order[quiz.at].name.toLowerCase()}</b><span data-testid="quiz-say">{quiz.say}</span></>}
          </div>
        )}
        {model && (
          <div className="model-bar" role="toolbar" aria-label="Model tools">
            {VIEWS.map(([k, l]) => <button key={k} className="btn ghost sm vw" onClick={() => v.current.view(k)}>{l}</button>)}
            <span className="sep" />
            {tool('layers', 'Parts', panel === 'parts', toggle('parts'))}
            {tool('split', 'Cut through', panel === 'cut', toggle('cut'))}
            {tool('ruler', 'Measure', mode === 'measure', () => { setMeasure([]); setMode(mode === 'measure' ? null : 'measure'); })}
            {!readOnly && tool('chat', 'Pin a comment', mode === 'pin', () => setMode(mode === 'pin' ? null : 'pin'))}
            {tool('play', 'Turn slowly', spin, () => setSpin(!spin))}
            {parts.length > 1 && tool('text', 'Labels', labels, () => setLabels(!labels), { disabled: parts.length > 40 })}
            {pane.builtin && tool('quiz', 'Quiz', !!quiz, () => (quiz ? (setQuiz(null), setLabels(true)) : startQuiz()))}
            {parts.length > 1 && <label className="apart" title="Pull the parts away from each other"><span>Apart</span><input type="range" min="0" max="1" step="0.01" value={apart} aria-label="Pull apart" onChange={(e) => setApart(Number(e.target.value))} /></label>}
            {tool('image', 'Put this view on a whiteboard', undefined, picture)}
          </div>
        )}
      </div>
    </PaneFrame>
  );
}

// Labels sit in two columns beside the model, in the order of their parts, so they never overlap.
let last = { key: null, at: null }; // labels are drawn, and pictured, several times for one view
function tags(view, parts, box) {
  if (!view || !box.width || parts.length > 40) return [];
  const key = [view.id, ...view.camera.position.toArray(), ...view.camera.quaternion.toArray(), view.changes(), box.width, box.height].join();
  if (last.key !== key) last = { key, at: view.spots() };
  const all = parts.map((p) => ({ p, a: last.at.get(p.id) || view.anchor(p.id) })).filter((x) => x.a?.front).map(({ p, a }) => ({ id: p.id, name: p.name, ax: a.x, ay: a.y, w: Math.min(190, p.name.length * 8.6 + 24) }));
  const middle = [...all].sort((a, b) => a.ax - b.ax)[Math.floor(all.length / 2)]?.ax; // half on each side
  const out = [];
  for (const left of [true, false]) {
    const side = all.filter((l) => (l.ax < middle) === left).sort((a, b) => a.ay - b.ay);
    const gap = Math.min(38, (box.height - 150) / Math.max(1, side.length));
    let y = 24;
    side.forEach((l, i) => { y = Math.min(Math.max(l.ay, y), box.height - 110 - (side.length - 1 - i) * gap); out.push({ ...l, left, x: left ? 14 : box.width - 14 - l.w, y }); y += gap; });
  }
  return out;
}
