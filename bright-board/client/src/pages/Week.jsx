// The week: lesson plans and live sessions by day and hour. Tap a free time to plan a lesson there;
// tap a lesson for what can be done with it; drag it to another time. Everything a drag does can
// also be done by writing the day and the time.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { savePlan } from '../lib/plans.js';
import { get } from '../lib/api.js';
import { ALONE } from '../edition.js';
import { Icon } from '../ui/icons.jsx';
import { Dialog, Field, ErrorText, useAction, useRouter, useToast } from '../ui/common.jsx';
import { uid } from '@shared/board-model.js';
import { newPlan, duplicatePlan, localStamp, LIMIT } from '@shared/plans.js';
import { addDays, classTints, dayDate, freeTime, hoursFor, isDay, minuteOf, sessionItem, snap, spread, stampOf, weekOf, weekTitle } from '@shared/calendar.js';
import { planTitle, whenText, words, Strip } from './Lessons.jsx';

const nameDay = (day, o) => dayDate(day).toLocaleDateString(undefined, { ...o, timeZone: 'UTC' });
const clock = (minute) => new Date(2026, 0, 5, Math.floor(minute / 60), minute % 60).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const hourName = (h) => { const s = new Date(2026, 0, 5, h).toLocaleTimeString([], { hour: 'numeric' }); return /^\d+$/.test(s) ? clock(h * 60) : s; };
const HOLD = 350; // a finger that rests this long takes the lesson along; sooner, it scrolls the page
const remembered = () => { try { const d = sessionStorage.getItem('bb-week'); return isDay(d) ? d : null; } catch { return null; } };

