// Work given to classes, for the teacher who gave it: all of it, and one piece with everyone who has it.
// On the left who handed in and what is still to mark; on the right one person's work and its marks.
// A mark is kept as it is written and stays the teacher's own until “Return feedback” is pressed.
import { useCallback, useEffect, useRef, useState } from 'react';
import { listAssignments, getAssignment, changeAssignment, removeAssignment, getWork, saveMark, returnWork, openMarking, markingHere, putMarking, dropMarking, paths } from '../lib/assignments.js';
import { saveText } from '../lib/download.js';
import { Icon } from '../ui/icons.jsx';
import AppShell, { initials } from '../ui/Shell.jsx';
import { PageHead, Dialog, Field, ErrorText, LoadingState, useAction, useRouter, useToast, fmtTime } from '../ui/common.jsx';
import { PlanMenu, LessonTabs } from './Lessons.jsx';
import AssignDialog from './AssignDialog.jsx';
import Papers from './Papers.jsx';
import { cleanMark, markReady, scoreText, num, dueText, marksCsv, LIMIT } from '@shared/assignments.js';

const STATE = { pending: ['Pending', 'amber'], review: ['Review', ''], marked: ['Marked', 'green'], again: ['Try again', 'coral-chip'] };
const TINTS = ['sky', 'mint', 'lilac', 'honey', 'coral'];
export const tintOf = (id) => TINTS[[...String(id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length];
const forWhom = (a) => [a.groups.join(', '), a.people && `${a.counts.people} chosen`].filter(Boolean).join(' · ');
const whoIn = (path) => new URLSearchParams(path.split('?')[1] || '').get('who');

export default function Assignments({ id, ...rest }) {
  return id ? <One key={id} id={id} {...rest} /> : <List {...rest} />;
}

// How far a piece of work has come, as one line: marked, waiting to be marked, not handed in.
function Progress({ counts: c }) {
  return <span className="plan-strip as-strip" aria-hidden="true">{[['mint', c.marked], ['sky', c.review], ['none', c.people - c.marked - c.review]].filter(([, n]) => n > 0).map(([t, n]) => <i key={t} className={t} style={{ flexGrow: n }} />)}</span>;
}

function List({ me, refresh, offline, onSignOut }) {
  const { go } = useRouter();
  const toast = useToast();
  const [all, setAll] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const load = useCallback(() => { if (!offline) listAssignments().then((l) => { setAll(l); setError(''); }, (e) => { setAll((x) => x || []); setError(e.message); }); }, [offline]);
  useEffect(load, [load]);
  useAgain(load);
  const groups = [['To mark', (a) => a.status !== 'draft' && a.counts.review], ['Given out', (a) => a.status === 'open' && !a.counts.review], ['Not given out yet', (a) => a.status === 'draft'], ['Closed', (a) => a.status === 'closed' && !a.counts.review]]
    .map(([label, f]) => [label, (all || []).filter(f)]).filter(([, l]) => l.length);
  return (
    <AppShell me={me} refresh={refresh} offline={offline} onSignOut={onSignOut} at="lessons" className="lessons">
      <PageHead title="Assignments" side={<button className="btn primary" disabled={offline} onClick={() => setAdding(true)}><Icon name="plus" />Assign work</button>}><LessonTabs at="assignments" /></PageHead>
      <ErrorText>{error}</ErrorText>
      {offline ? <p className="notice"><Icon name="offline" /><span>Assignments need a connection. Marks already typed are safe with the work.</span></p>
        : all === null ? <p className="muted">Loading…</p> : !all.length ? !error && (
          <div className="empty">
            <span className="empty-boards" aria-hidden="true"><i /><i /><i /></span>
            <p className="h3">Give your first piece of work</p>
            <p className="muted">Each student gets their own copy of a board. What they hand in comes back here to mark.</p>
          </div>
        ) : groups.map(([label, list]) => (
          <section key={label} className="plan-group"><h2 className="h3">{label}</h2>
            <ul className="plan-list">{list.map((a) => (
              <li key={a.id} className="plan-row" data-testid="assignment-row">
                <button className="plan-open" onClick={() => go(`/assignment/${a.id}`)}>
                  <b>{a.title}</b>
                  <span className="sub">{[forWhom(a) || 'No class chosen', a.dueAt && dueText(a.dueAt)].filter(Boolean).join(' · ')}</span>
                  {a.status !== 'draft' && <Progress counts={a.counts} />}
                </button>
                {a.status === 'draft' ? <span className="chip grey">Draft</span> : <span className="as-count">{a.counts.review > 0 && <span className="chip">{a.counts.review} to mark</span>}<span className="small muted">{a.counts.in} of {a.counts.people} handed in</span></span>}
              </li>))}
            </ul>
          </section>
        ))}
      {adding && <AssignDialog me={me} onClose={() => setAdding(false)} onDone={(r, given) => { toast(given ? `Given to ${r.assignment.counts.people} student${r.assignment.counts.people === 1 ? '' : 's'}` : 'Saved. Nobody has it yet.'); go(`/assignment/${r.assignment.id}`); }} />}
    </AppShell>
  );
}

// What others do shows up by itself: every half minute, and on coming back to the page.
function useAgain(load) {
  useEffect(() => {
    const f = () => { if (!document.hidden) load(); };
    const t = setInterval(f, 30_000);
    document.addEventListener('visibilitychange', f);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); };
  }, [load]);
}

