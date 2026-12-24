// The week calendar through its screens: planning by a tap, moving by mouse, by finger and by writing
// the time, what overlaps, live sessions, another display, no connection, a narrow window, a keyboard.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, startServer, teacherPage, out } from './harness.js';
import { toolbar } from './toolbar.js';
import { addDays, mondayOf } from '../shared/calendar.js';
import { localStamp } from '../shared/plans.js';

toolbar.mode = 'simple';
const srv = await startServer('week'), browser = await chromium.launch();
const errors = [];
const api = (p, method, url, body) => p.evaluate(async ([m, u, b]) => { const r = await fetch(u, { method: m, headers: { 'content-type': 'application/json', 'x-bright-board': '1' }, body: JSON.stringify(b) }); return { status: r.status, data: await r.json() }; }, [method, url, body]);
try {
  const { ctx, page } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 1000 }, saveTo: 'organisation' });
  srv.page = page; page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = (n, p = page) => p.waitForTimeout(250).then(() => p.screenshot({ path: path.join(out, `m6-week-${n}.png`) }));
  const until = async (ok, what) => { for (let i = 0; i < 120; i += 1) { if (await ok()) return; await page.waitForTimeout(100); } throw new Error(`waited for: ${what}`); };
  const kept = () => srv.app.locals.db.prepare('SELECT data FROM lesson_plans').all().map((r) => JSON.parse(r.data));
  const at = (title) => kept().find((p) => p.title === title)?.at;
  const today = localStamp(new Date()).slice(0, 10), mon = addDays(mondayOf(today), 7), D = (n) => addDays(mon, n); // next week: no lesson of it is past
  const col = (d, p = page) => p.locator(`.week-col[data-day="${d}"]`);
  // Where a time stands on the screen (hours from 8 to 17 unless something stretched them).
  const spot = async (d, h, p = page) => { const b = await col(d, p).boundingBox(); return { x: b.x + b.width / 2, y: b.y + ((h - 8) / 9) * b.height + 2 }; };
  const block = (t, p = page) => p.locator('.week .ev:not(.ghost)').filter({ hasText: t });
  const dialog = (p = page) => p.getByRole('dialog');

  await srv.step('Lessons opens on this week, with today marked and the time shown', async () => {
    await page.getByRole('button', { name: 'Lessons', exact: true }).click(); await page.getByTestId('week-title').waitFor();
    assert.equal(await page.locator('.week-col').count(), 7); assert.equal(await page.locator('.week-day.today[aria-current=date]').count(), 1);
    await page.getByText('Tap a time to plan a lesson').waitFor(); await shot('01-empty');
  });
  await srv.step('A tap on a free time plans a lesson there; Enter adds it and stays in the week', async () => {
    const before = await page.getByTestId('week-title').textContent(); await page.getByRole('button', { name: 'Week after' }).click(); assert.notEqual(await page.getByTestId('week-title').textContent(), before);
    const s = await spot(D(0), 9); await page.mouse.click(s.x, s.y + 6);
    assert.equal(await dialog().getByLabel('Day').inputValue(), D(0)); assert.equal(await dialog().getByLabel('Time').inputValue(), '09:00');
    await dialog().getByLabel('Title').fill('Pollination'); await dialog().getByLabel('Class').fill('7B'); await shot('02-add'); await page.keyboard.press('Enter');
    await block('Pollination').waitFor(); await until(() => at('Pollination') === `${D(0)}T09:00`, 'the plan on the server');
  });
  await srv.step('A day’s name offers its next free time; two at once stand side by side', async () => {
    const add = async (title, group, time) => { await page.locator('.week-day').first().click(); if (title === 'Seed dispersal') assert.equal(await dialog().getByLabel('Time').inputValue(), '10:00'); await dialog().getByLabel('Title').fill(title); await dialog().getByLabel('Class').fill(group); if (time) await dialog().getByLabel('Time').fill(time); await dialog().getByRole('button', { name: 'Add', exact: true }).click(); await block(title).waitFor(); };
    await add('Seed dispersal', '7A'); await add('Clash', '10B', '09:15');
    const a = await block('Pollination').boundingBox(), b = await block('Clash').boundingBox(); assert.ok(a.x + a.width <= b.x + 1 && a.height >= 48 && b.height >= 48, JSON.stringify([a, b]));
    const colours = await page.locator('.ev[data-testid=week-plan]').evaluateAll((l) => new Set(l.map((e) => getComputedStyle(e).backgroundColor)).size); assert.equal(colours, 3, 'each class has its colour');
  });
  await srv.step('Dragged with a mouse it lands on a quarter of an hour, and Undo puts it back', async () => {
    const b = await block('Clash').boundingBox(), to = await spot(D(2), 11.27);
    await page.mouse.move(b.x + 20, b.y + 4); await page.mouse.down(); await page.mouse.move(b.x + 60, b.y + 40, { steps: 4 }); await page.mouse.move(to.x, to.y, { steps: 6 });
    await page.locator('.ev.ghost').waitFor(); await shot('03-drag'); await page.mouse.up();
    await col(D(2)).locator('.ev').filter({ hasText: 'Clash' }).waitFor(); assert.equal(await dialog().count(), 0, 'a drag is not a tap'); await until(() => at('Clash') === `${D(2)}T11:15`, 'the new time');
    await page.getByRole('button', { name: 'Undo' }).click(); await until(() => at('Clash') === `${D(0)}T09:15`, 'the old time');
  });
  await srv.step('Escape, or a drop outside the week, leaves it where it was', async () => {
    const b = await block('Clash').boundingBox(), to = await spot(D(4), 14);
    await page.mouse.move(b.x + 20, b.y + 10); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 5 }); await page.keyboard.press('Escape'); assert.equal(await page.locator('.ev.ghost').count(), 0); await page.mouse.up();
    await page.mouse.move(b.x + 20, b.y + 10); await page.mouse.down(); await page.mouse.move(300, 60, { steps: 5 }); assert.equal(await page.locator('.ev.ghost').count(), 0); await page.mouse.up(); await page.waitForTimeout(300);
    await col(D(0)).locator('.ev').filter({ hasText: 'Clash' }).waitFor();
    if (await dialog().count()) await page.keyboard.press('Escape');
  });
  await srv.step('Without dragging: a tap opens its card, where the day and time can be written', async () => {
    await block('Clash').click(); assert.equal(await dialog().getByRole('heading').textContent(), 'Clash'); await shot('04-card');
    await dialog().getByLabel('Day').fill(D(3)); await dialog().getByLabel('Time').fill('18:30'); await dialog().getByRole('button', { name: 'Move it' }).click();
    await col(D(3)).locator('.ev').filter({ hasText: 'Clash' }).waitFor(); assert.equal(await page.locator('.week-hours span').count(), 12, 'the evening came into view');
    await block('Clash').click(); await dialog().getByRole('button', { name: 'Remove the day' }).click();
    await page.locator('.week-tray').getByText('Clash').waitFor(); assert.equal(await page.locator('.week-hours span').count(), 9);
  });
  await srv.step('What has no day waits above the week, and is dragged or put into it', async () => {
    const b = await page.locator('.week-tray .ev').boundingBox(), to = await spot(D(1), 10.4);
    await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 8 }); await page.mouse.up();
    await col(D(1)).locator('.ev').filter({ hasText: 'Clash' }).waitFor(); assert.equal(await page.locator('.week-tray').count(), 0);
    await block('Clash').click(); await dialog().getByRole('button', { name: 'Remove the day' }).click(); await page.locator('.week-tray').waitFor();
    const s = await spot(D(4), 13); await page.mouse.click(s.x, s.y + 6); await dialog().getByRole('button', { name: 'Clash · 10B' }).click(); await until(() => at('Clash') === `${D(4)}T13:00`, 'the chosen time');
  });
  await srv.step('Copied to next week it keeps its name and parts, and starts afresh', async () => {
    await block('Pollination').click(); await dialog().getByRole('button', { name: 'Copy to next week' }).click(); await page.getByRole('button', { name: 'Show' }).click();
    await col(D(7)).locator('.ev').filter({ hasText: 'Pollination' }).waitFor(); await until(() => kept().filter((p) => p.title === 'Pollination').length === 2, 'the copy');
    await page.getByRole('button', { name: 'Week before' }).click(); await block('Pollination').waitFor();
  });
  await srv.step('A finger scrolls the page, and after a short rest takes the lesson along', async () => {
    const tctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true, storageState: await ctx.storageState() }), t = await tctx.newPage(); t.setDefaultTimeout(8000); t.on('pageerror', (e) => errors.push(e.message));
    await t.goto(`${srv.base}/lessons`); await t.getByRole('button', { name: 'Week after' }).click(); await block('Seed dispersal', t).waitFor();
    const cdp = await tctx.newCDPSession(t), touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const grip = async () => { const b = await block('Seed dispersal', t).boundingBox(); return { x: b.x + 30, y: b.y + 20 }; };
    let from = await grip(); const top = await t.evaluate(() => scrollY);
    await touch('touchStart', from); for (let i = 1; i <= 6; i += 1) { await touch('touchMove', { x: from.x, y: from.y - i * 20 }); await t.waitForTimeout(16); } await touch('touchEnd'); await t.waitForTimeout(400);
    assert.ok(await t.evaluate(() => scrollY) > top, 'a swipe scrolls'); assert.equal(at('Seed dispersal'), `${D(0)}T10:00`); assert.equal(await dialog(t).count(), 0);
    from = await grip(); const to = await spot(D(2), 12, t), was = await t.evaluate(() => scrollY);
    await touch('touchStart', from); await t.waitForTimeout(450); for (let i = 1; i <= 8; i += 1) { await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y + 20 - from.y) * i) / 8 }); await t.waitForTimeout(16); }
    await t.locator('.ev.ghost').waitFor(); await touch('touchEnd'); await until(() => at('Seed dispersal') === `${D(2)}T12:00`, 'the time under the finger'); assert.equal(await t.evaluate(() => scrollY), was, 'the page held still');
    await t.waitForTimeout(300); await t.touchscreen.tap((await grip()).x, (await grip()).y); await dialog(t).waitFor(); await t.keyboard.press('Escape'); await dialog(t).waitFor({ state: 'hidden' });
    from = await grip(); await touch('touchStart', from); await t.waitForTimeout(900); await touch('touchEnd'); await dialog(t).waitFor(); assert.equal(at('Seed dispersal'), `${D(2)}T12:00`, 'a slow tap opens it and moves nothing'); await tctx.close();
  });
  await srv.step('The first display shows the change, and one made without a connection arrives later', async () => {
    await page.evaluate(() => window.dispatchEvent(new Event('online'))); await col(D(2)).locator('.ev').filter({ hasText: 'Seed dispersal' }).waitFor();
    await ctx.setOffline(true); await block('Seed dispersal').click(); await dialog().getByLabel('Time').fill('13:15'); await dialog().getByRole('button', { name: 'Move it' }).click(); await page.waitForTimeout(300);
    assert.equal(at('Seed dispersal'), `${D(2)}T12:00`); await ctx.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online'))); await until(() => at('Seed dispersal') === `${D(2)}T13:15`, 'the change made offline');
  });
  await srv.step('A planned live session stands in the week, cannot be dragged, and leads to Live', async () => {
    const when = new Date(`${D(3)}T10:30`); const r = await api(page, 'POST', '/api/live/sessions', { title: 'Optics live', kind: 'classroom', audience: 'org', groups: [], scheduledFor: when.toISOString(), settings: {} }); assert.ok(r.status < 300, JSON.stringify(r));
    await page.reload(); const s = page.getByTestId('week-session'); await s.waitFor(); assert.equal(await col(D(3)).getByTestId('week-session').count(), 1, 'the week is remembered, and the session is on its day'); await shot('05-week');
    const b = await s.boundingBox(); await page.mouse.move(b.x + 20, b.y + 10); await page.mouse.down(); await page.mouse.move(b.x - 200, b.y + 90, { steps: 4 }); assert.equal(await page.locator('.ev.ghost').count(), 0); await page.mouse.up();
    await s.click(); await page.getByRole('heading', { name: 'Live sessions' }).waitFor(); await page.goBack(); await s.waitFor();
  });
  await srv.step('By keyboard alone: a day, a new lesson, and its card; focus comes back', async () => {
    await page.locator('.week-day').nth(5).focus(); await page.keyboard.press('Enter'); await dialog().waitFor(); await page.keyboard.type('Science fair'); await page.keyboard.press('Enter'); await until(() => at('Science fair') === `${D(5)}T09:00`, 'the lesson');
    await block('Science fair').focus(); await page.keyboard.press('Enter'); await dialog().waitFor(); await page.keyboard.press('Escape'); await dialog().waitFor({ state: 'detached' });
    assert.match(await page.evaluate(() => document.activeElement.textContent), /Science fair/);
  });
  await srv.step('What is drawn again behind a dialog leaves the field being filled in alone', async () => {
    await page.locator('.week-day').nth(6).click(); await dialog().getByLabel('Class').fill('7'); await page.setViewportSize({ width: 640, height: 900 }); await until(async () => await page.locator('.week-col').count() === 1, 'the week drawn again');
    await page.keyboard.type('C'); assert.equal(await dialog().getByLabel('Class').inputValue(), '7C'); assert.equal(await dialog().getByLabel('Title').inputValue(), ''); await page.keyboard.press('Escape'); await dialog().waitFor({ state: 'detached' });
  });
  await srv.step('In a narrow window one day is shown, and the days above change it', async () => {
    await page.setViewportSize({ width: 640, height: 900 }); await until(async () => await page.locator('.week-col').count() === 1, 'one day');
    await page.locator('.week-day').first().click(); await col(D(0)).locator('.ev').filter({ hasText: 'Pollination' }).waitFor(); assert.deepEqual(await page.locator('.week-day').evaluateAll((l) => l.map((e) => e.getAttribute('aria-pressed'))), ['true', ...Array(6).fill('false')]);
    assert.equal(await page.locator('.week-day').first().evaluate((e) => getComputedStyle(e).color), 'rgb(255, 255, 255)', 'the chosen day looks chosen'); await shot('06-narrow');
    await page.setViewportSize({ width: 1440, height: 1000 }); await until(async () => await page.locator('.week-col').count() === 7, 'the week');
  });
  await srv.step('The list is one press away and is remembered; a lesson starts from the week', async () => {
    await page.getByRole('button', { name: 'List' }).click(); await page.getByTestId('plan-row').first().waitFor(); await page.reload(); await page.getByTestId('plan-row').first().waitFor(); await page.getByRole('button', { name: 'Week', exact: true }).click();
    await block('Pollination').click(); await dialog().getByRole('button', { name: 'Start lesson' }).click(); await page.getByTestId('lesson-bar').waitFor();
  });
  await srv.step('A teacher who writes the address of Admin gets the home page, not a broken one', async () => {
    await page.goto(`${srv.base}/admin`); await page.getByRole('heading', { name: /^Good (morning|afternoon|evening), Meera/ }).waitFor();
  });
  await srv.step('Nothing broke on the way', async () => { assert.deepEqual(errors, []); });
} finally { await browser.close(); srv.finish('m6-week-results.json'); process.exit(); }
