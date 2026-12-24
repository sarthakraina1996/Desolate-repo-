// One lesson plan (in Corporate: an agenda). Its timed activities stand on the left, one of them open on the
// right just as the class will see it, with the teacher's own note under it. Everything is saved as it is
// written, and can be undone.
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePlans, getPlan, savePlan, removePlan, plansSync } from '../lib/plans.js';
import { smallPicture } from '../lib/picture.js';
import { Icon } from '../ui/icons.jsx';
import { Pic } from '../ui/pics.jsx';
import { Pop } from '../ui/Pop.jsx';
import AppShell from '../ui/Shell.jsx';
import { PageHead, Dialog, Field, ErrorText, LoadingState, useAction, useModal, useRouter, useToast, fmtDate } from '../ui/common.jsx';
import { boardFor, planTitle, useStart, whenText, words } from './Lessons.jsx';
import { uid } from '@shared/board-model.js';
import { stepsFor, stepInfo, totalMinutes, fitMinutes, moveStep, duplicatePlan, mergePlans, quizReady, cardsOf, startsOf, picturesIn, clockText, LIMIT } from '@shared/plans.js';

const KEPT = ['title', 'group', 'subject', 'goal', 'length', 'at', 'steps', 'quiz']; // what Undo gives back
const typing = (el) => el?.closest?.('input, textarea, select, [contenteditable]');

