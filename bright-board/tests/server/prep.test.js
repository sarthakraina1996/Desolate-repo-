// Reviewing a session and preparing the next one. A scripted stand-in model replaces the real one,
// so these tests check Bright Board's rules, not a model's quality: who can see reviews and drafts,
// that every drafted item cites a source, that owners and due dates are never invented, that a
// timed plan cannot overrun, that a job asked for twice runs once and resumes after a restart, and
// that nothing needs a model to be written by hand.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startServer, makeOwner, makeMember } from '../helpers.js';
import { createPrep, parseDue } from '../../server/services/prep.js';
import { randomId } from '../../server/security.js';

let srv; let model;
let owner; let tara; let tom; let sam; let asha; let other;
let ids = {};
const replies = [];
const seen = [];

before(async () => {
  model = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'scripted-test-model' }] }));
    const parsed = JSON.parse(body);
    seen.push(parsed);
    let next = replies.shift();
    if (typeof next === 'function') next = next(parsed.messages[1].content);
    if (next && next.delay) { await new Promise((r) => setTimeout(r, next.delay)); next = next.reply; }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ model: 'scripted-test-model', choices: [{ message: { role: 'assistant', content: JSON.stringify(next ?? {}) }, finish_reason: 'stop' }] }));
  });
  await new Promise((r) => model.listen(0, '127.0.0.1', r));
  srv = await startServer({ env: { BB_ASTRA_URL: `http://127.0.0.1:${model.address().port}` } });
  ({ c: owner } = await makeOwner(srv, 'prep-org', 'owner@prep.test', 'Olu'));
  let r;
  r = await makeMember(srv, owner, { email: 'tara@prep.test', memberId: 'T-1', role: 'teacher', displayName: 'Tara Iyer', group: '10A' }); tara = r.c; ids.tara = r.id;
  r = await makeMember(srv, owner, { email: 'tom@prep.test', memberId: 'T-2', role: 'teacher', displayName: 'Tom Paul' }); tom = r.c; ids.tom = r.id;
  r = await makeMember(srv, owner, { email: 'sam@prep.test', memberId: 'S-1', role: 'student', displayName: 'Sam Rao', group: '10A' }); sam = r.c; ids.sam = r.id;
  r = await makeMember(srv, owner, { email: 'asha@prep.test', memberId: 'E-1', role: 'teacher', displayName: 'Asha Menon', group: 'Ops' }); asha = r.c; ids.asha = r.id;
  const { c: owner2 } = await makeOwner(srv, 'prep-other', 'owner@other-prep.test', 'Ola');
  ({ c: other } = await makeMember(srv, owner2, { email: 'oscar@other-prep.test', memberId: 'T-9', role: 'teacher', displayName: 'Oscar' }));
});
after(async () => { await srv.close(); await new Promise((r) => model.close(r)); });

const prepSvc = () => srv.app.locals.prep;
const tenantOf = (sessionId) => srv.db.prepare('SELECT tenant_id FROM live_sessions WHERE id = ?').get(sessionId).tenant_id;
function addQuestion(sessionId, text, { answered = false, author = ids.sam, name = 'Sam Rao' } = {}) {
  srv.db.prepare(`INSERT INTO live_messages (id, tenant_id, session_id, author, author_name, author_role, kind, text, approved_at, answered_at, created_at)
                  VALUES (?, ?, ?, ?, ?, 'participant', 'question', ?, ?, ?, ?)`).run(randomId(), tenantOf(sessionId), sessionId, `u:${author}`, name, text, new Date().toISOString(), answered ? new Date().toISOString() : null, new Date().toISOString());
}
function addChat(sessionId, userId, name, text) {
  srv.db.prepare(`INSERT INTO live_messages (id, tenant_id, session_id, author, author_name, author_role, kind, text, created_at) VALUES (?, ?, ?, ?, ?, 'participant', 'public', ?, ?)`)
    .run(randomId(), tenantOf(sessionId), sessionId, `u:${userId}`, name, text, new Date().toISOString());
}
function attend(sessionId, userId) {
  const t = new Date(Date.now() - 30 * 60_000).toISOString();
  srv.db.prepare("INSERT INTO attendance_intervals (id, tenant_id, session_id, user_id, source, joined_at, left_at, last_seen_at) VALUES (?, ?, ?, ?, 'live', ?, ?, ?)")
    .run(randomId(), tenantOf(sessionId), sessionId, userId, t, new Date().toISOString(), t);
}
async function session(c, body) {
  const r = await c.post('/api/live/sessions', body);
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data.session;
}
const tomorrow = (h = 0) => new Date(Date.now() + 864e5 + h * 36e5).toISOString();
// The citation ID the prompt gave a source whose label contains `label`.
const idFor = (prompt, label) => prompt.match(new RegExp(`\\[(s\\d+)\\] \\([^)]*${label}`))?.[1];