function One({ me, refresh, offline, onSignOut, id }) {
  const { go, path } = useRouter();
  const toast = useToast();
  const [x, setX] = useState(null); // { assignment, people }
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('all');
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState(null);
  const action = useAction();
  const who = whoIn(path);
  const choose = (p) => go(`/assignment/${id}${p ? `?who=${p}` : ''}`, { replace: true });
  const load = useCallback(() => { if (!offline) getAssignment(id).then((r) => { setX(r); setError(null); }, (e) => setError(e)); }, [id, offline]);
  useEffect(load, [load]);
  useAgain(load);
  const shell = (children) => <AppShell me={me} refresh={refresh} offline={offline} onSignOut={onSignOut} at="lessons" className="lessons">{children}</AppShell>;
  const back = <button className="btn ghost" onClick={() => go('/assignments')}><Icon name="back" size={20} />Assignments</button>;
  if (!x) return error || offline ? shell(<><div className="plan-top">{back}</div><PageHead title={offline ? 'This needs a connection' : 'This work could not be opened'} lead={offline ? 'What students hand in is kept with your organisation.' : error.message} /></>) : <LoadingState page label="Opening the work" />;
  const { assignment: a, people } = x;
  const toMark = people.filter((p) => p.state === 'review');
  const shown = filter === 'mark' ? people.filter((p) => p.state === 'review' || p.id === who) : people;
  const person = people.find((p) => p.id === who) || null;
  const late = a.status === 'open' && a.dueAt && Date.parse(a.dueAt) < Date.now();
  const status = (s) => action.run(async () => { setX(await changeAssignment(id, { status: s })); toast(s === 'closed' ? 'Closed. Nothing more can be handed in.' : 'Open again. Work can be handed in.'); });
  const items = [
    ['pencil', 'Edit', () => setDialog('edit')],
    a.status === 'open' && ['lock', 'Close', () => status('closed')], a.status === 'closed' && ['restore', 'Open again', () => status('open')],
    a.status !== 'draft' && ['download', 'Download marks', () => saveText(`${a.title} marks.csv`, marksCsv(a, people), 'text/csv')],
    ['trash', 'Delete', () => setDialog('delete')],
  ].filter(Boolean);
  const next = (from) => { const l = people.filter((p) => p.state === 'review' && p.id !== from), i = people.findIndex((p) => p.id === from); return l.find((p) => people.indexOf(p) > i) || l[0]; };
  return shell(
    <>
      <h1 className="sr-only">Assignment: {a.title}</h1>
      <div className="plan-top">{back}<span className="small muted">{a.status === 'draft' ? 'Nobody has this yet' : a.status === 'closed' ? 'Closed' : `Given out ${fmtTime(a.givenAt)}`}</span><PlanMenu open={menu} setOpen={setMenu} items={items} /></div>
      <ErrorText>{action.error}</ErrorText>
      <div className={`plan-grid as-grid${person ? ' chosen' : ''}`}>
        <section className="card as-main" aria-labelledby="as-title-h">
          <div className="spread as-head"><h2 className="h2" id="as-title-h">{a.title}</h2>{a.groups.length > 0 && <span className="chip green"><Icon name="education" size={16} />{a.groups.join(', ')}</span>}</div>
          {a.instructions && <p className="as-words">{a.instructions}</p>}
          <p className="small muted">{[dueText(a.dueAt), a.outOf ? `Out of ${num(a.outOf)}` : 'Feedback only', a.sheet && 'With a board'].filter(Boolean).join(' · ')}</p>
          {a.status === 'draft' ? <div className="as-draft"><p className="muted">This is ready to finish. Students see it once you give it out.</p><button className="btn primary" onClick={() => setDialog('edit')}>Finish and give out</button></div>
            : !people.length ? <p className="notice"><Icon name="users" size={20} /><span>Nobody has this work now. People may have left the class.</span></p> : <>
              <div className="spread as-tools"><span className="small"><b>{a.counts.in} of {a.counts.people}</b> handed in</span>
                <div className="seg" role="group" aria-label="Show">{[['all', 'All'], ['mark', `To mark (${toMark.length})`]].map(([v, l]) => <button key={v} aria-pressed={filter === v} onClick={() => setFilter(v)}>{l}</button>)}</div></div>
              <table className="table as-table">
                <thead><tr><th scope="col">Student</th><th scope="col">Status</th><th scope="col">Score</th><th scope="col" className="as-when">Handed in</th></tr></thead>
                <tbody>{shown.map((p) => {
                  const [word, tone] = STATE[p.state];
                  return (
                    <tr key={p.id} className={p.id === who ? 'on' : ''} data-testid="as-person">
                      <td><button className="as-who" aria-current={p.id === who ? 'true' : undefined} onClick={() => choose(p.id)}><span className={`avatar ${tintOf(p.id)}`} aria-hidden="true">{initials(p.name)}</span><b>{p.name}</b></button></td>
                      <td><span className={`chip ${late && p.state === 'pending' ? 'red' : tone}`}>{late && p.state === 'pending' ? 'Overdue' : word}</span></td>
                      <td className="as-score">{p.result && !p.result.again && p.state === 'marked' ? scoreText(p.result.score, a.outOf) : '—'}</td>
                      <td className="as-when small">{p.handedInAt ? <>{fmtTime(p.handedInAt)}{p.late && <span className="as-late"> · Late</span>}</> : '—'}</td>
                    </tr>);
                })}</tbody>
              </table>
              {!shown.length && <p className="muted as-none">Nothing to mark right now.</p>}
            </>}
        </section>
        {a.status !== 'draft' && <section className="card as-panel" aria-label="Marking">
          {person ? <Marking key={person.id} me={me} a={a} person={person} offline={offline} onBack={() => choose(null)} onChanged={load}
            onReturned={(p) => { const n = next(p.id); toast(`Returned to ${p.name}`); load(); if (n) choose(n.id); return !!n; }} />
            : <div className="as-idle"><span className="tinted sky"><Icon name="tasks" /></span><p className="h3">{toMark.length ? `${toMark.length} to mark` : 'Nothing to mark right now'}</p>
              {toMark.length > 0 ? <button className="btn primary" onClick={() => choose(toMark[0].id)}>Start marking</button> : <p className="muted">Choose a student to see their work.</p>}</div>}
        </section>}
      </div>
      {dialog === 'edit' && <AssignDialog me={me} edit={a} onClose={() => setDialog(null)} onDone={(r, given) => { setDialog(null); setX(r); toast(given ? `Given to ${r.assignment.counts.people} student${r.assignment.counts.people === 1 ? '' : 's'}` : 'Saved'); }} />}
      {dialog === 'delete' && <Dialog title="Delete this work?" onClose={() => setDialog(null)} footer={<><button className="btn" onClick={() => setDialog(null)}>Keep it</button><button className="btn primary" disabled={action.busy} onClick={() => action.run(async () => { await removeAssignment(id); toast('Deleted'); go('/assignments'); })}>Delete</button></>}>
        <p className="muted"><b>{a.title}</b> goes, {a.counts.in ? `with the work ${a.counts.in === 1 ? 'one student' : `${a.counts.in} students`} handed in and every mark. Students lose what they handed in here too; their own boards stay with them. This cannot be undone.` : 'and students no longer see it.'}</p>
        <ErrorText>{action.error}</ErrorText></Dialog>}
    </>,
  );
}