export default function Plan({ me, refresh, offline, onSignOut, id }) {
  const u = me.user;
  const { go } = useRouter();
  const toast = useToast();
  const [plan, setPlan] = useState(undefined);
  const [at, setAt] = useState(null);         // the activity on the right
  const [q, setQ] = useState(0);              // and, in a quiz, which question
  const [answer, setAnswer] = useState(false);
  const [dialog, setDialog] = useState(null); // about, edit, remove
  const [present, setPresent] = useState(null); // full screen: which card
  const [say, setSay] = useState('');
  const latest = useRef(null), stored = useRef(null), wait = useRef(0); // as written, as last kept, and the save to come
  const past = useRef({ back: [], ahead: [], last: '', when: 0 });
  const stage = useRef(null);
  const others = usePlans(u.id);
  const { start, busy: starting, error } = useStart(me);
  const annotating = useAction();

  useEffect(() => { let on = true; getPlan(u.id, id).then((p) => { if (on) { latest.current = stored.current = p; setPlan(p); setAt(p?.steps[0]?.id || null); if (p && !p.title && !p.goal) setDialog('about'); } }, () => on && setPlan(null)); return () => { on = false; }; }, [u.id, id]);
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

  const write = (patch) => {
    const next = { ...latest.current, ...patch, updatedAt: new Date().toISOString() };
    latest.current = next; setPlan(next);
    clearTimeout(wait.current);
    wait.current = setTimeout(() => { keep().catch((e) => toast(e.message)); }, 500);
  };
  // One stretch of typing in one place is one step back.
  const set = (patch, where = '') => {
    const h = past.current, now = Date.now(), same = where && where === h.last && now - h.when < 1500;
    if (!same) h.back = [...h.back.slice(-49), Object.fromEntries(KEPT.map((k) => [k, latest.current[k]]))];
    h.ahead = []; h.last = where; h.when = now;
    write(patch);
  };
  const step = (from, to) => {
    const h = past.current, was = h[from].pop();
    if (!was) return;
    h[to].push(Object.fromEntries(KEPT.map((k) => [k, latest.current[k]]))); h.last = '';
    write(was);
  };
  const undo = () => step('back', 'ahead'), redo = () => step('ahead', 'back');
  const keys = useRef(null);
  keys.current = (e) => {
    if (dialog || present !== null || typing(e.target) || !(e.ctrlKey || e.metaKey) || !['z', 'y'].includes(e.key.toLowerCase())) return;
    e.preventDefault(); if (e.key.toLowerCase() === 'y' || e.shiftKey) redo(); else undo();
  };
  useEffect(() => { const k = (e) => keys.current(e); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);

  if (plan === undefined) return <LoadingState page label="Opening the plan" />;
  const shell = (children, top, className = 'lessons') => <AppShell me={me} refresh={refresh} offline={offline} onSignOut={onSignOut} at="lessons" className={className} {...top}>{children}</AppShell>;
  if (!plan) return shell(<><PageHead title="This plan is not on this device" lead="It may have been deleted, or it is still on its way from your other device." /><button className="btn" onClick={() => go('/lessons')}><Icon name="back" />All plans</button></>);

  const w = words(plan.kind), agenda = plan.kind === 'agenda';
  const setStep = (sid, patch, where) => set({ steps: latest.current.steps.map((s) => (s.id === sid ? { ...s, ...patch } : s)) }, where && `${where}:${sid}`);
  const total = totalMinutes(plan), over = total - plan.length;
  const undoable = (text, patch) => { set(patch); toast(text, { label: 'Undo', run: undo }); };
  const move = (sid, by) => {
    const list = latest.current.steps, i = list.findIndex((s) => s.id === sid), to = i + by;
    if (to < 0 || to >= list.length) return;
    set({ steps: moveStep(list, i, to) }, `move:${sid}`);
    setSay(`${list[i].title || 'Activity'} is now ${to + 1} of ${list.length}`);
  };
  const open = (sid) => { setAt(sid); setQ(0); setAnswer(false); if (matchMedia('(max-width: 48rem)').matches) requestAnimationFrame(() => stage.current?.scrollIntoView({ block: 'start' })); };
  const add = (kind) => { const s = { id: uid('st'), kind, title: stepsFor(plan.kind)[kind][0], note: '', minutes: over < 0 ? Math.min(LIMIT.minutes, -over) : 5 }; set({ steps: [...latest.current.steps, s] }); open(s.id); };

  const i = Math.max(0, plan.steps.findIndex((s) => s.id === at)), s = plan.steps[i];
  const all = cardsOf(plan), cards = s ? all.filter((c) => c.step === s.id) : [], n = Math.min(q, cards.length - 1), card = cards[n];
  const starts = startsOf(plan), kinds = Object.entries(stepsFor(plan.kind)), ready = quizReady(plan).length;
  const remove = () => { const list = latest.current.steps; setAt((list[i + 1] || list[i - 1])?.id || null); undoable(`${s.title || 'Activity'} removed`, { steps: list.filter((x) => x.id !== s.id) }); };
  const begin = async () => { await flush.current(); start(latest.current); };
  const toBoard = async () => { await flush.current(); return boardFor(me, latest.current); };
  // The class board opens on this card, with the pen in the hand.
  const annotate = () => annotating.run(async () => { const b = await toBoard(); sessionStorage.setItem('bb-show', JSON.stringify({ plan: plan.id, board: b, step: s.id, n })); go(`/board/${b}`); });
  const here = !(plansSync() && !offline);
  const crumbs = [[w.many, '/lessons'], [planTitle(plan)]];
  const top = <>
    <span className="saved-mark" title={here ? 'Saved on this device' : 'Saved, and on your other displays'}><Icon name="check" size={18} /><span>{here ? 'Saved locally' : 'Saved to the cloud'}</span></span>
    <span className="top-pair"><button className="btn ghost icon-only" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!past.current.back.length} onClick={undo}><Icon name="undo" size={20} /></button>
      <button className="btn ghost icon-only" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!past.current.ahead.length} onClick={redo}><Icon name="redo" size={20} /></button></span>
    <span className="bar-line" />
    <button className="btn preview" disabled={!all.length} onClick={() => setPresent(0)}><Icon name="eye" size={20} /><span>Preview</span></button>
    <button className="btn primary" onClick={begin} disabled={starting || !plan.steps.length}><Icon name="play" size={20} />{w.start}</button>
  </>;

  return shell(
    <div className="plan">
      <section className="plan-side" aria-label={`The ${w.one}`}>
        <div className="plan-scroll">
        <header className="plan-head">
          <button className="linkbtn plan-class" onClick={() => setDialog('about')}>{[plan.group && (agenda ? plan.group : `Class ${plan.group.replace(/^class\s+/i, '')}`), plan.subject].filter(Boolean).join(' · ') || (agenda ? 'Add the team' : 'Add the class')}</button>
          <div className="plan-name"><h1>{planTitle(plan)}</h1>
            <Pop label={`More for this ${w.one}`} title="More" items={[
              ['pencil', 'Edit details', () => setDialog('about')],
              ['copy', 'Duplicate', async () => { await flush.current(); const c = await savePlan(u.id, duplicatePlan(latest.current, uid)); go(`/lesson/${c.id}`); }],
              ['trash', 'Delete', () => setDialog('remove')],
            ]} /></div>
          <button className="plan-day" onClick={() => setDialog('about')}><Icon name="calendar" size={18} />{plan.at ? whenText(plan.at, plan.length) : 'Choose a day'}</button>
          {plan.goal && <p className="plan-goal">{plan.goal}</p>}
        </header>
        <div className="plan-sum"><h2>{agenda ? 'Agenda' : 'Lesson plan'}</h2><span className={over ? 'off' : ''} data-testid="plan-total"><Icon name="clock" size={18} />{over ? `${total} of ${plan.length} min` : `${total} min`}</span></div>
        {over !== 0 && plan.steps.length > 0 && <div className="plan-over"><span>{over > 0 ? `${over} min too long` : `${-over} min free`}</span><button className="linkbtn" onClick={() => undoable(`Every activity now fits ${plan.length} minutes`, { steps: fitMinutes(latest.current.steps, plan.length) })}>Fit to {plan.length} min</button></div>}
        {plan.quiz.length > 0 && !plan.steps.some((x) => x.kind === 'quiz') && plan.steps.length < LIMIT.steps && <div className="plan-over"><span>{plan.quiz.length === 1 ? 'A quiz question is kept' : `${plan.quiz.length} quiz questions are kept`}</span><button className="linkbtn" onClick={() => add('quiz')}>Add the quiz</button></div>}
        <ol className="step-list">
          {plan.steps.map((x, k) => <Step key={x.id} step={x} n={k + 1} count={plan.steps.length} plan={plan} starts={starts[k]} open={x.id === s?.id} onOpen={() => open(x.id)} move={(by) => move(x.id, by)} />)}
        </ol>
        {plan.steps.length < LIMIT.steps && <div className="plan-add"><Pop label="Add activity" title="" className="btn wide" face={<><Icon name="plus" size={20} />Add activity</>} items={kinds.map(([k, [label, ic]]) => [ic, label, () => add(k), { pic: true }])} /></div>}
        <p className="sr-only" role="status">{say}</p>
        </div>
        <button className="plan-board" onClick={async () => go(`/board/${await toBoard()}`)}><Pic name="screen" size={26} /><span>{agenda ? 'Meeting board' : 'Class board'}</span><Icon name="next" size={20} /></button>
      </section>

      <section className="plan-stage" ref={stage} aria-label="The activity">
        <ErrorText>{error || annotating.error}</ErrorText>
        {!s ? <div className="empty"><p className="h3">Nothing planned yet</p><p className="muted">Add an activity on the left. It is shown here as the {agenda ? 'meeting' : 'class'} will see it.</p></div> : <>
          <header className="stage-head">
            <Pic name={stepInfo(plan.kind, s)[1]} size={30} />
            <Pop label={`${s.title || 'Untitled activity'}, change what it is`} title="Change what it is" group="Kind of activity" className="stage-kind" face={<><h2>{s.title || 'Untitled activity'}</h2><Icon name="down" size={18} /></>}
              items={kinds.map(([k, [label, ic]]) => [ic, label, () => { setStep(s.id, { kind: k, ...(!s.title || s.title === stepInfo(plan.kind, s)[0] ? { title: label } : {}) }); setQ(0); setAnswer(false); }, { pic: true, on: s.kind === k }])} />
            <span className="bar-line" />
            <Pop label={`${s.minutes} min, change`} title="Change the time" group="Minutes" className="stage-min" face={<><Icon name="clock" size={20} />{s.minutes} min</>}>
              <div className="stepper" role="group" aria-label="Minutes">
                <button className="btn icon-only" aria-label="One minute less" disabled={s.minutes <= 1} onClick={() => setStep(s.id, { minutes: s.minutes - 1 }, 'min')}><Icon name="minus" size={20} /></button>
                <Minutes value={s.minutes} onChange={(minutes) => setStep(s.id, { minutes }, 'min')} />
                <button className="btn icon-only" aria-label="One minute more" disabled={s.minutes >= LIMIT.minutes} onClick={() => setStep(s.id, { minutes: s.minutes + 1 }, 'min')}><Icon name="plus" size={20} /></button>
              </div>
            </Pop>
            <span className="grow" />
            <button className="btn" onClick={() => setDialog('edit')}><Icon name="pencil" size={18} />{s.kind === 'quiz' ? 'Edit quiz' : 'Edit activity'}</button>
            <Pop label="More for this activity" title="More" items={[
              ['up', 'Move up', () => move(s.id, -1), { off: i === 0 }], ['down', 'Move down', () => move(s.id, 1), { off: i === plan.steps.length - 1 }],
              s.kind !== 'quiz' && plan.steps.length < LIMIT.steps && ['copy', 'Duplicate activity', () => { const c = { ...s, id: uid('st') }, list = [...latest.current.steps]; list.splice(i + 1, 0, c); set({ steps: list }); open(c.id); }],
              ['trash', 'Remove activity', remove],
            ]} />
          </header>

          <div className="see-card">
            {s.kind === 'quiz' && !ready ? <div className="say-card blank"><div className="card-words"><p className="card-kicker">{card.kicker}</p><p className="card-say">What will you ask?</p><button className="btn primary" onClick={() => setDialog('edit')}><Icon name="plus" size={20} />Write the questions</button></div><CardArt card={card} /></div>
              : <ClassCard key={`${s.id}:${n}`} card={card} answer={answer} />}
            <footer>
              <button className="btn ghost" disabled={annotating.busy} onClick={annotate}><Icon name="pen" size={20} />Annotate</button>
              {cards.length > 1 && <span className="stage-pager" role="group" aria-label="Questions">
                <button className="btn ghost icon-only" aria-label="Question before" disabled={n === 0} onClick={() => { setQ(n - 1); setAnswer(false); }}><Icon name="back" size={20} /></button>
                <span><b>{n + 1}</b> / <b>{cards.length}</b></span>
                <button className="btn ghost icon-only" aria-label="Question after" disabled={n === cards.length - 1} onClick={() => { setQ(n + 1); setAnswer(false); }}><Icon name="next" size={20} /></button></span>}
              <span className="stage-right">
                {card.right && <button className="btn ghost" aria-pressed={answer} onClick={() => setAnswer(!answer)}><Icon name={answer ? 'eyeOff' : 'eye'} size={20} />{answer ? 'Hide answer' : 'Show answer'}</button>}
                <span className="bar-line" />
                <button className="btn ghost icon-only" aria-label="Full screen" title="Full screen" onClick={() => setPresent(all.indexOf(card))}><Icon name="maximize" size={20} /></button></span>
            </footer>
          </div>

          <Note key={s.id} step={s} hint={stepInfo(plan.kind, s)[3]} agenda={agenda} set={(note) => setStep(s.id, { note }, 'note')} />
        </>}
        {plan.taught && <p className="small muted" data-testid="taught">Last run {fmtDate(plan.taught.at)}. The plan shows how long each activity really took.</p>}
      </section>

      {dialog === 'about' && <About plan={plan} w={w} set={set} others={others || []} onDone={() => setDialog(null)} />}
      {dialog === 'edit' && s && (s.kind === 'quiz' ? <QuizDialog plan={plan} step={s} set={set} setStep={setStep} toast={toast} onClose={() => setDialog(null)} />
        : <ActivityDialog plan={plan} step={s} setStep={setStep} toast={toast} onClose={() => setDialog(null)} />)}
      {present !== null && all.length > 0 && <Present cards={all} from={Math.max(0, present)} title={planTitle(plan)} onClose={() => setPresent(null)} />}
      {dialog === 'remove' && <Dialog title={`Delete this ${w.one}?`} onClose={() => setDialog(null)} footer={<><button className="btn" onClick={() => setDialog(null)}>Keep it</button><button className="btn primary" onClick={async () => { clearTimeout(wait.current); wait.current = 0; await removePlan(u.id, plan.id); toast(`${planTitle(plan)} deleted`); go('/lessons'); }}>Delete</button></>}>
        <p className="muted"><b>{planTitle(plan)}</b> and its quiz will be deleted{plansSync() ? ' here and on your other displays' : ''}. Its board stays under My boards.</p>
      </Dialog>}
    </div>, { crumbs, top }, 'plan-page');
}