let lesson; let next;
test('a host reviews an ended class: facts from the session, nobody else can see it', async () => {
  lesson = await session(tara, { title: 'Optics 10A', kind: 'classroom', audience: 'groups', groups: ['10A'] });
  next = await session(tara, { title: 'Optics 10A', kind: 'classroom', audience: 'groups', groups: ['10A'], scheduledFor: tomorrow() });
  await session(tara, { title: 'Optics 10B', kind: 'classroom', audience: 'groups', groups: ['10B'], scheduledFor: tomorrow(-2) });
  await tara.post(`/api/live/sessions/${lesson.id}/start`);
  addQuestion(lesson.id, 'Why does violet bend more than red?');
  addQuestion(lesson.id, 'What is a normal?', { answered: true });
  const pollId = randomId();
  srv.db.prepare("INSERT INTO live_polls (id, tenant_id, session_id, question, options, status, created_by, created_at) VALUES (?, ?, ?, 'Which bends most?', ?, 'closed', ?, ?)")
    .run(pollId, tenantOf(lesson.id), lesson.id, JSON.stringify(['Red', 'Violet']), ids.tara, new Date().toISOString());
  srv.db.prepare("INSERT INTO live_poll_votes (poll_id, voter, choice, created_at) VALUES (?, ?, 0, ?)").run(pollId, `u:${ids.sam}`, new Date().toISOString());
  attend(lesson.id, ids.sam);

  // Not before it has ended.
  assert.equal((await tara.put(`/api/prep/sessions/${lesson.id}/review`, { data: { notes: 'x' } })).status, 409);
  await tara.post(`/api/live/sessions/${lesson.id}/end`);

  const r = await tara.get(`/api/prep/sessions/${lesson.id}/review`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.facts.openQuestions.map((q) => q.text), ['Why does violet bend more than red?']);
  assert.equal(r.data.facts.answered, 1);
  assert.deepEqual(r.data.facts.polls[0].options, [{ label: 'Red', votes: 1 }, { label: 'Violet', votes: 0 }]);
  assert.equal(r.data.facts.attendance.expected, 1);
  assert.equal(r.data.facts.attendance.totals.absent, 0);
  assert.equal(r.data.next.id, next.id, 'the next session of the same class, not 10B');
  assert.equal(r.data.review.status, 'draft');
  for (const c of [sam, tom, other]) assert.equal((await c.get(`/api/prep/sessions/${lesson.id}/review`)).status, 404);
});

test('Astra drafts the review from the board: only cited items, no student names sent, one job for two asks', async () => {
  const board = [{ label: 'Whiteboard · page 1', text: 'Refraction: light bends at a boundary. Snell’s law n1 sin θ1 = n2 sin θ2. Dispersion: a prism splits white light.' }];
  replies.push((prompt) => ({
    delay: 150,
    reply: {
      covered: [{ text: 'Refraction and Snell’s law n1 sin θ1 = n2 sin θ2', citations: [idFor(prompt, 'Whiteboard')] }, { text: 'Dispersion by a prism', citations: [idFor(prompt, 'Whiteboard')] }],
      homework: { text: 'Exercise 3 on page 40', citations: [] },
      gaps: [{ text: 'Why violet bends more than red', citations: [idFor(prompt, 'not answered')] }],
    },
  }));
  const [a, b] = await Promise.all([
    tara.post(`/api/prep/sessions/${lesson.id}/review/draft`, { sources: board }),
    tara.post(`/api/prep/sessions/${lesson.id}/review/draft`, { sources: board }),
  ]);
  assert.equal(a.status, 200, JSON.stringify(a.data));
  assert.equal(a.data.job.id, b.data.job.id);
  assert.ok(a.data.reused || b.data.reused);
  await prepSvc().idle();
  assert.equal(seen.length, 1, 'the model was asked once');
  const prompt = seen[0].messages[1].content;
  assert.ok(prompt.includes('Why does violet bend more than red?'));
  assert.ok(!prompt.includes('Sam'), 'student names are not sent with class questions');

  const r = (await tara.get(`/api/prep/sessions/${lesson.id}/review`)).data;
  assert.equal(r.job.status, 'done');
  assert.match(r.job.message, /Homework without a source/);
  assert.equal(r.review.draftedByAstra, true);
  assert.deepEqual(r.review.data.covered.map((c) => c.cites), [['Whiteboard · page 1'], ['Whiteboard · page 1']]);
  assert.equal(r.review.data.homework, '');
  assert.equal(srv.db.prepare("SELECT COUNT(*) n FROM astra_jobs WHERE input IS NOT NULL AND status = 'done'").get().n, 0, 'board text is dropped after the job');
});

