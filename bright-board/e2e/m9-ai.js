// The built-in AI in Astra, on a server with no model connected: a sentence in English, Hinglish or Hindi
// opens the right tool, works out a sum, says what a school word means, and makes a summary or a quiz from
// what is on the page. What it does not understand it says, and it never records, sends or deletes by itself.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, startServer, teacherPage, out } from './harness.js';
import { toolbar, openTools } from './toolbar.js';

toolbar.mode = 'simple';
const srv = await startServer('ai'), browser = await chromium.launch(), errors = [];
try {
  const { ctx, page } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } });
  srv.page = page; page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && /unique "key"|Invalid|NaN|Content Security/.test(m.text()) && errors.push(m.text().slice(0, 200)));
  const asked = []; page.on('request', (r) => { if (/\/api\/astra\/ask/.test(r.url())) asked.push(r.postData()); });
  const away = []; ctx.on('request', (r) => { if (!/^(http:\/\/(localhost|127\.0\.0\.1)|data:|blob:)/.test(r.url())) away.push(r.url()); });
  const btn = (name) => page.getByRole('button', { name, exact: true });
  const panel = page.locator('.astra-panel'), told = panel.getByTestId('astra-told').last(), ans = panel.getByTestId('astra-answer').last();
  const open = async () => { if (!(await panel.count())) { await openTools(page, 'Astra'); await btn('Ask Astra').click(); await panel.waitFor(); } };
  const say = async (words) => { await open(); const n = await panel.locator('.astra-item').count(); await panel.getByTestId('astra-prompt').fill(words); await panel.getByTestId('astra-send').click(); await page.waitForFunction((k) => document.querySelectorAll('.astra-panel .astra-item').length > k, n).catch(() => {}); };
  const shot = async (n) => { await page.waitForTimeout(350); await page.screenshot({ path: path.join(out, `m9-ai-${n}.png`) }); };
  const did = async (re) => { await told.filter({ hasText: re }).waitFor(); assert.equal(await told.getAttribute('data-ok'), 'yes'); };

  await srv.step('The panel says what to do, and that the built-in AI is there without a model', async () => {
    await btn('New board').click(); await page.locator('.surface').waitFor();
    await open();
    await panel.getByTestId('astra-model').filter({ hasText: 'Built-in AI' }).waitFor();
    assert.equal(await panel.getByRole('group', { name: 'Try one of these' }).getByRole('button').count(), 6);
    await shot('start');
  });
  await srv.step('"Start a five minute timer" starts it, and closing it in words puts it away', async () => {
    await say('start a five minute timer'); await did(/timer is running/);
    const t = page.getByTestId('board-timer'); await t.waitFor(); assert.match(await t.locator('output').innerText(), /^(5:00|4:5\d)$/);
    await say('do minute ka timer laga do'); await page.waitForFunction(() => /^(2:00|1:5\d)$/.test(document.querySelector('[data-testid=board-timer] output')?.textContent));
    await say('close the timer'); await did(/Put away: the timer/); assert.equal(await t.count(), 0);
  });
  await srv.step('Groups, names and an experiment open from English, Hinglish and Hindi', async () => {
    await say('make groups of 3'); await did(/Make groups of 3/);
    const g = page.getByRole('region', { name: /groups/i }).or(page.locator('.class-card', { hasText: 'groups' })).first(); await g.waitFor();
    await say('kisi bachche ka naam nikalo'); await did(/Pick a name/);
    await say('stop'); await did(/class tools away/);
    await say('आवर्त सारणी दिखाओ'); await did(/Periodic table/); await page.locator('.pane', { hasText: 'Periodic table' }).first().waitFor();
    await shot('experiment');
  });
  await srv.step('Paper, ink, a shape and a page change on the board, and Undo takes them back', async () => {
    await say('change to graph paper'); await did(/graph paper/);
    await say('red pen please'); await did(/Write in red/);
    await say('draw a hexagon'); await did(/Hexagon/); 
    await say('undo that'); await did(/Undo/);
    await say('new page'); await did(/new page/); await say('go to page 9'); await told.filter({ hasText: /has 2 pages/ }).waitFor(); assert.equal(await told.getAttribute('data-ok'), null);
  });
  await srv.step('Sums, a table and an equation are worked out on this device', async () => {
    await say('what is 15% of 240'); await ans.filter({ hasText: '= 36' }).waitFor(); await ans.getByText('Built-in AI, on this device.').waitFor();
    await say('table of 7'); await ans.filter({ hasText: '7 × 8 = 56' }).waitFor();
    await say('solve 2x + 3 = 11'); await panel.getByTestId('astra-maths').last().filter({ hasText: /checked exactly/ }).waitFor();
    assert.equal(asked.length, 0, 'none of this was sent to the server');
  });
  await srv.step('A school word: its meaning in both languages, its experiment, and a card for the board', async () => {
    await say('photosynthesis kya hai'); await ans.filter({ hasText: 'प्रकाश संश्लेषण' }).filter({ hasText: /green plants make food/ }).waitFor();
    await ans.getByText(/own word list/).waitFor(); await ans.getByRole('button', { name: /pondweed/ }).waitFor();
    await ans.getByTestId('astra-apply').click(); await ans.getByTestId('astra-undo').waitFor(); await shot('meaning'); await ans.getByTestId('astra-undo').click();
    await say('atomic number of iron'); await ans.filter({ hasText: 'atomic number 26' }).waitFor();
    assert.equal(asked.length, 0);
  });
  await srv.step('A summary, a quiz and an answer, only from what the page says', async () => {
    await say('new page'); await did(/new page/); await btn('Close Astra').click();
    await page.locator('.surface').click({ position: { x: 60, y: 300 } }); await page.keyboard.press('t'); await page.locator('.surface').click({ position: { x: 60, y: 90 } });
    await page.keyboard.type('Refraction is the bending of light when it passes from one medium to another. The speed of light in glass is about 200000 km per second. Willebrord Snell described the law in 1621. When light goes from air into water it bends towards the normal. A convex lens uses refraction to bring rays together. A prism splits white light into seven colours.');
    await btn('Done').click();
    await say('give me the main points'); await ans.filter({ hasText: 'Refraction is the bending of light' }).waitFor(); assert.equal(await ans.getAttribute('data-mode'), 'basic'); assert.ok(await ans.locator('.cite').count() >= 3);
    await say('make 4 questions from this page'); await ans.filter({ hasText: '4 questions' }).waitFor(); await ans.getByText('Answer key').waitFor(); await shot('quiz');
    await ans.getByTestId('astra-apply').click(); await ans.getByTestId('astra-undo').click();
    await say('who described the law of refraction?'); await ans.filter({ hasText: 'Willebrord Snell described the law in 1621.' }).waitFor();
    await say('make a quiz on the heart'); await ans.filter({ hasText: /questions on Heart/ }).waitFor();
    await say('translate this into hindi'); await ans.filter({ hasText: /translating and rewriting need a model/ }).waitFor();
  });
  await srv.step('Recording, going live and homework only open their screens; nothing starts by itself', async () => {
    const dialog = page.getByRole('dialog').last();
    await say('record this lesson'); await did(/Get ready to record/); await dialog.waitFor(); assert.equal(await page.locator('.on-air').count(), 0, 'no recording runs'); await page.keyboard.press('Escape');
    await say('go live on youtube'); await did(/Get ready to go live/); await dialog.waitFor(); assert.equal(await page.locator('.on-air').count(), 0); await page.keyboard.press('Escape');
    await say('delete all my boards'); await told.filter({ hasText: /not something I can do/ }).waitFor();
  });
  await srv.step('What it does not understand it says, and offers what it could be', async () => {
    await say('make a cube'); const pick = told.getByRole('button', { name: 'Draw: cube' }); if (await pick.count()) { await shot('unsure'); await pick.click(); } await told.filter({ hasText: /Cube/ }).waitFor();
    await say('zxqv blorp'); await panel.locator('.astra-item').last().waitFor(); assert.equal(await told.filter({ hasText: 'zxqv' }).and(panel.locator('[data-ok=yes]')).count(), 0, 'nothing is opened for words it does not know');
    await say('how do i add a page'); await ans.filter({ hasText: /page/i }).waitFor(); assert.match(await ans.innerText(), /Bright Board help/);
  });
  await srv.step('No page errors, and nothing left for another site', async () => { assert.deepEqual(errors, []); assert.deepEqual(away, []); });
} finally {
  await browser.close();
  srv.finish('m9-ai-results.json');
}
