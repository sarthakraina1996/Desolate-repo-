// Class tools, games and ideas, as a teacher uses them: names kept on the device, fair turns, groups put
// on the board, games by touch, by drag and by keys, one's own quiz, and saves that send a file only once.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, startServer, teacherPage, memberPage, out } from './harness.js';
import { toolbar, openTools, goHome } from './toolbar.js';
import { READY } from '../shared/games.js';

toolbar.mode = 'simple';
const srv = await startServer('class');
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] }), errors = [];
const NAMES = ['Aarav Sharma', 'Diya Patel', 'Ishaan Khan', 'Meera Nair', 'Kabir Singh', 'Ananya Rao', 'Zoya Ali'];
try {
  const { page } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/favicon/.test(m.text()) && errors.push(m.text()));
  const btn = (n) => page.getByRole('button', { name: n, exact: true }), card = (k) => page.getByTestId(`card-${k}`), game = page.getByTestId('game');
  const act = async (n) => (await openTools(page, 'Activities')).getByRole('button', { name: n, exact: true }).click();
  const shot = (n) => page.screenshot({ path: path.join(out, `m7-class-${n}.png`) });
  const newBoard = async () => { await btn('New board').click(); await page.locator('.surface').waitFor(); };

  await srv.step('The start page gives ideas for the classes someone teaches, and remembers which', async () => {
    const ideas = page.getByRole('region', { name: 'Ideas for your class' });
    await ideas.locator('.idea').first().waitFor(); const a = await ideas.locator('.idea b').allInnerTexts(); assert.equal(a.length, 5);
    await btn('Classes 1 to 5').click(); const b = await ideas.locator('.idea b').allInnerTexts(); assert.notDeepEqual(a, b); await shot('ideas');
    await page.reload(); await ideas.locator('.idea').first().waitFor(); assert.equal(await btn('Classes 1 to 5').getAttribute('aria-pressed'), 'true');
    const first = await ideas.locator('.idea b').first().innerText(); await ideas.locator('.idea').first().click(); await page.getByTestId('sim').waitFor(); assert.equal(await page.locator('.pane-title').first().innerText(), first);
    await goHome(page); const g = await ideas.locator('.idea b').last().innerText(); await ideas.locator('.idea').last().click(); await game.waitFor(); assert.equal(await page.locator('.pane-title').first().innerText(), g); await goHome(page);
  });
  await srv.step('A class list is pasted once, and stays on this device', async () => {
    await newBoard(); await act('Pick a name'); await btn('Add a class').click();
    await page.getByLabel('Class', { exact: true }).fill('7 B'); await page.getByLabel(/^Names, one/).fill(NAMES.map((n, i) => `${i + 1}. ${n}`).join('\n')); await btn('Save list').click();
    assert.match(await card('names').getByLabel('Class', { exact: true }).locator('option:checked').innerText(), /7 B \(7\)/);
    assert.ok(!JSON.stringify(srv.app.locals.db.prepare('SELECT * FROM audit_events').all()).includes('Ishaan'));
  });
  await srv.step('Everyone gets a turn before anyone gets two; whoever is away is left out', async () => {
    const c = card('names'); await c.getByRole('button', { name: 'Someone away?' }).click(); await c.getByRole('button', { name: 'Zoya Ali' }).click();
    const seen = [];
    for (let i = 0; i < 6; i++) { await c.getByRole('button', { name: i ? 'Next name' : 'Pick a name', exact: true }).click(); await c.getByText(`${i + 1} of 6 had a turn`).waitFor(); seen.push(await c.locator('.cc-big').innerText()); }
    assert.deepEqual([...seen].sort(), NAMES.filter((n) => n !== 'Zoya Ali').sort()); await shot('names');
  });
  await srv.step('A card is moved by its bar, by hand and by keys, and Escape puts it away', async () => {
    const c = card('names'), bar = c.locator('.cc-bar'), a = await c.boundingBox(), b = await bar.boundingBox();
    await page.mouse.move(b.x + 40, b.y + 20); await page.mouse.down(); await page.mouse.move(b.x - 400, b.y + 120, { steps: 5 }); await page.mouse.up();
    const d = await c.boundingBox(); assert.ok(Math.abs(d.x - (a.x - 440)) < 3 && Math.abs(d.y - (a.y + 100)) < 3, JSON.stringify([a, d]));
    await bar.focus(); await page.keyboard.press('ArrowRight'); assert.ok(Math.abs((await c.boundingBox()).x - d.x - 24) < 2); await page.keyboard.press('Escape'); assert.equal(await c.count(), 0);
  });
  await srv.step('Groups are made from the same list and put on the board, one note each', async () => {
    await act('Make groups'); const c = card('groups'); for (let i = 0; i < 2; i++) await c.getByRole('button', { name: 'Number of groups: fewer' }).click();
    await c.getByRole('button', { name: 'Make groups', exact: true }).click(); const g = await c.locator('.cc-groups > div').allInnerTexts();
    assert.equal(g.length, 2); assert.deepEqual(g.flatMap((x) => x.split('\n').slice(1)).sort(), NAMES.filter((n) => n !== 'Zoya Ali').sort());
    await c.getByRole('button', { name: 'Put on the board' }).click(); await page.waitForTimeout(300); await shot('groups');
    await c.getByRole('button', { name: 'Close Make groups' }).click();
  });
  await srv.step('Signs, scores, dice and the noise meter work, side by side', async () => {
    await act('Signs'); await card('signs').getByRole('button', { name: 'Stop' }).click(); assert.match(await card('signs').getByRole('status').innerText(), /Stop and look here/);
    await card('signs').getByRole('button', { name: 'Whisper' }).click(); assert.match(await card('signs').getByRole('status').innerText(), /Quiet voices/);
    await act('Scores'); await card('scores').getByLabel('Name of team 1').fill('Tigers'); for (let i = 0; i < 3; i++) await card('scores').getByRole('button', { name: 'Give Tigers a point' }).click(); await card('scores').getByRole('button', { name: 'Take a point from Tigers' }).click(); assert.equal(await card('scores').locator('output').first().innerText(), '2');
    const [a, b] = await Promise.all([card('signs').boundingBox(), card('scores').boundingBox()]); assert.ok(b.x + b.width <= a.x + 1, 'cards do not cover each other'); await shot('cards');
    await btn('Close Signs').click(); await btn('Close Scores').click(); await act('Scores'); assert.equal(await card('scores').locator('output').first().innerText(), '2', 'the score is still there'); await btn('Close Scores').click();
    await act('Dice'); await card('dice').getByRole('button', { name: '3 dice' }).click(); await card('dice').getByRole('button', { name: 'Roll' }).click(); await card('dice').locator('.cc-sum').waitFor(); const [sum, all] = (await card('dice').locator('.cc-sum').innerText()).split('=').reverse(); assert.equal(all.split('+').reduce((x, y) => x + Number(y), 0), Number(sum));
    await card('dice').getByRole('button', { name: 'Toss a coin' }).click(); assert.match(await card('dice').locator('.cc-coin').innerText(), /Heads|Tails/); await btn('Close Dice').click();
    await act('Noise meter'); await card('noise').getByRole('button', { name: 'Start listening' }).click(); await page.waitForFunction(() => Number(document.querySelector('.cc-meter').getAttribute('aria-valuenow')) > 5); await shot('noise'); await card('noise').getByRole('button', { name: 'Stop listening' }).click(); assert.equal(await card('noise').locator('.cc-noise').innerText(), 'Off'); await btn('Close Noise meter').click();
  });
  await srv.step('The timer counts up as well, and fills the board when asked', async () => {
    await act('Timer'); const t = page.getByTestId('board-timer'); await t.getByRole('button', { name: 'One minute more' }).click(); assert.equal(await t.locator('output').innerText(), '6:00');
    await t.getByRole('button', { name: 'Stopwatch' }).click(); await t.getByRole('button', { name: 'Start stopwatch' }).click(); await t.getByText('0:02').waitFor(); await t.getByRole('button', { name: 'Stop stopwatch' }).click();
    await t.getByRole('button', { name: 'Make it large' }).click(); assert.ok((await t.locator('output').boundingBox()).height > 90); await t.getByRole('button', { name: 'Close timer' }).click();
  });

  const play = async (id) => { await act('Games'); await btn(`Play ${READY.find((r) => r.id === id).title}`).click(); await game.waitFor(); return READY.find((r) => r.id === id).game; };
  const pool = (t) => game.locator('.g-card').getByText(t, { exact: true });
  const drag = async (from, to) => { const a = await from.boundingBox(), b = await to.boundingBox(); await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 }); await page.mouse.up(); };
  await srv.step('Sorting: cards are dragged to their groups; a wrong one comes back', async () => {
    const g = await play('states'); const at = (n) => game.locator('.g-place').nth(n);
    await drag(pool('Ice'), at(2)); assert.equal(await pool('Ice').count(), 1); assert.match(await game.getByRole('status').innerText(), /Ice: not there/);
    for (const [i, x] of g.groups.entries()) for (const t of x.items) await drag(pool(t), at(i));
    assert.match(await game.locator('.g-done').innerText(), /All 12 in place, with 1 miss/); await shot('sort'); await btn('Back').click(); await page.getByRole('heading', { name: 'Ready to play' }).waitFor(); await page.keyboard.press('Escape');
  });
  await srv.step('Pairs, order and gaps are done by touching a card and its place, or from the keyboard', async () => {
    let g = await play('vilom'); for (const [a, b] of g.pairs) { await pool(b).click(); await game.locator('.g-place').filter({ has: page.getByText(a, { exact: true }) }).click(); } assert.match(await game.locator('.g-done').innerText(), /at the first try/); await btn('Back').click(); await page.keyboard.press('Escape');
    g = await play('planets'); for (const [i, t] of g.items.entries()) { await pool(t).focus(); await page.keyboard.press('Enter'); await game.locator('.g-place').nth(i).focus(); await page.keyboard.press('Enter'); } assert.match(await game.locator('.g-done').innerText(), /All 8/); await btn('Back').click(); await page.keyboard.press('Escape');
    g = await play('leaf'); const words = [...g.text.matchAll(/\*([^*]+)\*/g)].map((m) => m[1]); for (const [i, t] of words.entries()) { await pool(t).click(); await game.locator('.g-place').nth(i).click(); } await game.locator('.g-done').waitFor(); await shot('gaps'); await btn('Back').click(); await page.keyboard.press('Escape');
  });
  await srv.step('Cards turn over, one by one and all at once', async () => {
    await play('body'); await game.locator('.g-flip').first().click(); assert.match(await game.locator('.g-flip').first().innerText(), /The heart/); await btn('Turn all').click(); assert.equal(await game.locator('.g-flip.on').count(), 6); await btn('Turn all back').click(); assert.equal(await game.locator('.g-flip.on').count(), 0); await btn('Back').click(); await page.keyboard.press('Escape');
  });
  await srv.step('A teacher writes a quiz, two teams play it, and a miss passes it on', async () => {
    await act('Games'); await page.locator('.g-kind').filter({ hasText: 'Team quiz' }).click(); await btn('Play on the board').click(); await page.getByText('Write at least one question').waitFor();
    await page.getByLabel('Name of the game').fill('Rivers of India'); await page.getByLabel('Question 1', { exact: true }).fill('Which river flows through Varanasi?'); await page.getByLabel('Right answer to question 1').fill('Ganga'); await page.getByLabel('Wrong answer 1 to question 1').fill('Narmada'); await page.getByLabel('Wrong answer 2 to question 1').fill('Kaveri');
    await page.getByLabel('Question 2', { exact: true }).fill('Which river flows west into the Arabian Sea?'); await page.getByLabel('Right answer to question 2').fill('Narmada'); await page.getByLabel('Wrong answer 1 to question 2').fill('Godavari');
    await btn('Play on the board').click(); await btn('2 teams').click(); const opt = (t) => game.locator('.g-option').filter({ hasText: t }), say = game.locator('.g-say');
    assert.match(await say.innerText(), /Blue team, your turn/); await opt('Kaveri').click(); assert.match(await say.innerText(), /Red team may try now/); await opt('Ganga').click(); assert.match(await say.innerText(), /Red team scores/); await shot('quiz');
    await btn('Next question').click(); await opt('Narmada').click(); await btn('See the result').click(); assert.match(await game.locator('.g-done').innerText(), /Red team wins with 2/);
  });
  await srv.step('The game is kept with the board: closed, opened again, and changed', async () => {
    await page.waitForTimeout(2500); await goHome(page); await page.locator('article').getByRole('button').first().click(); await page.locator('.pane').first().waitFor();
    if (!await game.count()) await page.getByRole('button', { name: /Rivers of India/ }).first().click();
    await game.waitFor(); await btn('Change').click(); assert.equal(await page.getByLabel('Right answer to question 1').inputValue(), 'Ganga'); await page.getByLabel('Name of the game').fill('Indian rivers'); await btn('Save and play').click(); await page.getByRole('heading', { name: 'Indian rivers' }).waitFor();
  });
  await srv.step('A word is hidden by touching it', async () => {
    await btn('Back').click(); await page.locator('.g-kind').filter({ hasText: 'Fill the gaps' }).click(); const t = page.getByLabel('Your text'); await t.fill('Water boils at 100 degrees.'); await t.evaluate((e) => e.setSelectionRange(8, 8)); await btn('Hide this word').click(); assert.equal(await t.inputValue(), 'Water *boils* at 100 degrees.');
    await page.keyboard.press('Escape');
  });
  await srv.step('In a narrow window the title keeps its room, and every card can be reached', async () => {
    await play('symbols'); await btn('Start again').waitFor(); await page.setViewportSize({ width: 620, height: 900 }); await btn('Start again').waitFor({ state: 'detached' });
    const t = await page.locator('.pane-title').first().evaluate((e) => [e.scrollWidth, e.clientWidth]); assert.ok(t[0] <= t[1] + 1, String(t));
    const h = await game.evaluate((e) => { const v = e.getBoundingClientRect(); return [...e.querySelectorAll('.g-card')].every((c) => c.getBoundingClientRect().bottom <= v.bottom + 1); }); assert.ok(h, 'cards are in sight'); await shot('narrow');
    await page.setViewportSize({ width: 1440, height: 900 }); await btn('Back').click(); await page.keyboard.press('Escape');
  });
  await srv.step('Hands-on maths: the clock is turned by hand, and Classes narrows the shelf', async () => {
    await (await openTools(page, 'Maths')).getByRole('button', { name: 'Hands-on' }).click(); const box = page.getByRole('dialog'); await box.getByLabel('Classes').selectOption('senior'); assert.equal(await box.getByTestId('sim-clock').count(), 0); await box.getByLabel('Classes').selectOption('primary'); await box.getByTestId('sim-clock').click(); const sim = page.getByTestId('sim'); await sim.waitFor(); await page.waitForTimeout(400);
    const at = await sim.locator('.sim-stage svg').evaluate((e) => { const m = e.getScreenCTM(); return [[526, 300], [330, 500]].map(([x, y]) => { const p = new DOMPoint(x, y).matrixTransform(m); return [p.x, p.y]; }); });
    await page.mouse.move(...at[0]); await page.mouse.down(); await page.mouse.move(...at[1], { steps: 5 }); await page.mouse.up(); assert.match(await sim.locator('.sim-read').innerText(), /Half past three/); await shot('clock');
  });
  await srv.step('Saving while writing sends a file once, not every time', async () => {
    const { page: p } = await memberPage(srv, browser, { email: 'saver@e2e.test', displayName: 'Ravi Kumar', memberId: 'T-0002', role: 'teacher', saveTo: 'organisation' }); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push(e.message));
    let sent = 0; p.on('requestfinished', async (r) => { if (r.method() === 'PUT' && /\/package/.test(r.url())) sent += Number((await r.allHeaders())['content-length'] || 0); });
    await p.getByRole('button', { name: 'New board', exact: true }).click(); await p.locator('.surface').waitFor(); await p.locator('input[type=file][multiple]').setInputFiles('samples/Physics textbook.pdf'); await p.locator('canvas.pdf-page').waitFor();
    const rows = () => srv.app.locals.db.prepare("SELECT v.size_bytes n FROM board_versions v JOIN boards b ON b.id = v.board_id JOIN users u ON u.id = b.owner_id WHERE u.email = 'saver@e2e.test' ORDER BY v.version").all().map((r) => r.n), wait = async (k) => { for (let i = 0; i < 80 && rows().length < k; i++) await p.waitForTimeout(250); return rows(); };
    const book = () => srv.app.locals.db.prepare('SELECT DISTINCT sha256, size_bytes n FROM board_media').all(); await wait(1); for (let i = 0; i < 60 && !book().length; i++) await p.waitForTimeout(250); const [{ n: size }] = book();
    for (let i = 0; i < 40 && sent <= size; i++) await p.waitForTimeout(250); // the browser counts a little after the server has it
    assert.ok(sent > size, `the first saves carry the book: ${sent}`); const from = rows().length, before = sent; const b = await p.locator('.surface').last().boundingBox();
    for (let k = 1; k <= 2; k++) { await p.keyboard.press('p'); await p.mouse.move(b.x + 80, b.y + 100 + 40 * k); await p.mouse.down(); await p.mouse.move(b.x + 220, b.y + 130 + 40 * k, { steps: 8 }); await p.mouse.up(); await wait(from + k); }
    const now = rows(); assert.ok(now.length >= from + 2, `${from} then ${now.length} versions`); assert.ok(sent > before && sent - before < size / 2, `${sent - before} bytes sent for a ${size} byte book`); assert.equal(book().length, 1); assert.ok(now.slice(from).every((n) => n < size / 4), String(now));
    // The same person on another device gets the whole board, book and writing.
    const other = await (await browser.newContext({ storageState: await p.context().storageState(), viewport: { width: 1366, height: 768 } })).newPage(); other.setDefaultTimeout(15000);
    await other.goto(srv.base); await other.locator('article').getByRole('button').first().click(); await other.locator('canvas.pdf-page').waitFor(); console.log(`    ${size} byte book, ${sent - before} bytes for ${now.length - from} later saves`);
  });
  await srv.step('Nothing broke on the way', async () => assert.deepEqual(errors, []));
} catch (e) { const p = browser.contexts()[0]?.pages()[0]; await p?.screenshot({ path: path.join(out, 'm7-class-failure.png') }).catch(() => {}); throw e;
} finally {
  await browser.close(); srv.finish('m7-class-results.json'); process.exit();
}
