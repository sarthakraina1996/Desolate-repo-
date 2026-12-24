// The maths panel: a scientific calculator, algebra worked and checked step by step, typeset
// equations, living graphs, and the geometry instruments. Everything here is worked out on this
// device by the maths engine, so it needs no model and no connection.
import { paperName, paperOf } from '@shared/paper.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { Pic } from '../ui/pics.jsx';
import { useSelection, requestSelection } from '../board/selection.js';
import { layerOf } from '@shared/board-model.js';
import { recogniseMaths } from '../astra/ocr.js';
import { useMaths, graphObject, defaultView } from './render.js';
import { work, column, placeGraph, linesOf, COMMANDS } from './work.js';
import { Result, Tex, GraphView } from './Result.jsx';
import { Letters } from './GraphScrub.jsx';
import { useKit, setKit, kitOut, putAway } from './kit.js';
import { defaultInstrument } from './Instruments.jsx';
import { CM } from '@shared/units.js';

const TABS = [['calculate', 'Calculate', 'calculator'], ['algebra', 'Algebra', 'maths'], ['equation', 'Equation', 'equation'], ['graph', 'Graph', 'graph'], ['geometry', 'Geometry', 'compass']];
const ANGLE = 'bb-maths-angle';
export const savedAngle = () => { try { return localStorage.getItem(ANGLE) === 'rad' ? 'rad' : 'deg'; } catch { return 'deg'; } };

export default function MathsPanel({ board, store, activePane, frameFor, toast, setTool, initial, onClose }) {
  const engine = useMaths();
  const [tab, setTab] = useState(initial?.tab || 'calculate');
  useEffect(() => { if (initial?.tab) setTab(initial.tab); }, [initial?.n]);
  const [angle, setAngleState] = useState(savedAngle);
  const setAngle = (a) => { setAngleState(a); try { localStorage.setItem(ANGLE, a); } catch { /* private mode */ } };
  const pane = activePane?.type === 'board' ? activePane : board.panes.find((p) => p.type === 'board');
  const objects = pane ? layerOf(pane, pane.page) || [] : [];
  const sel = useSelection();
  const selected = sel && pane && sel.pane === pane.id ? objects.filter((o) => sel.ids.includes(o.id)) : [];

  // Adds what `make(frame, objects)` returns, selects it, and offers one-step undo.
  function put(make, said = 'Added to the board') {
    if (!pane) { toast('Add a whiteboard pane to put this on.'); return; }
    if (pane.locked) { toast(`${pane.title} is locked. Unlock it to add to it.`); return; }
    let list;
    try { list = make(frameFor(pane.id), objects); } catch (e) { toast(e.message); return; }
    store.apply({ kind: 'add', pane: pane.id, page: pane.page, objects: list });
    setTool({ tool: 'select' });
    requestSelection(pane.id, pane.page, list.map((o) => o.id));
    // Takes off exactly what was added, whatever has been drawn since.
    const at = pane.page, ids = list.map((o) => o.id);
    toast(said, { label: 'Undo', run: () => store.apply({ kind: 'remove', pane: pane.id, page: at, ids: ids.filter((id) => pane.pages[at]?.objects.some((o) => o.id === id)) }) });
  }
  const ctx = { engine, angle, setAngle, pane, objects, selected, put, store, toast, setTab, setTool, frameFor };
  return (
    <aside className="live-panel astra-panel maths-panel" aria-label="Maths">
      <div className="astra-head">
        <span className="astra-mark" aria-hidden="true"><Icon name="maths" size={20} /></span>
        <h2>Maths</h2>
        <div className="angle-seg" role="radiogroup" aria-label="Angles in">
          {[['deg', 'Deg'], ['rad', 'Rad']].map(([k, l]) => <button key={k} role="radio" aria-checked={angle === k} onClick={() => setAngle(k)} data-testid={`angle-${k}`} title={k === 'deg' ? 'Degrees' : 'Radians'}>{l}</button>)}
        </div>
        <button className="btn ghost icon-only" onClick={onClose} aria-label="Close Maths" title="Close"><Icon name="close" /></button>
      </div>
      <div className="maths-tabs" role="tablist" aria-label="Maths tools">
        {TABS.map(([k, l, icon]) => <button key={k} role="tab" aria-selected={tab === k} className="live-tab" onClick={() => setTab(k)} data-testid={`maths-tab-${k}`}><Icon name={icon} size={22} />{l}</button>)}
      </div>
      <div className="astra-body">
        {!engine ? <div className="astra-busy" role="status"><span className="spinner" aria-hidden="true" />Getting the maths tools ready…</div>
          : tab === 'calculate' ? <Calculator {...ctx} />
          : tab === 'algebra' ? <Algebra {...ctx} />
          : tab === 'equation' ? <Equation {...ctx} />
          : tab === 'graph' ? <Graph {...ctx} /> : <Geometry {...ctx} />}
      </div>
    </aside>
  );
}

