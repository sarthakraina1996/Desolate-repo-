// M4 "Prepare the next session" in the browser. A scripted stand-in model (a local HTTP server
// that answers in the chat-completions shape, using only the citation IDs the server's schema
// offers) replaces the real model, so this checks Bright Board itself: the review shows what the
// session recorded, Astra's draft cites the board, the course outline moves on, every section of
// the next lesson is written, edited, approved or skipped, the draft is linked to the schedule,
// and approved sections become ordinary board pages with Undo. The session's question and poll
// are written straight into the database (a student's live socket is covered by e2e/m3-live.js).
// Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m4-prepare.js
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium, startServer, teacherPage, memberPage, out } from './harness.js';
import { randomId } from '../server/security.js';

// ---------- scripted model: answers by the shape of the schema it is given ----------
const calls = [];
const model = http.createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  res.setHeader('content-type', 'application/json');
  if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'scripted-e2e-model' }] }));
  const r = JSON.parse(body);
  calls.push(r);
  const props = r.response_format.json_schema.schema.properties;
  const prompt = r.messages[1].content;
  const cite = (label) => prompt.match(new RegExp(`\\[(s\\d+)\\] \\([^)]*${label}`))?.[1] || prompt.match(/\[(s\d+)\]/)[1];
  let reply;
  if (props.covered) {
    reply = {
      covered: [{ text: 'Refraction: light bends at a boundary', citations: [cite('Whiteboard')] }, { text: 'Snell’s law n₁ sin θ₁ = n₂ sin θ₂', citations: [cite('Whiteboard')] }],
      homework: { text: 'Exercise 3, page 40', citations: [cite('Whiteboard')] },
      gaps: [{ text: 'Why violet bends more than red', citations: [cite('not answered')] }],
    };
  } else if (props.questions) {
    reply = { title: 'Lenses check', questions: [{ question: 'A convex lens makes parallel rays…', options: ['converge', 'diverge'], answer: 0 }, { question: 'Which colour bends most in a prism?', options: ['Red', 'Violet'], answer: 1 }], citations: [cite('gaps')] };
  } else if (props.nodes) {
    reply = { title: 'How a convex lens forms an image', layout: 'flow', nodes: [{ id: 'a', label: 'Parallel rays' }, { id: 'b', label: 'Refract at the lens' }, { id: 'c', label: 'Meet at the focus' }], edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }], citations: [cite('Course outline')] };
  } else if (props.items?.items?.properties?.minutes) {
    reply = { items: [{ minutes: 8, activity: 'Revision: refraction and the open question on violet light' }, { minutes: 20, activity: 'Lenses: convex and concave, ray diagrams' }, { minutes: 10, activity: 'Quiz and discussion' }], citations: [cite('Course outline'), cite('gaps')] };
  } else if (props.items?.items?.properties?.problem) {
    reply = { items: [{ problem: 'Light enters glass (n = 1.5) at 30°. Find the angle of refraction.', solution: 'sin r = sin 30° / 1.5 = 0.333, so r ≈ 19.5°.' }], citations: [cite('covered')] };
  } else if (props.items) {
    reply = { items: ['Explain how a convex lens forms an image', 'Explain why violet light bends more than red'], citations: [cite('Course outline'), cite('gaps')] };
  } else {
    reply = { text: 'Last time: light bends when it crosses a boundary between materials (refraction), following Snell’s law. Violet bends more than red because glass slows violet more.', citations: [cite('covered')] };
  }
  res.end(JSON.stringify({ model: 'scripted-e2e-model', choices: [{ message: { role: 'assistant', content: JSON.stringify(reply) }, finish_reason: 'stop' }] }));
});
await new Promise((r) => model.listen(0, '127.0.0.1', r));

