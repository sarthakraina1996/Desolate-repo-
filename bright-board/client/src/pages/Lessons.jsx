// The lesson planner (in Corporate: agendas). All plans as a week or a list, and one plan: its timed parts on the
// left, what it is about on the right. Everything is saved as it is written. A part shows one line
// until it is opened, so a whole lesson can be read at a glance.
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePlans, getPlan, savePlan, removePlan, plansSync } from '../lib/plans.js';
import { createBoard } from '../lib/boards.js';
import { getBoard, listBoards } from '../lib/idb.js';
import { DESTINATION } from '../lib/drives.js';
import { keepsInCloud } from '../lib/sync.js';
import { givesWork } from '../lib/assignments.js';
import { Icon } from '../ui/icons.jsx';
import { Pic } from '../ui/pics.jsx';
import AppShell from '../ui/Shell.jsx';
import { PageHead, Dialog, Field, ErrorText, LoadingState, useAction, useRouter, useToast, fmtDate } from '../ui/common.jsx';
import Week from './Week.jsx';
import { uid } from '@shared/board-model.js';
import { newPlan, stepsFor, stepInfo, totalMinutes, fitMinutes, moveStep, duplicatePlan, mergePlans, quizReady, localStamp, clockText, LIMIT } from '@shared/plans.js';

export const words = (kind) => (kind === 'agenda'
  ? { one: 'agenda', many: 'Agendas', make: 'New agenda', start: 'Start meeting', what: 'What should this meeting settle?', who: 'Team', run: 'Meeting' }
  : { one: 'lesson', many: 'Lessons', make: 'New lesson', start: 'Start lesson', what: 'What will students be able to do?', who: 'Class', run: 'Lesson' });
const kindHere = (me) => ((me.user.profile?.workspace || me.user.workspaces[0]) === 'corporate' ? 'agenda' : 'lesson');
export const planTitle = (p) => p.title.trim() || (p.kind === 'agenda' ? 'Untitled agenda' : 'Untitled lesson');
// The week or the list, as this display last had it.
const VIEW = 'bb-lessons-view';
const lastView = () => { try { return localStorage.getItem(VIEW) === 'list' ? 'list' : 'week'; } catch { return 'week'; } };
const today = () => localStamp(new Date()).slice(0, 10);
const timeOf = (at) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const whenText = (at) => (!at ? '' : at.slice(0, 10) === today() ? `Today, ${timeOf(at)}` : `${fmtDate(at, { weekday: 'short', day: 'numeric', month: 'short' })}, ${timeOf(at)}`);

// The board a plan is taught on: the one it is linked to, or a new one linked to it from now on.
export async function boardFor(me, plan) {
  const u = me.user;
  if (plan.boardId && await getBoard(u.id, plan.boardId)) return plan.boardId;
  const org = keepsInCloud(u);
  const b = await createBoard(u.id, { title: planTitle(plan), workspace: u.profile?.workspace || u.workspaces[0], storage: org ? 'org' : 'device', backup: u.permissions?.includes('storage.cloud') ? DESTINATION[u.profile?.saveDestination] : null });
  await savePlan(u.id, { ...plan, boardId: b.id });
  return b.id;
}
export function useStart(me) {
  const { go } = useRouter();
  const { busy, error, run } = useAction();
  return { busy, error, start: (plan) => run(async () => { const id = await boardFor(me, plan); sessionStorage.setItem('bb-lesson', JSON.stringify({ plan: plan.id, board: id })); go(`/board/${id}`); }) };
}

// The parts of a lesson as one strip: how long each is, in its own colour.
export function Strip({ plan }) {
  return <span className="plan-strip" aria-hidden="true">{plan.steps.map((s) => <i key={s.id} className={stepInfo(plan.kind, s)[2]} style={{ flexGrow: s.minutes }} />)}</span>;
}

export default function Lessons({ id, ...rest }) {
  return id ? <Plan key={id} id={id} {...rest} /> : <List {...rest} />;
}