// One activity in the list: when it begins, what it is, how long. The handle moves it: drag it, or press the up
// and down arrows on it.
function Step({ step: s, n, count, plan, starts, open, onOpen, move }) {
  const icon = stepInfo(plan.kind, s)[1];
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
      <button className="step-open" aria-current={open ? 'step' : undefined} onClick={onOpen}>
        <span className="step-at">{starts}</span>
        <span className="step-pic"><Pic name={icon} size={30} /></span>
        <span className="step-words"><b>{s.title || 'Untitled activity'}</b><span className="step-min">{s.minutes} min{took !== undefined && <span className="step-took"> · took {clockText(took)}</span>}</span></span>
      </button>
      <button className="btn ghost icon-only step-grip" aria-label={`Move ${s.title || 'activity'}, ${n} of ${count}`} title="Drag, or press the up and down arrows" onPointerDown={down}
        onKeyDown={(e) => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (d) { e.preventDefault(); const b = e.currentTarget; move(d); requestAnimationFrame(() => b.focus()); } }}><Icon name="grip" size={20} /></button>
    </li>
  );
}

// ---------- what the class sees ----------
const CardArt = ({ card }) => <div className="card-side art" aria-hidden="true"><Pic name={card.icon} size={200} /></div>;

// A choice can be pressed, to talk about it; the right one is marked only when someone asks for it.
export function ClassCard({ card, answer }) {
  const [chosen, setChosen] = useState(null);
  const long = card.words.length > 90;
  return (
    <div className={`say-card${card.options.length ? ' asks' : ''}`} data-testid="class-card">
      <div className="card-words">
        <p className="card-kicker">{card.kicker}</p>
        <p className={`card-say${long ? ' long' : ''}`}>{card.words}</p>
        {card.options.length > 0 && <ul className="card-options">{card.options.map((o, k) => {
          const letter = 'ABCD'[k], right = answer && card.right === letter;
          return <li key={k}><button aria-pressed={chosen === k} className={right ? 'right' : answer ? 'not' : ''} onClick={() => setChosen(chosen === k ? null : k)}><i>{letter}</i><span>{o}</span>{right && <span className="tick"><Icon name="check" size={20} /><span className="sr-only">Right answer</span></span>}</button></li>;
        })}</ul>}
      </div>
      {card.picture ? <div className="card-side"><img src={card.picture} alt="" /></div> : <CardArt card={card} />}
    </div>
  );
}

