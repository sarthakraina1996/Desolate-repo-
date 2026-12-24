// Cards for running a class, over the board: names, groups, noise, signs, scores and dice. Each is moved
// by its bar and put away with its cross. None is drawn on the board, sent to a live class or recorded.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { Pic } from '../ui/pics.jsx';
import { Dialog } from '../ui/common.jsx';
import { kvGet, kvSet } from '../lib/idb.js';
import { listClasses, givesWork } from '../lib/assignments.js';
import { ALONE } from '../edition.js';
import { cleanNames, nextName, makeGroups, loudness, random } from '@shared/class-tools.js';
import { TEAMS } from '@shared/games.js';
import { uid } from '@shared/board-model.js';

export const CARDS = { names: ['Pick a name', 'pickName'], groups: ['Make groups', 'users'], signs: ['Signs', 'signs'], noise: ['Noise meter', 'sound'], scores: ['Scores', 'trophy'], dice: ['Dice', 'dice'] };
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const today = () => new Date().toDateString();

// Class lists are kept on this device for this person. Classes the organisation keeps are read from it,
// and stay here too, so that they work without a connection.
function useClasses(u, offline) {
  const key = `class-lists:${u.id}`;
  const [d, setD] = useState(null);
  const ref = useRef(null);
  const save = (fn) => { const n = fn(ref.current); ref.current = n; setD(n); kvSet(key, n).catch(() => {}); };
  useEffect(() => {
    let alive = true;
    kvGet(key).catch(() => null).then((v) => {
      if (!alive) return;
      ref.current = { lists: [], school: [], at: null, had: {}, away: {}, ...v }; setD(ref.current);
      if (!ALONE && !offline && givesWork(u)) listClasses().then((l) => alive && save((x) => ({ ...x, school: l.map((c) => ({ id: `school:${c.name}`, name: c.name, names: cleanNames(c.people.map((p) => p.name).join('\n')) })) })), () => {});
    });
    return () => { alive = false; };
  }, [key, offline]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return null;
  const all = [...d.lists, ...d.school], cls = all.find((c) => c.id === d.at) || all[0] || null;
  const away = cls && d.away.day === today() ? d.away[cls.id] || [] : [];
  return { all, cls, away, here: cls ? cls.names.filter((n) => !away.includes(n)) : [], had: (cls && d.had[cls.id]) || [],
    choose: (id) => save((x) => ({ ...x, at: id })),
    setHad: (had) => save((x) => ({ ...x, had: { ...x.had, [cls.id]: had } })),
    setAway: (names) => save((x) => ({ ...x, away: { ...(x.away.day === today() ? x.away : {}), day: today(), [cls.id]: names } })),
    put: (c) => save((x) => ({ ...x, at: c.id, lists: x.lists.some((y) => y.id === c.id) ? x.lists.map((y) => (y.id === c.id ? c : y)) : [...x.lists, c] })),
    drop: (id) => save((x) => ({ ...x, at: null, lists: x.lists.filter((y) => y.id !== id) })) };
}

export default function ClassCards({ u, offline, open, low, onClose, onGroups, wish }) {
  const classes = useClasses(u, offline);
  const [edit, setEdit] = useState(null); // a class list being written
  const [front, setFront] = useState(null);
  // Beside each other, from the right; a card keeps its place when another is put away.
  const slots = useRef({});
  for (const k of Object.keys(slots.current)) if (!open.includes(k)) delete slots.current[k];
  for (const k of open) if (!(k in slots.current)) { let i = 0; while (Object.values(slots.current).includes(i)) i += 1; slots.current[k] = i; }
  const pass = { classes, onEdit: (c) => setEdit(c || { id: uid('cl'), name: '', names: [], fresh: true }), onGroups, wish };
  const Body = { names: Names, groups: Groups, signs: Signs, noise: Noise, scores: Scores, dice: Dice };
  return (
    <>
      {open.map((k) => { const B = Body[k]; return <Card key={k} name={k} at={slots.current[k]} low={low} front={front === k} onFront={() => setFront(k)} onClose={() => onClose(k)}><B {...pass} /></Card>; })}
      {edit && <ListDialog list={edit} onClose={() => setEdit(null)} onSave={(c) => { classes.put(c); setEdit(null); }} onDelete={edit.fresh ? null : () => { classes.drop(edit.id); setEdit(null); }} />}
    </>
  );
}

function Card({ name, at, low, front, onFront, onClose, children }) {
  const [title, icon] = CARDS[name], ref = useRef(null), drag = useRef(null);
  const [pos, setPos] = useState(null); // null: its own place on the right, one under the other
  const inside = (x, y) => { const r = ref.current, p = r.offsetParent; return { x: Math.max(8, Math.min(p.clientWidth - r.offsetWidth - 8, x)), y: Math.max(8, Math.min(p.clientHeight - 64, y)) }; };
  useEffect(() => { ref.current.querySelector('.cc-body button, .cc-body input')?.focus({ preventScroll: true }); const keep = new ResizeObserver(() => setPos((p) => p && ref.current && inside(p.x, p.y))); keep.observe(ref.current.offsetParent); return () => keep.disconnect(); }, []);
  const key = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); document.querySelector('.launcher')?.focus(); return; }
    const d = e.target === e.currentTarget && { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key];
    if (d) { e.preventDefault(); e.stopPropagation(); setPos(inside(ref.current.offsetLeft + d[0], ref.current.offsetTop + d[1])); }
  };
  return (
    <section ref={ref} className={`class-card${front ? ' front' : ''}`} data-testid={`card-${name}`} aria-label={title} style={pos ? { left: pos.x, top: pos.y, right: 'auto' } : { '--at': at, ...(low ? { top: '5.5rem' } : {}) }} onPointerDownCapture={onFront} onKeyDown={(e) => { if (e.key === 'Escape') key(e); }}>
      <header>
        <button type="button" className="cc-bar" aria-label={`Move ${title}. Drag it, or press the arrow keys.`} onKeyDown={key}
          onPointerDown={(e) => { drag.current = { dx: e.clientX - ref.current.offsetLeft, dy: e.clientY - ref.current.offsetTop }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { if (drag.current) setPos(inside(e.clientX - drag.current.dx, e.clientY - drag.current.dy)); }} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
          <Pic name={icon} size={28} /><b>{title}</b></button>
        <button className="btn ghost icon-only" aria-label={`Close ${title}`} onClick={onClose}><Icon name="close" size={20} /></button>
      </header>
      <div className="cc-body">{children}</div>
    </section>
  );
}

