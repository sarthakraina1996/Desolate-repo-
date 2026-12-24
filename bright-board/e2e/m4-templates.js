// Templates, cards and actions in the browser. Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m4-templates.js
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium, startServer, teacherPage, memberPage, out } from './harness.js';
import { openTools } from './toolbar.js';

const srv = await startServer('templates');
const step = (t, fn) => srv.step(t, fn);
const browser = await chromium.launch();
const shot = (page, name) => page.screenshot({ path: path.join(out, name) });

try {
  console.log(`Bright Board templates on ${srv.base}`);
  let teacher; const errors = [];
  const cards = () => teacher.locator('.surface [data-block="card"]');
  const card = (t) => cards().filter({ hasText: t }).first();
  const zone = (t) => teacher.locator('.surface [data-block="zone"]').filter({ hasText: t }).first();
  const mid = async (l) => { const b = await l.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const drag = async (from, to) => { await teacher.mouse.move(from.x, from.y); await teacher.mouse.down(); await teacher.mouse.move(to.x, to.y, { steps: 10 }); await teacher.mouse.up(); };
  const within = async (a, b) => { const p = await mid(a), z = await b.boundingBox(); return p.x > z.x && p.x < z.x + z.width && p.y > z.y && p.y < z.y + z.height; };
  const TAB = { Template: 'Insert', 'Sticky note': 'Insert', Actions: '(Class|Meeting)', Homework: 'Class', Timer: '(Activities|Meeting)' };
  const launcher = async (label) => { await (await openTools(teacher, TAB[label])).getByRole('button', { name: label, exact: true }).click(); };
  const useTemplate = async (id, corporate = true) => { await launcher('Template'); if (corporate) await teacher.getByRole('button', { name: 'Meetings' }).click(); await teacher.getByTestId(`template-${id}`).click(); };
  const undo = () => teacher.locator('.dock').getByRole('button', { name: 'Undo' }).click();
  const bar = () => teacher.getByTestId('block-bar');

  await step('The gallery shows lessons and meetings with real previews, and finds by word', async () => {
    ({ page: teacher } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } }));
    srv.page = teacher;
    teacher.setDefaultTimeout(10_000);
    teacher.on('pageerror', (e) => errors.push(e.message));
    await teacher.getByRole('button', { name: /New board/ }).click();
    await teacher.waitForURL(/\/board\//);
    await launcher('Template');
    await teacher.getByTestId('template-optics').waitFor();
    await shot(teacher, 'm4-templates-gallery.png');
    await teacher.getByLabel('Search templates').fill('retail');
    assert.equal(await teacher.locator('.tpl').count(), 1);
    await teacher.getByLabel('Search templates').fill('');
    await teacher.getByRole('button', { name: 'Meetings' }).click();
    await teacher.getByTestId('template-kanban').click();
    await card('Write a task').waitFor();
    assert.equal(await cards().count(), 3);
  });

  await step('Dragging a card to another column restacks both, and one Undo puts it back', async () => {
    const start = await mid(card('Write a task')), second = await mid(card('One card for each task'));
    await drag(start, await mid(zone('Done')));
    assert.ok(await within(card('Write a task'), zone('Done')));
    assert.ok((await mid(card('One card for each task'))).y < second.y - 10, 'the next card moved up');
    await shot(teacher, 'm4-templates-kanban.png');
    await undo();
    assert.ok(Math.abs((await mid(card('Write a task'))).y - start.y) < 1);
  });

  await step('A card is rewritten in place, given an owner, a date, a status and a vote', async () => {
    const p = await mid(card('Write a task'));
    await teacher.mouse.dblclick(p.x, p.y);
    const ed = teacher.locator('textarea.text-editor');
    await ed.fill('Order the display stand from the supplier and confirm the delivery slot');
    await ed.press('Control+Enter');
    const c = card('Order the display');
    await c.waitFor();
    const q = await mid(c);
    await teacher.mouse.click(q.x, q.y);
    await bar().getByRole('button', { name: 'Owner and date' }).click();
    await bar().getByLabel('Owner').fill('Asha Iyer');
    await bar().getByLabel('Due').fill('2026-01-15');
    await bar().getByLabel('Status').selectOption('blocked');
    await bar().getByTestId('card-vote').click();
    const text = await c.textContent();
    for (const t of ['AI', '15 Jan', 'Blocked', '▲ 1']) assert.ok(text.includes(t), `${t} in ${text}`);
    await shot(teacher, 'm4-templates-card.png');
  });

  await step('Actions lists the work, marks what is late, exports it and goes to the card', async () => {
    await teacher.keyboard.press('Escape');
    await launcher('Actions');
    const rows = teacher.getByTestId('action-row');
    await rows.first().waitFor();
    assert.match(await rows.first().textContent(), /Blocked.*Asha Iyer.*15 Jan/);
    assert.equal(await teacher.locator('.action-list .late').count(), 1);
    const [dl] = await Promise.all([teacher.waitForEvent('download'), teacher.getByRole('button', { name: 'Download as CSV' }).click()]);
    assert.match(fs.readFileSync(await dl.path(), 'utf8'), /"Asha Iyer","2026-01-15","Blocked","To do"/);
    await shot(teacher, 'm4-templates-actions.png');
    await rows.first().click();
    await bar().waitFor();
  });

  await step('A second template gets its own page; mind map lines follow and leave with their boxes', async () => {
    await useTemplate('mindmap');
    await card('Main idea').waitFor();
    const links = teacher.locator('.surface [data-block="link"]');
    assert.equal(await links.count(), 6);
    const d = () => links.first().locator('path').first().getAttribute('d');
    const before = await d();
    const p = await mid(card('First branch'));
    await drag(p, { x: p.x + 60, y: p.y + 40 });
    assert.notEqual(await d(), before);
    const m = await mid(card('First branch'));
    await teacher.mouse.click(m.x, m.y);
    await bar().getByRole('button', { name: 'Add a connected box' }).click();
    await card('New box').waitFor();
    assert.equal(await links.count(), 7);
    await bar().getByRole('button', { name: 'Connect to another card' }).click();
    const s = await mid(card('Main idea'));
    await teacher.mouse.click(s.x, s.y);
    await teacher.waitForFunction(() => document.querySelectorAll('.surface [data-block="link"]').length === 8);
    const main = await mid(card('Main idea'));
    await teacher.mouse.click(main.x, main.y);
    await bar().getByRole('button', { name: 'Delete' }).click();
    await teacher.waitForFunction(() => document.querySelectorAll('.surface [data-block="link"]').length === 1);
    await undo();
    assert.equal(await links.count(), 8);
    await shot(teacher, 'm4-templates-mindmap.png');
  });

  await step('Brainstorm notes sort by colour in one step', async () => {
    await useTemplate('brainstorm');
    await teacher.waitForFunction(() => document.querySelectorAll('.surface [data-block="card"]').length === 10);
    await teacher.locator('.surface').first().click({ position: { x: 5, y: 5 } });
    const box = await teacher.locator('.surface').first().boundingBox();
    const cs = await cards().evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
    await drag({ x: Math.max(box.x + 2, Math.min(...cs.map((c) => c[0])) - 12), y: Math.max(box.y + 2, Math.min(...cs.map((c) => c[1])) - 8) }, { x: Math.max(...cs.map((c) => c[2])) + 12, y: Math.max(...cs.map((c) => c[3])) + 12 });
    await bar().getByRole('button', { name: 'Sort by colour' }).click();
    const cols = await cards().evaluateAll((l) => new Set(l.map((e) => `${Math.round(e.getBoundingClientRect().left)}`)).size);
    assert.equal(cols, 5);
    await shot(teacher, 'm4-templates-brainstorm.png');
  });

  await step('The Class 10 lens template and every other template opens without an error', async () => {
    await useTemplate('optics', false);
    await teacher.locator('.surface text', { hasText: 'Image: real, inverted, smaller' }).waitFor();
    await shot(teacher, 'm4-templates-optics.png');
    for (const id of ['swot', 'timeline', 'agenda', 'orgchart', 'process', 'matrix', 'retail', 'training', 'sales', 'raci']) {
      await useTemplate(id);
      await teacher.locator('.surface [data-block]').first().waitFor();
      await shot(teacher, `m4-templates-${id}.png`);
    }
    assert.deepEqual(errors, []);
  });

  await step('The timer counts down and says when time is up; homework becomes a card', async () => {
    await launcher('Timer');
    const t = teacher.getByTestId('board-timer');
    await t.getByRole('button', { name: '1 min', exact: true }).click();
    await t.getByRole('button', { name: 'Start timer' }).click();
    await t.getByText('0:58').waitFor();
    await t.getByRole('button', { name: 'Close timer' }).click();
    await launcher('Homework'); await teacher.getByRole('button', { name: 'Only write it on the board' }).click();
    await card('Homework:').waitFor();
  });

  await step('Cards survive a reload, and the board fits a narrow window', async () => {
    await teacher.waitForTimeout(900);
    await teacher.reload();
    await card('Homework:').waitFor();
    await teacher.setViewportSize({ width: 390, height: 844 });
    await launcher('Template');
    await teacher.getByTestId('template-lesson').waitFor();
    const wide = await teacher.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(wide <= 0, `page is ${wide}px too wide`);
    await shot(teacher, 'm4-templates-narrow.png');
    assert.deepEqual(errors, []);
  });
} catch (e) { console.error(e.message); process.exitCode = 1; } finally {
  await browser.close();
  srv.finish('m4-templates.json');
}
