// Breakout groups: the host's controls, a member's own group, and the small whiteboard a group
// shares. The group board takes the same ink, shapes and text as any board.
import { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import Surface from '../board/Surface.jsx';
import { applyOp } from '@shared/board-model.js';

const left = (iso, off) => Math.max(0, Math.ceil((Date.parse(iso) - Date.now() - off) / 1000));
export function Countdown({ endsAt, offset = 0 }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(t); }, []);
  if (!endsAt) return null;
  const s = left(endsAt, offset);
  return <span className={`chip sm${s <= 60 ? ' red' : ''}`} role="timer" aria-label="Time left in groups"><Icon name="clock" size={14} />{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>;
}

// ---------- the panel tab ----------
export function GroupsTab({ room, onCopy }) {
  const g = room.groups;
  if (!g) return room.isHost ? <NewGroups room={room} /> : <p className="muted small empty-note">The host has not made groups.</p>;
  return room.isHost ? <HostGroups room={room} g={g} onCopy={onCopy} /> : <MyGroup room={room} g={g} />;
}

function NewGroups({ room }) {
  const n = room.people.filter((p) => p.state === 'in' && p.role !== 'host' && p.role !== 'cohost').length;
  const [count, setCount] = useState(Math.min(8, Math.max(2, Math.round(n / 4) || 2)));
  const [mode, setMode] = useState('auto');
  return (
    <form className="bo-form" onSubmit={(e) => { e.preventDefault(); room.send({ t: 'bo.create', count, mode }); }}>
      <p className="muted small">Split the session into small groups. Each has its own chat and whiteboard. You can visit any group and read its chat; members are told this.</p>
      <div className="field"><span id="bo-n">How many groups</span>
        <div className="stepper" role="group" aria-labelledby="bo-n">
          <button type="button" className="btn icon-only" aria-label="Fewer groups" disabled={count <= 1} onClick={() => setCount(count - 1)}>−</button>
          <output data-testid="bo-count">{count}</output>
          <button type="button" className="btn icon-only" aria-label="More groups" disabled={count >= 30} onClick={() => setCount(count + 1)}>+</button>
          <span className="small muted">{n ? `${n} here now, about ${Math.ceil(n / count)} in each` : 'Nobody is here yet'}</span>
        </div>
      </div>
      <div className="field"><span>Who goes where</span>
        <div className="seg" role="radiogroup" aria-label="Who goes where">{[['auto', 'Mixed evenly'], ['manual', 'I place them'], ['choose', 'They choose']].map(([k, l]) => <button type="button" key={k} role="radio" aria-checked={mode === k} className="btn" onClick={() => setMode(k)}>{l}</button>)}</div>
      </div>
      <button className="btn primary" data-testid="bo-create"><Icon name="grid" />Make groups</button>
    </form>
  );
}

