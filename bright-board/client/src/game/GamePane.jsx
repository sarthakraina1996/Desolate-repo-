// A game in a pane, for the whole class at the panel: by touch, by mouse or from the keyboard.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { PaneFrame, PaneError } from '../board/Panes.jsx';
import { cleanGame, placing, fits, gapsOf, startQuiz, answer, nextQuestion, winners, TEAMS } from '@shared/games.js';

// Where a game stands stays while its board is open, also when another pane covers it for a while.
const going = new Map();
function useGoing(key, make) {
  const [, tick] = useState(0);
  if (!going.has(key)) going.set(key, make());
  return [going.get(key), (next) => { going.set(key, typeof next === 'function' ? next(going.get(key)) : next); tick((n) => n + 1); }];
}

export default function GamePane(props) {
  const { pane, store, menuExtra, onEdit } = props;
  const json = JSON.stringify(pane.game), g = useMemo(() => cleanGame(JSON.parse(json || 'null')), [json]);
  const [round, setRound] = useState(0);
  const readOnly = !!pane.locked || store.board?.remoteAccess === 'view';
  // In a narrow pane both keys are in the three dots only, and the title keeps its room.
  const face = useRef(null), [wide, setWide] = useState(true);
  useLayoutEffect(() => { if (!face.current) return undefined; const o = new ResizeObserver(([e]) => setWide(e.contentRect.width >= 760)); o.observe(face.current); return () => o.disconnect(); }, [!g]);
  if (!g) return <PaneFrame {...props} menu={menuExtra}><PaneError message="This game is not in this version of Bright Board." /></PaneFrame>;
  const key = `${pane.id}:${json}`, again = () => { going.delete(key); setRound((n) => n + 1); };
  const Play = g.kind === 'quiz' ? Quiz : g.kind === 'cards' ? Cards : Placing;
  return (
    <PaneFrame {...props} menu={<><button className="menu-item" onClick={again}>Start again</button><button className="menu-item" disabled={readOnly} onClick={onEdit}>Change this game</button>{menuExtra}</>}
      controls={wide && <><button className="btn ghost sm" onClick={again}><Icon name="refresh" size={20} />Start again</button><button className="btn ghost sm" disabled={readOnly} onClick={onEdit}><Icon name="pencil" size={20} />Change</button></>}>
      <div className="game" data-testid="game" ref={face}><Play key={`${key}:${round}`} g={g} id={key} again={again} /></div>
    </PaneFrame>
  );
}

function Done({ children, again }) {
  return <div className="g-done"><Icon name="check" size={32} /><b>{children}</b><button className="btn primary" onClick={again}>Play again</button></div>;
}

