// Assignments through the screens: a teacher gives work from the board, students do it and hand it in,
// the teacher marks it with a red pen and returns it. Also: nothing private is seen too early, another
// try, work on a PDF, no connection, another device, a narrow window, a keyboard, Corporate.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, startServer, teacherPage, memberPage, out, root } from './harness.js';
import { toolbar, openTools } from './toolbar.js';
import { addDays } from '../shared/calendar.js';
import { localStamp } from '../shared/plans.js';

toolbar.mode = 'simple';
const srv = await startServer('assignments'), browser = await chromium.launch();
const errors = [];
const get = (p, url) => p.evaluate(async (u) => { const r = await fetch(u); return { status: r.status, body: await r.json().catch(() => null) }; }, url);
try {
  const { page } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 1000 }, saveTo: 'organisation' });
  srv.page = page;
  const { page: aarav, ctx: aaravCtx } = await memberPage(srv, browser, { email: 'aarav@e2e.test', displayName: 'Aarav Khan', memberId: 'S-01', group: 'Class 7B', saveTo: 'organisation', viewport: { width: 1280, height: 860 } });
  const { page: zoya } = await memberPage(srv, browser, { email: 'zoya@e2e.test', displayName: 'Zoya Shah', memberId: 'S-02', group: 'Class 7B', viewport: { width: 1180, height: 820 } });
  const { page: kabir } = await memberPage(srv, browser, { email: 'kabir@e2e.test', displayName: 'Kabir Patel', memberId: 'S-03', group: 'Class 7A' });
  for (const p of [page, aarav, zoya, kabir]) { p.setDefaultTimeout(9000); p.on('pageerror', (e) => errors.push(e.message)); }
  const shot = (n, p = page) => p.waitForTimeout(300).then(() => p.screenshot({ path: path.join(out, `m6-assignments-${n}.png`) }));
  const until = async (ok, what) => { for (let i = 0; i < 120; i += 1) { if (await ok()) return; await page.waitForTimeout(100); } throw new Error(`waited for: ${what}`); };
  const dialog = (p = page) => p.getByRole('dialog');
  const draw = async (p, x, y, w = 160, h = 60) => { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + w / 2, y + h, { steps: 5 }); await p.mouse.move(x + w, y, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(150); };
  const strokes = (p) => p.locator('.surface svg.ink > g > path[fill]:not(.live)').count();
  const db = srv.app.locals.db;
  const today = localStamp(new Date()).slice(0, 10);
  const row = (name, p = page) => p.getByTestId('as-person').filter({ hasText: name });
  const pictureOf = async (p) => { const img = p.getByTestId('papers').locator('img').first(); await img.waitFor(); await until(() => img.evaluate((i) => i.complete && i.naturalWidth > 0), 'the picture'); return img; };

  await srv.step('Homework is under B, Class: it gives this page to a class', async () => {
    await page.getByRole('button', { name: 'New board' }).first().click(); await page.locator('.surface').waitFor(); await draw(page, 420, 300); await draw(page, 640, 420);
    await (await openTools(page, 'Class')).getByRole('button', { name: 'Homework' }).click(); await dialog().getByRole('heading', { name: 'Assign work' }).waitFor();
    assert.equal(await dialog().getByRole('button', { name: 'This page' }).getAttribute('aria-pressed'), 'true');
    await dialog().getByLabel('Title').fill('A bee’s journey'); await dialog().getByLabel('What to do').fill('Draw the bee’s journey from flower to flower. Label where pollen moves.');
    await dialog().getByRole('button', { name: /^Class 7B/ }).click(); await dialog().getByLabel('Due').fill(addDays(today, 1)); await dialog().getByLabel('By', { exact: true }).fill('16:30');
    await dialog().getByRole('button', { name: 'Add marking notes for yourself' }).click(); await dialog().getByLabel('Marking notes').fill('Full marks need the arrows.');
    await shot('01-assign'); await dialog().getByRole('button', { name: 'Give to 2 students' }).click();
    await page.getByText('Given to 2 students').first().waitFor(); assert.equal(await strokes(page), 2, 'the lesson carries on as it was');
  });
  await srv.step('“Only write it on the board” still puts a note there', async () => {
    await (await openTools(page, 'Class')).getByRole('button', { name: 'Homework' }).click(); await dialog().getByRole('button', { name: 'Only write it on the board' }).click();
    await dialog().waitFor({ state: 'detached' }); await until(async () => /Homework:/.test(await page.locator('.surface').innerText()), 'the note');
  });
  await srv.step('The student sees it on the start page, and only that class does; the marking notes never leave', async () => {
    await aarav.reload(); const card = aarav.getByTestId('task-card'); await card.waitFor(); assert.match(await card.innerText(), /A bee’s journey[\s\S]*Due tomorrow/); await shot('02-student-home', aarav);
    assert.ok(!JSON.stringify((await get(aarav, '/api/work')).body).includes('arrows'));
    await kabir.getByRole('button', { name: 'My work' }).click(); await kabir.getByText('Nothing to do yet').waitFor(); assert.equal((await get(aarav, '/api/assignments')).status, 403);
    await card.click(); await aarav.getByRole('heading', { name: 'A bee’s journey' }).waitFor(); await shot('03-work', aarav);
  });
  let bee;
  await srv.step('They get their own copy of the teacher’s page, work on it, and hand it in from the board', async () => {
    await aarav.getByRole('button', { name: 'Start on the board' }).click(); await aarav.getByTestId('work-bar').waitFor(); await aarav.locator('.surface').waitFor();
    assert.equal(await strokes(aarav), 2, 'the teacher’s writing came with it'); await draw(aarav, 420, 560, 260, 60); assert.equal(await strokes(aarav), 3); await shot('04-doing', aarav);
    await aarav.evaluate(() => dispatchEvent(new Event('pagehide'))); /* a save already running */ await aarav.getByTestId('work-bar').getByRole('button', { name: 'Hand in' }).click(); await dialog(aarav).getByText('Your board, 1 page').waitFor(); await shot('05-hand-in', aarav);
    await dialog(aarav).getByRole('button', { name: 'Hand in', exact: true }).click(); await aarav.getByText(/^Handed in .*\d/).first().waitFor(); await aarav.getByRole('button', { name: 'Hand in again' }).waitFor();
    bee = (await get(page, '/api/assignments')).body.assignments[0]; assert.deepEqual(bee.counts, { people: 2, in: 1, review: 1, marked: 0 });
  });
  await srv.step('Another student types an answer instead', async () => {
    await zoya.getByRole('button', { name: 'My work' }).click(); await zoya.getByRole('button', { name: /A bee’s journey/ }).click(); await zoya.getByRole('button', { name: 'Type an answer' }).click();
    await zoya.getByLabel('Your answer').fill('The bee drinks nectar and pollen sticks to it.'); await zoya.waitForTimeout(500); await zoya.reload(); await zoya.getByLabel('Your answer').waitFor();
    await until(async () => /nectar/.test(await zoya.getByLabel('Your answer').inputValue()), 'the answer kept'); await zoya.getByRole('button', { name: 'Hand in' }).click();
    await dialog(zoya).getByText('Your typed answer').waitFor(); await dialog(zoya).getByRole('button', { name: 'Hand in', exact: true }).click(); await zoya.getByRole('button', { name: 'Hand in again' }).waitFor();
  });
  await srv.step('The teacher is told there is work to mark, and sees who handed in and what', async () => {
    await page.getByRole('button', { name: 'Bright Board home' }).click(); const card = page.getByTestId('task-card'); await card.waitFor(); assert.match(await card.innerText(), /2 to mark/); await shot('06-teacher-home');
    await card.click(); await page.getByText('2 of 2').waitFor(); await row('Aarav').getByRole('button').click(); await pictureOf(page); await shot('07-marking');
    assert.match(await page.locator('.as-panel').innerText(), /Submission 01/);
  });
  await srv.step('A mark is kept as it is typed, and the student sees nothing of it', async () => {
    await page.getByLabel('Score, out of 10').fill('11'); await page.getByText('The score can be 10 at most.').waitFor(); assert.ok(await page.getByRole('button', { name: 'Return feedback' }).isDisabled());
    await page.getByLabel('Score, out of 10').fill('9'); await page.getByLabel('Feedback').fill('Lovely, clear sequence.'); await page.getByText('Kept as a draft. Only you see it.').waitFor();
    const seen = JSON.stringify((await get(aarav, '/api/work')).body); assert.ok(!seen.includes('Lovely') && !/"score"/.test(seen));
    await page.getByRole('button', { name: 'Your marking notes' }).click(); await page.getByText('Full marks need the arrows.').waitFor();
  });
  await srv.step('Write on it opens a copy with a red pen; Done puts it back with the work', async () => {
    await page.getByRole('button', { name: 'Write on it' }).click(); await page.getByTestId('mark-bar').waitFor(); await page.locator('.surface').waitFor(); assert.equal(await strokes(page), 3);
    await page.waitForTimeout(300); await draw(page, 700, 620, 90, 70); assert.equal(await strokes(page), 4);
    assert.equal((await page.locator('.surface svg.ink > g > path[fill]:not(.live)').last().getAttribute('fill')).toUpperCase(), '#C92026'); await shot('08-red-pen');
    await page.getByTestId('mark-bar').getByRole('button', { name: 'Done' }).click(); await page.getByText('With your writing on it.').waitFor(); assert.equal(await page.getByLabel('Score, out of 10').inputValue(), '9'); await pictureOf(page);
    assert.equal((await get(aarav, `/api/work/${bee.id}/marked`)).status, 404, 'not theirs yet');
    await page.getByRole('button', { name: 'Bright Board home' }).click(); await page.getByRole('heading', { name: /Meera/ }).waitFor(); assert.equal(await page.locator('.board-card').filter({ hasText: 'Aarav' }).count(), 0, 'the copy is not one of the teacher’s boards'); await page.goBack();
  });
  await srv.step('The marking copy is gone from this device once it is with the work', async () => {
    const left = await page.evaluate(async () => { const out = []; for (const { name } of await indexedDB.databases()) { const d = await new Promise((ok) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); }); if (d.objectStoreNames.contains('boards')) out.push(...await new Promise((ok) => { const r = d.transaction('boards').objectStore('boards').getAllKeys(); r.onsuccess = () => ok(r.result); })); d.close(); } return out.flat().map(String); });
    assert.ok(left.length >= 1); assert.equal(left.filter((k) => k.includes('mk_')).length, 0);
  });
  await srv.step('Return feedback sends it, and the next one to mark opens', async () => {
    await page.getByRole('button', { name: 'Return feedback' }).click(); await page.getByText('Returned to Aarav Khan').first().waitFor(); await page.locator('.as-panel').getByRole('heading', { name: 'Zoya Shah' }).waitFor();
    await page.getByText('The bee drinks nectar').waitFor(); assert.match(await row('Aarav').innerText(), /Marked[\s\S]*9 \/ 10/); await shot('09-next');
  });
  await srv.step('The student gets the score, the words and the red pen, on their own board or not', async () => {
    await aarav.getByRole('button', { name: 'My work' }).first().click(); await aarav.getByTestId('work-row').filter({ hasText: '9 / 10' }).click(); await aarav.getByTestId('result').getByText('Lovely, clear sequence.').waitFor(); await pictureOf(aarav); await shot('10-result', aarav);
    assert.equal(await aarav.getByRole('button', { name: /Hand in/ }).count(), 0, 'marked is marked');
    await aarav.getByRole('button', { name: 'See it larger' }).click(); await dialog(aarav).locator('img').waitFor(); await aarav.keyboard.press('Escape');
    await aarav.getByRole('button', { name: 'Keep a copy as a board' }).click(); await aarav.locator('.surface').waitFor(); await until(async () => await strokes(aarav) === 4, 'the marked copy'); assert.equal(await aarav.getByTestId('work-bar').count(), 0);
  });
  await srv.step('Another try: said why, handed in again, and marked by keyboard alone', async () => {
    await page.getByLabel('Ask for another try instead').check(); assert.ok(await page.getByRole('button', { name: 'Ask for another try' }).isDisabled(), 'needs a reason'); await page.getByLabel('What to do differently').fill('Where does the pollen go next?');
    await page.getByRole('button', { name: 'Ask for another try' }).click(); await page.getByText('Asked for another try').waitFor();
    await zoya.getByRole('button', { name: 'My work' }).first().click(); await zoya.getByText('Try again').waitFor(); await zoya.getByRole('button', { name: /A bee’s journey/ }).click(); await zoya.getByText('Where does the pollen go next?').waitFor(); await shot('11-again', zoya);
    await zoya.getByLabel('Your answer').fill('It falls on the next flower, and a seed can form.'); await zoya.getByRole('button', { name: 'Hand in', exact: true }).click(); await dialog(zoya).getByRole('button', { name: 'Hand in', exact: true }).click(); await zoya.getByText(/try 2/).waitFor();
    await page.goto(`${srv.base}/assignment/${bee.id}`); await row('Zoya').getByRole('button').focus(); await page.keyboard.press('Enter'); await page.getByText('a seed can form').waitFor(); assert.match(await page.locator('.as-panel').innerText(), /Submission 02/);
    await page.getByLabel('Score, out of 10').focus(); await page.keyboard.type('8.5'); await page.keyboard.press('Tab'); await page.keyboard.type('Much better.'); await page.getByRole('button', { name: 'Return feedback' }).focus(); await page.keyboard.press('Enter');
    await until(async () => /8\.5 \/ 10/.test(await row('Zoya').innerText()), 'the score'); await page.locator('.as-panel .red-pen').waitFor();
  });
  await srv.step('A PDF, chosen people and a score by part, given from the Assignments page', async () => {
    const chooser = page.waitForEvent('filechooser'); await page.getByRole('button', { name: 'Home', exact: true }).click(); await page.getByRole('button', { name: 'Open a file' }).click(); await (await chooser).setFiles(path.join(root, 'samples', 'Physics textbook.pdf'));
    await page.locator('canvas.pdf-page').waitFor(); await page.getByLabel('Board title').fill('Forces sheet'); await page.waitForTimeout(400); await page.getByRole('button', { name: 'Bright Board home' }).click();
    await page.getByRole('button', { name: 'Lessons', exact: true }).click(); await page.getByRole('button', { name: 'Assignments', exact: true }).click(); await page.getByTestId('assignment-row').waitFor(); await shot('12-list');
    await page.getByRole('button', { name: 'Assign work' }).click(); await dialog().getByLabel('Title').fill('Forces'); await dialog().getByRole('button', { name: /^Class 7B/ }).click(); await dialog().getByRole('button', { name: 'Choose people' }).click(); await dialog().getByLabel('Zoya Shah').uncheck();
    await dialog().getByRole('button', { name: 'One of my boards' }).click(); await dialog().getByRole('combobox', { name: 'Board' }).selectOption({ label: 'Forces sheet' }); await dialog().getByText('Physics textbook.pdf').waitFor();
    await dialog().getByRole('button', { name: 'By part' }).click(); await dialog().getByLabel('Part 1', { exact: true }).fill('Method'); await dialog().getByRole('button', { name: 'Add a part' }).click(); await dialog().getByLabel('Part 2', { exact: true }).fill('Answer'); await dialog().getByLabel('Marks for part 2').fill('3'); await dialog().getByText('8 in all').waitFor();
    await shot('13-parts'); await dialog().getByRole('button', { name: 'Give to 1 student' }).click(); await page.getByRole('heading', { name: 'Forces', exact: true, level: 2 }).waitFor(); assert.equal(await page.getByTestId('as-person').count(), 1);
  });
  await srv.step('Started once, it is done without a connection; handing in waits for one', async () => {
    await aarav.getByRole('button', { name: 'Bright Board home' }).click(); await aarav.getByTestId('task-card').click(); await aarav.getByRole('button', { name: 'Start on the board' }).click(); await aarav.locator('canvas.pdf-page').waitFor();
    await aaravCtx.setOffline(true); const s = aarav.locator('.pane').filter({ has: aarav.locator('canvas.pdf-page') }).locator('.surface'), b = await s.boundingBox(); await draw(aarav, b.x + b.width / 2 - 60, b.y + b.height / 2, 120, 40);
    await aarav.waitForTimeout(300); assert.ok(await aarav.getByTestId('work-bar').getByRole('button', { name: 'Hand in' }).isDisabled()); await aarav.getByTestId('work-bar').getByRole('button', { name: /What to do/ }).click();
    await aarav.getByText('Handing in needs a connection. Your work is safe on this device.').waitFor(); await shot('14-offline', aarav); await aaravCtx.setOffline(false);
    await aarav.getByRole('button', { name: 'Hand in', exact: true }).click(); await dialog(aarav).getByText(/Physics textbook/).waitFor(); await dialog(aarav).getByRole('button', { name: 'Hand in', exact: true }).click(); await aarav.getByRole('button', { name: 'Hand in again' }).waitFor();
  });
  await srv.step('The teacher sees the PDF page with what was written on it, and marks each part', async () => {
    await page.reload(); await page.getByRole('button', { name: 'Start marking' }).click(); const img = await pictureOf(page);
    const red = await img.evaluate(async (i) => { const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return new Set(g.getImageData(0, 0, c.width, c.height).data.filter((_, k) => k % 4 === 0)).size; }); assert.ok(red > 20, 'the page is drawn, not blank');
    await page.getByRole('button', { name: 'Next page' }).first().click(); await page.locator('.paper-turn').getByText(/^2 of/).waitFor(); await page.getByRole('button', { name: 'Page before' }).first().click();
    await page.getByLabel('Method, out of 5').fill('4'); assert.ok(await page.getByRole('button', { name: 'Return feedback' }).isDisabled(), 'every part first'); await page.getByLabel('Answer, out of 3').fill('2.5'); await page.locator('.as-total').getByText('6.5 / 8').waitFor(); await shot('15-pdf');
    await page.getByRole('button', { name: 'Return feedback' }).click(); await until(async () => /6\.5 \/ 8/.test(await row('Aarav').innerText()), 'the total');
  });
  await srv.step('On another device the student finds their own work, not an empty start', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, storageState: { cookies: await aaravCtx.cookies(), origins: [] } }), p = await ctx.newPage(); p.setDefaultTimeout(9000);
    await page.evaluate(async (id) => fetch(`/api/assignments/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-bright-board': '1' }, body: JSON.stringify({ status: 'open' }) }), bee.id);
    const w = (await get(aarav, '/api/work')).body.work.find((x) => x.id === bee.id); await p.goto(`${srv.base}/board/${w.boardId}`);
    for (let i = 0; i < 40 && !(await p.locator('.surface').count()); i += 1) { await p.waitForTimeout(250); if (i % 8 === 7) await p.reload(); }
    await p.locator('.surface').waitFor(); await until(async () => await strokes(p) === 3, 'their three lines'); await ctx.close();
  });
  await srv.step('Marks download as a sheet; closed work takes nothing more', async () => {
    await page.goto(`${srv.base}/assignment/${bee.id}`); await row('Aarav').waitFor(); await page.getByRole('button', { name: 'More' }).click(); const d = page.waitForEvent('download'); await page.getByRole('button', { name: 'Download marks' }).click();
    const csv = fs.readFileSync(await (await d).path(), 'utf8'); assert.match(csv, /Aarav Khan,Class 7B,Marked,.*,No,9,"Lovely, clear sequence\."/); assert.match(csv, /Zoya Shah.*8\.5/);
    await page.getByRole('button', { name: 'More' }).click(); await page.getByRole('button', { name: 'Close', exact: true }).click(); await page.getByText('Closed. Nothing more can be handed in.').first().waitFor();
  });
  await srv.step('In a narrow window: the class, or one student', async () => {
    await page.setViewportSize({ width: 768, height: 1024 }); await row('Aarav').getByRole('button').click(); await page.locator('.as-panel').waitFor(); assert.ok(!(await page.locator('.as-main').isVisible())); await pictureOf(page); await shot('16-narrow');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing runs off the side'); await page.getByRole('button', { name: 'Back to the class' }).click(); await page.locator('.as-main').waitFor(); await shot('17-narrow-class'); await page.setViewportSize({ width: 1440, height: 1000 });
  });
  await srv.step('Deleting says what goes with it, and takes it from the students too', async () => {
    await page.getByRole('button', { name: 'More' }).click(); await page.getByRole('button', { name: 'Delete' }).click(); await dialog().getByText(/2 students handed in/).waitFor(); await dialog().getByRole('button', { name: 'Delete', exact: true }).click(); await page.getByRole('heading', { name: 'Assignments' }).waitFor();
    await until(async () => await page.getByTestId('assignment-row').count() === 1, 'one left'); assert.equal((await get(aarav, `/api/work/${bee.id}`)).status, 404); assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM assignment_submissions WHERE assignment_id = ?').get(bee.id).n), 0);
  });
  await srv.step('In Corporate there is no homework: neither the pages nor the menu', async () => {
    db.prepare("UPDATE users SET workspace = 'both' WHERE email = 'teacher@e2e.test'").run(); await page.goto(srv.base); const sw = page.getByRole('button', { name: 'Education' });
    if (await sw.count()) { await sw.click(); await page.getByRole('button', { name: 'Agendas' }).click(); assert.equal(await page.getByRole('button', { name: 'Assignments', exact: true }).count(), 0); }
  });
  await srv.step('Nothing broke on the way', async () => { assert.deepEqual(errors, []); });
} finally { await browser.close(); srv.finish('m6-assignments-results.json'); process.exit(); }