test('the teacher edits the review and the course outline, then approves it', async () => {
  const ol = await tara.put(`/api/prep/sessions/${lesson.id}/outline`, { items: [{ title: 'Refraction' }, { title: 'Dispersion' }, { title: 'Lenses' }] });
  assert.equal(ol.status, 200);
  const [refr, disp] = ol.data.outline;
  const cur = (await tara.get(`/api/prep/sessions/${lesson.id}/review`)).data.review.data;
  const bad = await tara.put(`/api/prep/sessions/${lesson.id}/review`, { data: { ...cur, covered: [{ text: '' }] } });
  assert.equal(bad.status, 400);
  const saved = await tara.put(`/api/prep/sessions/${lesson.id}/review`, { data: { ...cur, homework: 'Exercise 3, page 40', outlineDone: [refr.id, disp.id, 'not-a-module'] } });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.data.review.data.outlineDone, [refr.id, disp.id]);
  assert.equal((await tom.post(`/api/prep/sessions/${lesson.id}/review/approve`)).status, 404);
  assert.equal((await tara.post(`/api/prep/sessions/${lesson.id}/prepare`)).status, 409, 'the draft needs an approved review');
  const ok = await tara.post(`/api/prep/sessions/${lesson.id}/review/approve`);
  assert.equal(ok.data.review.status, 'approved');
  const r = (await tara.get(`/api/prep/sessions/${lesson.id}/review`)).data;
  assert.deepEqual(r.outline.map((i) => !!i.doneIn), [true, true, false]);
});

