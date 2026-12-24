// The lesson planner (in Corporate: agendas): all plans, as a week or a list. One plan is Plan.jsx.
import { useState } from 'react';
import { usePlans, savePlan } from '../lib/plans.js';
import { createBoard } from '../lib/boards.js';
import { getBoard } from '../lib/idb.js';
import { DESTINATION } from '../lib/drives.js';
import { keepsInCloud } from '../lib/sync.js';
import { givesWork } from '../lib/assignments.js';
import { Icon } from '../ui/icons.jsx';
import { Pic } from '../ui/pics.jsx';
import AppShell from '../ui/Shell.jsx';
import { PageHead, ErrorText, useAction, useRouter, fmtDate } from '../ui/common.jsx';
import Week from './Week.jsx';
import Plan from './Plan.jsx';
import { uid } from '@shared/board-model.js';
import { newPlan, stepInfo, totalMinutes, localStamp } from '@shared/plans.js';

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
export const whenText = (at, minutes) => {
  if (!at) return '';
  const from = timeOf(at), to = minutes ? timeOf(new Date(new Date(at).getTime() + minutes * 60_000)) : '';
  // “2:00 – 2:40 PM”: the half of the day is said once when both share it.
  const span = !to ? from : `${from.slice(-3) === to.slice(-3) && /[AP]M$/.test(to) ? from.replace(/\s?[AP]M$/, '') : from} – ${to}`;
  return at.slice(0, 10) === today() ? `Today, ${span}` : `${fmtDate(at, { weekday: 'short', day: 'numeric', month: 'short' })}, ${span}`;
};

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