// Lessons and the work that comes out of them share one place in the menu.
export function LessonTabs({ at }) {
  const { go } = useRouter();
  return <nav className="page-tabs" aria-label="Lessons and assignments">{[['lessons', 'Lessons'], ['assignments', 'Assignments']].map(([k, l]) => <button key={k} className="page-tab" aria-current={at === k ? 'page' : undefined} onClick={() => go(`/${k}`)}>{l}</button>)}</nav>;
}

function List({ me, refresh, offline, onSignOut }) {
  const { go } = useRouter();
  const u = me.user, kind = kindHere(me), w = words(kind);
  const all = usePlans(u.id);
  const [q, setQ] = useState('');
  const [view, setView] = useState(lastView);
  const [adding, setAdding] = useState(null); // in the week: a new plan at this time
  const show = (v) => { setView(v); try { localStorage.setItem(VIEW, v); } catch { /* only for now */ } };
  const { busy, error, run } = useAction();
  const { start, busy: starting, error: startError } = useStart(me);
  const plans = (all || []).filter((p) => p.kind === kind);
  const shown = plans.filter((p) => !q || `${p.title} ${p.group} ${p.subject}`.toLowerCase().includes(q.toLowerCase()));
  const day = today();
  const groups = [['Today', (p) => p.at.slice(0, 10) === day], ['Coming up', (p) => p.at.slice(0, 10) > day], ['Any day', (p) => !p.at], ['Earlier', (p) => p.at && p.at.slice(0, 10) < day]]
    .map(([label, f]) => [label, shown.filter(f)]).filter(([, l]) => l.length);
  const make = () => run(async () => { const p = await savePlan(u.id, newPlan(kind, uid, { group: u.group || '' })); go(`/lesson/${p.id}`); });
  return (
    <AppShell me={me} refresh={refresh} offline={offline} onSignOut={onSignOut} at="lessons" className="lessons">
      <PageHead title={w.many} side={<>
        {view === 'list' && plans.length > 5 && <label className="find"><Icon name="search" size={20} /><input type="search" placeholder={`Search ${w.many.toLowerCase()}`} aria-label={`Search ${w.many.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} /></label>}
        <div className="seg view-seg" role="group" aria-label="Show as">{[['week', 'calendar', 'Week'], ['list', 'lesson', 'List']].map(([v, ic, label]) => <button key={v} aria-pressed={view === v} onClick={() => show(v)}><Pic name={ic} size={26} />{label}</button>)}</div>
        <button className="btn primary" onClick={view === 'week' ? () => setAdding({}) : make} disabled={busy || all === null}><Icon name="plus" />{w.make}</button>
      </>}>{givesWork(u) && <LessonTabs at="lessons" />}</PageHead>
      <ErrorText>{error || startError}</ErrorText>
      {all === null ? <p className="muted">Loading…</p> : view === 'week' ? <Week me={me} kind={kind} plans={all} offline={offline} adding={adding} setAdding={setAdding} start={start} starting={starting} /> : !shown.length ? (
        <div className="empty">
          <span className="plan-strip big" aria-hidden="true"><i className="sky" style={{ flexGrow: 1 }} /><i className="lilac" style={{ flexGrow: 2 }} /><i className="mint" style={{ flexGrow: 3 }} /><i className="honey" style={{ flexGrow: 1 }} /></span>
          <p className="h3">{q ? 'Nothing matches that search' : `Plan your first ${w.one}`}</p>
          <p className="muted">{q ? 'Try another word.' : 'It starts with five timed parts. Change them, then teach from it: the board keeps the time.'}</p>
        </div>
      ) : groups.map(([label, list]) => (
        <section key={label} className="plan-group">
          {groups.length > 1 || label !== 'Any day' ? <h2 className="h3">{label}</h2> : <h2 className="sr-only">All {w.many.toLowerCase()}</h2>}
          <ul className="plan-list">
            {list.map((p) => (
              <li key={p.id} className="plan-row" data-testid="plan-row">
                <button className="plan-open" onClick={() => go(`/lesson/${p.id}`)}>
                  <b>{planTitle(p)}</b>
                  <span className="sub">{[whenText(p.at), p.group, p.subject, `${totalMinutes(p)} min`].filter(Boolean).join(' · ')}</span>
                  <Strip plan={p} />
                </button>
                <button className={`btn${label === 'Today' ? ' primary' : ''}`} disabled={starting || !p.steps.length} aria-label={`Start ${planTitle(p)}`} onClick={() => start(p)}><Icon name="play" size={20} />Start</button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </AppShell>
  );
}

function Plan({ me, refresh, offline, onSignOut, id }) {
  const u = me.user;
  const { go } = useRouter();
  const toast = useToast();
  const [plan, setPlan] = useState(undefined);
  const [open, setOpen] = useState(null);     // the part being written
  const [menu, setMenu] = useState(false);
  const [quiz, setQuiz] = useState(false);
  const [about, setAbout] = useState(false);
  const [remove, setRemove] = useState(false);
  const [say, setSay] = useState('');
  const latest = useRef(null), stored = useRef(null), wait = useRef(0); // as written, as last kept, and the save to come
  const others = usePlans(u.id);
  const { start, busy: starting, error } = useStart(me);

  useEffect(() => { let on = true; getPlan(u.id, id).then((p) => { if (on) { latest.current = stored.current = p; setPlan(p); if (p && !p.title && !p.goal) setAbout(true); } }, () => on && setPlan(null)); return () => { on = false; }; }, [u.id, id]);
  // Saved shortly after the last key, and at once when leaving the page.
  const flush = useRef(() => {});
  const keep = async () => {
    wait.current = 0;
    const sent = latest.current, kept = await savePlan(u.id, sent, stored.current);
    stored.current = kept;
    // It may have been joined with another device's change; what was typed meanwhile goes on top.
    latest.current = latest.current === sent ? kept : mergePlans(sent, latest.current, kept) || latest.current;
    setPlan(latest.current);
  };
  flush.current = async () => { clearTimeout(wait.current); if (wait.current) await keep(); };
  useEffect(() => {
    const now = () => { flush.current(); };
    window.addEventListener('pagehide', now);
    return () => { window.removeEventListener('pagehide', now); now(); };
  }, []);
  // A newer copy from another device replaces what is shown, unless something here is unsaved.
  useEffect(() => { const p = others?.find((x) => x.id === id); if (p && !wait.current && latest.current && p.updatedAt > latest.current.updatedAt) { latest.current = stored.current = p; setPlan(p); } }, [others, id]);

  if (plan === undefined) return <LoadingState page label="Opening the plan" />;
  const shell = (children) => <AppShell me={me} refresh={refresh} offline={offline} onSignOut={onSignOut} at="lessons" className="lessons">{children}</AppShell>;
  if (!plan) return shell(<><PageHead title="This plan is not on this device" lead="It may have been deleted, or it is still on its way from your other device." /><button className="btn" onClick={() => go('/lessons')}><Icon name="back" />All plans</button></>);

  const w = words(plan.kind);
  const set = (patch) => {
    const next = { ...latest.current, ...patch, updatedAt: new Date().toISOString() };
    latest.current = next; setPlan(next);
    clearTimeout(wait.current);
    wait.current = setTimeout(() => { keep().catch((e) => toast(e.message)); }, 500);
  };
  const setStep = (sid, patch) => set({ steps: latest.current.steps.map((s) => (s.id === sid ? { ...s, ...patch } : s)) });
  const total = totalMinutes(plan), over = total - plan.length;
  const undoable = (text, patch) => { const was = latest.current; set(patch); toast(text, { label: 'Undo', run: () => set({ steps: was.steps, quiz: was.quiz }) }); };
  const move = (sid, by) => {
    const list = latest.current.steps, i = list.findIndex((s) => s.id === sid), to = i + by;
    if (to < 0 || to >= list.length) return;
    set({ steps: moveStep(list, i, to) });
    setSay(`${list[i].title || 'Part'} is now ${to + 1} of ${list.length}`);
  };
  const add = () => { const s = { id: uid('st'), kind: plan.kind === 'agenda' ? 'talk' : 'practice', title: '', note: '', minutes: over < 0 ? Math.min(LIMIT.minutes, -over) : 5 }; s.title = stepsFor(plan.kind)[s.kind][0]; set({ steps: [...latest.current.steps, s] }); setOpen(s.id); };
  const ready = quizReady(plan).length;
  const begin = async () => { await flush.current(); start(latest.current); };

  return shell(
    <>
      <div className="plan-top">
        <button className="btn ghost" onClick={() => go('/lessons')}><Icon name="back" size={20} />{w.many}</button>
        <span className="small muted">{plansSync() && !offline ? 'Saved, and on your other displays' : 'Saved on this device'}</span>
        <PlanMenu open={menu} setOpen={setMenu} items={[
          ['copy', 'Duplicate', async () => { await flush.current(); const c = await savePlan(u.id, duplicatePlan(latest.current, uid)); go(`/lesson/${c.id}`); }],
          ['trash', 'Delete', () => setRemove(true)],
        ]} />
      </div>
      <h1 className="sr-only">{planTitle(plan)}</h1>
      <div className="plan-grid">
        <section className="card plan-steps" aria-labelledby="steps-h">
          <header className="spread">
            <h2 className="h2" id="steps-h">{plan.kind === 'agenda' ? 'Agenda' : 'Lesson plan'}</h2>
            <span className={`chip${over ? ' amber' : ''}`} data-testid="plan-total"><Icon name="clock" size={16} />{over ? `${total} of ${plan.length} min` : `${total} min`}</span>
          </header>
          {over !== 0 && plan.steps.length > 0 && (
            <div className="plan-over"><span>{over > 0 ? `${over} min too long.` : `${-over} min free.`}</span>
              <button className="btn sm" onClick={() => undoable(`Every part now fits ${plan.length} minutes`, { steps: fitMinutes(latest.current.steps, plan.length) })}>Fit to {plan.length} min</button></div>
          )}
          <ol className="step-list">
            {plan.steps.map((s, i) => (
              <Step key={s.id} step={s} n={i + 1} count={plan.steps.length} plan={plan} open={open === s.id} onOpen={() => setOpen(open === s.id ? null : s.id)} set={(p) => setStep(s.id, p)} move={(by) => move(s.id, by)}
                onRemove={() => { setOpen(null); undoable(`${s.title || 'Part'} removed`, { steps: latest.current.steps.filter((x) => x.id !== s.id) }); }}
                onQuiz={() => setQuiz(true)} ready={ready} />
            ))}
          </ol>
          {plan.steps.length < LIMIT.steps && <button className="btn ghost" onClick={add}><Icon name="plus" size={20} />Add a part</button>}
          <p className="sr-only" role="status">{say}</p>
        </section>

        <section className="card plan-about" aria-labelledby="about-h">
          {about ? <About plan={plan} w={w} set={set} others={others || []} onDone={() => setAbout(false)} /> : <>
            <div className="spread">
              {(plan.group || plan.subject) ? <span className="chip green"><Icon name={plan.kind === 'agenda' ? 'corporate' : 'education'} size={16} />{[plan.group, plan.subject].filter(Boolean).join(' · ')}</span> : <span />}
              <button className="btn ghost sm" onClick={() => setAbout(true)}><Icon name="pencil" size={18} />Edit</button>
            </div>
            <h2 className="h2 plan-title" id="about-h">{planTitle(plan)}</h2>
            {plan.at && <p className="small"><b>{whenText(plan.at)}</b></p>}
            {plan.goal && <p className="plan-goal">{plan.goal}</p>}
          </>}
          <div className="plan-links">
            <button className="plan-link" onClick={async () => { await flush.current(); const b = await boardFor(me, latest.current); go(`/board/${b}`); }}><Pic name="board" size={28} /><span><BoardName owner={u.id} id={plan.boardId} /></span><Icon name="external" size={18} /></button>
            <button className="plan-link" onClick={() => setQuiz(true)}><Pic name="quiz" size={28} /><span>{plan.kind === 'agenda' ? 'Quick check' : 'Exit quiz'}</span><span className="small muted">{ready ? `${ready} question${ready === 1 ? '' : 's'}` : 'Add'}</span></button>
          </div>
          <ErrorText>{error}</ErrorText>
          <button className="btn primary wide" onClick={begin} disabled={starting || !plan.steps.length}><Icon name="play" size={20} />{w.start}</button>
          {plan.taught && <p className="small muted" data-testid="taught">Last run {fmtDate(plan.taught.at)}. Each part shows how long it really took.</p>}
        </section>
      </div>
      {quiz && <QuizDialog plan={plan} set={set} onClose={() => setQuiz(false)} />}
      {remove && <Dialog title={`Delete this ${w.one}?`} onClose={() => setRemove(false)} footer={<><button className="btn" onClick={() => setRemove(false)}>Keep it</button><button className="btn primary" onClick={async () => { clearTimeout(wait.current); wait.current = 0; await removePlan(u.id, plan.id); toast(`${planTitle(plan)} deleted`); go('/lessons'); }}>Delete</button></>}>
        <p className="muted"><b>{planTitle(plan)}</b> and its quiz will be deleted{plansSync() ? ' here and on your other displays' : ''}. Its board stays under My boards.</p>
      </Dialog>}
    </>,
  );
}

function BoardName({ owner, id }) {
  const [t, setT] = useState(null);
  useEffect(() => { let on = true; (id ? listBoards(owner) : Promise.resolve([])).then((l) => on && setT(l.find((b) => b.id === id)?.title || null), () => {}); return () => { on = false; }; }, [owner, id]);
  return t ? <><span className="sr-only">Open board </span>{t}</> : 'Prepare the board';
}

export function PlanMenu({ open, setOpen, items }) {
  const ref = useRef(null), opener = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    ref.current.querySelector('.menu button')?.focus({ preventScroll: true });
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') { setOpen(false); opener.current?.focus(); } };
    window.addEventListener('pointerdown', close); window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', key); };
  }, [open, setOpen]);
  return (
    <div className="pane-menu more-menu" ref={ref}>
      <button ref={opener} className="btn ghost icon-only" aria-label="More" title="More" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="dots" /></button>
      {open && <div className="menu" role="group" aria-label="More">{items.map(([icon, label, run]) => <button key={label} className="menu-item with-icon" onClick={() => { setOpen(false); run(); }}><Icon name={icon} size={20} />{label}</button>)}</div>}
    </div>
  );
}

// One part. Closed it is one line; open, it can be written. The handle moves it: drag it, or press
// the up and down arrows on it.
function Step({ step: s, n, count, plan, open, onOpen, set, move, onRemove, onQuiz, ready }) {
  const [, icon, tint, hint] = stepInfo(plan.kind, s);
  const row = useRef(null), drag = useRef(null);
  const took = plan.taught?.took?.[s.id];
  const down = (e) => {
    if (e.button) return;
    e.preventDefault();
    e.currentTarget.focus({ preventScroll: true });
    drag.current = { y: e.clientY };
    row.current.classList.add('dragging');
    // On the window: the row itself changes place in the page while it is held.
    const end = () => { window.removeEventListener('pointermove', over); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); up(); };
    window.addEventListener('pointermove', over); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  };
  const over = (e) => {
    if (!drag.current || !row.current) return;
    const dy = e.clientY - drag.current.y, prev = row.current.previousElementSibling, next = row.current.nextElementSibling;
    // Past the middle of its neighbour it takes that place, and carries on from there.
    if (dy < 0 && prev && -dy > prev.offsetHeight / 2) { drag.current.y -= prev.offsetHeight; move(-1); }
    else if (dy > 0 && next && dy > next.offsetHeight / 2) { drag.current.y += next.offsetHeight; move(1); }
    row.current.style.transform = `translateY(${e.clientY - drag.current.y}px)`;
  };
  const up = () => { if (!drag.current || !row.current) return; drag.current = null; row.current.classList.remove('dragging'); row.current.style.transform = ''; };
  return (
    <li ref={row} className={`part${open ? ' open' : ''}`} data-testid="step">
      <div className="step-line">
        <button className="step-open" aria-expanded={open} onClick={onOpen}>
          <span className="chip step-min">{s.minutes} min</span>
          <span className={`tinted ${tint}`}><Pic name={icon} size={34} /></span>
          <span className="step-words"><b>{s.title || 'Untitled part'}</b>{!open && <span className="sub">{s.note || (s.kind === 'quiz' && ready ? `${ready} question${ready === 1 ? '' : 's'} ready` : '')}</span>}</span>
          {took !== undefined && <span className="small muted step-took">took {clockText(took)}</span>}
        </button>
        <button className="btn ghost icon-only step-grip" aria-label={`Move ${s.title || 'part'}, ${n} of ${count}`} title="Drag, or press the up and down arrows" onPointerDown={down}
          onKeyDown={(e) => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (d) { e.preventDefault(); const b = e.currentTarget; move(d); requestAnimationFrame(() => b.focus()); } }}><Icon name="grip" /></button>
      </div>
      {open && (
        <div className="step-form">
          <div className="seg step-kinds" role="radiogroup" aria-label="Kind of part">
            {Object.entries(stepsFor(plan.kind)).map(([k, [label, ic]]) => <button key={k} role="radio" aria-checked={s.kind === k} className="btn" onClick={() => set({ kind: k, ...(!s.title || s.title === stepInfo(plan.kind, s)[0] ? { title: label } : {}) })}><Pic name={ic} size={26} />{label}</button>)}
          </div>
          <div className="step-fields">
            <Field label="Name"><input className="input" value={s.title} maxLength={LIMIT.title} onChange={(e) => set({ title: e.target.value })} /></Field>
            <div className="field"><span id={`m-${s.id}`}>Minutes</span>
              <div className="stepper" role="group" aria-labelledby={`m-${s.id}`}>
                <button className="btn icon-only" aria-label="One minute less" disabled={s.minutes <= 1} onClick={() => set({ minutes: s.minutes - 1 })}>−</button>
                <Minutes value={s.minutes} onChange={(minutes) => set({ minutes })} />
                <button className="btn icon-only" aria-label="One minute more" disabled={s.minutes >= LIMIT.minutes} onClick={() => set({ minutes: s.minutes + 1 })}>+</button>
              </div></div>
          </div>
          <Field label="Your note" hint="Only you see this. It is not shown to the class unless you open it."><textarea className="textarea sm" value={s.note} maxLength={LIMIT.note} placeholder={hint} onChange={(e) => set({ note: e.target.value })} /></Field>
          <div className="row wrap">
            {s.kind === 'quiz' && <button className="btn sm" onClick={onQuiz}><Icon name="quiz" size={18} />{ready ? 'Edit the questions' : 'Write the questions'}</button>}
            <button className="btn sm ghost" onClick={onRemove}><Icon name="trash" size={18} />Remove</button>
            <button className="btn sm push" onClick={onOpen}>Done</button>
          </div>
        </div>
      )}
    </li>
  );
}
// Holds what is being typed, so “1” on the way to “15” is not taken for one minute.
function Minutes({ value, onChange }) {
  const [t, setT] = useState(null);
  return <input className="input" inputMode="numeric" aria-label="Minutes" value={t ?? value} onFocus={(e) => e.target.select()} onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 3); setT(v); if (Number(v)) onChange(Math.min(LIMIT.minutes, Number(v))); }} onBlur={() => setT(null)} />;
}

function About({ plan, w, set, others, onDone }) {
  const known = useMemo(() => ({ group: [...new Set(others.map((p) => p.group).filter(Boolean))], subject: [...new Set(others.map((p) => p.subject).filter(Boolean))] }), [others]);
  const [day, time] = plan.at ? plan.at.split('T') : ['', ''];
  return (
    <div className="stack">
      <h2 className="sr-only" id="about-h">About this {w.one}</h2>
      <Field label="Title"><input className="input" value={plan.title} maxLength={LIMIT.title} placeholder={plan.kind === 'agenda' ? 'e.g. Launch review' : 'e.g. Pollination'} onChange={(e) => set({ title: e.target.value })} autoFocus={!plan.title} /></Field>
      <div className="form-grid">
        <Field label={w.who}><input className="input" list="plan-groups" value={plan.group} maxLength={LIMIT.name} placeholder={plan.kind === 'agenda' ? 'e.g. Design' : 'e.g. 7B'} onChange={(e) => set({ group: e.target.value })} /></Field>
        <Field label={plan.kind === 'agenda' ? 'Topic' : 'Subject'}><input className="input" list="plan-subjects" value={plan.subject} maxLength={LIMIT.name} onChange={(e) => set({ subject: e.target.value })} /></Field>
      </div>
      <datalist id="plan-groups">{known.group.map((x) => <option key={x} value={x} />)}</datalist>
      <datalist id="plan-subjects">{known.subject.map((x) => <option key={x} value={x} />)}</datalist>
      <Field label="Goal"><textarea className="textarea sm" value={plan.goal} maxLength={LIMIT.goal} placeholder={w.what} onChange={(e) => set({ goal: e.target.value })} /></Field>
      <div className="plan-when">
        <Field label="Day"><input className="input" type="date" value={day} onChange={(e) => set({ at: e.target.value ? `${e.target.value}T${time || '09:00'}` : '' })} /></Field>
        <Field label="Time"><input className="input" type="time" value={time} disabled={!day} onChange={(e) => e.target.value && set({ at: `${day}T${e.target.value}` })} /></Field>
        <Field label="Length"><select className="select" value={plan.length} onChange={(e) => set({ length: Number(e.target.value) })}>{[...new Set([20, 30, 35, 40, 45, 50, 60, 80, 90, 120, plan.length])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m} min</option>)}</select></Field>
      </div>
      <button className="btn" onClick={onDone}>Done</button>
    </div>
  );
}

function QuizDialog({ plan, set, onClose }) {
  const quiz = plan.quiz;
  const put = (id, patch) => set({ quiz: quiz.map((q) => (q.id === id ? { ...q, ...patch } : q)) });
  const blank = () => ({ id: uid('qz'), question: '', options: ['', ''], answer: 0 });
  useEffect(() => { if (!quiz.length) set({ quiz: [blank()] }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => { set({ quiz: quiz.filter((q) => q.question.trim() || q.options.some((o) => o.trim())) }); onClose(); };
  return (
    <Dialog title={plan.kind === 'agenda' ? 'Quick check' : 'Exit quiz'} wide onClose={close} footer={<button className="btn primary" onClick={close}>Done</button>}>
      <p className="muted small">Mark the right choice. The board shows only the questions; the answers stay with your plan.</p>
      <div className="stack quiz-edit">
        {quiz.map((q, i) => (
          <fieldset key={q.id} className="prep-q">
            <legend className="sr-only">Question {i + 1}</legend>
            <div className="row"><input className="input" value={q.question} maxLength={300} placeholder={`Question ${i + 1}`} aria-label={`Question ${i + 1}`} onChange={(e) => put(q.id, { question: e.target.value })} />
              <button className="btn ghost icon-only" aria-label={`Remove question ${i + 1}`} title="Remove" onClick={() => set({ quiz: quiz.filter((x) => x.id !== q.id) })}><Icon name="close" size={18} /></button></div>
            {q.options.map((o, k) => (
              <div key={k} className={`quiz-opt${q.answer === k ? ' right' : ''}`}>
                <label className="check"><input type="radio" name={`a-${q.id}`} checked={q.answer === k} onChange={() => put(q.id, { answer: k })} /><span className="sr-only">{'ABCD'[k]} is right</span></label>
                <input className="input sm" value={o} maxLength={120} placeholder={`Choice ${'ABCD'[k]}`} aria-label={`Question ${i + 1}, choice ${'ABCD'[k]}`} onChange={(e) => put(q.id, { options: q.options.map((x, m) => (m === k ? e.target.value : x)) })} />
              </div>
            ))}
            {q.options.length < 4 && <button className="btn sm ghost" onClick={() => put(q.id, { options: [...q.options, ''] })}><Icon name="plus" size={16} />Add a choice</button>}
          </fieldset>
        ))}
        {quiz.length < LIMIT.questions && <button className="btn" onClick={() => set({ quiz: [...quiz, blank()] })}><Icon name="plus" size={18} />Add a question</button>}
      </div>
    </Dialog>
  );
}