// ---------- cards that go to places ----------
function Placing({ g, id, again }) {
  const stage = useGoing(`${id}`, () => ({ ...placing(g), at: {}, misses: 0 }));
  const [s, set] = stage;
  const [held, setHeld] = useState(null); // the card in the hand
  const [no, setNo] = useState(null); // the card that did not fit, for a moment
  const [say, setSay] = useState('');
  const drag = useRef(null), root = useRef(null);
  useEffect(() => { if (!no) return undefined; const t = setTimeout(() => setNo(null), 450); return () => clearTimeout(t); }, [no]);
  const left = s.cards.filter((c) => !s.at[c.id]), all = s.cards.length;
  const drop = (card, place) => {
    const text = s.cards.find((c) => c.id === card)?.text;
    if (fits(s, s.at, card, place)) { set({ ...s, at: { ...s.at, [card]: place } }); setSay(`${text}: right`); setHeld(null); } else { set({ ...s, misses: s.misses + 1 }); setNo(card); setSay(`${text}: not there, try again`); }
  };
  const down = (c) => (e) => { if (e.button) return; const r = e.currentTarget.getBoundingClientRect(); drag.current = { id: c.id, x: e.clientX, y: e.clientY, el: e.currentTarget, moved: false, w: r.width }; e.currentTarget.setPointerCapture(e.pointerId); };
  const over = (e) => document.elementsFromPoint(e.clientX, e.clientY).map((x) => x.closest?.('[data-place]')).find((x) => x && root.current.contains(x));
  const move = (e) => {
    const d = drag.current; if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return;
    if (!d.moved) { d.moved = true; setHeld(d.id); d.el.classList.add('flying'); }
    d.el.style.translate = `${e.clientX - d.x}px ${e.clientY - d.y}px`;
    const t = over(e); if (t !== d.over) { d.over?.classList.remove('over'); t?.classList.add('over'); d.over = t; }
  };
  const up = (e) => {
    const d = drag.current; drag.current = null; if (!d) return;
    d.over?.classList.remove('over'); d.el.classList.remove('flying'); d.el.style.translate = '';
    if (!d.moved) return;
    d.el.dataset.dragged = '1'; setTimeout(() => { delete d.el.dataset.dragged; }, 0);
    setHeld(null);
    if (e.type === 'pointerup' && d.over) drop(d.id, d.over.dataset.place);
  };
  const pick = (c) => (e) => { if (e.currentTarget.dataset.dragged) return; setHeld(held === c.id ? null : c.id); };
  const inside = (p) => s.cards.filter((c) => s.at[c.id] === p.id);
  const place = (p, extra = '') => {
    const cards = inside(p), full = !p.many && cards.length > 0, name = g.kind === 'order' ? `Place ${p.label}` : p.label;
    return (
      <button key={p.id} type="button" data-place={p.id} className={`g-place ${extra}${full ? ' full' : ''}${held && !full ? ' ready' : ''}`} aria-label={`${name}${cards.length ? `: ${cards.map((c) => c.text).join(', ')}` : ''}${g.kind === 'gaps' && !full ? ', empty' : ''}`} aria-disabled={full || !held} onClick={() => { if (held && !full) drop(held, p.id); }}>
        {g.kind !== 'gaps' && <b>{p.label}</b>}{' '}
        {(p.many || g.kind !== 'gaps') && <span className="g-in">{cards.map((c) => <i key={c.id}>{c.text} </i>)}</span>}
        {g.kind === 'gaps' && (cards[0]?.text || <span aria-hidden="true">&nbsp;</span>)}
      </button>
    );
  };
  let n = 0;
  return (
    <div className={`g-placing ${g.kind}`} ref={root}>
      {g.kind === 'gaps' ? <p className="g-text">{gapsOf(g.text).map((p, i) => (p.gap ? place(s.places[n++]) : <span key={i}>{p.text}</span>))}</p>
        : <div className="g-places" style={{ '--n': g.kind === 'sort' ? s.places.length : undefined }}>{s.places.map((p) => place(p))}</div>}
      <div className="g-foot">
        {left.length ? <div className="g-pool" role="group" aria-label="Cards">{left.map((c) => (
          <button key={c.id} type="button" className={`g-card${no === c.id ? ' no' : ''}`} aria-pressed={held === c.id} onPointerDown={down(c)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={pick(c)}>{c.text}</button>))}</div>
          : <Done again={again}>{s.misses ? `All ${all} in place, with ${s.misses} ${s.misses === 1 ? 'miss' : 'misses'}` : `All ${all} in place at the first try`}</Done>}
        <p className="g-help" aria-hidden="true">{left.length > 0 && (held ? 'Now touch where it belongs' : `Drag a card, or touch it and then its place · ${all - left.length} of ${all}`)}</p>
      </div>
      <p className="sr-only" role="status">{say}</p>
    </div>
  );
}

// ---------- cards to turn ----------
function Cards({ g, id }) {
  const [open, set] = useGoing(id, () => []);
  const all = open.length === g.pairs.length;
  return (
    <div className="g-cards">
      <div className="g-grid">{g.pairs.map(([a, b], i) => { const on = open.includes(i); return (
        <button key={i} type="button" className={`g-flip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => set(on ? open.filter((x) => x !== i) : [...open, i])}><small>{on ? 'Answer' : i + 1}</small><span aria-live="polite">{on ? b : a}</span></button>); })}</div>
      <div className="g-foot row"><p className="g-help">Touch a card to turn it</p><button className="btn sm" onClick={() => set(all ? [] : g.pairs.map((_, i) => i))}>{all ? 'Turn all back' : 'Turn all'}</button></div>
    </div>
  );
}

// ---------- the team quiz ----------
const team = (i) => ({ '--team': TEAMS[i][1], '--soft-team': TEAMS[i][2] });
function Quiz({ g, id, again }) {
  const [s, set] = useGoing(id, () => null);
  if (!s) return (
    <div className="g-start"><h3>{g.items.length === 1 ? 'One question' : `${g.items.length} questions`}</h3><p>How many teams are playing?</p>
      <div className="row">{[1, 2, 3, 4].map((n) => <button key={n} className="btn lg" onClick={() => set(startQuiz(g, n))}>{n === 1 ? 'Whole class' : `${n} teams`}</button>)}</div></div>
  );
  const score = s.teams > 1 && <div className="g-scores" aria-label="Scores" role="group">{s.scores.map((v, i) => <span key={i} style={team(i)} className={!s.done && s.turn === i && s.at < g.items.length ? 'on' : ''}>{TEAMS[i][0]}<b>{v}</b></span>)}</div>;
  if (s.at >= g.items.length) {
    const w = winners(s);
    return <div className="g-quiz">{score}<Done again={again}>{s.teams === 1 ? `${s.scores[0]} of ${g.items.length} right` : !w.length ? 'No points this time' : w.length === 1 ? `${TEAMS[w[0]][0]} team wins with ${s.scores[w[0]]}` : `A tie: ${w.map((i) => TEAMS[i][0]).join(' and ')}`}</Done></div>;
  }
  const x = g.items[s.at];
  return (
    <div className="g-quiz">
      {score}
      <div className="g-q"><small>Question {s.at + 1} of {g.items.length}</small><h3>{x.q}</h3></div>
      <div className="g-options">{s.order[s.at].map((o, i) => { const right = s.done && o === x.right, wrong = s.tried.includes(o); return (
        <button key={o} type="button" className={`g-option${right ? ' right' : wrong ? ' wrong' : ''}`} disabled={wrong || s.done} onClick={() => set(answer(g, s, o))}><i>{'ABCD'[i]}</i><span>{o}</span>{right && <Icon name="check" size={28} label="Right" />}{wrong && <Icon name="close" size={28} label="Wrong" />}</button>); })}</div>
      <div className="g-foot row">
        <p className="g-say" role="status" style={s.teams > 1 ? team(s.turn) : undefined}>{s.done ? (s.won === null ? `The answer is ${x.right}` : s.teams > 1 ? `${TEAMS[s.won][0]} team scores` : 'Right') : s.teams > 1 ? `${TEAMS[s.turn][0]} team${s.tried.length ? ' may try now' : ', your turn'}` : s.tried.length ? 'Not that one. Try again' : 'Choose an answer'}</p>
        {s.done ? <button className="btn primary lg" onClick={() => set(nextQuestion(s))}>{s.at + 1 < g.items.length ? 'Next question' : 'See the result'}<Icon name="next" size={22} /></button> : <button className="btn" onClick={() => set({ ...s, done: true, won: null })}>Show the answer</button>}
      </div>
    </div>
  );
}