// The whole screen, for the class: the cards one after another, and nothing private.
function Present({ cards, from, title, onClose }) {
  const [i, setI] = useState(from), [answer, setAnswer] = useState(false);
  const ref = useRef(null), k = Math.min(i, cards.length - 1), card = cards[k];
  useModal(ref, onClose, { screen: true });
  const turn = (d) => { const to = k + d; if (to >= 0 && to < cards.length) { setI(to); setAnswer(false); } };
  const close = useRef(onClose), step = useRef(turn);
  step.current = turn; close.current = onClose;
  useEffect(() => {
    // The whole display where it is allowed; inside another page, all of that page.
    let full = false;
    ref.current.requestFullscreen?.().then(() => { full = true; }, () => {});
    const left = () => { if (full && !document.fullscreenElement) close.current(); };
    const key = (e) => { const d = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key]; if (d) { e.preventDefault(); step.current(d); } };
    document.addEventListener('fullscreenchange', left); window.addEventListener('keydown', key);
    return () => { document.removeEventListener('fullscreenchange', left); window.removeEventListener('keydown', key); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
  }, []);
  return (
    <div className="present" ref={ref} role="dialog" aria-modal="true" aria-label={`Preview of ${title}`} tabIndex={-1}>
      <ClassCard key={k} card={card} answer={answer} />
      <div className="present-bar">
        <button className="btn ghost icon-only" aria-label="Back" title="Back" disabled={k === 0} onClick={() => turn(-1)}><Icon name="back" /></button>
        <span>{k + 1} / {cards.length}</span>
        <button className="btn ghost icon-only" aria-label="Next" title="Next" disabled={k === cards.length - 1} onClick={() => turn(1)}><Icon name="next" /></button>
        {card.right && <button className="btn ghost" aria-pressed={answer} onClick={() => setAnswer(!answer)}><Icon name={answer ? 'eyeOff' : 'eye'} size={20} />{answer ? 'Hide answer' : 'Show answer'}</button>}
        <span className="bar-line" />
        <button className="btn ghost icon-only" aria-label="Close" title="Close" onClick={onClose}><Icon name="close" /></button>
      </div>
    </div>
  );
}