function ListDialog({ list, onSave, onDelete, onClose }) {
  const [name, setName] = useState(list.name), [text, setText] = useState(list.names.join('\n'));
  const names = cleanNames(text);
  return (
    <Dialog title={list.fresh ? 'New class list' : 'Change class list'} onClose={onClose} footer={<>{onDelete && <button className="btn danger" onClick={onDelete}><Icon name="trash" size={20} />Delete list</button>}<button className="btn primary" type="submit" form="class-list" disabled={!names.length}>Save list</button></>}>
      <form id="class-list" className="stack" onSubmit={(e) => { e.preventDefault(); if (names.length) onSave({ id: list.id, name: name.trim().slice(0, 40) || 'My class', names }); }}>
        <label className="field"><span>Class</span><input className="input" value={name} maxLength={40} placeholder="7 B" onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span>Names, one on each line</span><textarea className="input" rows={9} value={text} onChange={(e) => setText(e.target.value)} /><span className="hint">{names.length ? `${names.length} ${names.length === 1 ? 'name' : 'names'}. ` : ''}You can paste a list. It stays on this device.</span></label>
      </form>
    </Dialog>
  );
}

function ClassPick({ classes, onEdit }) {
  const { all, cls } = classes;
  if (!cls) return <div className="cc-none"><p>Add the names of your class once. They stay on this device.</p><button className="btn primary" onClick={() => onEdit()}><Icon name="plus" size={20} />Add a class</button></div>;
  return (
    <div className="cc-class">
      <select className="input" aria-label="Class" value={cls.id} onChange={(e) => (e.target.value === 'new' ? onEdit() : classes.choose(e.target.value))}>{all.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.names.length})</option>)}<option value="new">New class…</option></select>
      {!cls.id.startsWith('school:') && <button className="btn ghost icon-only" aria-label={`Change ${cls.name}`} title="Change this list" onClick={() => onEdit(cls)}><Icon name="pencil" size={20} /></button>}
    </div>
  );
}
// Who is not here today is left out of names and groups alike, until tomorrow.
function Away({ classes }) {
  const [on, setOn] = useState(false), { cls, away } = classes;
  return <><button className="linkbtn" aria-expanded={on} onClick={() => setOn(!on)}>{away.length ? `${away.length} away today` : 'Someone away?'}</button>
    {on && <div className="cc-names" role="group" aria-label="Touch who is away today">{cls.names.map((n) => <button key={n} className="cc-name" aria-pressed={away.includes(n)} onClick={() => classes.setAway(away.includes(n) ? away.filter((x) => x !== n) : [...away, n])}>{n}</button>)}</div>}</>;
}

