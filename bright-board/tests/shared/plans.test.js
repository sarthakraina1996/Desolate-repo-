// Lesson plans: what is kept of one, how minutes are shared, and how a lesson runs by the clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newPlan, cleanPlan, fitMinutes, totalMinutes, moveStep, quizReady, quizForBoard, quizAnswers, duplicatePlan, mergePlans, sortPlans, startRun, spentOn, pauseRun, goToStep, leftOf, finishRun, clockText, planFromPrep, localStamp, stepsFor, cardsOf, startsOf, picturesIn, LIMIT } from '../../shared/plans.js';

let n = 0;
const id = (p) => `${p}_t${String(n += 1).padStart(4, '0')}`;
const sum = (s) => s.reduce((a, x) => a + x.minutes, 0);

test('a new plan has five timed parts that fill its length, and no made-up content', () => {
  for (const kind of ['lesson', 'agenda']) for (const length of [20, 35, 40, 50, 90]) {
    const p = newPlan(kind, id, { length });
    assert.equal(p.steps.length, 5); assert.equal(totalMinutes(p), length);
    assert.ok(p.steps.every((s) => s.note === '' && stepsFor(kind)[s.kind]));
    assert.deepEqual([p.title, p.goal, p.quiz], ['', '', []]);
    assert.deepEqual(cleanPlan(p), p, 'checking it again changes nothing');
  }
  assert.deepEqual(newPlan('lesson', id).steps.map((s) => s.minutes), [5, 10, 15, 5, 5]);
});

test('minutes are fitted exactly, by share, and never below one', () => {
  const s = (...m) => m.map((minutes, i) => ({ id: `st_${i}000`, minutes }));
  assert.deepEqual(fitMinutes(s(5, 11, 15, 5, 5), 40).map((x) => x.minutes), [5, 11, 14, 5, 5]);
  for (const [m, to] of [[[1, 1, 100], 10], [[7, 7, 7], 40], [[180, 1], 5], [[3], 45]]) { const f = fitMinutes(s(...m), to); assert.equal(sum(f), to); assert.ok(f.every((x) => x.minutes >= 1)); }
  assert.equal(sum(fitMinutes(s(1, 1, 1, 1), 3)), 4, 'more parts than minutes: a minute each');
  assert.deepEqual(fitMinutes([], 40), []);
});

test('what is not a plan is refused, and what does not belong in one is dropped', () => {
  for (const bad of [null, 5, {}, { id: '../x', steps: [] }, { id: 'pl_ok01' }]) assert.equal(cleanPlan(bad), null);
  const p = cleanPlan({ id: 'pl_ok01', kind: 'party', title: `Light\u0000${'x'.repeat(300)}`, secret: 1, at: 'tomorrow', length: 9999, boardId: '../etc', steps: [
    { id: 'st_0001', kind: 'evil', title: 5, note: 'a\nb', minutes: -4, onclick: 'x' }, { id: 'st_0001', minutes: 5 }, { id: 'st_0002', kind: 'quiz', minutes: '7' }, null, ...Array.from({ length: 40 }, (_, i) => ({ id: `st_x${i}00`, minutes: 1 })),
  ], quiz: [{ id: 'qz_0001', question: 'Q', options: ['a', 'b', 'c', 'd', 'e'], answer: 9 }, { id: 'qz_0002' }], taught: { at: '2026-01-01T00:00:00Z', took: { st_0002: 61.4, st_gone: 5 } } });
  assert.equal(p.kind, 'lesson'); assert.equal(p.title.length, LIMIT.title); assert.ok(!p.title.includes('\u0000')); assert.equal(p.secret, undefined);
  assert.deepEqual([p.at, p.length, p.boardId], ['', 480, null]);
  assert.deepEqual(p.steps[0], { id: 'st_0001', kind: 'teach', title: '', note: 'a\nb', minutes: 1 });
  assert.equal(p.steps[1].minutes, 7); assert.ok(p.steps.length <= LIMIT.steps);
  assert.equal(p.quiz[0].options.length, 4); assert.equal(p.quiz[0].answer, 3); assert.deepEqual(p.quiz[1].options, ['', '']);
  assert.deepEqual(p.taught.took, { st_0002: 61 });
  for (const at of ['2026-02-28T09:30']) assert.equal(cleanPlan({ id: 'pl_ok01', steps: [], at }).at, at);
});

test('the board gets the questions and never which choice is right', () => {
  const p = cleanPlan({ id: 'pl_ok01', steps: [], quiz: [
    { id: 'qz_0001', question: 'What carries pollen?', options: ['Rocks', '', 'Insects'], answer: 2 },
    { id: 'qz_0002', question: 'No choices', options: ['Only one', ''], answer: 0 },
    { id: 'qz_0003', question: 'Right one is empty', options: ['a', 'b', ''], answer: 2 },
  ] });
  assert.equal(quizReady(p).length, 1);
  assert.deepEqual(quizForBoard(p), [{ question: 'What carries pollen?', options: ['Rocks', 'Insects'] }]);
  assert.deepEqual(quizAnswers(p), [{ question: 'What carries pollen?', letter: 'B', answer: 'Insects' }], 'the letter is the one the board shows');
});