export default function Week({ me, kind, plans, offline, adding, setAdding, start, starting }) {
  const u = me.user;
  const { go } = useRouter();
  const toast = useToast();
  const [now, setNow] = useState(() => localStamp(new Date()));
  const today = now.slice(0, 10);
  const [day, setDayNow] = useState(() => remembered() || today); // any day of the week on view; in a narrow window, the day
  const [picked, setPicked] = useState(null); // the plan whose card is open
  const [sessions, setSessions] = useState([]);
  const [narrow, setNarrow] = useState(false);
  const [drag, setDrag] = useState(null);
  const box = useRef(null), body = useRef(null), dragged = useRef(false), stop = useRef(null);
  const setDay = (d) => { if (!isDay(d)) return; setDayNow(d); try { sessionStorage.setItem('bb-week', d); } catch { /* not remembered */ } };

  useEffect(() => { const t = setInterval(() => setNow(localStamp(new Date())), 20_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (ALONE || offline) { setSessions([]); return undefined; }
    let on = true;
    const load = () => get('/api/live/sessions').then((r) => on && setSessions(r.sessions), () => {});
    load(); const t = setInterval(load, 60_000);
    return () => { on = false; clearInterval(t); };
  }, [offline]);
  useEffect(() => {
    const el = box.current;
    const see = () => setNarrow(el.clientWidth < 44 * parseFloat(getComputedStyle(document.documentElement).fontSize));
    const o = new ResizeObserver(see); o.observe(el); see();
    return () => { o.disconnect(); stop.current?.(); };
  }, []);

  const week = weekOf(day), days = narrow ? [day] : week;
  const tint = useMemo(() => classTints(plans), [plans]);
  const items = useMemo(() => [
    ...plans.filter((p) => p.at).map((p) => ({ id: p.id, day: p.at.slice(0, 10), start: minuteOf(p.at), end: Math.min(24 * 60, minuteOf(p.at) + p.length), plan: p })),
    ...sessions.map((s) => sessionItem(s, localStamp)).filter(Boolean),
  ], [plans, sessions]);
  const on = (d) => items.filter((x) => x.day === d);
  const [from, to] = hoursFor(days.flatMap(on));
  const waiting = plans.filter((p) => !p.at && p.kind === kind && !p.taught);
  const w = words(kind);
  const free = (d) => stampOf(d, freeTime(on(d), 40, d === today ? Math.max(9 * 60, minuteOf(now)) : undefined));
  const first = narrow ? day : week.includes(today) ? today : week[0];

  const move = async (plan, at) => {
    if (at === plan.at) return;
    const kept = await savePlan(u.id, { ...plan, at }, plan);
    if (at) setDay(at.slice(0, 10));
    toast(at ? `${planTitle(plan)}: ${whenText(at)}` : `${planTitle(plan)} has no day now`, { label: 'Undo', run: () => { savePlan(u.id, { ...kept, at: plan.at }, kept); if (plan.at) setDay(plan.at.slice(0, 10)); } });
  };
  const nextWeek = async (plan) => {
    const at = `${addDays(plan.at.slice(0, 10), 7)}${plan.at.slice(10)}`;
    await savePlan(u.id, { ...duplicatePlan(plan, uid), title: plan.title, at });
    toast(`${planTitle(plan)} is also on ${whenText(at)}`, { label: 'Show', run: () => setDay(at.slice(0, 10)) });
  };

  // Taking a lesson along. A mouse or pen takes it as it moves; a finger after a short rest, so that
  // a swipe still scrolls. The lesson stays in its place, and a copy shows where it would land.
  const press = (e, plan) => {
    if (e.button || !e.isPrimary) return;
    const id = e.pointerId, x0 = e.clientX, y0 = e.clientY, finger = e.pointerType === 'touch';
    const grab = plan.at ? y0 - e.currentTarget.getBoundingClientRect().top : 24;
    let live = false, went = false, spot = null, last = e, hold = 0, roll = 0;
    const aim = () => {
      const col = [...body.current.querySelectorAll('.week-col')].find((c) => { const r = c.getBoundingClientRect(); return last.clientX >= r.left && last.clientX < r.right; });
      const r = col?.getBoundingClientRect();
      spot = r && last.clientY > r.top - 24 && last.clientY < r.bottom + 24 ? { day: col.dataset.day, start: snap(from * 60 + ((last.clientY - grab - r.top) / r.height) * (to - from) * 60, plan.length) } : null;
      setDrag({ plan, spot });
    };
    const begin = () => {
      live = true; dragged.current = true; aim();
      roll = setInterval(() => { const by = last.clientY > window.innerHeight - 56 ? 14 : last.clientY < 56 ? -14 : 0; if (by) { window.scrollBy(0, by); aim(); } }, 40);
    };
    const moved = (ev) => {
      if (ev.pointerId !== id) return;
      const far = Math.hypot(ev.clientX - x0, ev.clientY - y0);
      last = ev; went ||= far > 10;
      if (live) return aim();
      if (finger ? far > 10 : far > 6) { if (finger) end(); else begin(); }
      return undefined;
    };
    const end = () => {
      clearTimeout(hold); clearInterval(roll); stop.current = null;
      for (const [n, f] of heard) window.removeEventListener(n, f, true);
      setDrag(null);
      setTimeout(() => { dragged.current = false; }, 0); // after the click that ends a drag
    };
    const drop = (ev) => { if (ev.pointerId !== id) return; if (live && finger && !went) { end(); setPicked(plan.id); return; } /* a slow tap */ const to_ = live && spot && stampOf(spot.day, spot.start); end(); if (to_) move(plan, to_); };
    const heard = [
      ['pointermove', moved], ['pointerup', drop], ['pointercancel', (ev) => { if (ev.pointerId === id) end(); }],
      ['touchmove', (ev) => { if (live) ev.preventDefault(); }], ['contextmenu', (ev) => { if (finger) ev.preventDefault(); }],
      ['keydown', (ev) => { if (ev.key === 'Escape' && live) { ev.preventDefault(); ev.stopPropagation(); end(); } }],
    ];
    stop.current?.(); stop.current = end;
    for (const [n, f] of heard) window.addEventListener(n, f, { capture: true, passive: false });
    if (finger) hold = setTimeout(begin, HOLD);
  };
  const pick = (id) => { if (!dragged.current) setPicked(id); };
  const tapDay = (e, d) => {
    if (dragged.current || e.target !== e.currentTarget) return;
    const r = e.currentTarget.getBoundingClientRect();
    const minute = Math.floor((from * 60 + ((e.clientY - r.top) / r.height) * (to - from) * 60) / 30) * 30;
    setAdding({ at: stampOf(d, minute) });
  };

  const place = (x) => ({ top: `${((x.start - from * 60) / (to - from) / 60) * 100}%`, height: `calc(${((x.end - x.start) / (to - from) / 60) * 100}% - 3px)`, left: `calc(${(x.lane / x.lanes) * 100}% + 2px)`, width: `calc(${100 / x.lanes}% - 4px)` });
  const card = picked && plans.find((p) => p.id === picked);
  const none = !days.some((d) => on(d).length);
  const minute = minuteOf(now);
  return (
    <div className={`week${drag ? ' moving' : ''}`} ref={box}>
      <div className="week-bar">
        <button className="btn" onClick={() => setDay(today)}>Today</button>
        <button className="btn ghost icon-only" aria-label="Week before" title="Week before" onClick={() => setDay(addDays(day, -7))}><Icon name="prev" /></button>
        <button className="btn ghost icon-only" aria-label="Week after" title="Week after" onClick={() => setDay(addDays(day, 7))}><Icon name="forward" /></button>
        <h2 className="h2" aria-live="polite" data-testid="week-title">{weekTitle(week)}</h2>
      </div>
      {waiting.length > 0 && (
        <div className="week-tray" role="group" aria-label="No day yet">
          <span className="small muted" aria-hidden="true">No day yet</span>
          {waiting.map((p) => <button key={p.id} className={`ev loose ${tint(p.group)}`} onPointerDown={(e) => press(e, p)} onClick={() => pick(p.id)}><b>{planTitle(p)}</b>{p.group && <span>{p.group}</span>}</button>)}
        </div>
      )}
      <section className="card week-card" aria-label="Week" style={{ '--days': days.length, '--hours': to - from }}>
        <div className="week-days">
          {week.map((d) => {
            const label = `${nameDay(d, { weekday: 'short' })} ${Number(d.slice(8))}`, long = nameDay(d, { weekday: 'long', day: 'numeric', month: 'long' }), n = on(d).length;
            return narrow
              ? <button key={d} className={`week-day${d === today ? ' today' : ''}`} aria-pressed={d === day} onClick={() => setDay(d)}>{label}{n > 0 && <i aria-hidden="true" />}<span className="sr-only">{n ? `, ${n} planned` : ''}</span></button>
              : <button key={d} className={`week-day${d === today ? ' today' : ''}`} aria-current={d === today ? 'date' : undefined} title={`${w.make} on ${long}`} onClick={() => setAdding({ at: free(d) })}>{label}<span className="sr-only">, {w.make.toLowerCase()} on {long}</span></button>;
          })}
        </div>
        <div className="week-body" ref={body}>
          <div className="week-hours" aria-hidden="true">{Array.from({ length: to - from }, (_, i) => <span key={i}>{hourName(from + i)}</span>)}</div>
          {days.map((d) => (
            <div key={d} className={`week-col${d < today ? ' past' : ''}`} data-day={d} role="group" aria-label={nameDay(d, { weekday: 'long', day: 'numeric', month: 'long' })} onClick={(e) => tapDay(e, d)}>
              {spread(on(d)).map((x) => (x.plan
                ? <Block key={x.id} x={x} tint={tint(x.plan.group)} style={place(x)} held={drag?.plan.id === x.id} onPointerDown={(e) => press(e, x.plan)} onClick={() => pick(x.id)} />
                : <Session key={x.id} x={x} style={place(x)} onClick={() => go(x.session.status === 'live' ? `/live/${x.session.id}` : '/live')} />))}
              {drag?.spot?.day === d && <div className={`ev ghost ${tint(drag.plan.group)}`} aria-hidden="true" style={place({ start: drag.spot.start, end: Math.min(24 * 60, drag.spot.start + drag.plan.length), lane: 0, lanes: 1 })}><b>{clock(drag.spot.start)}</b><span>{planTitle(drag.plan)}</span></div>}
              {d === today && minute >= from * 60 && minute <= to * 60 && <i className="week-now" aria-hidden="true" style={{ top: `${((minute - from * 60) / (to - from) / 60) * 100}%` }} />}
            </div>
          ))}
          {none && !drag && <p className="week-hint hand">Tap a time to plan {kind === 'agenda' ? 'a meeting' : 'a lesson'}</p>}
        </div>
      </section>
      {!ALONE && offline && <p className="small muted week-note">Live sessions show here when you are connected.</p>}
      {adding && <Add me={me} kind={kind} at={adding.at || free(first)} plans={plans} waiting={waiting} onClose={() => setAdding(null)}
        onPlaced={(p, at) => { setAdding(null); move(p, at); }} onAdded={(p, write) => { setAdding(null); setDay(p.at.slice(0, 10)); if (write) go(`/lesson/${p.id}`); }} />}
      {card && <Card plan={card} starting={starting} onClose={() => setPicked(null)} onMove={(at) => move(card, at)}
        onOpen={() => go(`/lesson/${card.id}`)} onStart={() => start(card)} onNext={() => nextWeek(card)} />}
    </div>
  );
}

function Block({ x, tint, held, ...rest }) {
  const p = x.plan;
  return (
    <button className={`ev ${tint}${held ? ' held' : ''}${x.end - x.start < 50 ? ' low' : ''}`} data-testid="week-plan" {...rest}>
      <b>{planTitle(p)}</b><span>{p.group && `${p.group} · `}{clock(x.start)}</span><span className="sr-only">, {p.length} minutes{p.taught ? ', taught' : ''}</span>
      {p.taught && <Icon name="check" size={16} />}
    </button>
  );
}
function Session({ x, ...rest }) {
  const s = x.session;
  return (
    <button className="ev live low" data-testid="week-session" {...rest}>
      <b>{s.title}</b><span>{s.status === 'live' ? 'Live now' : clock(x.start)}<span className="sr-only">, live session{s.status === 'ended' ? ', ended' : ''}</span></span><Icon name="live" size={16} />
    </button>
  );
}

const useWhen = (at) => {
  const [day, setDay] = useState(at.slice(0, 10)), [time, setTime] = useState(at.slice(11));
  return { at: isDay(day) ? `${day}T${time || '09:00'}` : '', fields: <><Field label="Day"><input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} /></Field><Field label="Time"><input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field></> };
};