let prepId;
test('the next lesson is drafted section by section; a plan that overruns is refused', async () => {
  const p = await tara.post(`/api/prep/sessions/${lesson.id}/prepare`);
  assert.equal(p.status, 200, JSON.stringify(p.data));
  prepId = p.data.prep.id;
  assert.equal(p.data.prep.target.id, next.id);
  assert.deepEqual(p.data.prep.sections.map((s) => s.key), ['objectives', 'plan', 'revision', 'examples', 'diagram', 'quiz', 'homework']);
  assert.equal((await tara.post(`/api/prep/sessions/${lesson.id}/prepare`)).data.prep.id, prepId, 'one draft per session');

  seen.length = 0;
  replies.push((prompt) => ({ items: ['Explain why lenses form images', 'Revisit dispersion'], citations: [idFor(prompt, 'Course outline'), idFor(prompt, 'gaps')] }));
  const g = await tara.post(`/api/prep/drafts/${prepId}/sections/objectives/generate`);
  assert.equal(g.status, 200);
  await prepSvc().idle();
  const prompt = seen[0].messages[1].content;
  assert.ok(prompt.includes('Lenses (remaining)') && prompt.includes('Refraction (done)'));
  let d = (await tara.get(`/api/prep/drafts/${prepId}`)).data.prep;
  const obj = d.sections.find((s) => s.key === 'objectives');
  assert.equal(obj.status, 'draft');
  assert.equal(obj.by, 'astra');
  assert.deepEqual(obj.cites, ['Course outline', 'Last session · gaps']);

  replies.push((pr) => ({ items: [{ minutes: 30, activity: 'Lenses' }, { minutes: 25, activity: 'Practice' }], citations: [idFor(pr, 'Course outline')] }));
  await tara.post(`/api/prep/drafts/${prepId}/sections/plan/generate`);
  await prepSvc().idle();
  d = (await tara.get(`/api/prep/drafts/${prepId}`)).data.prep;
  const plan = d.sections.find((s) => s.key === 'plan');
  assert.equal(plan.status, 'empty');
  assert.equal(plan.job.status, 'failed');
  assert.match(plan.job.message, /runs 55 minutes, longer than 40/);

  // The teacher writes it instead; a person's edit is kept with a warning when it overruns.
  const e = await tara.put(`/api/prep/drafts/${prepId}/sections/plan`, { content: { items: [{ minutes: 10, activity: 'Revision' }, { minutes: 35, activity: 'Lenses' }] } });
  assert.deepEqual(e.data.prep.sections.find((s) => s.key === 'plan').warnings, ['This runs 45 minutes, longer than the 40 planned.']);
  assert.equal((await tara.put(`/api/prep/drafts/${prepId}/sections/quiz`, { content: { title: 'Q', questions: [{ question: 'a?', options: ['x', 'y'], answer: 3 }] } })).status, 400);
  assert.equal((await tara.put(`/api/prep/drafts/${prepId}/sections/diagram`, { content: { title: 'D', layout: 'flow', nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ from: 'a', to: 'z' }] } })).status, 400);
  assert.equal((await tara.put(`/api/prep/drafts/${prepId}/sections/quiz`, { content: { title: 'Check', questions: [{ question: 'Which colour bends most?', options: ['Red', 'Violet'], answer: 1 }] } })).status, 200);
});

test('a draft stays private until approved, then the next session’s co-host can read it', async () => {
  assert.equal((await tara.post(`/api/live/sessions/${next.id}/cohosts`, { userId: ids.tom, on: true })).status, 200);
  assert.equal((await tom.get(`/api/prep/drafts/${prepId}`)).status, 404);
  assert.equal((await sam.get(`/api/prep/drafts/${prepId}`)).status, 404);
  assert.equal((await tom.get('/api/prep/summary')).data.preps[next.id], undefined);
  assert.equal((await tara.post(`/api/prep/drafts/${prepId}/sections/revision/approve`)).status, 409, 'an empty section cannot be approved');
  assert.equal((await tara.post(`/api/prep/drafts/${prepId}/sections/objectives/bogus`)).status, 404);
  for (const k of ['objectives', 'plan', 'quiz']) assert.equal((await tara.post(`/api/prep/drafts/${prepId}/sections/${k}/approve`)).status, 200);
  const early = await tara.post(`/api/prep/drafts/${prepId}/approve`);
  assert.equal(early.status, 409);
  assert.match(early.data.message, /Revision, Worked examples, Diagram, Homework/);
  for (const k of ['revision', 'examples', 'diagram', 'homework']) await tara.post(`/api/prep/drafts/${prepId}/sections/${k}/skip`);
  const ok = await tara.post(`/api/prep/drafts/${prepId}/approve`);
  assert.equal(ok.data.prep.status, 'approved');
  const seenByTom = await tom.get(`/api/prep/drafts/${prepId}`);
  assert.equal(seenByTom.status, 200);
  assert.equal(seenByTom.data.prep.owner, false);
  assert.equal(seenByTom.data.prep.sections.find((s) => s.key === 'quiz').content.questions[0].answer, 1);
  assert.equal((await tom.put(`/api/prep/drafts/${prepId}/sections/quiz`, { content: { title: 'x', questions: [{ question: 'q', options: ['a', 'b'], answer: 0 }] } })).status, 403);
  assert.equal((await tom.get('/api/prep/summary')).data.preps[next.id].status, 'approved');
  // Editing after approval puts it back to draft.
  await tara.post(`/api/prep/drafts/${prepId}/sections/quiz/reopen`);
  assert.equal((await tara.get(`/api/prep/drafts/${prepId}`)).data.prep.status, 'draft');
  assert.equal((await tom.get(`/api/prep/drafts/${prepId}`)).status, 404);
});