// ---------- what only the teacher sees ----------
function Note({ step: s, hint, agenda, set }) {
  const [edit, setEdit] = useState(false);
  const pen = useRef(null);
  const done = () => { setEdit(false); setTimeout(() => pen.current?.focus()); };
  return (
    <section className="stage-note" aria-labelledby="note-h">
      <Icon name="notes" size={22} />
      <div>
        <p className="note-head"><b id="note-h">{agenda ? 'Your notes' : 'Teacher notes'}</b><span><Icon name="lock" size={16} />Only you</span></p>
        {edit ? <textarea className="textarea sm" autoFocus aria-label={agenda ? 'Your notes' : 'Teacher notes'} value={s.note} maxLength={LIMIT.note} placeholder={hint} onChange={(e) => set(e.target.value)} onBlur={() => setEdit(false)} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); done(); } }} />
          : <button className={`note-text${s.note ? '' : ' none'}`} onClick={() => setEdit(true)}>{s.note || hint}</button>}
      </div>
      {!edit && <button ref={pen} className="btn ghost icon-only" aria-label="Edit the notes" title="Edit" onClick={() => setEdit(true)}><Icon name="pencil" size={20} /></button>}
    </section>
  );
}

function PictureField({ value, used, onChange, toast, label = 'Picture' }) {
  const input = useRef(null);
  const pick = async (file) => {
    if (!file) return;
    try { const p = await smallPicture(file); if (used - (value?.length || 0) + p.length > LIMIT.pictures) throw new Error('This plan has all the pictures it can hold. Take one out first.'); onChange(p); } catch (e) { toast(e.message); }
  };
  return (
    <div className="pic-field">
      <input ref={input} type="file" accept="image/*" hidden aria-label={label} onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
      {value && <img src={value} alt="" />}
      <button className="btn sm" onClick={() => input.current.click()}><Icon name="image" size={18} />{value ? 'Change picture' : 'Add a picture'}</button>
      {value && <button className="btn sm ghost" onClick={() => onChange(undefined)}><Icon name="trash" size={18} />Take it out</button>}
    </div>
  );
}

