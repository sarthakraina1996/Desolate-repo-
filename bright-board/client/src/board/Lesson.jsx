// Teaching from a plan. This screen is often the one the class looks at, so the bar shows only the
// part's name and its time; the notes and the quiz's answers stay shut until someone opens them.
// Nothing moves on by itself, and none of it is part of what a live audience is sent.
import { useCallback, useEffect, useRef, useState } from 'react';
import { kvGet, kvSet } from '../lib/idb.js';
import { getPlan, savePlan, usePlans } from '../lib/plans.js';
import { useToast, Dialog } from '../ui/common.jsx';
import { Icon } from '../ui/icons.jsx';
import { Pic } from '../ui/pics.jsx';
import { SideCard } from './BoardPanels.jsx';
import { stepInfo, startRun, leftOf, pauseRun, goToStep, finishRun, clockText, quizReady, quizAnswers, totalMinutes } from '@shared/plans.js';

// The lesson under way on this board, kept on the device so a reload carries on where it was.
export function useLesson(owner, boardId) {
  const key = `lesson-run:${owner}`;
  const [plan, setPlan] = useState(null);
  const [run, setRunState] = useState(null);
  const setRun = useCallback((r) => { setRunState(r); kvSet(key, r).catch(() => {}); }, [key]);
  const start = useCallback(async (id) => {
    const p = await getPlan(owner, id);
    if (!p?.steps.length) return false;
    if (p.boardId !== boardId) savePlan(owner, { ...p, boardId }).catch(() => {});
    setPlan(p); setRun(startRun(p, boardId, Date.now()));
    return true;
  }, [owner, boardId, setRun]);
  useEffect(() => {
    let on = true;
    let asked = null;
    try { asked = JSON.parse(sessionStorage.getItem('bb-lesson') || 'null'); } catch { /* ignore */ }
    if (asked?.board === boardId) { sessionStorage.removeItem('bb-lesson'); start(asked.plan); return undefined; }
    kvGet(key).then(async (r) => {
      if (!on || r?.board !== boardId) return;
      const p = await getPlan(owner, r.plan);
      if (on && p?.steps.some((s) => s.id === r.step)) { setPlan(p); setRunState(r); }
    }).catch(() => {});
    return () => { on = false; };
  }, [owner, boardId]); // eslint-disable-line react-hooks/exhaustive-deps
  const stop = useCallback(() => { setRun(null); setPlan(null); }, [setRun]);
  const finish = useCallback(async () => {
    // Added to the plan as it is now: it may have been changed since the lesson began.
    const fresh = await getPlan(owner, plan.id);
    if (fresh) await savePlan(owner, finishRun(fresh, run, Date.now()));
    stop();
  }, [owner, plan, run, stop]);
  return { plan, run, on: !!(plan && run), start, stop, finish, setRun };
}

function useNow(running) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { setNow(Date.now()); if (!running) return undefined; const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [running]);
  return now;
}

export function LessonBar({ lesson, open, onOpen }) {
  const { plan, run, setRun } = lesson;
  const now = Math.max(useNow(!!run.since), run.since || 0);
  const i = plan.steps.findIndex((s) => s.id === run.step), s = plan.steps[i], left = leftOf(run, s, now), next = plan.steps[i + 1];
  const [, icon, tint] = stepInfo(plan.kind, s);
  const { busy, end } = useEnd(lesson);
  return (
    <div className={`lesson-bar${left < 0 ? ' over' : ''}`} role="group" aria-label={plan.kind === 'agenda' ? 'Meeting' : 'Lesson'} data-testid="lesson-bar">
      <button className="lesson-now" aria-expanded={open} onClick={onOpen} title="Show the plan">
        <span className={`lesson-ring ${tint}`} style={{ '--p': Math.max(0, Math.min(1, left / (s.minutes * 60))) }}><Pic name={icon} size={24} /></span>
        <span className="lesson-words"><b>{s.title || 'Untitled part'}</b><span>{i + 1} of {plan.steps.length}</span></span>
        <output role="timer" aria-label={left < 0 ? 'Over time' : 'Time left'}>{clockText(left)}</output>
      </button>
      <button className="btn ghost icon-only" aria-label={run.since ? 'Pause' : 'Carry on'} title={run.since ? 'Pause' : 'Carry on'} onClick={() => setRun(pauseRun(run, Date.now()))}><Icon name={run.since ? 'pause' : 'play'} size={20} /></button>
      {next ? <button className="btn ghost icon-only" aria-label={`Next: ${next.title || 'next part'}`} title={`Next: ${next.title}`} onClick={() => setRun(goToStep(run, next.id, Date.now()))}><Icon name="next" size={22} /></button>
        : <button className="btn ghost icon-only" aria-label="Finish" title="Finish" disabled={busy} onClick={end}><Icon name="check" size={22} /></button>}
    </div>
  );
}
function useEnd(lesson) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const end = async () => { setBusy(true); const agenda = lesson.plan.kind === 'agenda'; try { await lesson.finish(); toast(`${agenda ? 'Meeting' : 'Lesson'} finished. The plan now shows how long each part took.`); } catch (e) { toast(e.message); setBusy(false); } };
  return { busy, end };
}

