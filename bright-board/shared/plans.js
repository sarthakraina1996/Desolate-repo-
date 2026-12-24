// Lesson plans and agendas: what one is, how its minutes are shared out, and how a lesson runs.
// The browser and the server check a plan with the same function, so neither keeps what the other
// would refuse. Nothing here is ever sent to an audience: a plan holds notes and quiz answers.

// kind: its name, icon and tint, and the prompt in its empty note.
export const LESSON_STEPS = {
  starter: ['Starter', 'bulb', 'sky', 'How will you begin? A question, a picture, a story'],
  teach: ['Explain', 'explain', 'lilac', 'What will you show or explain?'],
  draw: ['Illustrate', 'illustrate', 'mint', 'What will you draw or label on the board?'],
  practice: ['Practise', 'practise', 'sky', 'What will everyone try on their own?'],
  pairs: ['In pairs', 'pairs', 'lilac', 'What will they work out together?'],
  quiz: ['Quick quiz', 'quiz', 'honey', 'What should they be able to answer?'],
  wrap: ['Wrap up', 'flag', 'mint', 'How will you know it was understood?'],
  break: ['Break', 'cup', 'coral', 'Anything to set out or tidy?'],
};
export const MEETING_STEPS = {
  open: ['Welcome', 'users', 'sky', 'Who is here, and what should come out of this?'],
  review: ['Last time', 'history', 'lilac', 'What was promised, and what is still open?'],
  show: ['Present', 'screen', 'mint', 'What will you show?'],
  talk: ['Discuss', 'chat', 'sky', 'What needs everyone’s view?'],
  quiz: ['Quick check', 'quiz', 'honey', 'What should everyone be clear on?'],
  decide: ['Decide', 'decision', 'honey', 'What must be settled today?'],
  next: ['Next steps', 'tasks', 'mint', 'Who does what, by when?'],
  break: ['Break', 'cup', 'coral', 'Anything to set out or tidy?'],
};
export const stepsFor = (kind) => (kind === 'agenda' ? MEETING_STEPS : LESSON_STEPS);
export const stepInfo = (kind, step) => stepsFor(kind)[step.kind] || LESSON_STEPS[step.kind] || MEETING_STEPS[step.kind] || LESSON_STEPS.teach;
const KINDS = new Set([...Object.keys(LESSON_STEPS), ...Object.keys(MEETING_STEPS)]);
const SHAPE = { // the parts a new plan starts with, for 40 minutes
  lesson: [['starter', 5], ['teach', 10], ['pairs', 15], ['quiz', 5], ['wrap', 5]],
  agenda: [['open', 5], ['review', 5], ['talk', 15], ['decide', 10], ['next', 5]],
};

export const LIMIT = { plans: 400, steps: 20, minutes: 180, questions: 12, title: 120, note: 600, say: 300, goal: 400, name: 60, picture: 90_000, pictures: 400_000, kept: 60_000_000 };
const ID = /^[A-Za-z0-9_-]{4,40}$/, WHEN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d$/;
const text = (v, max) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, max);
// A picture is kept in the plan itself, made small before it gets here; never an address to fetch.
const PICTURE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;
export const picturesIn = (p) => [...p.steps, ...p.quiz].reduce((n, x) => n + (x.picture?.length || 0), 0);
const whole = (v, min, max, or) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.min(max, Math.max(min, Math.round(Number(v)))) : or);

export const isPlanId = (id) => ID.test(String(id || ''));
export const totalMinutes = (plan) => plan.steps.reduce((n, s) => n + s.minutes, 0);

export function newPlan(kind, makeId, { length = 40, at = '', group = '', now = new Date().toISOString() } = {}) {
  const k = kind === 'agenda' ? 'agenda' : 'lesson';
  const steps = SHAPE[k].map(([step, minutes]) => ({ id: makeId('st'), kind: step, title: stepsFor(k)[step][0], note: '', minutes }));
  return cleanPlan({ id: makeId('pl'), kind: k, title: '', group, subject: '', goal: '', length, at, steps: fitMinutes(steps, length), quiz: [], boardId: null, createdAt: now, updatedAt: now });
}