// A new lesson at a time: enough to fill a week quickly, or go on and write the whole plan.
function Add({ me, kind, at, plans, waiting, onClose, onAdded, onPlaced }) {
  const w = words(kind), id = useId(), when = useWhen(at);
  const groups = [...new Set(plans.map((p) => p.group).filter(Boolean))];
  const [title, setTitle] = useState(''), [group, setGroup] = useState(me.user.group || '');
  const { busy, error, run } = useAction();
  // As long as the last one planned: a school's lessons are mostly of one length.
  const last = plans.filter((p) => p.kind === kind).reduce((a, p) => (!a || p.createdAt > a.createdAt ? p : a), null);
  const add = (write) => run(async () => {
    if (!when.at) throw new Error('Choose a day first.');
    onAdded(await savePlan(me.user.id, { ...newPlan(kind, uid, { length: last?.length || 40, group: group.trim(), at: when.at }), title: title.trim() }), write);
  });
  return (
    <Dialog title={w.make} onClose={onClose} footer={<><button className="btn" type="submit" form={id} value="add" disabled={busy}>Add</button><button className="btn primary" disabled={busy} onClick={() => add(true)}><Icon name="pencil" size={20} />Add and write it</button></>}>
      <form id={id} className="stack" onSubmit={(e) => { e.preventDefault(); add(false); }}>
        <Field label="Title"><input className="input" value={title} maxLength={LIMIT.title} placeholder={kind === 'agenda' ? 'e.g. Launch review' : 'e.g. Pollination'} onChange={(e) => setTitle(e.target.value)} /></Field>
        <div className="week-fields">
          <Field label={w.who}><input className="input" list={`${id}-g`} value={group} maxLength={LIMIT.name} onChange={(e) => setGroup(e.target.value)} /></Field>
          {when.fields}
        </div>
        <datalist id={`${id}-g`}>{groups.map((g) => <option key={g} value={g} />)}</datalist>
        <ErrorText>{error}</ErrorText>
      </form>
      {waiting.length > 0 && (
        <div className="week-place"><p className="menu-label">Or put one here that has no day yet</p>
          {waiting.slice(0, 6).map((p) => <button key={p.id} className="menu-item with-icon" disabled={!when.at} onClick={() => onPlaced(p, when.at)}><Icon name="plan" size={20} />{[planTitle(p), p.group].filter(Boolean).join(' · ')}</button>)}</div>
      )}
    </Dialog>
  );
}