function Names({ classes, onEdit }) {
  const [show, setShow] = useState(null), [rolling, setRolling] = useState(false), t = useRef(0);
  useEffect(() => () => clearTimeout(t.current), []);
  if (!classes) return null;
  if (!classes.cls) return <ClassPick {...{ classes, onEdit }} />;
  const { here, had } = classes, done = had.filter((n) => here.includes(n)).length;
  const pick = () => {
    const r = nextName(here, had); if (!r.name) return;
    const end = () => { setRolling(false); setShow(r.name); classes.setHad(r.had); };
    if (still() || here.length < 3) return end();
    setRolling(true); let k = 0;
    const roll = () => { if (k++ > 9) return end(); setShow(here[random(here.length)]); t.current = setTimeout(roll, 45 + k * 9); };
    return roll();
  };
  return <>
    <ClassPick {...{ classes, onEdit }} />
    <output className={`cc-big${rolling ? ' roll' : ''}`} aria-live={rolling ? 'off' : 'polite'} style={{ '--len': Math.max(8, (show || '').length) }}>{show || 'Who is next?'}</output>
    <button className="btn primary lg block" disabled={rolling || !here.length} onClick={pick}>{show ? 'Next name' : 'Pick a name'}</button>
    <div className="cc-row"><span className="muted">{done} of {here.length} had a turn</span>{done > 0 && !rolling && <button className="linkbtn" onClick={() => { classes.setHad([]); setShow(null); }}>Start over</button>}</div>
    <Away classes={classes} />
  </>;
}