// Returns the plan with only what a plan may hold, or null when it is not one. Unfinished quiz
// questions are kept as they are: `ready` below says which can be asked.
export function cleanPlan(p) {
  if (!p || typeof p !== 'object' || !isPlanId(p.id) || !Array.isArray(p.steps)) return null;
  const seen = new Set();
  let room = LIMIT.pictures;
  const picture = (v) => { if (typeof v !== 'string' || v.length > Math.min(room, LIMIT.picture) || !PICTURE.test(v)) return {}; room -= v.length; return { picture: v }; };
  const say = (v) => { const t = text(v, LIMIT.say); return t.trim() ? { say: t } : {}; };
  const steps = p.steps.slice(0, LIMIT.steps).filter((s) => s && isPlanId(s.id) && !seen.has(s.id) && seen.add(s.id)).map((s) => ({
    id: s.id, kind: KINDS.has(s.kind) ? s.kind : 'teach', title: text(s.title, LIMIT.title), note: text(s.note, LIMIT.note), minutes: whole(s.minutes, 1, LIMIT.minutes, 5), ...say(s.say), ...picture(s.picture),
  }));
  const quiz = (Array.isArray(p.quiz) ? p.quiz : []).slice(0, LIMIT.questions).filter((q) => q && isPlanId(q.id)).map((q) => {
    const options = (Array.isArray(q.options) ? q.options : []).slice(0, 4).map((o) => text(o, 120));
    while (options.length < 2) options.push('');
    return { id: q.id, question: text(q.question, 300), options, answer: whole(q.answer, 0, options.length - 1, 0), ...picture(q.picture) };
  });
  const took = {};
  for (const s of steps) { const n = whole(p.taught?.took?.[s.id], 0, 86_400, null); if (n !== null) took[s.id] = n; }
  return {
    id: p.id, kind: p.kind === 'agenda' ? 'agenda' : 'lesson', title: text(p.title, LIMIT.title), group: text(p.group, LIMIT.name), subject: text(p.subject, LIMIT.name), goal: text(p.goal, LIMIT.goal),
    length: whole(p.length, 5, 480, 40), at: WHEN.test(p.at) ? p.at : '', steps, quiz, boardId: /^[A-Za-z0-9_-]{4,80}$/.test(p.boardId || '') ? p.boardId : null,
    ...(p.taught && !Number.isNaN(Date.parse(p.taught.at)) ? { taught: { at: new Date(p.taught.at).toISOString(), took } } : {}),
    createdAt: iso(p.createdAt), updatedAt: iso(p.updatedAt),
  };
}
const iso = (v) => (Number.isNaN(Date.parse(v)) ? new Date(0).toISOString() : new Date(v).toISOString());

// The same parts in a different length: each keeps its share, none falls below a minute, and the
// sum is exactly the length (unless there are more parts than minutes).
export function fitMinutes(steps, length) {
  const sum = steps.reduce((n, s) => n + s.minutes, 0);
  if (!steps.length || sum === length) return steps;
  const want = steps.map((s) => (s.minutes / sum) * length), got = want.map((w) => Math.max(1, Math.floor(w)));
  let left = length - got.reduce((a, b) => a + b, 0);
  const order = want.map((w, i) => [w - Math.floor(w), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0; k += 1) { got[order[k % order.length][1]] += 1; left -= 1; }
  while (left < 0) { const i = got.indexOf(Math.max(...got)); if (got[i] <= 1) break; got[i] -= 1; left += 1; }
  return steps.map((s, i) => ({ ...s, minutes: got[i] }));
}

export function moveStep(steps, from, to) {
  const out = [...steps], [s] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, s);
  return out;
}

