// From an invitation link to a saved, reopened board with the keyboard alone: nothing here clicks,
// taps or fills a field by script. Also: 200% text, contrast themes and reduced motion.
import assert from 'node:assert/strict';
import path from 'node:path';
import { startServer, chromium, out } from './harness.js';

const srv = await startServer('keyboard');
const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } }); // so a file name may hold “·”
try {
  console.log(`Bright Board M5 keyboard only on ${srv.base}`);
  const email = 'keys@e2e.test';
  await srv.app.locals.accounts.bootstrapOwner({ orgCode: 'keys', orgName: 'Keys School', kind: 'education', ownerName: 'Owner', ownerEmail: 'owner@keys.test' });
  const owner = srv.app.locals.db.prepare("SELECT * FROM users WHERE email = 'owner@keys.test'").get();
  await srv.app.locals.accounts.createMember(owner, { displayName: 'Meera Rao', memberId: 'T-1', email, role: 'teacher', workspace: 'education' });

  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
  const page = await ctx.newPage();
  srv.page = page;
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const key = (k) => page.keyboard.press(k);
  // What has the focus, as assistive technology would name it, and whether the focus shows.
  const at = () => page.evaluate(() => {
    const e = document.activeElement;
    const s = getComputedStyle(e);
    return { tag: e.tagName, name: (e.getAttribute('aria-label') || e.closest('label')?.innerText || e.innerText || e.value || '').replace(/\s+/g, ' ').trim(), cls: e.getAttribute('class') || '', ring: e === document.body || e.getAttribute('role') === 'dialog' || /^(solid|auto)$/.test(s.outlineStyle) && parseFloat(s.outlineWidth) >= 2 || s.borderColor === 'rgb(34, 63, 134)' || s.boxShadow !== 'none' };
  });
  // Tab until the wanted control has the focus; every stop on the way must show where it is.
  const tabTo = async (want, { back = false, max = 60 } = {}) => {
    for (let i = 0; i < max; i++) {
      const a = await at();
      if (a.tag !== 'BODY') assert.ok(a.ring, `the focus does not show on ${a.tag} "${a.name.slice(0, 60)}"`);
      if (want instanceof RegExp ? want.test(a.name) : a.cls.split(' ').includes(want)) return a;
      await key(back ? 'Shift+Tab' : 'Tab');
    }
    throw new Error(`${want} is not reached with Tab; the focus is on ${JSON.stringify(await at())}`);
  };
  const type = (t) => page.keyboard.type(t);
  const texts = () => page.locator('.pane svg.ink text').allTextContents();

  await srv.step('Accept the invitation, enter the code and set up, with Tab, Enter and typing', async () => {
    await page.goto(await srv.linkFor(email));
    await page.getByRole('button', { name: 'Send a one-time code' }).waitFor();
    await tabTo(/^Confirm the invited email/); await type(email); await key('Enter');
    await page.getByLabel('Six-digit code').waitFor();
    await tabTo(/^Six-digit code/); await type(await srv.codeFor(email)); await key('Enter');
    await page.getByRole('heading', { name: 'How should we address you?' }).waitFor();
    await tabTo(/^Set up display/); await key('Enter');
    await page.getByRole('heading', { name: 'Set up this screen' }).waitFor();
    await tabTo(/^Diagonal/); await type('Laptop');
    await tabTo(/^Open Bright Board/); await key('Enter');
    await page.getByRole('heading', { name: /Meera/ }).waitFor();
  });

  await srv.step('Make a board, write on it, add a shape and move between items', async () => {
    await tabTo(/^New board/); await key('Enter');
    await page.locator('.pane .surface').first().waitFor();
    await tabTo('surface', { max: 40 });
    await key('t'); await key('Enter');
    await page.locator('textarea.text-editor').waitFor();
    await type('Photosynthesis'); await key('Escape');
    assert.equal((await at()).cls, 'surface', 'after writing, the focus is back on the board');
    await key('t'); await key('Enter'); await page.locator('textarea.text-editor').waitFor(); await type('Light in, sugar out'); await key('Control+Enter');
    assert.deepEqual(await texts(), ['Photosynthesis', 'Light in, sugar out']);
    const y = await page.locator('.pane svg.ink text').evaluateAll((l) => l.map((e) => e.getBoundingClientRect().top));
    assert.ok(y[1] > y[0] + 20, 'the second line stands below the first');
    await key('s'); await key('Enter');
    const said = page.locator('.surface [role=status]').first();
    await said.filter({ hasText: 'Rectangle added' }).waitFor();
    await key('n');
    await said.filter({ hasText: 'Text: Photosynthesis. 1 of 3' }).waitFor();
    await key('Shift+N');
    await said.filter({ hasText: 'Rectangle. 3 of 3' }).waitFor();
  });

  await srv.step('Move, resize, edit, remove and undo', async () => {
    const box = () => page.locator('.selection rect').first().evaluate((e) => ({ x: e.x.baseVal.value, w: e.width.baseVal.value }));
    const a = await box();
    for (let i = 0; i < 5; i++) await key('ArrowRight');
    const b = await box();
    assert.equal(Math.round(b.x - a.x), 50);
    await key('+');
    assert.ok((await box()).w > b.w + 10);
    await key('Control+z'); await key('Control+z');
    assert.equal(Math.round((await box()).x), Math.round(a.x), 'five nudges are one step for Undo');
    await key('n'); await key('Enter');
    await page.locator('textarea.text-editor').waitFor();
    await key('End'); await type(' in leaves'); await key('Escape');
    assert.ok((await texts()).includes('Photosynthesis in leaves'));
    await key('Control+a'); await key('Delete');
    assert.equal((await texts()).length, 0);
    await key('Control+z');
    assert.equal((await texts()).length, 2);
  });

  await srv.step('The BR button opens, moves and goes back to its corner', async () => {
    await tabTo('launcher');
    const place = () => page.locator('.launcher').evaluate((e) => ({ x: e.offsetLeft, y: e.offsetTop }));
    const home = await place();
    await key('Shift+ArrowUp'); await key('ArrowLeft');
    const moved = await place();
    assert.ok(moved.y < home.y && moved.x < home.x);
    await key('Home');
    assert.deepEqual(await place(), home);
    await key('Enter');
    assert.match((await at()).name, /^Write/, 'opened by a key, B puts it on its first group');
    await tabTo(/^Board/, { max: 6 }); await key('Enter');
    assert.match((await at()).name, /^Board: back/);
    await key('Enter'); assert.match((await at()).name, /^Board Pages/, 'and back out, to the group it came from'); await key('Enter');
    await tabTo(/^Keyboard$/); await key('Enter');
    await page.getByRole('dialog', { name: 'Keyboard' }).waitFor();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, 'm5-20-keyboard.png') });
    await key('Escape');
    await page.getByRole('dialog', { name: 'Keyboard' }).waitFor({ state: 'detached' });
  });

  await srv.step('Split the board, move the divider and use a pane menu', async () => {
    await tabTo(/^Split$/, { back: true }); await key('Enter');
    await page.getByRole('dialog', { name: 'Split the board' }).waitFor();
    await tabTo(/Two|Side|60|2 panes|Pair/i); await key('Enter');
    await page.getByRole('dialog', { name: 'Split the board' }).waitFor({ state: 'detached' }).catch(async () => { await key('Escape'); });
    await tabTo('divider');
    const w = () => page.locator('.pane-slot').first().evaluate((e) => e.offsetWidth);
    const before = await w();
    await key('ArrowLeft'); await key('ArrowLeft');
    assert.ok(await w() < before, 'the arrow keys move the divider');
    await tabTo(/options$/, { back: true }); await key('Enter');
    await page.locator('.pane-menu .menu').waitFor();
    assert.ok((await at()).cls.includes('menu-item'));
    await key('ArrowDown'); await key('Escape');
    assert.match((await at()).name, /options$/);
  });

  await srv.step('Save, go home and open it again', async () => {
    await tabTo(/^Save session$/); await key('Enter');
    await page.getByRole('heading', { name: 'Save session' }).waitFor();
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 8000 }), (async () => { await tabTo(/^Save to device$/); await key('Enter'); })()]);
    assert.match(dl.suggestedFilename(), /\.brightboard$/);
    await key('Escape');
    await tabTo(/^Bright Board home$/, { back: true }); await key('Enter');
    await page.getByRole('heading', { name: 'Recent boards' }).waitFor();
    await tabTo(/^Open Lesson/); await key('Enter');
    await page.locator('.pane .surface').first().waitFor();
    assert.ok((await texts()).includes('Photosynthesis in leaves'));
  });

  await srv.step('Every size of text up to 200%: nothing is lost sideways', async () => {
    await page.goto(srv.base);
    for (const [w, h] of [[1366, 768], [683, 384], [768, 1280]]) { // 683×384 is 1366×768 at 200%
      await page.setViewportSize({ width: w, height: h });
      for (const p of ['/', '/live', '/settings/display']) {
        await page.goto(srv.base + p);
        await page.locator('h1').first().waitFor();
        const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(over <= 1, `${p} at ${w}×${h} runs ${over} px past the edge`);
      }
    }
    await page.setViewportSize({ width: 1366, height: 768 });
  });

  await srv.step('Contrast themes and reduced motion', async () => {
    await page.goto(srv.base);
    await tabTo(/^Open Lesson/); await key('Enter');
    await page.locator('.pane .surface').first().waitFor();
    await page.emulateMedia({ forcedColors: 'active' });
    const pen = page.getByRole('button', { name: 'Pen', exact: true });
    await tabTo('surface'); await key('p');
    const chosen = await pen.evaluate((e) => getComputedStyle(e).outlineStyle), other = await page.getByRole('button', { name: 'Eraser' }).evaluate((e) => getComputedStyle(e).outlineStyle);
    assert.deepEqual([chosen, other], ['solid', 'none'], 'the chosen tool can be told apart');
    await page.screenshot({ path: path.join(out, 'm5-21-forced-colors.png') });
    await page.emulateMedia({ forcedColors: null, contrast: 'more' });
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--muted').trim()), '#37445e');
    await page.emulateMedia({ contrast: null, reducedMotion: 'reduce' });
    assert.ok(await pen.evaluate((e) => Math.max(...getComputedStyle(e).transitionDuration.split(',').map(parseFloat))) <= 0.001);
  });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  srv.finish('m5-keyboard.json');
}