function Groups({ classes, onEdit, onGroups, wish }) {
  const [by, setBy] = useState(wish?.by || 'groups'), [n, setN] = useState(wish?.n || 4), [made, setMade] = useState(null);
  useEffect(() => { if (wish) { setBy(wish.by); setN(wish.n); setMade(null); } }, [wish?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!classes) return null;
  if (!classes.cls) return <ClassPick {...{ classes, onEdit }} />;
  const { here } = classes;
  return <>
    <ClassPick {...{ classes, onEdit }} />
    <div className="cc-row"><div className="seg" role="group" aria-label="Make groups by">{[['groups', 'Groups'], ['size', 'In each']].map(([k, l]) => <button key={k} aria-pressed={by === k} onClick={() => setBy(k)}>{l}</button>)}</div>
      <Step value={n} min={2} max={12} label={by === 'groups' ? 'Number of groups' : 'People in each group'} onChange={setN} /></div>
    <button className="btn primary lg block" disabled={here.length < 2} onClick={() => setMade(makeGroups(here, { by, n }))}>{made ? 'Mix again' : 'Make groups'}</button>
    {made && <><div className="cc-groups" aria-live="polite">{made.map((g, i) => <div key={i} style={{ '--soft-team': TEAMS[i % 4][2], '--team': TEAMS[i % 4][1] }}><b>Group {i + 1}</b>{g.map((x) => <span key={x}>{x}</span>)}</div>)}</div>
      <button className="btn block" onClick={() => onGroups(made)}><Icon name="sticky" size={20} />Put on the board</button></>}
    <Away classes={classes} />
  </>;
}
const Step = ({ value, min, max, label, onChange }) => <div className="cc-step" role="group" aria-label={label}><button className="btn icon-only" aria-label={`${label}: fewer`} disabled={value <= min} onClick={() => onChange(value - 1)}><Icon name="minus" size={20} /></button><output aria-label={label}>{value}</output><button className="btn icon-only" aria-label={`${label}: more`} disabled={value >= max} onClick={() => onChange(value + 1)}><Icon name="plus" size={20} /></button></div>;

const WAYS = [['Listen', 'eye', 'Eyes on the teacher'], ['Silent', 'quiet', 'Work without a word'], ['Whisper', 'chat', 'Quiet voices only'], ['Partner', 'pair', 'Work with the person beside you'], ['Group', 'users', 'Talk within your group'], ['Hands up', 'hand', 'Raise a hand to speak']];
const LIGHT = [['Stop', '#c92026', 'Stop and look here'], ['Get ready', '#f0a400', 'Finish what you are doing'], ['Go', '#138a5e', 'Carry on']];
const signs = { light: 2, way: null };
function Signs() {
  const [, tick] = useState(0), set = (p) => { Object.assign(signs, p); tick((n) => n + 1); };
  const w = signs.way !== null && WAYS[signs.way];
  return <>
    <div className="cc-light" role="group" aria-label="Traffic light">{LIGHT.map(([l, c], i) => <button key={l} aria-label={l} aria-pressed={signs.light === i} style={{ '--lamp': c }} onClick={() => set({ light: i })}><i />{l}</button>)}</div>
    <p className="cc-say" role="status">{w ? <><Icon name={w[1]} size={44} /><b>{w[0]}</b><span>{w[2]}</span></> : <><b>{LIGHT[signs.light][0]}</b><span>{LIGHT[signs.light][2]}</span></>}</p>
    <div className="cc-ways" role="group" aria-label="How we work now">{WAYS.map(([l, icon], i) => <button key={l} className="btn" aria-pressed={signs.way === i} onClick={() => set({ way: signs.way === i ? null : i })}><Icon name={icon} size={22} />{l}</button>)}</div>
  </>;
}

function Noise() {
  const [on, setOn] = useState(false), [error, setError] = useState(''), [level, setLevel] = useState(0), [limit, setLimit] = useState(60), [over, setOver] = useState(0);
  const lim = useRef(limit); lim.current = limit;
  useEffect(() => {
    if (!on) return undefined;
    let stream, ctx, timer, gone = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { autoGainControl: false, noiseSuppression: false, echoCancellation: false } });
        if (gone) { stream.getTracks().forEach((t) => t.stop()); return; }
        ctx = new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 8192; ctx.createMediaStreamSource(stream).connect(an);
        // Each look covers more time than there is between looks, so that a short bang is not missed.
        const buf = new Float32Array(an.fftSize); let now = 0, loud = 0;
        timer = setInterval(() => { an.getFloatTimeDomainData(buf); const v = loudness(buf); now += (v - now) * (v > now ? 0.4 : 0.12); setLevel(now); loud = now > lim.current ? loud + 1 : 0; if (loud === 8) setOver((n) => n + 1); }, 100);
      } catch (e) { if (!gone) { setOn(false); setError(e.name === 'NotAllowedError' ? 'The microphone is not allowed. Allow it for this page and try again.' : 'No microphone was found on this device.'); } }
    })();
    return () => { gone = true; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); ctx?.close(); setLevel(0); };
  }, [on]);
  const state = !on ? 'Off' : level > limit ? 'Too loud' : level > limit * 0.8 ? 'Nearly too loud' : 'Just right';
  return <>
    <output className={`cc-big cc-noise ${on ? (level > limit ? 'red' : level > limit * 0.8 ? 'amber' : 'green') : ''}`}>{state}</output>
    <div className="cc-meter" role="meter" aria-label="Noise" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level)}><i style={{ width: `${level}%` }} className={level > limit ? 'red' : level > limit * 0.8 ? 'amber' : ''} /><b style={{ left: `${limit}%` }} /></div>
    <label className="cc-limit"><span>How loud is too loud</span><input type="range" min={20} max={95} value={limit} aria-label="How loud is too loud" onChange={(e) => setLimit(Number(e.target.value))} /></label>
    <button className={`btn lg block${on ? '' : ' primary'}`} onClick={() => { setError(''); setOver(0); setOn(!on); }}><Icon name={on ? 'micOff' : 'mic'} />{on ? 'Stop listening' : 'Start listening'}</button>
    {on && <p className="muted small">{over ? `Too loud ${over} ${over === 1 ? 'time' : 'times'}` : 'Not too loud so far'}</p>}
    {error ? <p className="error" role="alert">{error}</p> : <p className="muted small">Nothing is recorded or sent. It compares loudness; it does not measure decibels.</p>}
  </>;
}