export const quizReady = (plan) => plan.quiz.filter((q) => q.question.trim() && q.options.filter((o) => o.trim()).length > 1 && q.options[q.answer]?.trim());
// Questions for the board: never which choice is right.
export const quizForBoard = (plan) => quizReady(plan).map((q) => ({ question: q.question.trim(), options: q.options.map((o) => o.trim()).filter(Boolean), ...(q.picture ? { picture: q.picture } : {}) }));

// What the class sees of a plan, a card at a time: each question of the quiz, and for every other part
// its words and picture (or, with none written, its name). The note is never on one, and the letter of
// the right choice comes beside it, for whoever is asked to show it.
export function cardsOf(plan, stepId) {
  const questions = quizForBoard(plan), right = quizAnswers(plan);
  return plan.steps.filter((s) => !stepId || s.id === stepId).flatMap((s) => {
    const [label, icon] = stepInfo(plan.kind, s);
    if (s.kind === 'quiz' && questions.length) return questions.map((q, i) => ({ step: s.id, n: i, icon, kicker: `Question ${String(i + 1).padStart(2, '0')}`, words: q.question, options: q.options, picture: q.picture || null, right: right[i].letter }));
    return [{ step: s.id, n: 0, icon, kicker: label, words: s.say?.trim() || s.title.trim() || label, options: [], picture: s.picture || null, right: null }];
  });
}
// When each part begins: by the clock if the plan has a time, else minutes from the start.
export function startsOf(plan) {
  const [h, m] = plan.at ? plan.at.slice(11).split(':').map(Number) : [0, 0];
  let t = h * 60 + m;
  return [...plan.steps.map((s) => { const at = t; t += s.minutes; return at; }), t].map((x) => `${plan.at ? Math.floor(x / 60) % 12 || 12 : Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`);
}
// The answers, by the letters the board shows (an empty choice takes no letter).
export const quizAnswers = (plan) => quizReady(plan).map((q) => { const shown = q.options.map((o, i) => [o.trim(), i]).filter(([o]) => o); const k = shown.findIndex(([, i]) => i === q.answer); return { question: q.question.trim(), letter: 'ABCD'[k], answer: shown[k][0] }; });

export function duplicatePlan(plan, makeId, now = new Date().toISOString()) {
  const { taught, ...rest } = plan;
  return cleanPlan({ ...rest, id: makeId('pl'), title: `${plan.title || (plan.kind === 'agenda' ? 'Agenda' : 'Lesson')} (copy)`.slice(0, LIMIT.title), at: '', boardId: null, steps: plan.steps.map((s) => ({ ...s, id: makeId('st') })), quiz: plan.quiz.map((q) => ({ ...q, id: makeId('qz') })), createdAt: now, updatedAt: now });
}

// Two devices changed one plan since `base`. What only one of them changed is taken from that one; if
// both changed the same thing differently there is no single right plan, and the answer is null.
const MERGE = ['kind', 'title', 'group', 'subject', 'goal', 'length', 'at', 'steps', 'quiz'];
export function mergePlans(base, mine, theirs) {
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b), out = { ...theirs };
  for (const k of MERGE) {
    if (eq(mine[k], theirs[k]) || (base && eq(mine[k], base[k]))) continue;
    if (!base || !eq(theirs[k], base[k])) return null;
    out[k] = mine[k];
  }
  // Which board, and when it was last taught: the later one, whatever else changed.
  const later = mine.updatedAt > theirs.updatedAt ? mine : theirs;
  if (!base || !eq(mine.boardId, base.boardId)) out.boardId = eq(theirs.boardId, base?.boardId) ? mine.boardId : later.boardId;
  if ((mine.taught?.at || '') > (theirs.taught?.at || '')) out.taught = mine.taught;
  return { ...out, updatedAt: later.updatedAt };
}