const blank = { score: '', parts: {}, feedback: '', again: false };
const asForm = (m) => (m ? { score: m.score ?? '', parts: Object.fromEntries(Object.entries(m.parts || {}).map(([k, v]) => [k, num(v)])), feedback: m.feedback || '', again: !!m.again } : blank);

function Marking({ me, a, person, offline, onBack, onChanged, onReturned }) {
  const u = me.user;
  const { go } = useRouter();
  const [w, setW] = useState(null);
  const [m, setM] = useState(blank);
  const [note, setNote] = useState('');       // whether the draft is kept
  const [ink, setInk] = useState(false);      // writing on this device that has not gone with the work yet
  const [editing, setEditing] = useState(false); // changing something already returned
  const [showNotes, setShowNotes] = useState(false);
  const { busy, error, setError, run } = useAction();
  const number = useRef(person.tries), form = useRef(blank), wait = useRef(0);
  const openNow = useCallback(async () => {
    const r = await getWork(a.id, person.id), last = r.result && r.result.number === r.person.tries ? r.result : null;
    number.current = r.person.tries;
    form.current = asForm(r.draft || last); setM(form.current); setEditing(!!r.draft && !!last); setW(r);
    setInk(await markingHere(u.id, a.id, r.person));
  }, [a.id, person.id, u.id]);
  const open = useCallback(() => run(openNow), [run, openNow]);
  useEffect(() => { open(); }, [open]);
  const keep = async () => { clearTimeout(wait.current); if (!wait.current) return; wait.current = 0; setNote('Keeping…'); await saveMark(a.id, person.id, { ...form.current, number: number.current }); setNote('Kept as a draft. Only you see it.'); };
  const latest = useRef(keep); latest.current = keep;
  useEffect(() => { const f = () => { latest.current().catch(() => {}); }; window.addEventListener('pagehide', f); return () => { window.removeEventListener('pagehide', f); f(); }; }, []);
  const set = (p) => {
    form.current = { ...form.current, ...p }; setM(form.current); setError('');
    clearTimeout(wait.current); setNote('');
    wait.current = setTimeout(() => latest.current().catch((e) => { setNote(''); setError(e.message); }), 700);
  };
  const bad = cleanMark(a, m), full = !bad.error && markReady(a, bad.mark);
  const back = () => run(async () => {
    clearTimeout(wait.current); wait.current = 0;
    if (bad.error) throw new Error(bad.error);
    if (ink) await putMarking(u.id, a.id, w.person); // what was written on it goes back with it
    await returnWork(a.id, person.id, { ...m, number: number.current });
    if (!onReturned(person)) { setNote(''); setEditing(false); await openNow(); }
  });
  const write = () => run(async () => { await latest.current(); go(`/board/${await openMarking(u.id, { assignment: a, person: w.person, marked: w.draftMarked || (last?.marked && last) })}`); });
  const head = <div className="as-person"><button className="btn ghost icon-only as-back" aria-label="Back to the class" onClick={onBack}><Icon name="back" /></button><span className={`avatar ${tintOf(person.id)}`} aria-hidden="true">{initials(person.name)}</span>
    <span><h2 className="h3">{person.name}</h2><span className="small muted">{person.tries ? `Submission ${String(person.tries).padStart(2, '0')} · ${fmtTime(person.handedInAt)}${person.late ? ' · Late' : ''}` : 'Nothing handed in yet'}</span></span></div>;
  if (!w) return <>{head}{error ? <><ErrorText>{error}</ErrorText><button className="btn" onClick={open}>Try again</button></> : <p className="muted">Opening the work…</p>}</>;
  const sub = w.handedIn[w.handedIn.length - 1], last = w.result && w.result.number === w.person.tries ? w.result : null;
  const newer = person.tries > number.current;
  const drawn = w.draftMarked || last?.marked;
  const done = last && !editing;
  return (
    <>
      {head}
      {newer && <p className="notice"><Icon name="refresh" size={20} /><span>{person.name} has handed in again. <button className="linkbtn" onClick={() => { clearTimeout(wait.current); wait.current = 0; open(); }}>Show the new work</button></span></p>}
      {sub?.board && <Papers key={`${sub.number}${drawn}`} path={drawn ? paths.marked(a.id, person.id) : paths.file(a.id, person.id, sub.number)} label={`${person.name}’s work`} />}
      {sub?.answer && <blockquote className="as-answer">{sub.answer}</blockquote>}
      {sub?.board && !done && <div className="row as-ink"><button className="btn sm" disabled={busy || offline} onClick={write}><Icon name="pen" size={18} />{ink ? 'Carry on writing on it' : drawn ? 'Write more on it' : 'Write on it'}</button>
        {(drawn || ink) && <span className="small muted">{ink ? 'Your writing goes back with it.' : 'With your writing on it.'} {(w.draftMarked || ink) && <button className="linkbtn" disabled={busy} onClick={() => run(async () => { setW(await dropMarking(u.id, a.id, w.person)); setInk(false); })}>Remove your writing</button>}</span>}</div>}
      {done ? (
        <div className="as-done">
          {last.again ? <span className="chip coral-chip">Asked for another try</span> : <p className="red-pen">{last.score === null ? 'Marked' : scoreText(last.score, a.outOf)}</p>}
          {a.parts.length > 0 && !last.again && <Parts a={a} result={last} />}
          {last.feedback && <p className="as-words">{last.feedback}</p>}
          <p className="small muted">Returned {fmtTime(last.at)}</p>
          <button className="btn" onClick={() => setEditing(true)}><Icon name="pencil" size={18} />Change it</button>
        </div>
      ) : (
        <form className="as-mark" onSubmit={(e) => { e.preventDefault(); back(); }}>
          {a.notes && <div><button type="button" className="linkbtn" aria-expanded={showNotes} onClick={() => setShowNotes(!showNotes)}>{showNotes ? 'Hide your marking notes' : 'Your marking notes'}</button>{showNotes && <p className="well as-words">{a.notes}</p>}</div>}
          {!m.again && (a.parts.length ? <fieldset className="as-parts-in"><legend className="as-h">Score</legend>{a.parts.map((p) => <Score key={p.id} label={p.label} max={p.marks} value={m.parts[p.id] ?? ''} onChange={(v) => set({ parts: { ...m.parts, [p.id]: v } })} />)}
            <p className="as-total"><span>In all</span><b>{bad.error ? '—' : scoreText(bad.mark.score, a.outOf)}</b></p></fieldset>
            : a.outOf ? <Score label="Score" big max={a.outOf} value={m.score} onChange={(v) => set({ score: v })} /> : null)}
          <Field label={m.again ? 'What to do differently' : 'Feedback'}><textarea className="textarea sm" value={m.feedback} maxLength={LIMIT.feedback} onChange={(e) => set({ feedback: e.target.value })} /></Field>
          {person.tries > 0 && <label className="check"><input type="checkbox" checked={m.again} onChange={(e) => set({ again: e.target.checked })} />Ask for another try instead</label>}
          <ErrorText>{error || (bad.error && String(m.score + Object.values(m.parts).join('')) ? bad.error : '')}</ErrorText>
          <button className="btn primary wide" disabled={busy || offline || !full || newer}><Icon name="send" size={20} />{busy ? 'Returning…' : m.again ? 'Ask for another try' : person.tries ? 'Return feedback' : 'Return a mark'}</button>
          <p className="small muted as-kept" role="status">{note || (person.tries ? '' : 'For work done on paper. They see the mark once you return it.')}</p>
        </form>
      )}
    </>
  );
}

export function Parts({ a, result }) {
  return <dl className="as-partlist">{a.parts.map((p) => <div key={p.id}><dt>{p.label}</dt><dd>{scoreText(result.parts?.[p.id] ?? null, p.marks)}</dd></div>)}</dl>;
}
function Score({ label, max, value, onChange, big }) {
  return <label className={`as-score-in${big ? ' big' : ''}`}><span>{label}</span><span className="as-score-box"><input inputMode="decimal" autoComplete="off" value={value} aria-label={`${label}, out of ${num(max)}`} onChange={(e) => onChange(e.target.value.replace(',', '.').replace(/[^\d.]/g, '').slice(0, 6))} /><span aria-hidden="true">/ {num(max)}</span></span></label>;
}