const board = { teams: [['Team 1', 0], ['Team 2', 0]] };
function Scores() {
  const [, tick] = useState(0), set = (fn) => { board.teams = fn(board.teams); tick((n) => n + 1); };
  const add = (i, d) => set((t) => t.map((x, k) => (k === i ? [x[0], Math.max(0, x[1] + d)] : x)));
  return <>
    <div className="cc-scores">{board.teams.map(([name, v], i) => (
      <div key={i} style={{ '--soft-team': TEAMS[i % 4][2], '--team': TEAMS[i % 4][1] }}>
        <input value={name} maxLength={24} aria-label={`Name of team ${i + 1}`} onChange={(e) => set((t) => t.map((x, k) => (k === i ? [e.target.value, x[1]] : x)))} />
        <button className="btn icon-only" aria-label={`Take a point from ${name}`} disabled={!v} onClick={() => add(i, -1)}><Icon name="minus" size={20} /></button>
        <output aria-label={`${name} has`}>{v}</output>
        <button className="btn icon-only" aria-label={`Give ${name} a point`} onClick={() => add(i, 1)}><Icon name="plus" size={20} /></button>
      </div>))}</div>
    <div className="cc-row">{board.teams.length < 6 && <button className="btn sm" onClick={() => set((t) => [...t, [`Team ${t.length + 1}`, 0]])}><Icon name="plus" size={18} />Team</button>}{board.teams.length > 2 && <button className="btn sm" onClick={() => set((t) => t.slice(0, -1))}><Icon name="minus" size={18} />Team</button>}
      <button className="linkbtn" onClick={() => set((t) => t.map((x) => [x[0], 0]))}>All to 0</button></div>
  </>;
}

const PIPS = { 1: [[2, 2]], 2: [[1, 1], [3, 3]], 3: [[1, 1], [2, 2], [3, 3]], 4: [[1, 1], [3, 1], [1, 3], [3, 3]], 5: [[1, 1], [3, 1], [2, 2], [1, 3], [3, 3]], 6: [[1, 1], [1, 2], [1, 3], [3, 1], [3, 2], [3, 3]] };
function Dice() {
  const [many, setMany] = useState(1), [d, setD] = useState([5]), [coin, setCoin] = useState(null), [rolling, setRolling] = useState(false), t = useRef(0);
  useEffect(() => () => clearTimeout(t.current), []);
  const roll = () => { const make = () => Array.from({ length: many }, () => random(6) + 1); setCoin(null); if (still()) return setD(make()); setRolling(true); let k = 0; const go = () => { setD(make()); if (k++ > 7) setRolling(false); else t.current = setTimeout(go, 50 + k * 10); }; return go(); };
  return <>
    <div className={`cc-dice${rolling ? ' roll' : ''}`} role="status" aria-label={rolling ? 'Rolling' : coin || `${d.join(' and ')}${d.length > 1 ? `, together ${d.reduce((a, b) => a + b)}` : ''}`}>
      {coin ? <span className="cc-coin">{coin}</span> : d.map((v, i) => <svg key={i} viewBox="0 0 4 4" aria-hidden="true"><rect x="0.1" y="0.1" width="3.8" height="3.8" rx="0.7" />{PIPS[v].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="0.36" />)}</svg>)}</div>
    {!coin && d.length > 1 && !rolling && <p className="cc-sum" aria-hidden="true">{d.join(' + ')} = <b>{d.reduce((a, b) => a + b)}</b></p>}
    <div className="seg" role="group" aria-label="How many dice">{[1, 2, 3].map((n) => <button key={n} aria-pressed={many === n} onClick={() => { setMany(n); setCoin(null); setD(Array(n).fill(6)); }}>{n === 1 ? '1 die' : `${n} dice`}</button>)}</div>
    <div className="cc-row"><button className="btn primary lg" disabled={rolling} onClick={roll}><Icon name="dice" />Roll</button><button className="btn lg" disabled={rolling} onClick={() => setCoin(random(2) ? 'Heads' : 'Tails')}>Toss a coin</button></div>
  </>;
}