function ActivityDialog({ plan, step: s, setStep, toast, onClose }) {
  const who = plan.kind === 'agenda' ? 'everyone' : 'the class';
  return (
    <Dialog title="Edit activity" onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Done</button>}>
      <div className="stack">
        <Field label="Name"><input className="input" value={s.title} maxLength={LIMIT.title} onChange={(e) => setStep(s.id, { title: e.target.value }, 'title')} /></Field>
        <Field label={`What ${who} sees`} hint="A question, an instruction, a thought to start from. Without it, the name is shown."><textarea className="textarea sm" data-first value={s.say || ''} maxLength={LIMIT.say} placeholder={plan.kind === 'agenda' ? 'e.g. Which of these three matters most?' : 'e.g. Why do bees visit flowers?'} onChange={(e) => setStep(s.id, { say: e.target.value }, 'say')} /></Field>
        <PictureField value={s.picture} used={picturesIn(plan)} toast={toast} onChange={(picture) => setStep(s.id, { picture })} />
      </div>
    </Dialog>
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
    <Dialog title={`About this ${w.one}`} onClose={onDone} footer={<button className="btn primary" onClick={onDone}>Done</button>}>
      <div className="stack">
        <Field label="Title"><input className="input" value={plan.title} maxLength={LIMIT.title} placeholder={plan.kind === 'agenda' ? 'e.g. Launch review' : 'e.g. Pollination'} onChange={(e) => set({ title: e.target.value }, 'name')} /></Field>
        <div className="form-grid">
          <Field label={w.who}><input className="input" list="plan-groups" value={plan.group} maxLength={LIMIT.name} placeholder={plan.kind === 'agenda' ? 'e.g. Design' : 'e.g. 7B'} onChange={(e) => set({ group: e.target.value }, 'group')} /></Field>
          <Field label={plan.kind === 'agenda' ? 'Topic' : 'Subject'}><input className="input" list="plan-subjects" value={plan.subject} maxLength={LIMIT.name} onChange={(e) => set({ subject: e.target.value }, 'subject')} /></Field>
        </div>
        <datalist id="plan-groups">{known.group.map((x) => <option key={x} value={x} />)}</datalist>
        <datalist id="plan-subjects">{known.subject.map((x) => <option key={x} value={x} />)}</datalist>
        <Field label="Goal"><textarea className="textarea sm" value={plan.goal} maxLength={LIMIT.goal} placeholder={w.what} onChange={(e) => set({ goal: e.target.value }, 'goal')} /></Field>
        <div className="plan-when">
          <Field label="Day"><input className="input" type="date" value={day} onChange={(e) => set({ at: e.target.value ? `${e.target.value}T${time || '09:00'}` : '' }, 'day')} /></Field>
          <Field label="Time"><input className="input" type="time" value={time} disabled={!day} onChange={(e) => e.target.value && set({ at: `${day}T${e.target.value}` }, 'time')} /></Field>
          <Field label="Length"><select className="select" value={plan.length} onChange={(e) => set({ length: Number(e.target.value) })}>{[...new Set([20, 30, 35, 40, 45, 50, 60, 80, 90, 120, plan.length])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m} min</option>)}</select></Field>
        </div>
      </div>
    </Dialog>
  );
}

