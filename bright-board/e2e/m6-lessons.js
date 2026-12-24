// The lesson planner through its screens: plan, reorder, quiz, teach from it on the board, a reload in
// the middle, no connection, two displays, and what a live class can and cannot see of it.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, startServer, teacherPage, out } from './harness.js';
import { toolbar, openTools, goHome, boardTitle } from './toolbar.js';

toolbar.mode = 'simple';
const srv = await startServer('lessons'), browser = await chromium.launch();
const errors = [];
try {
  const { ctx, page } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 }, saveTo: 'organisation' });
  srv.page = page; page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = (n, p = page) => p.waitForTimeout(250).then(() => p.screenshot({ path: path.join(out, `m6-${n}.png`) }));
  const parts = page.getByTestId('step'), titles = () => page.locator('.step-words b').allTextContents(), total = page.getByTestId('plan-total');
  const kept = () => srv.app.locals.db.prepare('SELECT version, data FROM lesson_plans').all().map((r) => ({ version: r.version, ...JSON.parse(r.data) }));
  const until = async (fn, what) => { for (let i = 0; i < 80; i++) { if (await fn()) return; await page.waitForTimeout(100); } throw new Error(`waited for: ${what}`); };
  const bar = page.getByTestId('lesson-bar'), clock = () => bar.getByRole('timer').innerText();

  await srv.step('A new lesson opens with five timed parts, and the title ready to type', async () => {
    await page.getByRole('button', { name: 'Lessons', exact: true }).click(); await page.getByRole('button', { name: 'List', exact: true }).click(); // this display keeps the list from here on
    await page.getByText('Plan your first lesson').waitFor();
    await page.getByRole('button', { name: 'New lesson', exact: true }).click();
    await parts.nth(4).waitFor();
    assert.deepEqual(await titles(), ['Starter', 'Explain', 'In pairs', 'Quick quiz', 'Wrap up']);
    await page.waitForFunction(() => document.activeElement?.placeholder === 'e.g. Pollination');
    await page.keyboard.type('Pollination');
    await page.getByLabel('Class', { exact: true }).fill('7B'); await page.getByLabel('Subject').fill('Biology');
    await page.getByLabel('Goal').fill('Explain how insects help plants reproduce.');
    const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    await page.getByLabel('Day').fill(day); await page.getByLabel('Time').fill('23:45');
    await page.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('heading', { name: 'Pollination', level: 2 }).waitFor();
    await page.getByText('Today, 11:45').waitFor();
  });
  await srv.step('A part opens to be written: its kind, its minutes, a private note', async () => {
    await parts.nth(1).locator('.step-open').click();
    await page.getByRole('radio', { name: 'Illustrate' }).click();
    assert.equal(await page.getByLabel('Name').inputValue(), 'Illustrate', 'a name nobody changed follows the kind');
    await page.getByLabel('Name').fill('Label a flower');
    await page.getByLabel('Minutes', { exact: true }).last().fill('15');
    await page.getByLabel('Your note').fill('Draw it large. Stamen, stigma, petals.');
    await shot('05-part');
    assert.equal(await total.innerText(), '45 of 40 min');
    await page.getByRole('button', { name: 'Fit to 40 min' }).click(); assert.equal(await total.innerText(), '40 min');
    await page.getByRole('button', { name: 'Undo' }).click(); assert.equal(await total.innerText(), '45 of 40 min');
    await page.getByRole('button', { name: 'Fit to 40 min' }).click();
    await parts.nth(1).getByRole('button', { name: 'Done' }).click();
    await page.getByText('Draw it large').waitFor();
  });
  await srv.step('Parts move by dragging, and by the arrow keys with a spoken place', async () => {
    const grip = (n) => parts.nth(n).locator('.step-grip'), a = await grip(0).boundingBox(), c = await grip(2).boundingBox();
    await page.mouse.move(a.x + 20, a.y + 20); await page.mouse.down(); await page.mouse.move(c.x + 20, c.y + 30, { steps: 14 }); await page.mouse.up();
    assert.deepEqual(await titles(), ['Label a flower', 'In pairs', 'Starter', 'Quick quiz', 'Wrap up']);
    await grip(2).focus(); await page.keyboard.press('ArrowUp'); await page.waitForTimeout(60); await page.keyboard.press('ArrowUp'); await page.waitForTimeout(60);
    assert.deepEqual(await titles(), ['Starter', 'Label a flower', 'In pairs', 'Quick quiz', 'Wrap up']);
    await page.getByText('Starter is now 1 of 5').waitFor({ state: 'attached' });
    assert.match(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), /^Move Starter, 1 of 5/, 'the handle keeps the focus');
    await page.getByRole('button', { name: 'Add a part' }).click(); assert.equal(await parts.count(), 6);
    await page.getByRole('button', { name: 'Remove', exact: true }).click(); assert.equal(await parts.count(), 5);
  });
  await srv.step('The exit quiz is written with its right answers', async () => {
    await page.getByRole('button', { name: /Exit quiz/ }).click();
    const d = page.getByRole('dialog', { name: 'Exit quiz' });
    await d.getByLabel('Question 1', { exact: true }).fill('What carries pollen between flowers?');
    await d.getByLabel('Question 1, choice A').fill('Stones'); await d.getByLabel('Question 1, choice B').fill('Insects');
    await d.getByRole('radio', { name: 'B is right' }).check();
    await shot('06-quiz'); await d.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('button', { name: /Exit quiz.*1 question/ }).waitFor();
    await shot('07-plan');
  });
  await srv.step('It is kept as written, here and on the server, for its owner only', async () => {
    await until(() => kept()[0]?.quiz[0]?.answer === 1, 'the plan on the server');
    await page.reload(); await page.getByRole('heading', { name: 'Pollination', level: 2 }).waitFor(); assert.equal((await titles())[1], 'Label a flower');
    await page.getByRole('button', { name: 'Home', exact: true }).click(); await page.locator('.next-card', { hasText: 'Pollination' }).waitFor(); await shot('08-home');
    await page.getByRole('button', { name: 'Lessons', exact: true }).click(); await page.getByRole('heading', { name: 'Today' }).waitFor(); await shot('09-list');
  });
  await srv.step('Start opens its board; the bar shows the part and its time, and no notes', async () => {
    await page.getByRole('button', { name: 'Start Pollination' }).click();
    await bar.waitFor(); assert.equal(await boardTitle(page), 'Pollination');
    assert.match(await bar.innerText(), /Starter\s+1 of 5/); assert.match(await clock(), /^(5:00|4:5\d)$/);
    assert.equal(await page.getByText('Draw it large').count(), 0);
    await until(() => !!kept()[0].boardId, 'the board linked to the plan');
    await shot('10-teach');
  });
  await srv.step('Next, pause, and a reload: the lesson carries on where it was', async () => {
    await bar.getByRole('button', { name: 'Next: Label a flower' }).click();
    await bar.getByRole('button', { name: 'Pause' }).click();
    const t = await clock(); await page.waitForTimeout(1300); assert.equal(await clock(), t);
    await page.reload(); await bar.waitFor(); assert.match(await bar.innerText(), /Label a flower\s+2 of 5/); assert.equal(await clock(), t);
    await bar.getByRole('button', { name: 'Carry on' }).click(); await until(async () => (await clock()) !== t, 'the clock to run');
  });
  await srv.step('The plan opens beside the board with this part’s note; answers stay shut until asked for', async () => {
    await page.locator('.lesson-now').click();
    const card = page.getByRole('dialog', { name: 'Pollination' }).or(page.locator('.side-card'));
    await card.first().getByText('Draw it large').waitFor();
    await card.first().getByRole('button', { name: /^Quick quiz/ }).click();
    assert.equal(await card.first().getByText('Insects').count(), 0);
    await card.first().getByRole('button', { name: 'Show answers' }).click(); await card.first().getByText('Insects').waitFor(); await shot('11-card');
    await card.first().getByRole('button', { name: 'Put the quiz on the board' }).click();
    const words = await page.locator('.surface svg.ink').first().textContent();
    assert.match(words, /What carries pollen/); assert.match(words, /A\. Stones/); assert.match(words, /B\. Insects/);
    assert.ok(!/answer|correct|right/i.test(words)); await shot('12-board-quiz');
  });
  await srv.step('What the plan holds is not in the board’s own data, which is what a live class is sent', async () => {
    const data = await page.evaluate(async () => {
      const db = await new Promise((ok, no) => { const r = indexedDB.open((window.__n = 'bright-board')); r.onsuccess = () => ok(r.result); r.onerror = no; });
      const all = [];
      for (const s of db.objectStoreNames) if (s !== 'kv') all.push(...await new Promise((ok) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result); }));
      return JSON.stringify(all);
    });
    assert.match(data, /What carries pollen/, 'the board was read'); assert.ok(!data.includes('Draw it large') && !data.includes('"answer"'));
  });
  await srv.step('Time runs over in red without moving on, and Finish keeps what each part took', async () => {
    await page.clock.install(); await page.clock.fastForward(6 * 60_000);
    await until(async () => /^\+/.test(await clock()), 'over time'); assert.match(await bar.innerText(), /Quick quiz/); await shot('13-over');
    await bar.getByRole('button', { name: 'Next: Wrap up' }).click(); await bar.getByRole('button', { name: 'Finish' }).click();
    await page.locator('.toast', { hasText: 'Lesson finished' }).waitFor(); assert.equal(await bar.count(), 0);
    await page.clock.resume();
    await goHome(page); await page.getByRole('button', { name: 'Lessons', exact: true }).click(); await page.getByRole('button', { name: /^Pollination/ }).click();
    await page.getByText(/^took 6:/).waitFor(); await shot('14-taught');
  });
  await srv.step('On an open board, B → Class → Lesson plan starts one there', async () => {
    await page.getByRole('button', { name: 'Home', exact: true }).click(); await page.getByRole('button', { name: 'New board' }).click(); await page.locator('.surface').waitFor();
    await (await openTools(page, 'Class')).getByRole('button', { name: 'Lesson plan' }).click();
    await page.getByRole('dialog', { name: 'Lesson plans' }).getByRole('button', { name: /Pollination/ }).click(); await bar.waitFor();
    // On dark paper the bar is dark too, and its words are light.
    await (await openTools(page, 'Board')).getByRole('button', { name: /^Background/ }).click(); await page.getByRole('radio', { name: 'Midnight' }).click();
    const [over, under] = [await bar.boundingBox(), await page.locator('.side-card').boundingBox()]; assert.ok(under.y >= over.y + over.height, 'the panel opens under the lesson bar');
    await page.getByRole('button', { name: 'Close board background' }).click(); await page.waitForTimeout(300);
    const light = await page.locator('.lesson-words b').evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e.closest('.lesson-bar')).backgroundColor].map((c) => c.match(/[\d.]+/g).slice(0, 3).reduce((n, v) => n + Number(v), 0)));
    assert.ok(light[0] > 700 && light[1] < 250, `${light}`); await page.screenshot({ path: path.join(out, 'm6-dark-lesson.png') });
    await page.locator('.lesson-now').click(); await page.getByRole('button', { name: 'Stop without keeping the times' }).click(); assert.equal(await bar.count(), 0);
    await goHome(page);
  });

  // ---------- without a connection, and on two displays ----------
  const second = await browser.newContext({ viewport: { width: 1280, height: 800 }, storageState: await ctx.storageState() }), p2 = await second.newPage();
  p2.setDefaultTimeout(8000); p2.on('pageerror', (e) => errors.push(e.message));
  await srv.step('Another display signed in as the same person has the plan', async () => {
    await p2.goto(`${srv.base}/lessons`); await p2.getByRole('button', { name: 'List', exact: true }).click(); await p2.getByRole('button', { name: /^Pollination/ }).click();
    await p2.getByRole('heading', { name: 'Pollination', level: 2 }).waitFor(); assert.equal((await p2.locator('.step-words b').allTextContents())[1], 'Label a flower');
  });
  const rename = async (p, title) => { await p.getByRole('button', { name: 'Edit', exact: true }).click(); await p.getByLabel('Title').fill(title); await p.getByRole('button', { name: 'Done' }).click(); };
  await srv.step('Two displays change different parts of a plan offline: it is one plan with both', async () => {
    await page.getByRole('button', { name: 'Lessons', exact: true }).click(); await page.getByRole('button', { name: /^Pollination/ }).click(); await page.getByRole('heading', { name: 'Pollination', level: 2 }).waitFor();
    await ctx.setOffline(true);
    await parts.nth(2).locator('.step-open').click(); await page.getByLabel('Your note').fill('Swap partners halfway.'); await parts.nth(2).getByRole('button', { name: 'Done' }).click(); await page.waitForTimeout(700);
    await p2.getByRole('button', { name: 'Edit', exact: true }).click(); await p2.getByLabel('Goal').fill('Say how a bee helps a flower.'); await p2.getByRole('button', { name: 'Done' }).click();
    await until(() => kept().some((p) => /bee/.test(p.goal)), 'the first save');
    await ctx.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await until(() => kept().some((p) => /bee/.test(p.goal) && p.steps[2].note), 'both changes together'); assert.equal(kept().length, 1);
    await page.getByText('Say how a bee helps a flower.').waitFor();
    await p2.reload(); await p2.getByText('Swap partners halfway.').waitFor();
  });
  await srv.step('A change that arrives while someone is typing is joined, not written over', async () => {
    await p2.getByRole('button', { name: 'Edit', exact: true }).click(); await p2.getByLabel('Subject').fill('Plants'); await until(() => kept()[0].subject === 'Plants', 'the other display’s save');
    await page.getByRole('button', { name: 'Edit', exact: true }).click(); const title = page.getByLabel('Title'); await title.focus(); await page.keyboard.press('End');
    await page.keyboard.type(' '); await page.evaluate(() => window.dispatchEvent(new Event('online')));
    for (const c of 'and bees') { await page.keyboard.type(c); await page.waitForTimeout(120); }
    await until(() => kept()[0].title === 'Pollination and bees', 'the typed title'); assert.equal(kept()[0].subject, 'Plants'); assert.equal(kept().length, 1);
    await title.fill('Pollination'); await page.getByRole('button', { name: 'Done' }).click(); await until(() => kept()[0].title === 'Pollination', 'the title back');
    await p2.reload(); await p2.getByRole('heading', { name: 'Pollination', level: 2 }).waitFor();
  });
  await srv.step('The same thing written on both, one of them offline: both are there afterwards', async () => {
    await ctx.setOffline(true);
    await rename(page, 'Pollination at home'); await page.waitForTimeout(700);
    await rename(p2, 'Pollination in school'); await until(() => kept().some((p) => p.title === 'Pollination in school'), 'the first save');
    await ctx.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await until(() => kept().length === 2, 'both on the server');
    assert.deepEqual(kept().map((p) => p.title).sort(), ['Pollination at home (this device)', 'Pollination in school']);
    await page.getByRole('button', { name: 'Lessons', exact: true }).first().click(); await page.getByRole('button', { name: /^Pollination in school/ }).waitFor(); await page.getByRole('button', { name: /^Pollination at home/ }).waitFor();
  });
  await srv.step('Deleted offline, it goes everywhere once connected', async () => {
    await ctx.setOffline(true);
    await page.getByRole('button', { name: /^Pollination at home/ }).click(); await page.getByRole('button', { name: 'More', exact: true }).click(); await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click(); await page.getByRole('button', { name: /^Pollination in school/ }).waitFor();
    assert.equal(await page.getByRole('button', { name: /^Pollination at home/ }).count(), 0);
    await ctx.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await until(() => kept().length === 1, 'gone from the server');
  });
  await srv.step('In a corporate workspace the same planner makes agendas', async () => {
    const db = srv.app.locals.db; db.prepare("UPDATE tenants SET kind = 'corporate'").run(); db.prepare("UPDATE users SET profile = json_set(profile, '$.workspace', 'corporate'), workspace = 'corporate' WHERE email = 'teacher@e2e.test'").run();
    await p2.goto(srv.base); await p2.getByRole('button', { name: 'Agendas', exact: true }).click(); assert.equal(await p2.getByTestId('plan-row').count(), 0, 'lessons are not among them');
    await p2.getByRole('button', { name: 'New agenda' }).click(); await p2.getByTestId('step').nth(4).waitFor();
    assert.deepEqual(await p2.locator('.step-words b').allTextContents(), ['Welcome', 'Last time', 'Discuss', 'Decide', 'Next steps']); await shot('15-agenda', p2);
    await p2.getByRole('button', { name: 'Start meeting' }).click(); await p2.getByTestId('lesson-bar').waitFor();
    assert.deepEqual((await (await openTools(p2, 'Meeting')).locator('.tool').allInnerTexts()).slice(0, 2), ['Agenda', 'Timer']);
  });
  await srv.step('Nothing broke on the way', async () => { assert.deepEqual(errors, []); });
  await second.close(); await ctx.close();
} finally { await browser.close(); srv.finish('m6-lessons-results.json'); process.exit(); }