test('pictures are kept only as pictures, small, and as many as fit', () => {
  const pic = (n) => `data:image/webp;base64,${'A'.repeat(n)}`, step = (i, x) => ({ id: `st_${i}000`, kind: 'teach', title: 'T', note: '', minutes: 5, ...x });
  const p = cleanPlan({ id: 'pl_ok01', steps: [step(1, { say: 'Look', picture: pic(80) }), step(2, { say: '  ', picture: 'https://example.com/a.png' }), step(3, { picture: 'data:image/svg+xml;base64,AAAA' }), step(4, { picture: `${pic(8)}" onload="x` }), step(5, { picture: pic(LIMIT.picture) })], quiz: [{ id: 'qz_0001', question: 'Q', options: ['a', 'b'], picture: pic(40) }] });
  assert.deepEqual(p.steps.map((s) => [s.say, !!s.picture]), [['Look', true], [undefined, false], [undefined, false], [undefined, false], [undefined, false]]); assert.ok(p.quiz[0].picture);
  const full = cleanPlan({ id: 'pl_ok01', steps: Array.from({ length: 8 }, (_, i) => step(i + 1, { picture: pic(80_000) })) }); assert.ok(picturesIn(full) <= LIMIT.pictures && picturesIn(full) > LIMIT.pictures - 81_000);
  assert.deepEqual(cleanPlan(full), full);
});

test('the cards the class sees: words, or the name; each question; never a note, and the right letter apart', () => {
  const p = cleanPlan({ id: 'pl_ok01', kind: 'lesson', at: '2026-01-05T11:50', steps: [{ id: 'st_1000', kind: 'starter', title: 'Warm up', note: 'SECRET', say: 'Why do bees visit flowers?', minutes: 5 }, { id: 'st_2000', kind: 'quiz', title: 'Quick quiz', note: 'SECRET', minutes: 10 }, { id: 'st_3000', kind: 'wrap', title: '', note: 'SECRET', minutes: 5 }],
    quiz: [{ id: 'qz_0001', question: 'What carries pollen?', options: ['Rocks', '', 'Insects'], answer: 2 }, { id: 'qz_0002', question: 'Unfinished', options: ['', ''], answer: 0 }] });
  const c = cardsOf(p);
  assert.deepEqual(c.map((x) => [x.kicker, x.words, x.options, x.right]), [['Starter', 'Why do bees visit flowers?', [], null], ['Question 01', 'What carries pollen?', ['Rocks', 'Insects'], 'B'], ['Wrap up', 'Wrap up', [], null]]);
  assert.ok(!JSON.stringify(c).includes('SECRET')); assert.equal(cardsOf(p, 'st_2000').length, 1);
  assert.equal(cardsOf({ ...p, quiz: [] }, 'st_2000')[0].words, 'Quick quiz', 'a quiz with no questions yet shows its name');
  assert.deepEqual(startsOf(p), ['11:50', '11:55', '12:05', '12:10']); assert.deepEqual(startsOf({ ...p, at: '' }), ['0:00', '0:05', '0:15', '0:20']);
});

test('two devices: different parts are joined, the same part written twice is not', () => {
  const base = { ...newPlan('lesson', id), title: 'Light', boardId: null, updatedAt: '2026-01-01T00:00:00.000Z' };
  const mine = { ...base, title: 'Light and lenses', updatedAt: '2026-01-01T00:02:00.000Z' }, theirs = { ...base, goal: 'Draw a ray', boardId: 'bb_abcd', taught: { at: '2026-01-01T00:01:00.000Z', took: {} }, updatedAt: '2026-01-01T00:01:00.000Z' };
  const m = mergePlans(base, mine, theirs);
  assert.deepEqual([m.title, m.goal, m.boardId, m.taught.at], ['Light and lenses', 'Draw a ray', 'bb_abcd', '2026-01-01T00:01:00.000Z']);
  assert.equal(mergePlans(base, mine, { ...base, title: 'Optics' }), null);
  assert.equal(mergePlans(base, { ...base, steps: base.steps.slice(1) }, { ...base, steps: base.steps.slice(2) }), null);
  assert.equal(mergePlans(undefined, mine, base), null, 'without the version both began from, nothing is guessed');
  assert.deepEqual(mergePlans(base, { ...base, goal: 'Same' }, { ...base, goal: 'Same' }).goal, 'Same');
  assert.equal(mergePlans(base, { ...mine, boardId: 'bb_mine' }, theirs).boardId, 'bb_mine', 'the later board');
});