function QuizDialog({ plan, step, set, setStep, toast, onClose }) {
  const quiz = plan.quiz;
  const put = (id, patch, where) => set({ quiz: quiz.map((q) => (q.id === id ? { ...q, ...patch } : q)) }, where && `${where}:${id}`);
  const blank = () => ({ id: uid('qz'), question: '', options: ['', ''], answer: 0 });
  useEffect(() => { if (!quiz.length) set({ quiz: [blank()] }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => { const kept = quiz.filter((q) => q.question.trim() || q.picture || q.options.some((o) => o.trim())); if (kept.length !== quiz.length) set({ quiz: kept }, 'tidy'); onClose(); };
  return (
    <Dialog title="Edit quiz" wide onClose={close} footer={<button className="btn primary" onClick={close}>Done</button>}>
      <p className="muted small">Mark the right choice. The board shows only the questions; the answers stay with your plan.</p>
      <div className="stack quiz-edit">
        {quiz.map((q, i) => (
          <fieldset key={q.id} className="prep-q">
            <legend className="sr-only">Question {i + 1}</legend>
            <div className="row"><input className="input" value={q.question} maxLength={300} placeholder={`Question ${i + 1}`} aria-label={`Question ${i + 1}`} {...(i ? {} : { 'data-first': true })} onChange={(e) => put(q.id, { question: e.target.value }, 'q')} />
              <button className="btn ghost icon-only" aria-label={`Remove question ${i + 1}`} title="Remove" onClick={() => set({ quiz: quiz.filter((x) => x.id !== q.id) })}><Icon name="close" size={18} /></button></div>
            {q.options.map((o, k) => (
              <div key={k} className={`quiz-opt${q.answer === k ? ' right' : ''}`}>
                <label className="check"><input type="radio" name={`a-${q.id}`} checked={q.answer === k} onChange={() => put(q.id, { answer: k })} /><span className="sr-only">{'ABCD'[k]} is right</span></label>
                <input className="input sm" value={o} maxLength={120} placeholder={`Choice ${'ABCD'[k]}`} aria-label={`Question ${i + 1}, choice ${'ABCD'[k]}`} onChange={(e) => put(q.id, { options: q.options.map((x, m) => (m === k ? e.target.value : x)) }, `o${k}`)} />
              </div>
            ))}
            <div className="row wrap">
              {q.options.length < 4 && <button className="btn sm ghost" onClick={() => put(q.id, { options: [...q.options, ''] })}><Icon name="plus" size={16} />Add a choice</button>}
              <PictureField value={q.picture} used={picturesIn(plan)} toast={toast} label={`Picture for question ${i + 1}`} onChange={(picture) => put(q.id, { picture })} />
            </div>
          </fieldset>
        ))}
        {quiz.length < LIMIT.questions && <button className="btn" onClick={() => set({ quiz: [...quiz, blank()] })}><Icon name="plus" size={18} />Add a question</button>}
        <Field label="Name in the plan"><input className="input" value={step.title} maxLength={LIMIT.title} onChange={(e) => setStep(step.id, { title: e.target.value }, 'title')} /></Field>
      </div>
    </Dialog>
  );
}
