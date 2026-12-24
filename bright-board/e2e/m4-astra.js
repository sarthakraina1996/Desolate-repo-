// M4 Astra in the browser. A scripted stand-in model (a local HTTP server that answers in the
// chat-completions shape, choosing only from the citation IDs and panes the server's schema
// offers) replaces the real model, so this checks Bright Board itself: the scope shown before
// asking, passages and citations that lead back to the page, the server dropping an action the
// board cannot take, previews, Add to board and Undo, a quiz whose answer key stays in the panel,
// an editable diagram, the selection scope, and who may use Astra. The real model is measured
// separately by scripts/astra-eval.js.
// Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m4-astra.js
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium, startServer, teacherPage, memberPage, out, root } from './harness.js';

// ---------- scripted model ----------
const calls = [];
const model = http.createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  res.setHeader('content-type', 'application/json');
  if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'scripted-e2e-model' }] }));
  const r = JSON.parse(body);
  calls.push(r);
  const schema = r.response_format.json_schema.schema;
  const ids = schema.properties.citations.items?.enum || [];
  const alts = schema.properties.actions.items ? (schema.properties.actions.items.oneOf || [schema.properties.actions.items]) : [];
  const paneFor = (tool) => alts.find((a) => a.properties.tool.const === tool)?.properties.pane.enum[0];
  const task = r.messages[1].content;
  let reply;
  if (/multiple-choice/.test(task)) {
    reply = { answer: 'Three questions on refraction [c1].', citations: [ids[0]], actions: [{ tool: 'create_quiz', pane: paneFor('create_quiz'), title: 'Refraction check', questions: [
      { question: 'Light going from air into glass bends…', options: ['towards the normal', 'away from the normal'], answer: 0 },
      { question: 'Which has the higher refractive index?', options: ['Water', 'Crown glass'], answer: 1 },
      { question: 'A prism separates white light because…', options: ['each colour refracts differently', 'glass absorbs red'], answer: 0 },
    ] }] };
  } else if (/diagram/.test(task)) {
    reply = { answer: 'A flow of what happens to light [c1].', citations: [ids[0]], actions: [{ tool: 'draw_diagram', pane: paneFor('draw_diagram'), title: 'Light through a prism', layout: 'flow', nodes: [{ id: 'n1', label: 'White light' }, { id: 'n2', label: 'Enters glass' }, { id: 'n3', label: 'Colours refract differently' }, { id: 'n4', label: 'Spectrum' }], edges: [{ from: 'n1', to: 'n2' }, { from: 'n2', to: 'n3' }, { from: 'n3', to: 'n4' }] }] };
  } else {
    const snell = r.messages[1].content.match(/\[(c\d+)\][^\n]*\n[^\n]*Snell/);
    const c = snell ? snell[1] : ids[0];
    reply = { answer: `Light slows down in glass and bends towards the normal [${c}]. Snell's law relates the angles: n₁ sin θ₁ = n₂ sin θ₂ [${c}]. See https://invented.example/optics for more.`, citations: [c], actions: [
      { tool: 'insert_text', pane: paneFor('insert_text'), text: "Snell's law: n₁ sin θ₁ = n₂ sin θ₂", citations: [c] },
      { tool: 'show_file_page', pane: paneFor('show_file_page') || 'pane_x', page: 99 },
    ] };
  }
  res.end(JSON.stringify({ model: 'scripted-e2e-model', choices: [{ message: { role: 'assistant', content: JSON.stringify(reply) }, finish_reason: 'stop' }] }));
});
await new Promise((r) => model.listen(0, '127.0.0.1', r));

const srv = await startServer('astra', { BB_ASTRA_URL: `http://127.0.0.1:${model.address().port}` });
const step = (t, fn) => srv.step(t, fn);
const browser = await chromium.launch();
const shot = (page, name) => page.screenshot({ path: path.join(out, name) });