export function LessonCard({ lesson, onShow, onEdit, onClose }) {
  const { plan, run, setRun, stop } = lesson;
  const [answers, setAnswers] = useState(false);
  const now = Math.max(useNow(!!run.since), run.since || 0);
  const { busy, end } = useEnd(lesson);
  const at = plan.steps.findIndex((s) => s.id === run.step), ready = quizReady(plan).length;
  const list = useRef(null);
  useEffect(() => { list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }, [run.step]);
  return (
    <SideCard title={plan.title || (plan.kind === 'agenda' ? 'Agenda' : 'Lesson plan')} onClose={onClose}
      foot={<div className="row"><button className="btn" onClick={onEdit}><Icon name="pencil" size={18} />Edit plan</button><button className="btn primary" disabled={busy} onClick={end}>Finish</button></div>}>
      <ol className="run-list" ref={list}>
        {plan.steps.map((s, i) => {
          const [, icon, tint] = stepInfo(plan.kind, s), here = s.id === run.step;
          return (
            <li key={s.id} className={here ? 'here' : i < at ? 'past' : ''}>
              <button aria-current={here ? 'step' : undefined} onClick={() => setRun(goToStep(run, s.id, Date.now()))}>
                <span className={`tinted ${tint}`}>{i < at ? <Icon name="check" size={20} /> : <Pic name={icon} size={26} />}</span>
                <b>{s.title || 'Untitled part'}</b><span className="small">{here ? clockText(leftOf(run, s, now)) : `${s.minutes} min`}</span>
              </button>
              {here && s.note && <p className="run-note">{s.note}</p>}
              {here && s.kind !== 'quiz' && (s.say || s.picture) && <div className="run-quiz"><button className="btn sm" onClick={() => onShow(s.id)}><Icon name="screen" size={18} />Show it on the board</button></div>}
              {here && s.kind === 'quiz' && ready > 0 && (
                <div className="run-quiz">
                  <button className="btn sm" onClick={() => onShow(s.id)}><Icon name="quiz" size={18} />Put the quiz on the board</button>
                  <button className="btn sm ghost" aria-expanded={answers} onClick={() => setAnswers(!answers)}><Icon name={answers ? 'eyeOff' : 'eye'} size={18} />{answers ? 'Hide answers' : 'Show answers'}</button>
                  {answers && <ol className="run-answers">{quizAnswers(plan).map((a, k) => <li key={k}><b>{a.letter}</b> {a.answer}</li>)}</ol>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <button className="linkbtn" onClick={() => { stop(); onClose(); }}>Stop without keeping the times</button>
    </SideCard>
  );
}

// Choose a plan to teach on this board.
export function LessonPicker({ owner, kind, onPick, onNew, onClose }) {
  const plans = usePlans(owner)?.filter((p) => p.kind === kind && p.steps.length);
  const one = kind === 'agenda' ? 'agenda' : 'lesson';
  return (
    <Dialog title={kind === 'agenda' ? 'Agendas' : 'Lesson plans'} onClose={onClose} footer={<button className="btn" onClick={onNew}><Icon name="plus" size={18} />{plans?.length ? `All ${one}s` : `Plan ${one === 'agenda' ? 'an agenda' : 'a lesson'}`}</button>}>
      {!plans ? <p className="muted">Loading…</p> : !plans.length ? <p className="muted">No {one}s yet. Plan one, then start it here: the board keeps the time for each part.</p>
        : <ul className="plan-pick">{plans.slice(0, 30).map((p) => <li key={p.id}><button onClick={() => onPick(p.id)}><span><b>{p.title || `Untitled ${one}`}</b><span className="small muted">{[p.group, p.subject, `${totalMinutes(p)} min`].filter(Boolean).join(' · ')}</span></span><Icon name="play" size={20} /></button></li>)}</ul>}
    </Dialog>
  );
}