const srv = await startServer('prepare', { BB_ASTRA_URL: `http://127.0.0.1:${model.address().port}` });
const step = (t, fn) => srv.step(t, fn);
const browser = await chromium.launch();
const shot = (page, name) => page.screenshot({ path: path.join(out, name), fullPage: true });
const api = (page, method, url, body) => page.evaluate(async ([m, u, b]) => {
  const r = await fetch(u, { method: m, headers: { 'content-type': 'application/json', 'x-bright-board': '1' }, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, data: await r.json() };
}, [method, url, body]);

try {
  console.log(`Bright Board M4 prepare on ${srv.base}`);
  let teacher; let lesson; let next;
  const errors = [];

  await step('A teacher teaches Optics from a board, then ends the session', async () => {
    ({ page: teacher } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } }));
    srv.page = teacher;
    teacher.on('pageerror', (e) => errors.push(e.message));
    await teacher.getByRole('button', { name: /New board/ }).click();
    await teacher.waitForURL(/\/board\//);
    const boardId = decodeURIComponent(teacher.url().split('/board/')[1]);
    await teacher.locator('.dock').getByRole('button', { name: 'Text', exact: true }).click();
    const b = await teacher.locator('.pane .surface').first().boundingBox();
    await teacher.mouse.click(b.x + 120, b.y + 120);
    await teacher.getByLabel('Text on board').fill('Refraction: light bends at a boundary.\nSnell’s law: n₁ sin θ₁ = n₂ sin θ₂\nHomework: exercise 3, page 40');
    await teacher.keyboard.press('Control+Enter');
    await teacher.waitForTimeout(400);
    lesson = (await api(teacher, 'POST', '/api/live/sessions', { title: 'Optics 10A', kind: 'classroom', audience: 'org', boardId })).data.session;
    next = (await api(teacher, 'POST', '/api/live/sessions', { title: 'Optics 10A', kind: 'classroom', audience: 'org', scheduledFor: new Date(Date.now() + 864e5).toISOString() })).data.session;
    await api(teacher, 'POST', `/api/live/sessions/${lesson.id}/start`);
    const db = srv.app.locals.db;
    const tenant = db.prepare('SELECT tenant_id FROM live_sessions WHERE id = ?').get(lesson.id).tenant_id;
    db.prepare(`INSERT INTO live_messages (id, tenant_id, session_id, author, author_name, author_role, kind, text, approved_at, created_at) VALUES (?, ?, ?, 'u:x', 'A student', 'participant', 'question', 'Why does violet bend more than red?', ?, ?)`).run(randomId(), tenant, lesson.id, new Date().toISOString(), new Date().toISOString());
    const poll = randomId();
    db.prepare("INSERT INTO live_polls (id, tenant_id, session_id, question, options, status, created_by, created_at) VALUES (?, ?, ?, 'Which bends most?', ?, 'closed', 'x', ?)").run(poll, tenant, lesson.id, JSON.stringify(['Red', 'Violet']), new Date().toISOString());
    for (const [v, c] of [['u:a', 1], ['u:b', 1], ['u:c', 0]]) db.prepare('INSERT INTO live_poll_votes (poll_id, voter, choice, created_at) VALUES (?, ?, ?, ?)').run(poll, v, c, new Date().toISOString());
    await api(teacher, 'POST', `/api/live/sessions/${lesson.id}/end`);
  });

  await step('Live sessions offers a review of the ended class showing what it recorded', async () => {
    await teacher.goto(`${srv.base}/live`);
    await teacher.getByTestId('session-review').click();
    await teacher.waitForURL(/\/review\//);
    await teacher.getByTestId('open-questions').getByText('Why does violet bend more than red?').waitFor();
    await teacher.getByText('Which bends most?').waitFor();
    assert.equal(await teacher.getByTestId('review-status').textContent(), 'Not started');
  });

  await step('Astra drafts the review from the board on this device; each item says where it came from', async () => {
    await teacher.getByTestId('review-draft').click();
    await teacher.getByTestId('review-covered').getByText('From: Whiteboard · page 1').first().waitFor({ timeout: 15000 });
    const covered = await teacher.getByTestId('review-covered').locator('input').evaluateAll((els) => els.map((e) => e.value));
    assert.deepEqual(covered, ['Refraction: light bends at a boundary', 'Snell’s law n₁ sin θ₁ = n₂ sin θ₂']);
    assert.equal(await teacher.getByTestId('review-homework').inputValue(), 'Exercise 3, page 40');
    const sent = calls[0].messages[1].content;
    assert.ok(sent.includes('Snell’s law: n₁ sin θ₁ = n₂ sin θ₂') && sent.includes('Why does violet bend more than red?'));
    assert.ok(!sent.includes('A student'), 'no student names in the prompt');
  });

  await step('The teacher adds the course outline, ticks what was done and approves the review', async () => {
    for (const m of ['Refraction', 'Lenses', 'The human eye']) {
      await teacher.getByTestId('outline-new').fill(m);
      await teacher.getByRole('button', { name: 'Add module' }).click();
      await teacher.getByTestId('outline').getByText(m, { exact: true }).waitFor();
    }
    await teacher.getByTestId('outline').getByRole('checkbox', { name: 'Refraction' }).check();
    await teacher.getByTestId('review-approve').click();
    await teacher.getByTestId('review-status').filter({ hasText: 'Approved' }).waitFor();
  });

  await step('The next lesson is drafted section by section, each citing its sources', async () => {
    assert.equal(await teacher.getByTestId('prep-target').inputValue(), next.id, 'the next Optics 10A session is suggested');
    await teacher.getByTestId('prep-start').click();
    await teacher.getByTestId('prep').waitFor();
    await teacher.getByTestId('prep-write-all').click();
    for (const k of ['objectives', 'plan', 'revision', 'examples', 'diagram', 'quiz', 'homework']) {
      await teacher.getByTestId(`section-${k}`).getByTestId('section-status').filter({ hasText: /^Draft$/ }).waitFor({ timeout: 20000 });
    }
    const objectives = await teacher.getByTestId('section-objectives').textContent();
    assert.match(objectives, /Explain how a convex lens forms an image/);
    assert.match(objectives, /Sources: Course outline; Last session · gaps/);
    const lastPrompt = calls.at(-1).messages[1].content;
    assert.ok(lastPrompt.includes('Lenses (remaining)') && lastPrompt.includes('Refraction (done)'));
    assert.match(await teacher.getByTestId('section-plan').textContent(), /0–8 min.*8–28 min.*28–38 min/);
    assert.match(await teacher.getByTestId('section-quiz').textContent(), /Violet ✓/);
    assert.match(await teacher.getByTestId('section-diagram').textContent(), /Parallel rays → Refract at the lens → Meet at the focus/);
  });

  await step('The teacher rewrites the homework, skips the examples, approves the rest and the draft', async () => {
    const hw = teacher.getByTestId('section-homework');
    await hw.getByTestId('section-edit').click();
    await hw.getByTestId('section-text').fill('Draw ray diagrams for a convex lens with the object at 2F and beyond 2F.');
    await hw.getByTestId('section-save').click();
    await hw.getByText('Draw ray diagrams for a convex lens').waitFor();
    await teacher.getByTestId('section-examples').getByTestId('section-skip').click();
    await teacher.getByTestId('section-examples').getByTestId('section-status').filter({ hasText: 'Skipped' }).waitFor();
    for (const k of ['objectives', 'plan', 'revision', 'diagram', 'quiz', 'homework']) {
      await teacher.getByTestId(`section-${k}`).getByTestId('section-approve').click();
      await teacher.getByTestId(`section-${k}`).getByTestId('section-status').filter({ hasText: 'Approved' }).waitFor();
    }
    await teacher.getByTestId('prep-approve').click();
    await teacher.getByTestId('prep-status').filter({ hasText: 'Approved' }).waitFor();
    await teacher.evaluate(() => window.scrollTo(0, 0));
    await shot(teacher, 'm4-prepare.png');
  });

  await step('Approved sections become ordinary board pages for the next session, with Undo', async () => {
    await teacher.getByTestId('prep-board').click();
    await teacher.waitForURL(/\/board\//);
    const astra = teacher.getByRole('complementary', { name: 'Astra' });
    const item = astra.getByTestId('astra-prep');
    await item.getByText('6 approved sections').waitFor();
    assert.equal(await item.getByTestId('astra-proposal').count(), 6);
    const pane = teacher.locator('main.stage');
    const pages = async () => (await pane.locator('.pane-head').textContent()).match(/(\d+) of (\d+)/)?.[2];
    assert.equal(await pages(), '1');
    const objectives = item.getByTestId('astra-proposal').filter({ hasText: 'Prepared section' }).first();
    await objectives.getByTestId('astra-apply').click();
    await pane.locator('svg.ink').getByText('Explain how a convex lens forms an image', { exact: false }).first().waitFor();
    const quiz = item.getByTestId('astra-proposal').filter({ hasText: 'New quiz page' });
    await quiz.getByText('Answer key').waitFor();
    await quiz.getByTestId('astra-apply').click();
    await pane.locator('svg.ink').getByText('Lenses check').waitFor();
    assert.equal(await pages(), '3');
    assert.ok(!(await pane.locator('svg.ink').textContent()).includes('✓'), 'no answer key on the page');
    await shot(teacher, 'm4-prepare-board.png');
    await quiz.getByTestId('astra-undo').click();
    await teacher.waitForFunction(() => /\b2 of 2\b|of 2\b/.test(document.querySelector('.stage .pane-head')?.textContent || ''));
    const s = (await api(teacher, 'GET', `/api/live/sessions/${next.id}`)).data.session;
    assert.equal(s.boardId, decodeURIComponent(teacher.url().split('/board/')[1]), 'the new board is linked to the next session');
  });

  await step('The approved draft becomes a lesson plan: its parts, goal and quiz', async () => {
    await teacher.goBack(); await teacher.getByRole('button', { name: 'Make a lesson plan' }).click();
    await teacher.getByTestId('plan-total').waitFor(); await teacher.getByText('Explain how a convex lens forms an image').first().waitFor();
    assert.ok((await teacher.getByTestId('step').count()) >= 2); await teacher.locator('.step-open').filter({ hasText: /quiz/i }).first().click(); await teacher.waitForTimeout(500); await shot(teacher, 'm6-from-draft.png'); await teacher.getByTestId('class-card').getByText('Question 01').waitFor();
    await shot(teacher, 'm6-from-draft.png');
  });

  await step('Live sessions shows the next class as prepared; a student cannot open the review', async () => {
    await teacher.goto(`${srv.base}/live`);
    await teacher.getByTestId('session-prep').filter({ hasText: 'Lesson ready' }).waitFor();
    const { page: student } = await memberPage(srv, browser, { email: 'ria@e2e.test', displayName: 'Ria Shah', memberId: 'S-0001', role: 'student' });
    await student.goto(`${srv.base}/review/${lesson.id}`);
    await student.getByText('No such session.').waitFor();
    assert.equal((await api(student, 'GET', `/api/prep/drafts/${(await api(teacher, 'GET', `/api/prep/sessions/${lesson.id}/review`)).data.prep.id}`)).status, 404);
    assert.deepEqual(errors, []);
  });
} finally {
  await browser.close();
  model.close();
  srv.finish('m4-prepare.json');
}