test('meeting minutes keep an owner or date only when a participant or exact date is in the cited source', async () => {
  assert.equal(parseDue('24/12/2026'), '2026-12-24');
  assert.equal(parseDue('Dec 24, 2026'), '2026-12-24');
  assert.equal(parseDue('24th December 2026'), '2026-12-24');
  assert.equal(parseDue('31/02/2026'), null);
  assert.equal(parseDue('next week'), null);

  const m = await session(tara, { title: 'Ops weekly', kind: 'meeting', audience: 'groups', groups: ['Ops'] });
  const m2 = await session(tara, { title: 'Ops weekly', kind: 'meeting', audience: 'groups', groups: ['Ops'], scheduledFor: tomorrow() });
  await tara.post(`/api/live/sessions/${m.id}/start`);
  attend(m.id, ids.asha);
  addChat(m.id, ids.asha, 'Asha Menon', 'Asha Menon will send the venue budget by 24/12/2026.');
  addChat(m.id, ids.tara, 'Tara Iyer', 'We agreed to move the launch to January.');
  await tara.post(`/api/live/sessions/${m.id}/end`);

  replies.push((prompt) => {
    const asha1 = idFor(prompt, 'Asha Menon');
    const tara1 = idFor(prompt, 'Tara Iyer');
    return {
      summary: 'Budget and launch date.',
      decisions: [{ text: 'Move the launch to January', citations: [tara1] }],
      actions: [
        { text: 'Send the venue budget', owner: 'Asha Menon', due: '24/12/2026', citations: [asha1] },
        { text: 'Book the hall', owner: 'Ravi', due: 'next week', citations: [tara1] },
        { text: 'Check the launch plan', owner: 'Asha Menon', due: null, citations: [tara1] },
      ],
    };
  });
  const j = await tara.post(`/api/prep/sessions/${m.id}/review/draft`, { sources: [] });
  assert.equal(j.status, 200, JSON.stringify(j.data));
  await prepSvc().idle();
  const r = (await tara.get(`/api/prep/sessions/${m.id}/review`)).data;
  const [a1, a2, a3] = r.review.data.actions;
  assert.deepEqual([a1.ownerId, a1.due], [ids.asha, '2026-12-24']);
  assert.deepEqual([a2.ownerId, a2.due], [null, null], 'not a participant, not a date');
  assert.equal(a3.ownerId, null, 'a participant, but not named in the cited source');
  assert.match(r.job.message, /2 owners were left blank.*1 due date was left blank/);
  assert.deepEqual(r.facts.participants.map((p) => p.name).sort(), ['Asha Menon', 'Tara Iyer']);

  // A person fills the gaps: the owner must be in the organisation.
  const data = { ...r.review.data, actions: r.review.data.actions.map(({ owner, ...a }) => a) };
  data.actions[1] = { ...data.actions[1], ownerId: 'not-a-user' };
  assert.equal((await tara.put(`/api/prep/sessions/${m.id}/review`, { data })).status, 400);
  data.actions[1] = { ...data.actions[1], ownerId: ids.tom, due: '2026-12-01' };
  assert.equal((await tara.put(`/api/prep/sessions/${m.id}/review`, { data })).status, 200);
  await tara.post(`/api/prep/sessions/${m.id}/review/approve`);

  const items = (await tara.get(`/api/prep/sessions/${m.id}/review`)).data.openItems;
  assert.equal(items.length, 4);
  const hall = items.find((i) => i.text === 'Book the hall');
  assert.equal(hall.owner.name, 'Tom Paul');
  assert.equal(hall.overdue, true);

  // The agenda for the next meeting follows up only real open items.
  const p = (await tara.post(`/api/prep/sessions/${m.id}/prepare`)).data.prep;
  assert.equal(p.target.id, m2.id);
  assert.deepEqual(p.sections.map((s) => s.key), ['objectives', 'briefing', 'agenda']);
  seen.length = 0;
  replies.push((prompt) => ({ items: [{ title: 'Venue budget', minutes: 10, refs: [items.find((i) => i.text === 'Send the venue budget').id] }, { title: 'Hall booking (overdue)', minutes: 10, refs: [hall.id] }], citations: [idFor(prompt, 'Open action')] }));
  await tara.post(`/api/prep/drafts/${p.id}/sections/agenda/generate`);
  await prepSvc().idle();
  assert.deepEqual(seen[0].response_format.json_schema.schema.properties.items.items.properties.refs.items.enum.sort(), items.map((i) => i.id).sort());
  const ag = (await tara.get(`/api/prep/drafts/${p.id}`)).data.prep.sections.find((s) => s.key === 'agenda');
  assert.equal(ag.status, 'draft', JSON.stringify(ag.job));
  assert.equal(ag.content.items[1].refs[0], hall.id);
  assert.equal((await tara.put(`/api/prep/drafts/${p.id}/sections/agenda`, { content: { items: [{ title: 'x', minutes: 5, refs: ['made-up'] }] } })).status, 400);

  // Marking an item done takes it off the open list.
  assert.equal((await tara.patch(`/api/prep/items/${hall.id}`, { status: 'done' })).data.item.status, 'done');
  assert.equal((await tara.get(`/api/prep/sessions/${m.id}/review`)).data.openItems.length, 3);
  assert.equal((await other.patch(`/api/prep/items/${hall.id}`, { status: 'open' })).status, 404);
});