// ---------- calculator ----------
const KEYS = [
  ['sin', 'sin('], ['cos', 'cos('], ['tan', 'tan('], ['(', '('], [')', ')'],
  ['x²', '^2'], ['xʸ', '^'], ['√', '√('], ['log', 'log('], ['ln', 'ln('],
  ['7', '7', 'n'], ['8', '8', 'n'], ['9', '9', 'n'], ['⌫', 'back', 'f', 'Delete'], ['AC', 'clear', 'f', 'AC, clear'],
  ['4', '4', 'n'], ['5', '5', 'n'], ['6', '6', 'n'], ['×', '×', 'o', 'Multiply'], ['÷', '÷', 'o', 'Divide'],
  ['1', '1', 'n'], ['2', '2', 'n'], ['3', '3', 'n'], ['+', '+', 'o', 'Add'], ['−', '-', 'o', 'Subtract'],
  ['0', '0', 'n'], ['.', '.', 'n'], ['π', 'π', 'n'], ['Ans', 'Ans', 'n'], ['=', 'equals', 'e', 'Equals'],
];
const MORE = [['sin⁻¹', 'asin('], ['cos⁻¹', 'acos('], ['tan⁻¹', 'atan('], ['e', 'e'], ['n!', '!'], ['|x|', 'abs('], ['∛', '∛('], ['nCr', 'nCr('], ['nPr', 'nPr('], [',', ',']];