test('parts move, and a copy is a plan of its own', () => {
  assert.deepEqual(moveStep(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']); assert.deepEqual(moveStep(['a', 'b', 'c'], 2, -5), ['c', 'a', 'b']);
  const p = { ...newPlan('lesson', id), title: 'Light', at: '2026-01-02T09:00', boardId: 'bb_abcd', taught: { at: '2026-01-02T09:40:00.000Z', took: {} } }, c = duplicatePlan(p, id);
  assert.notEqual(c.id, p.id); assert.equal(c.title, 'Light (copy)'); assert.deepEqual([c.at, c.boardId, c.taught], ['', null, undefined]);
  assert.equal(c.steps.filter((s) => p.steps.some((x) => x.id === s.id)).length, 0);
});

test('the list starts with today and ends with what is past', () => {
  const p = (title, at, updatedAt = '2026-01-01T00:00:00.000Z') => ({ title, at, updatedAt });
  const list = sortPlans([p('past', '2026-03-01T09:00'), p('later', '2026-03-12T09:00'), p('old', '2026-02-01T09:00'), p('none', ''), p('noon', '2026-03-10T12:00'), p('newer', '', '2026-02-01T00:00:00.000Z'), p('early', '2026-03-10T08:00')], '2026-03-10');
  assert.deepEqual(list.map((x) => x.title), ['early', 'noon', 'later', 'newer', 'none', 'past', 'old']);
});

test('a lesson keeps its time by the clock: pause, go back, run over, finish', () => {
  const p = newPlan('lesson', id), [a, b] = p.steps, t = 1_000_000, m = 60_000;
  let r = startRun(p, 'bb_x', t);
  assert.equal(leftOf(r, a, t), 300); assert.equal(leftOf(r, a, t + 2 * m), 180);
  r = pauseRun(r, t + 2 * m); assert.equal(leftOf(r, a, t + 9 * m), 180, 'nothing runs while paused');
  r = pauseRun(r, t + 9 * m); assert.equal(leftOf(r, a, t + 13 * m), -60, 'over, and it did not move on by itself'); assert.equal(r.step, a.id);
  r = goToStep(r, b.id, t + 13 * m); assert.equal(spentOn(r, a.id, t + 50 * m), 6 * m);
  r = goToStep(r, a.id, t + 14 * m); assert.equal(leftOf(r, a, t + 15 * m), -120, 'going back carries on where it was');
  assert.equal(goToStep(r, a.id, t + 20 * m), r, 'the same part is not started again');
  r = goToStep(pauseRun(r, t + 15 * m), b.id, t + 30 * m); assert.ok(r.since, 'moving on while paused starts the next part'); assert.equal(spentOn(r, a.id, t + 40 * m), 7 * m, 'the pause did not count');
  const done = finishRun(p, r, t + 31 * m);
  assert.deepEqual(done.taught.took, { [a.id]: 420, [b.id]: 120 });
  assert.deepEqual(cleanPlan(done), done);
  assert.deepEqual([clockText(300), clockText(9), clockText(0), clockText(-61), clockText(3600)], ['5:00', '0:09', '0:00', '+1:01', '60:00']);
});

test('an approved draft becomes a plan; what is not approved is left out', () => {
  const prep = { kind: 'lesson', minutes: 45, target: { title: 'Lenses', scheduledFor: new Date(2026, 4, 3, 10, 15).toISOString(), groups: ['8A'] }, source: { title: 'Light', groups: [] }, sections: [
    { key: 'objectives', status: 'approved', content: { items: ['Say what a lens does', 'Draw a ray'] } },
    { key: 'plan', status: 'approved', content: { items: [{ minutes: 10, activity: 'Look back' }, { minutes: 35, activity: 'y'.repeat(200) }] } },
    { key: 'quiz', status: 'draft', content: { questions: [{ question: 'Q', options: ['a', 'b'], answer: 1 }] } },
  ] };
  const p = planFromPrep(prep, id);
  assert.deepEqual([p.title, p.group, p.goal, p.length, p.at], ['Lenses', '8A', 'Say what a lens does\nDraw a ray', 45, '2026-05-03T10:15']);
  assert.deepEqual(p.steps.map((s) => s.minutes), [10, 35]); assert.equal(p.steps[1].note.length, 200, 'a long activity is kept whole in the note'); assert.deepEqual(p.quiz, []);
  const m = planFromPrep({ kind: 'agenda', minutes: 30, target: null, source: { title: 'Launch' }, sections: [{ key: 'agenda', status: 'approved', content: { items: [{ minutes: 30, title: 'Budget' }] } }, { key: 'homework', status: 'approved', content: { text: 'Read' } }] }, id);
  assert.deepEqual(m.steps.map((s) => [s.kind, s.title]), [['talk', 'Budget'], ['wrap', 'Homework']]);
  const withQuiz = (activity) => planFromPrep({ kind: 'lesson', minutes: 40, target: null, source: { title: 'Lenses' }, sections: [{ key: 'plan', status: 'approved', content: { items: [{ minutes: 35, activity }] } }, { key: 'quiz', status: 'approved', content: { questions: [{ question: 'Q', options: ['a', 'b'], answer: 1 }] } }] }, id);
  assert.deepEqual(withQuiz('Ray diagrams').steps.map((s) => s.kind), ['teach', 'quiz'], 'its questions have a place in the plan'); assert.deepEqual(withQuiz('Quiz and discussion').steps.map((s) => s.kind), ['quiz']);
  assert.equal(localStamp(new Date(2026, 0, 2, 3, 4)), '2026-01-02T03:04');
});