test('a job left running when the server stopped runs again on start', async () => {
  const sId = (await session(tara, { title: 'Optics 10A', kind: 'classroom', audience: 'groups', groups: ['10A'] })).id;
  await tara.post(`/api/live/sessions/${sId}/start`);
  await tara.post(`/api/live/sessions/${sId}/end`);
  srv.db.prepare("INSERT INTO astra_jobs (id, tenant_id, owner_id, target, part, status, input, created_at) VALUES (?, ?, ?, ?, 'all', 'running', ?, ?)")
    .run('job-left-over', tenantOf(sId), ids.tara, `review:${sId}`, JSON.stringify({ sources: [{ label: 'Whiteboard · page 1', text: 'Total internal reflection.' }] }), new Date().toISOString());
  replies.push((prompt) => ({ covered: [{ text: 'Total internal reflection', citations: [idFor(prompt, 'Whiteboard')] }], homework: { text: '', citations: [] }, gaps: [] }));
  const L = srv.app.locals;
  const again = createPrep({ db: srv.db, config: srv.config, accounts: L.accounts, storage: L.storage, live: L.live, attendance: L.attendance, astra: L.astra });
  await again.idle();
  assert.equal(srv.db.prepare('SELECT status FROM astra_jobs WHERE id = ?').get('job-left-over').status, 'done');
  assert.equal((await tara.get(`/api/prep/sessions/${sId}/review`)).data.review.data.covered[0].text, 'Total internal reflection');
});

test('without a model everything can still be written by hand', async () => {
  const bare = await startServer();
  try {
    const { c: o } = await makeOwner(bare, 'bare-org', 'owner@bare.test', 'Bo');
    const s = (await o.post('/api/live/sessions', { title: 'Class', kind: 'classroom', audience: 'org' })).data.session;
    await o.post(`/api/live/sessions/${s.id}/start`);
    await o.post(`/api/live/sessions/${s.id}/end`);
    const d = await o.post(`/api/prep/sessions/${s.id}/review/draft`, { sources: [{ label: 'b', text: 'x' }] });
    assert.equal(d.status, 409);
    assert.match(d.data.message, /Write the review yourself/);
    assert.equal((await o.put(`/api/prep/sessions/${s.id}/review`, { data: { covered: [{ text: 'Fractions' }] } })).status, 200);
    await o.post(`/api/prep/sessions/${s.id}/review/approve`);
    const p = (await o.post(`/api/prep/sessions/${s.id}/prepare`)).data;
    assert.equal(p.prep.target, null, 'no next session scheduled yet');
    assert.equal(p.model.state, 'off');
    assert.equal((await o.post(`/api/prep/drafts/${p.prep.id}/sections/homework/generate`)).status, 409);
    assert.equal((await o.put(`/api/prep/drafts/${p.prep.id}/sections/homework`, { content: { text: 'Page 12' } })).status, 200);
    const later = (await o.post('/api/live/sessions', { title: 'Class', kind: 'classroom', audience: 'org', scheduledFor: tomorrow() })).data.session;
    assert.equal((await o.patch(`/api/prep/drafts/${p.prep.id}`, { targetId: later.id })).data.prep.target.id, later.id);
  } finally { await bare.close(); }
});