try {
  console.log(`Bright Board M4 Astra on ${srv.base}`);
  let teacher; let astra;
  const errors = [];
  const pageText = async () => (await teacher.locator('.pane', { hasText: 'Whiteboard' }).first().locator('svg.ink').textContent()).replace(/\s+/g, '');

  await step('A teacher writes on a board and opens notes beside it', async () => {
    ({ page: teacher } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } }));
    srv.page = teacher;
    teacher.on('pageerror', (e) => errors.push(e.message));
    await teacher.getByRole('button', { name: /New board/ }).click();
    await teacher.waitForURL(/\/board\//);
    await teacher.locator('.dock').getByRole('button', { name: 'Text', exact: true }).click();
    const b = await teacher.locator('.pane .surface').first().boundingBox();
    await teacher.mouse.click(b.x + 120, b.y + 120);
    await teacher.getByLabel('Text on board').fill('Refraction: light bends when it changes speed');
    await teacher.keyboard.press('Control+Enter');
    await teacher.getByRole('button', { name: 'More', exact: true }).click(); await teacher.getByRole('button', { name: 'Import' }).click();
    await teacher.locator('input[type=file][accept*=".pdf"]').setInputFiles(path.join(root, 'samples', 'Optics notes.md'));
    await teacher.locator('.pane', { hasText: 'Optics notes.md' }).first().waitFor();
  });

  await step('Astra shows where its model runs and what it will read before anything is asked', async () => {
    await teacher.getByTestId('open-astra').click(); await teacher.getByTestId('astra-change').click();
    astra = teacher.getByRole('complementary', { name: 'Astra' });
    await astra.getByTestId('astra-model').filter({ hasText: 'On this Bright Board server' }).waitFor();
    await teacher.locator('.pane', { hasText: 'Whiteboard' }).first().click({ position: { x: 300, y: 400 } });
    await astra.getByTestId('astra-scope-label').filter({ hasText: 'Whiteboard · page 1' }).waitFor();
    assert.equal(await astra.getByTestId('astra-scope-selection').isDisabled(), true, 'no selection yet');
    await astra.getByTestId('astra-scope-board').click();
    await astra.getByTestId('astra-scope-label').filter({ hasText: 'Whole board' }).waitFor();
  });

  await step('Find needs no model: passages are cited and lead back to their page', async () => {
    await astra.getByTestId('astra-cmd-search').click();
    await astra.getByTestId('astra-prompt').fill('prism dispersion violet');
    await astra.getByTestId('astra-send').click();
    const ans = astra.getByTestId('astra-answer').last();
    await ans.getByText(/Found \d+ matching passage/).waitFor();
    const first = ans.getByTestId('astra-source').first();
    assert.match(await first.textContent(), /Optics notes\.md · Dispersion/);
    assert.equal(calls.length, 0, 'searching did not call the model');
    await first.getByRole('button', { name: /^Show / }).click();
    await teacher.locator('.pane', { hasText: 'Optics notes.md' }).getByText('3 of 3').waitFor();
  });

  await step('An answer cites the notes, drops an invented link and an impossible action, and previews its card', async () => {
    await astra.getByTestId('astra-cmd-ask').click();
    await astra.getByTestId('astra-prompt').fill("What happens to light in glass, and what is Snell's law?");
    await astra.getByTestId('astra-send').click();
    const ans = astra.getByTestId('astra-answer').last();
    await ans.locator('.astra-answer', { hasText: 'bends towards the normal' }).waitFor();
    assert.equal(await ans.locator('[data-testid^="cite-"]').count(), 2);
    assert.ok(!(await ans.textContent()).includes('invented.example'), 'a link not in any source is removed');
    await ans.getByText(/link that did not come from a source was removed/).waitFor();
    await ans.getByText(/has no page 99|no longer fits|cannot take one|not available here/).first().waitFor();
    assert.equal(await ans.getByTestId('astra-proposal').count(), 1, 'only the valid proposal is offered');
    await ans.getByTestId('astra-preview').locator('text', { hasText: 'Snell' }).first().waitFor();
    // The request fenced the sources and narrowed the schema to this board.
    const req = calls.at(-1);
    assert.match(req.messages[1].content, /<sources>[\s\S]*<\/sources>/);
    assert.ok(req.response_format.json_schema.schema.properties.citations.items.enum.length >= 1);
    await shot(teacher, 'm4-astra-answer.png');
    const room = await teacher.evaluate(() => document.querySelector('.astra-body').clientHeight / document.querySelector('.astra-panel').clientHeight);
    assert.ok(room > 0.5, `the answer has only ${Math.round(room * 100)}% of the panel`);
    const change = teacher.getByTestId('astra-change'); await change.click();
    const folded = await teacher.evaluate(() => document.querySelector('.astra-body').clientHeight / document.querySelector('.astra-panel').clientHeight); await change.click();
    assert.ok(folded > 0.6, `with the choices folded, as they are at first, the answer has only ${Math.round(folded * 100)}%`);
  });

  await step('Add to board puts an editable text card on the page, and Undo removes it', async () => {
    const ans = astra.getByTestId('astra-answer').last();
    await ans.getByTestId('astra-apply').click();
    await ans.getByTestId('astra-undo').waitFor();
    assert.ok((await pageText()).includes("Snell'slaw:n₁sinθ₁=n₂sinθ₂"));
    assert.ok((await pageText()).includes('—Sources:Opticsnotes.md'));
    await ans.getByTestId('astra-undo').click();
    await ans.getByTestId('astra-apply').waitFor();
    assert.ok(!(await pageText()).includes("Snell'slaw:n₁"));
    // Citation chips lead to the passage's page.
    await ans.locator('[data-testid^="cite-"]').first().click();
  });

  await step('A quiz becomes a new page; its answer key stays in the panel', async () => {
    await astra.getByTestId('astra-cmd-quiz').click();
    await astra.getByTestId('astra-send').click();
    const ans = astra.getByTestId('astra-answer').last();
    await ans.getByTestId('astra-proposal').getByText('New quiz page').waitFor();
    await ans.getByText('Answer key (only you see this; it is not written on the page)').click();
    await ans.locator('.astra-key li').first().waitFor();
    await ans.getByTestId('astra-apply').click();
    const wb = teacher.locator('.pane', { hasText: 'Whiteboard' }).first();
    await wb.getByText('2 of 2').waitFor();
    const text = await wb.locator('svg.ink').textContent();
    assert.match(text, /Refraction check/);
    assert.match(text, /A\. towards the normal/);
    assert.ok(!/Answer key/i.test(text), 'no answer key on the page');
    await shot(teacher, 'm4-astra-quiz.png');
  });

  await step('A diagram is drawn as editable boxes and arrows on its own page', async () => {
    await astra.getByTestId('astra-cmd-diagram').click();
    await astra.getByTestId('astra-send').click();
    const ans = astra.getByTestId('astra-answer').last();
    await ans.getByTestId('astra-preview').waitFor();
    await ans.getByTestId('astra-apply').click();
    const wb = teacher.locator('.pane', { hasText: 'Whiteboard' }).first();
    await wb.getByText('3 of 3').waitFor();
    const text = await wb.locator('svg.ink').textContent();
    assert.match(text, /Light through a prism/);
    assert.match(text, /Spectrum/);
    assert.ok(await wb.locator('svg.ink path').count() >= 7, 'four boxes and three arrows');
    await shot(teacher, 'm4-astra-diagram.png');
  });

  await step('Selecting board content makes the selection the scope', async () => {
    const wb = teacher.locator('.pane', { hasText: 'Whiteboard' }).first();
    await wb.getByRole('button', { name: 'Previous page' }).click();
    await wb.getByRole('button', { name: 'Previous page' }).click();
    await wb.getByText('1 of 3').waitFor();
    await teacher.locator('.dock').getByRole('button', { name: 'Select', exact: true }).click();
    const t = await wb.locator('svg.ink text', { hasText: 'Refraction' }).first().boundingBox();
    await teacher.mouse.click(t.x + 30, t.y + t.height / 2);
    await astra.getByTestId('astra-scope-label').filter({ hasText: /Selection \(1 item\)/ }).waitFor();
    assert.equal(await astra.getByTestId('astra-scope-selection').getAttribute('aria-checked'), 'true');
    await astra.getByTestId('astra-cmd-search').click();
    await astra.getByTestId('astra-prompt').fill('bends speed');
    await astra.getByTestId('astra-send').click();
    const ans = astra.getByTestId('astra-answer').last();
    await ans.getByText('Found 1 matching passage.').waitFor();
    assert.match(await ans.getByTestId('astra-source').textContent(), /Whiteboard · page 1/);
  });

  await step('Students without Astra see no Astra button; when the organisation turns it off, teachers are told', async () => {
    const { page: student } = await memberPage(srv, browser, { email: 'sam@e2e.test', displayName: 'Sam Roy', memberId: 'S-01' });
    await student.getByRole('button', { name: /New board/ }).click();
    await student.waitForURL(/\/board\//);
    assert.equal(await student.getByTestId('open-astra').count(), 0);
    const owner = srv.app.locals.db.prepare("SELECT tenant_id FROM users WHERE email = 'owner@e2e-school.test'").get();
    srv.app.locals.db.prepare("UPDATE tenant_settings SET data = json_set(data, '$.astra', json('false')) WHERE tenant_id = ?").run(owner.tenant_id);
    if (!srv.app.locals.db.prepare('SELECT 1 FROM tenant_settings WHERE tenant_id = ?').get(owner.tenant_id)) {
      srv.app.locals.db.prepare("INSERT INTO tenant_settings (tenant_id, data, updated_at) VALUES (?, '{\"astra\":false}', datetime('now'))").run(owner.tenant_id);
    }
    await astra.getByRole('button', { name: 'Close Astra' }).click();
    await teacher.getByTestId('open-astra').click();
    await teacher.getByRole('complementary', { name: 'Astra' }).getByText('Your organisation has turned Astra off.').waitFor();
    assert.deepEqual(errors, []);
  });
} finally {
  srv.finish('m4-astra.json');
  await browser.close();
  model.close();
}