function Calculator({ engine, angle, put }) {
  const [text, setText] = useState('');
  const [more, setMore] = useState(false);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const input = useRef(null);
  const caret = useRef(null);
  const ans = history[0]?.value;
  // Works as you type; mistakes are only pointed out when you ask for the answer.
  const live = useMemo(() => { try { return text.trim() ? engine.calculate(text, { angle, ans }) : null; } catch { return null; } }, [text, angle, ans, engine]);
  useEffect(() => { if (caret.current != null && input.current) { input.current.setSelectionRange(caret.current, caret.current); caret.current = null; } }, [text]);
  function equals() {
    if (!text.trim()) return;
    try {
      const r = engine.calculate(text, { angle, ans });
      setHistory((h) => [{ ...r, src: text, n: (h[0]?.n || 0) + 1 }, ...h].slice(0, 30));
      setText(''); setError('');
    } catch (e) { setError(e.message); }
  }
  function press(k) {
    setError('');
    if (k === 'equals') return equals();
    if (k === 'clear') return setText('');
    const el = input.current;
    const a = el?.selectionStart ?? text.length, b = el?.selectionEnd ?? text.length;
    if (k === 'back') { const from = a === b ? Math.max(0, a - (/[a-z]+\($/.exec(text.slice(0, a))?.[0].length || 1)) : a; caret.current = from; return setText(text.slice(0, from) + text.slice(b)); }
    // An operator pressed first carries on from the last answer.
    const lead = !text && ans !== undefined && /^[+×÷^-]/.test(k) ? 'Ans' : '';
    caret.current = a + k.length + lead.length;
    setText(lead + text.slice(0, a) + k + text.slice(b));
  }
  return (
    <div className="calc">
      <div className="calc-screen">
        <input ref={input} value={text} onChange={(e) => { setText(e.target.value); setError(''); }} onKeyDown={(e) => { if (e.key === 'Enter' || (e.key === '=' && !e.shiftKey)) { e.preventDefault(); equals(); } }}
          placeholder="Type or tap, e.g. 1/3 + 1/6" aria-label="Calculation" data-testid="calc-input" autoComplete="off" spellCheck={false} maxLength={300} />
        <div className="calc-live" aria-live="polite" data-testid="calc-live">{error ? <span className="error">{error}</span> : live ? <Tex tex={live.tex} size={19} label={live.text} /> : <span className="muted small">{history.length ? 'Ans is the last answer.' : 'Fractions stay exact, and each answer says when it is rounded (≈).'}</span>}</div>
      </div>
      <div className="keypad" role="group" aria-label="Keypad">
        {(more ? MORE : []).map(([l, k]) => <button key={l} className="key f" onClick={() => press(k)}>{l}</button>)}
        {KEYS.map(([l, k, c = 'f', name]) => <button key={l} className={`key ${c}`} aria-label={name} onClick={() => press(k)} data-testid={`key-${k}`}>{l}</button>)}
      </div>
      <button className="linkbtn" onClick={() => setMore(!more)} aria-expanded={more}>{more ? 'Fewer keys' : 'More keys: inverse, factorial, nCr…'}</button>
      {history.length > 0 && (
        <div className="calc-history" aria-label="Earlier answers">
          {history.map((h) => (
            <div key={h.n} className="calc-row" data-testid="calc-row">
              <button className="calc-reuse" onClick={() => setText(h.src)} title="Use this again"><Tex tex={h.tex} size={18} label={h.text} /></button>
              <button className="btn ghost icon-only" aria-label={`Put ${h.text} on the board`} title="Put on the board" onClick={() => put((f, o) => column([{ src: h.text, tex: h.tex }], f, o))}><Icon name="plus" size={20} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Reads maths handwriting into a text box as a draft. The ink on the board is never changed.
function ReadInk({ objects, selected, onText }) {
  const [state, setState] = useState(null);
  const ink = (selected.some((o) => o.type === 'stroke') ? selected : objects).filter((o) => o.type === 'stroke' && o.tool !== 'highlighter');
  if (!ink.length) return null;
  async function read() {
    setState({ busy: 'Reading…' });
    try {
      const r = await recogniseMaths(ink, { onProgress: (busy) => setState({ busy }) });
      if (!r.text) { setState({ error: 'Could not make out any maths. Type it instead.' }); return; }
      onText(r.text);
      setState({ done: r.confidence });
    } catch (e) { setState({ error: e.message }); }
  }
  return (
    <div className="read-ink">
      <button className="linkbtn" onClick={read} disabled={!!state?.busy} data-testid="read-maths-ink"><Icon name="pen" size={16} />{state?.busy || `Read ${selected.some((o) => o.type === 'stroke') ? 'the selected' : 'this page’s'} handwriting`}</button>
      {state?.done !== undefined && <p className="astra-note" role="status"><Icon name="warning" size={16} />A draft, read with {state.done}% confidence. Check every line, above all powers and signs. Your handwriting is unchanged.</p>}
      {state?.error && <p className="astra-note" role="alert"><Icon name="warning" size={16} />{state.error}</p>}
    </div>
  );
}

// ---------- algebra ----------
const EXAMPLES = [['solve', 'x^2 - 5x + 6 = 0'], ['verify', '2x + 3 = 7\n2x = 10\nx = 5'], ['solve', 'v = u + a t for t'], ['factorise', 'x^3 - 1']];
function Algebra({ engine, angle, objects, selected, put, pane, store, toast }) {
  const [text, setText] = useState('');
  const [from, setFrom] = useState(null); // board objects the lines came from
  const [res, setRes] = useState(null);
  const picked = useMemo(() => linesOf(selected), [selected.map((o) => o.id).join()]);
  function load(lines) { setText(lines.map((l) => l.text).join('\n')); setFrom(lines); setRes(null); }
  function run(cmd, t = text) {
    try { setRes({ cmd, ...work(cmd, t, { angle }) }); } catch (e) { setRes({ error: e.message }); }
  }
  // Marks go onto the very lines on the board when they are typeset maths, else on a copy.
  const same = res?.marks && from?.length === res.marks.length && from.every((l, i) => l.id && objects.some((o) => o.id === l.id && o.src === l.text) && from.findIndex((x) => x.id === l.id) === i) && from.map((l) => l.text).join('\n') === text;
  function markInPlace() {
    const before = from.map((l) => objects.find((o) => o.id === l.id));
    const after = before.map((o, i) => { const { mark, ...rest } = o; return res.marks[i] ? { ...rest, mark: res.marks[i] } : rest; });
    store.apply({ kind: 'update', pane: pane.id, page: pane.page, before, after });
    toast('Marked on the board', { label: 'Undo', run: () => { const now = pane.pages[pane.page].objects; const back = before.filter((b) => now.some((o) => o.id === b.id)); store.apply({ kind: 'update', pane: pane.id, page: pane.page, before: back.map((b) => now.find((o) => o.id === b.id)), after: back }); } });
  }
  return (
    <>
      <div className="algebra-in">
        <textarea rows={3} value={text} onChange={(e) => { setText(e.target.value); setRes(null); }} maxLength={600} spellCheck={false}
          placeholder={'An equation, or your working, one line at a time'} aria-label="Equation or working" data-testid="algebra-input" />
        {picked.length > 0 && picked.map((l) => l.text).join('\n') !== text && <button className="linkbtn" onClick={() => load(picked)} data-testid="algebra-use-selection"><Icon name="select" size={16} />Use the {picked.length === 1 ? 'selected line' : `${picked.length} selected lines`}</button>}
        <ReadInk objects={objects} selected={selected} onText={(t) => { setText(t); setFrom(null); setRes(null); }} />
        <div className="algebra-go" role="group" aria-label="What to do">
          {Object.entries(COMMANDS).map(([k, l]) => <button key={k} className={`btn${k === 'solve' ? ' primary' : ''}`} disabled={!text.trim()} onClick={() => run(k)} data-testid={`algebra-${k}`}>{l}</button>)}
        </div>
      </div>
      {!text && !res && (
        <div className="maths-try"><p className="menu-label">Try one</p>{EXAMPLES.map(([c, t]) => <button key={t} className="try" onClick={() => { const [q, v] = t.split(' for '); setText(q); setFrom(null); v ? tryFor(q, v) : run(c, t); }}><span>{t.replace(/\n/g, '  →  ')}</span><b>{COMMANDS[c]}</b></button>)}</div>
      )}
      {res?.error && <div className="notice warn" role="alert" data-testid="maths-error"><Icon name="warning" size={20} /><span>{res.error}</span></div>}
      {res && !res.error && (
        <>
          <Result r={res} />
          <div className="row">
            {same && <button className="btn primary" onClick={markInPlace} data-testid="mark-in-place"><Icon name="check" size={18} />Mark these lines</button>}
            <button className={`btn${same ? '' : ' primary'}`} data-testid="maths-put" onClick={() => put((f, o) => (res.graph ? [placeGraph(res.graph, f, o)] : column(res.board.filter((l) => l.tex), f, o)))}><Icon name="plus" size={18} />{res.graph ? 'Put graph on board' : res.marks && !same ? 'Put marked copy on board' : 'Put on board'}</button>
          </div>
        </>
      )}
    </>
  );
  function tryFor(q, variable) {
    try { const r = engine.solve(q, { angle, variable }); setRes({ cmd: 'solve', title: r.text, tex: r.tex, rows: r.steps.map((s) => ({ note: s.text })), notes: r.notes || [], badge: { tone: 'ok', text: 'Checked with test values' }, board: [{ src: q, tex: engine.toTex(q) }, { src: r.text, tex: r.tex, mark: 'ok' }] }); } catch (e) { setRes({ error: e.message }); }
  }
}

// ---------- equations ----------
const SYMBOLS = [['a/b', '()/()', '\\frac{}{}'], ['x²', '^2', '^{2}'], ['√', 'sqrt()', '\\sqrt{}'], ['π', 'π', '\\pi '], ['θ', 'θ', '\\theta '], ['≤', '≤', '\\le '], ['≥', '≥', '\\ge '], ['≠', '≠', '\\ne ']];
const TEX_ONLY = [['∫', '\\int_{0}^{1} '], ['Σ', '\\sum_{i=1}^{n} '], ['lim', '\\lim_{x \\to 0} '], ['±', '\\pm '], ['∞', '\\infty '], ['→', '\\to '], ['∠', '\\angle '], ['vec', '\\vec{}'], ['2×2', '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}']];
function Equation({ engine, objects, selected, put, pane, store, setTab }) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState('type');
  const one = selected.length === 1 && selected[0].type === 'math' ? selected[0] : null;
  const input = useRef(null);
  // Selecting typeset maths opens it here: as typed if that still gives the same result, else as LaTeX.
  useEffect(() => {
    if (!one) return;
    let typed = false;
    try { typed = engine.toTex(one.src) === one.tex; } catch { /* written as LaTeX */ }
    setText(typed ? one.src : one.tex);
    setMode(typed ? 'type' : 'tex');
  }, [one?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const lines = useMemo(() => {
    const src = mode === 'tex' ? [text.trim()].filter(Boolean) : text.split('\n').map((l) => l.trim()).filter(Boolean);
    return src.map((s) => { try { return { src: s, tex: mode === 'tex' ? s : engine.toTex(s) }; } catch (e) { return { src: s, error: e.message }; } });
  }, [text, mode, engine]);
  const bad = lines.find((l) => l.error);
  const insert = (s) => { const el = input.current; const a = el.selectionStart, b = el.selectionEnd; setText(text.slice(0, a) + s + text.slice(b)); const hole = s.search(/\(\)|\{\}/); requestAnimationFrame(() => { el.focus(); const at = a + (hole >= 0 ? hole + 1 : s.length); el.setSelectionRange(at, at); }); };
  return (
    <>
      <div className="seg" role="radiogroup" aria-label="Write as">
        {[['type', 'Type it'], ['tex', 'LaTeX']].map(([k, l]) => <button key={k} role="radio" aria-checked={mode === k} className="btn" onClick={() => { if (k === 'tex' && mode === 'type' && !bad && lines.length === 1) setText(lines[0].tex); setMode(k); }} data-testid={`eq-mode-${k}`}>{l}</button>)}
      </div>
      <div className="algebra-in">
        <textarea ref={input} rows={3} value={text} maxLength={mode === 'tex' ? 4000 : 600} spellCheck={false} onChange={(e) => setText(e.target.value)} aria-label="Equation" data-testid="eq-input"
          placeholder={mode === 'tex' ? '\\int_0^1 x^2\\,dx = \\frac{1}{3}' : 'x = (-b + sqrt(b^2 - 4a c))/(2a)'} />
        <div className="symbols" role="group" aria-label="Symbols">
          {SYMBOLS.map(([l, t, x]) => <button key={l} className="key f" onClick={() => insert(mode === 'tex' ? x : t)}>{l}</button>)}
          {mode === 'tex' && TEX_ONLY.map(([l, x]) => <button key={l} className="key f" onClick={() => insert(x)}>{l}</button>)}
        </div>
        {mode === 'type' && <ReadInk objects={objects} selected={selected} onText={setText} />}
      </div>
      <div className="eq-preview" data-testid="eq-preview">
        {!lines.length ? <span className="muted small">It appears here as you type.</span> : lines.map((l, i) => (l.error ? <p key={i} className="error small">{l.error}</p> : <Checked key={i} l={l} />))}
      </div>
      <div className="row">
        {one && <button className="btn primary" disabled={!lines.length || !!bad || lines.length > 1} data-testid="eq-update" onClick={replace}><Icon name="check" size={18} />Update on board</button>}
        <button className={`btn${one ? '' : ' primary'}`} disabled={!lines.length || !!bad} data-testid="eq-put" onClick={() => put((f, o) => column(lines, f, o))}><Icon name="plus" size={18} />Put on board</button>
        {mode === 'type' && lines.length > 0 && !bad && <button className="btn ghost" onClick={() => setTab('algebra')}>Solve in Algebra</button>}
      </div>
    </>
  );
  function replace() {
    const l = lines[0];
    let next;
    try { next = column([l], { x: one.x, y: one.y, w: 1e6, h: 1e6 }, []); } catch { return; }
    const k = one.size / next[0].size;
    const { mark, ...rest } = one;
    store.apply({ kind: 'update', pane: pane.id, page: pane.page, before: [one], after: [{ ...rest, src: l.src, tex: l.tex, w: next[0].w * k, h: next[0].h * k }] });
  }
}
// The typesetter's own message when LaTeX does not parse.
function Checked({ l }) {
  const [error, setError] = useState('');
  useEffect(() => { let on = true; import('./typeset.js').then((t) => on && setError(t.typeset(l.tex).error || '')); return () => { on = false; }; }, [l.tex]);
  return error ? <p className="error small">{error}</p> : <Tex tex={l.tex} size={26} label={l.src} />;
}

// ---------- graphs ----------
const COLORS = ['#223F86', '#C92026', '#11786F', '#6B3FA0', '#B25B00', '#182742'];
function Graph({ engine, angle, selected, put, pane, store }) {
  const chosen = selected.length === 1 && selected[0].type === 'graph' ? selected[0] : null;
  const [draft, setDraft] = useState(() => graphObject({ srcs: ['a x^2 + c'], params: { a: 1, c: -4 }, angle }));
  const graph = chosen || draft;
  const [texts, setTexts] = useState(graph.fns.map((f) => f.src));
  useEffect(() => { setTexts(graph.fns.map((f) => f.src)); }, [chosen?.id]);
  const change = (next, merge) => {
    if (!chosen) { setDraft(next); return; }
    const now = pane.pages[pane.page].objects.find((o) => o.id === chosen.id);
    if (now) store.apply({ kind: 'update', pane: pane.id, page: pane.page, before: [now], after: [next] }, { merge });
  };
  const errors = texts.map((t) => { if (!t.trim()) return ''; try { engine.graphFunction(t, { angle: graph.angle }); return ''; } catch (e) { return e.message; } });
  // Formulas reach the graph only once they can be read; letters keep their values.
  function setFns(list) {
    setTexts(list);
    const fns = [], params = {};
    list.forEach((src, i) => {
      if (!src.trim()) return;
      try { for (const l of engine.graphFunction(src, { angle: graph.angle }).letters) params[l] = graph.params[l] ?? 1; fns.push({ src, color: COLORS[i] }); } catch { const was = graph.fns.find((f) => f.color === COLORS[i]); if (was) { fns.push(was); for (const l of engine.graphFunction(was.src, { angle: graph.angle }).letters) params[l] = graph.params[l] ?? 1; } }
    });
    const trig = (l) => /sin|cos|tan|sec|csc|cot/.test(l.map((f) => f.src).join());
    change({ ...graph, fns, params, view: trig(fns) !== trig(graph.fns) ? defaultView(fns.map((f) => f.src), graph.angle) : graph.view }, `${graph.id}:fns`);
  }
  const v = graph.view;
  const zoom = (k) => { const cx = (v.x0 + v.x1) / 2, cy = (v.y0 + v.y1) / 2, w = ((v.x1 - v.x0) / 2) * k, h = ((v.y1 - v.y0) / 2) * k; if (w > 1e-3 && w < 4e5) change({ ...graph, view: { x0: cx - w, x1: cx + w, y0: cy - h, y1: cy + h } }, `${graph.id}:zoom`); };
  return (
    <>
      {chosen ? <p className="maths-context"><Icon name="graph" size={18} /><span>Editing the selected graph</span><button className="linkbtn" onClick={() => requestSelection(pane.id, pane.page, [])}>New graph</button></p>
        : <GraphView graph={draft} />}
      <div className="fn-list">
        {texts.map((t, i) => (
          <div key={i}>
            <div className="fn">
              <span className="fn-dot" style={{ background: COLORS[i] }} aria-hidden="true" />
              <span className="fn-y">{/[=]/.test(t) ? '' : 'y ='}</span>
              <input value={t} onChange={(e) => setFns(texts.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`Formula ${i + 1}`} spellCheck={false} autoComplete="off" maxLength={300} data-testid={`graph-fn-${i}`} />
              {texts.length > 1 && <button className="btn ghost icon-only" aria-label={`Remove formula ${i + 1}`} onClick={() => setFns(texts.filter((_, j) => j !== i))}><Icon name="close" size={18} /></button>}
            </div>
            {errors[i] && <p className="error small">{errors[i]}</p>}
          </div>
        ))}
        {texts.length < 6 && <button className="linkbtn" onClick={() => setTexts([...texts, ''])} data-testid="graph-add-fn"><Icon name="plus" size={16} />Add another formula</button>}
      </div>
      {Object.keys(graph.params).length > 0 && <><p className="menu-label">Letters</p><Letters graph={graph} change={change} /></>}
      {!Object.keys(graph.params).length && <p className="muted small">Put a letter in the formula, such as a in y = a x², to get a slider for it.</p>}
      <p className="menu-label">View</p>
      <div className="row">
        <button className="btn icon-only" aria-label="Zoom out" onClick={() => zoom(1.5)}>−</button>
        <button className="btn icon-only" aria-label="Zoom in" onClick={() => zoom(1 / 1.5)}>+</button>
        <button className="btn" onClick={() => change({ ...graph, view: defaultView(graph.fns.map((f) => f.src), graph.angle) })}>Reset</button>
        <button className="btn" aria-pressed={graph.points} onClick={() => change({ ...graph, points: !graph.points })} data-testid="graph-points">Key points</button>
      </div>
      <div className="row view-fields">
        {[['x0', 'x from'], ['x1', 'to'], ['y0', 'y from'], ['y1', 'to']].map(([k, l]) => <NumberField key={k} label={l} value={v[k]} onCommit={(n) => { const next = { ...v, [k]: n }; if (next.x1 > next.x0 && next.y1 > next.y0) change({ ...graph, view: next }); }} />)}
      </div>
      {graph.angle !== angle && <button className="linkbtn" onClick={() => change({ ...graph, angle, view: defaultView(graph.fns.map((f) => f.src), angle) })}>This graph uses {graph.angle === 'deg' ? 'degrees' : 'radians'}. Switch it to {angle === 'deg' ? 'degrees' : 'radians'}</button>}
      {!chosen && <button className="btn primary" disabled={!draft.fns.length || errors.some(Boolean)} onClick={() => put((f, o) => [placeGraph(draft, f, o)], 'Graph added. Slide its letters to bend it.')} data-testid="graph-put"><Icon name="plus" size={18} />Put graph on board</button>}
    </>
  );
}
function NumberField({ label, value, onCommit }) {
  const shown = String(Math.round(value * 1000) / 1000);
  const [t, setT] = useState(shown);
  useEffect(() => setT(shown), [shown]);
  const done = () => { const n = Number(t.replace('−', '-')); if (t.trim() && Number.isFinite(n) && Math.abs(n) <= 1e6) onCommit(n); else setT(shown); };
  return <label className="vfield"><span>{label}</span><input value={t} inputMode="decimal" onChange={(e) => setT(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') { done(); e.currentTarget.blur(); } }} /></label>;
}

// ---------- geometry ----------
const TOOLS = [['ruler', 'Ruler', 'Draw along its red edge for a straight line to the millimetre. Turn it with the round handle; it catches on right angles and parallels.'],
  ['protractor', 'Protractor', 'Drag it by its scale onto a corner, then draw out from its centre to make an angle to the degree.'],
  ['compass', 'Compass', 'Drag the point to place it, the leg to set the radius, and the pencil round to draw an arc.']];
function Geometry({ pane, frameFor, store, setTool, toast }) {
  const kit = useKit();
  const here = pane && kit.pane === pane.id;
  const out = (k) => here && !!kit[k];
  function toggle(k) {
    if (!pane) { toast('Add a whiteboard pane to use the instruments on.'); return; }
    const base = here ? {} : { pane: pane.id, ruler: null, protractor: null, compass: null };
    setKit({ ...base, [k]: out(k) ? null : defaultInstrument(k, frameFor(pane.id)) });
    if (!out(k)) setTool({ tool: 'pen' });
  }
  const page = pane?.pages[pane.page];
  const paper = (bg) => store.apply({ kind: 'page.background', pane: pane.id, index: pane.page, before: page.background, after: paperName(paperOf(page.background).surface, bg) });
  return (
    <>
      <div className="kit-tiles">
        {TOOLS.map(([k, l]) => <button key={k} className="tile" aria-pressed={out(k)} onClick={() => toggle(k)} data-testid={`kit-${k}`}><Pic name={k} size={40} /><span>{l}</span></button>)}
      </div>
      {TOOLS.filter(([k]) => out(k)).map(([k, l, how]) => <p key={k} className="kit-how"><b>{l}.</b> {how}</p>)}
      {!(here && kitOut(kit)) && <p className="muted">Take out an instrument and it lies on your page. What you draw with it is exact, and it catches on the ends, centres and crossings already there, marked with a red dot.</p>}
      {out('ruler') && (
        <div className="row"><span className="menu-label">Ruler length</span>
          <div className="seg" role="radiogroup" aria-label="Ruler length">{[15, 30].map((n) => <button key={n} role="radio" className="btn" aria-checked={kit.ruler.len === n * CM} onClick={() => setKit({ ruler: { ...kit.ruler, len: n * CM } })}>{n} cm</button>)}</div>
        </div>
      )}
      <label className="switch-row"><input type="checkbox" checked={kit.labels} onChange={(e) => setKit({ labels: e.target.checked })} data-testid="kit-labels" /><span><b>Write measurements</b><small className="muted">Lengths and angles are written beside what you draw.</small></span></label>
      {page && (<><p className="menu-label">Paper</p><div className="row">{[['graph', 'Graph, cm'], ['squared', 'Squared'], ['isometric', 'Isometric'], ['plain', 'Plain']].map(([b, l]) => <button key={b} className="btn" aria-pressed={paperOf(page.background).pattern === b} onClick={() => paper(b)} data-testid={`paper-${b}`}>{l}</button>)}</div></>)}
      {here && kitOut(kit) && <button className="btn" onClick={putAway} data-testid="kit-away">Put the instruments away</button>}
      <p className="muted small">Centimetres here are the board’s own: they match graph paper and zoom with the page, so they are not a promise about the size of this screen. The audience sees what you draw, not the instruments.</p>
    </>
  );
}