function Card({ plan: p, starting, onClose, onMove, onOpen, onStart, onNext }) {
  const when = useWhen(p.at || '');
  const moved = when.at && when.at !== p.at;
  const then = (fn) => () => { onClose(); fn(); };
  return (
    <Dialog title={planTitle(p)} onClose={onClose} footer={moved
      ? <><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={then(() => onMove(when.at))}><Icon name="calendar" size={20} />{p.at ? 'Move it' : 'Put it there'}</button></>
      : <><button className="btn" data-first onClick={then(onOpen)}><Icon name="plan" size={20} />Open plan</button><button className="btn primary" disabled={starting || !p.steps.length} onClick={then(onStart)}><Icon name="play" size={20} />{words(p.kind).start}</button></>}>
      <div className="stack">
        <p className="muted">{[p.group, p.subject, `${p.length} min`].filter(Boolean).join(' · ')}</p>
        <Strip plan={p} />
        {p.goal && <p className="plan-goal">{p.goal}</p>}
        <div className="week-fields two">{when.fields}</div>
        {p.at && !moved && <div className="row wrap"><button className="btn sm" onClick={then(onNext)}><Icon name="copy" size={18} />Copy to next week</button><button className="btn sm ghost" onClick={then(() => onMove(''))}>Remove the day</button></div>}
      </div>
    </Dialog>
  );
}