function HostGroups({ room, g, onCopy }) {
  const [task, setTask] = useState(g.task);
  const [minutes, setMinutes] = useState(10);
  const [talk, setTalk] = useState(room.session?.media === 'everyone');
  useEffect(() => { if (!onCopy) return undefined; return room.listen((m) => { if (m.t === 'bo.board' && m.copy) onCopy(m.name, m.objects); }); }, [onCopy]);
  const live = room.session?.status === 'live';
  const move = (s, name, now) => (
    <select className="select sm" aria-label={`Group for ${name}`} value={now || ''} onChange={(e) => room.send({ t: 'bo.move', subject: s, group: e.target.value || null })}>
      <option value="">Main room</option>{g.groups.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
    </select>
  );
  return (
    <div className="bo-host">
      {g.open ? (
        <div className="bo-top"><span className="chip green sm">Groups are open</span><Countdown endsAt={g.endsAt} offset={room.serverOffset} /><span className="grow" />
          <button className="btn sm" onClick={() => room.send({ t: 'bo.time', minutes: 1 })}>1 minute left</button>
          <button className="btn sm danger" onClick={() => room.send({ t: 'bo.close' })} data-testid="bo-close">End groups</button></div>
      ) : (
        <form className="bo-form open" onSubmit={(e) => { e.preventDefault(); room.send({ t: 'bo.open', minutes, talk, task }); }}>
          <textarea className="input" rows={2} maxLength={500} spellCheck value={task} placeholder="Task for the groups (optional)" aria-label="Task for the groups" onChange={(e) => setTask(e.target.value)} />
          <div className="row"><select className="select sm" aria-label="Time for groups" value={minutes ?? ''} onChange={(e) => setMinutes(e.target.value ? Number(e.target.value) : null)}>{[5, 10, 15, 20, 30, 45].map((m) => <option key={m} value={m}>{m} minutes</option>)}<option value="">No time limit</option></select>
            <label className="check small"><input type="checkbox" checked={talk} onChange={(e) => setTalk(e.target.checked)} data-testid="bo-talk" /><span>Members can talk</span></label></div>
          <div className="row"><button className="btn primary" disabled={!live} title={live ? undefined : 'Start the session first'} data-testid="bo-open"><Icon name="play" />Open groups</button><button type="button" className="btn" onClick={() => room.send({ t: 'bo.clear' })}>Discard</button></div>
        </form>
      )}
      {g.unassigned?.length > 0 && <section className="bo-card"><h2 className="h3">{g.open ? 'In the main room' : 'Not placed yet'}</h2>{g.unassigned.map((p) => <div key={p.subject} className="bo-person"><span className="grow">{p.name}</span>{move(p.subject, p.name, null)}</div>)}</section>}
      {g.groups.map((x) => (
        <section key={x.id} className={`bo-card${x.help ? ' help' : ''}${g.here === x.id ? ' here' : ''}`} aria-label={x.name}>
          <header><input className="bo-name" aria-label="Group name" defaultValue={x.name} key={x.name} maxLength={40} onBlur={(e) => { if (e.target.value.trim() && e.target.value !== x.name) room.send({ t: 'bo.rename', group: x.id, name: e.target.value }); }} />
            {x.help && <span className="chip red sm">Needs help</span>}<span className="small muted">{x.n}</span></header>
          {x.members.map((p) => <div key={p.subject} className="bo-person"><span className={`grow${p.away ? ' muted' : ''}`}>{p.name}{p.away ? ' (away)' : ''}</span>{move(p.subject, p.name, x.id)}</div>)}
          {!x.members.length && <p className="small muted">Nobody yet</p>}
          <div className="row bo-actions">
            {g.open && (g.here === x.id ? <button className="btn sm" onClick={() => room.send({ t: 'bo.visit', group: null })}>Leave group</button> : <button className="btn sm primary" onClick={() => room.send({ t: 'bo.visit', group: x.id })} aria-label={`Visit ${x.name}`}>Visit</button>)}
            {onCopy && <button className="btn sm" disabled={!x.objects} onClick={() => room.send({ t: 'bo.get', group: x.id })} aria-label={`Bring to my board: ${x.name}`}><Icon name="board" size={16} />Bring to my board</button>}
          </div>
        </section>
      ))}
      {!g.open && <p className="small muted">Group work stays here until you discard the groups or the session ends.</p>}
    </div>
  );
}

function MyGroup({ room, g }) {
  const mine = g.groups.find((x) => x.id === g.mine);
  return (
    <div className="bo-host">
      {g.task && <p className="bo-task"><b>Task</b>{g.task}</p>}
      {mine && <section className="bo-card here"><header><b className="grow">{mine.name}</b><Countdown endsAt={g.endsAt} offset={room.serverOffset} /></header>{mine.members.map((p) => <div key={p.subject} className="bo-person"><span className={p.away ? 'muted' : ''}>{p.name}{p.subject === room.you?.subject ? ' (you)' : p.away ? ' (away)' : ''}</span></div>)}</section>}
      {!g.open && <p className="muted small empty-note">{mine ? 'The host opens the groups soon.' : 'The host is making groups.'}</p>}
      {g.open && g.mode === 'choose' && <><h2 className="h3">{mine ? 'Move to another group' : 'Choose a group'}</h2>{g.groups.filter((x) => x.id !== g.mine).map((x) => <button key={x.id} className="btn bo-pick" onClick={() => room.send({ t: 'bo.join', group: x.id })}><span className="grow">{x.name}</span><span className="small muted">{x.n}</span></button>)}</>}
      {g.open && !mine && g.mode !== 'choose' && <p className="muted small empty-note">You are in the main room.</p>}
    </div>
  );
}

// ---------- the group's whiteboard ----------
const COLOURS = ['#223F86', '#C92026', '#11786F', '#182742'];
const TOOLS = [['pen', 'pen', 'Pen'], ['highlighter', 'highlight', 'Highlight'], ['eraser', 'eraser', 'Eraser'], ['text', 'text', 'Text'], ['select', 'select', 'Select'], ['hand', 'grip', 'Move view']];

class Guard extends Component { constructor(p) { super(p); this.state = {}; } static getDerivedStateFromError() { return { bad: true }; } render() { return this.state.bad ? <p className="empty-note muted">The group board could not be drawn.</p> : this.props.children; } }

export function GroupBoard({ room, toast, onCopy }) {
  const b = room.groupBoard, g = room.groups, here = g?.groups.find((x) => x.id === g.here);
  const [tool, setTool] = useState({ tool: 'pen', color: COLOURS[0], width: 4, opacity: 1, penKind: 'pen', highlightWidth: 22, autoShape: 'hold', textSize: 32, font: 'hand' });
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const undo = useRef([]);
  const [undos, setUndos] = useState(0);
  const objects = b?.objects || [];
  const now = useRef(objects); now.current = objects;
  useEffect(() => { undo.current = []; setUndos(0); setView({ x: 0, y: 0, zoom: 1 }); }, [b?.group]);
  // Every edit is worked out on a copy, then sent as whole objects added or removed by id.
  const push = (add, remove, back = true) => {
    const byId = new Map(now.current.map((o) => [o.id, o]));
    if (back) { undo.current.push({ add: [...add, ...remove.map((id) => ({ id }))].map((o) => byId.get(o.id)).filter(Boolean), remove: add.map((o) => o.id).filter((id) => !byId.has(id)) }); setUndos(undo.current.length); }
    room.groupOps(b.group, add, remove);
  };
  const apply = (op) => {
    const before = now.current, m = { panes: [{ id: 'g', type: 'board', page: 0, pages: [{ id: 'p', background: 'squared', objects: before.slice() }] }] };
    applyOp(m, op);
    const after = m.panes[0].pages[0].objects, was = new Map(before.map((o) => [o.id, o])), is = new Set(after.map((o) => o.id));
    const add = after.filter((o) => was.get(o.id) !== o), remove = before.filter((o) => !is.has(o.id)).map((o) => o.id);
    if (add.length || remove.length) push(add, remove);
    return null;
  };
  const undoOne = () => { const u = undo.current.pop(); setUndos(undo.current.length); if (u) push(u.add, u.remove, false); return !!u; };
  const surface = useMemo(() => new Map(), []);
  if (!here || !b) return null;
  return (
    <section className="group-board" aria-label={`${here.name} whiteboard`} data-testid="group-board">
      <header>
        <b>{here.name}</b><Countdown endsAt={g.endsAt} offset={room.serverOffset} />
        {g.task && <span className="gb-task" title={g.task}>{g.task}</span>}<span className="grow" />
        {room.isHost ? <>{onCopy && <button className="btn sm" disabled={!objects.length} onClick={() => onCopy(here.name, objects)}><Icon name="board" size={16} />Bring to my board</button>}<button className="btn sm" onClick={() => room.send({ t: 'bo.visit', group: null })}>Leave group</button></>
          : <button className="btn sm" aria-pressed={!!here.help} onClick={() => room.send({ t: 'bo.help', on: !here.help })} data-testid="bo-help"><Icon name="user" size={16} />{here.help ? 'Help is coming' : 'Ask for help'}</button>}
      </header>
      <div className="gb-surface"><Guard key={b.group}>
        <Surface paneId="g" page={0} objects={objects} view={view} setView={setView} tool={tool} apply={apply} undo={undoOne} setTool={(t) => setTool((x) => ({ ...x, ...t }))} paper="squared" active onActivate={() => {}} toast={toast} mediaUrl={async (h) => surface.get(h) || null} readOnly={!!room.you?.muted && !room.isHost} />
      </Guard></div>
      <nav className="gb-tools" aria-label="Group board tools">
        {TOOLS.map(([k, icon, label]) => <button key={k} className="btn icon-only" aria-label={label} title={label} aria-pressed={tool.tool === k} onClick={() => setTool({ ...tool, tool: k })}><Icon name={icon} /></button>)}
        <span className="dock-sep" />
        {COLOURS.map((c, i) => <button key={c} className="gb-colour" aria-label={['Blue', 'Red', 'Green', 'Ink'][i]} aria-pressed={tool.color === c} style={{ '--c': c }} onClick={() => setTool({ ...tool, color: c, tool: ['pen', 'highlighter', 'text'].includes(tool.tool) ? tool.tool : 'pen' })} />)}
        <span className="dock-sep" />
        <button className="btn icon-only" aria-label="Undo my last change" title="Undo my last change" disabled={!undos} onClick={undoOne}><Icon name="undo" /></button>
      </nav>
    </section>
  );
}