// Today's and later ones first, soonest first; then those without a day; what is past comes last.
export function sortPlans(plans, today) {
  const rank = (p) => (!p.at ? 1 : p.at.slice(0, 10) >= today ? 0 : 2);
  return [...plans].sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? a.at.localeCompare(b.at) : rank(a) === 2 ? b.at.localeCompare(a.at) : b.updatedAt.localeCompare(a.updatedAt)));
}

// ---------- a lesson under way ----------
// Kept by the clock, so a reload or a sleeping screen changes nothing. `spent` is what each part
// has had so far; the current part also has the time since `since`, unless it is paused.
export const startRun = (plan, board, now) => ({ plan: plan.id, board, step: plan.steps[0]?.id || null, since: now, spent: {} });
export const spentOn = (run, id, now) => (run.spent[id] || 0) + (run.step === id && run.since ? Math.max(0, now - run.since) : 0);
const settle = (run, now) => ({ ...run, spent: run.step ? { ...run.spent, [run.step]: spentOn(run, run.step, now) } : run.spent, since: null });
export const pauseRun = (run, now) => (run.since ? settle(run, now) : { ...run, since: now });
export const goToStep = (run, id, now) => (run.step === id ? run : { ...settle(run, now), step: id, since: now });
// What is left of a part, in seconds. Below nothing it has run over; nothing moves on by itself.
export const leftOf = (run, step, now) => Math.ceil((step.minutes * 60_000 - spentOn(run, step.id, now)) / 1000);
export function finishRun(plan, run, now) {
  const done = settle(run, now), took = {};
  for (const s of plan.steps) if (done.spent[s.id]) took[s.id] = Math.round(done.spent[s.id] / 1000);
  return { ...plan, taught: { at: new Date(now).toISOString(), took }, updatedAt: new Date(now).toISOString() };
}
export const clockText = (s) => `${s < 0 ? '+' : ''}${Math.floor(Math.abs(s) / 60)}:${String(Math.abs(s) % 60).padStart(2, '0')}`;

// A draft approved after a session (see Prepare) as a plan of its own: its timed parts, quiz,
// objectives, and homework in the last part. Nothing is made up for what the draft leaves out.
export function planFromPrep(prep, makeId, now = new Date().toISOString()) {
  const part = (key) => prep.sections.find((s) => s.key === key && s.status === 'approved')?.content;
  const kind = prep.kind === 'agenda' ? 'agenda' : 'lesson', timed = part('plan')?.items || part('agenda')?.items || [];
  const steps = timed.map((x) => ({ id: makeId('st'), kind: kind === 'agenda' ? 'talk' : 'teach', title: text(x.activity || x.title, LIMIT.title), note: (x.activity || '').length > LIMIT.title ? x.activity : '', minutes: x.minutes }));
  // Its questions have an activity of their own, so they can be seen and changed.
  if (part('quiz')?.questions?.length) {
    const own = steps.find((x) => /\bquiz\b/i.test(x.title));
    if (own) own.kind = 'quiz'; else if (steps.length < LIMIT.steps) steps.push({ id: makeId('st'), kind: 'quiz', title: stepsFor(kind).quiz[0], note: '', minutes: 5 });
  }
  const homework = part('homework')?.text;
  if (homework) steps.push({ id: makeId('st'), kind: 'wrap', title: 'Homework', note: homework, minutes: 1 });
  const at = prep.target?.scheduledFor ? localStamp(new Date(prep.target.scheduledFor)) : '';
  return cleanPlan({ id: makeId('pl'), kind, title: prep.target?.title || prep.source?.title || '', group: (prep.target?.groups || prep.source?.groups || [])[0] || '', goal: (part('objectives')?.items || []).join('\n'), length: prep.minutes, at, steps, quiz: (part('quiz')?.questions || []).map((q) => ({ id: makeId('qz'), ...q })), createdAt: now, updatedAt: now });
}
export function localStamp(d) { const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }
