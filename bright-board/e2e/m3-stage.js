// Browser check for the M3 audience stage: a teacher presents a whiteboard; the student's room
// draws the same page through the separate audience renderer, ink appears while it is being
// written, the laser pointer follows the teacher, reframing and images carry over, a waiting
// student and the board's private surroundings never do, and a clean share window shows the
// audience view for Discord, Teams, Zoom or Meet.
// Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m3-stage.js
import path from 'node:path';
import zlib from 'node:zlib';
import assert from 'node:assert/strict';
import { chromium, startServer, teacherPage, memberPage, out } from './harness.js';

const srv = await startServer('stage');
const step = (t, fn) => srv.step(t, fn);
const browser = await chromium.launch();
const shot = (page, name) => page.screenshot({ path: path.join(out, name) });
const db = srv.app.locals.db;

// A small, valid PNG (48×48, BrainADZ red) for the image check.
function png(w = 48, h = 48) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([197, 31, 44], y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

try {
  console.log(`Bright Board M3 audience stage on ${srv.base}`);
  let teacher; let asha; let ben; let sessionId; let share;
  const errors = [];
  const watch = (p, who) => p.on('pageerror', (e) => { errors.push(`${who}: ${e.message}`); console.log(`    pageerror (${who}):`, e.message); });
  const stageOf = (p) => p.getByTestId('audience-stage');
  const paths = (p) => stageOf(p).locator('path');

  await step('A teacher and two students sign in; a session for 7A is scheduled', async () => {
    ({ page: teacher } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } }));
    srv.page = teacher;
    ({ page: asha } = await memberPage(srv, browser, { email: 'asha@e2e.test', displayName: 'Asha Iyer', memberId: 'S-01', group: '7A' }));
    ({ page: ben } = await memberPage(srv, browser, { email: 'ben@e2e.test', displayName: 'Ben Das', memberId: 'S-02', group: '7A' }));
    for (const [p, n] of [[teacher, 'teacher'], [asha, 'asha'], [ben, 'ben']]) watch(p, n);
    const r = await teacher.request.post(`${srv.base}/api/live/sessions`, { headers: { 'x-bright-board': '1' }, data: { title: 'Refraction', groups: ['7A'] } });
    assert.equal(r.status(), 201);
    sessionId = (await r.json()).session.id;
  });

  await step('Live studio previews the page through the audience renderer, then starts', async () => {
    await teacher.goto(srv.base);
    await teacher.getByRole('button', { name: /New board/ }).click();
    await teacher.waitForURL(/\/board\//);
    const surface = teacher.locator('.pane .surface').first();
    const b = await surface.boundingBox();
    await teacher.mouse.move(b.x + 140, b.y + 180); await teacher.mouse.down();
    for (let i = 1; i <= 10; i++) await teacher.mouse.move(b.x + 140 + i * 26, b.y + 180 + Math.sin(i / 2) * 40);
    await teacher.mouse.up();
    await teacher.getByRole('button', { name: 'Live studio' }).click();
    const studio = teacher.getByRole('dialog', { name: 'Live studio' });
    const preview = studio.getByRole('img', { name: /Audience view of Whiteboard/ });
    await preview.waitFor();
    assert.equal(await preview.locator('path').count(), 1, 'the preview shows the stroke');
    await studio.locator('.existing .listrow', { hasText: 'Refraction' }).getByRole('button', { name: 'Start' }).click();
    await teacher.getByTestId('live-pill').waitFor();
  });

  await step('A waiting student sees no part of the board', async () => {
    await ben.goto(`${srv.base}/live/${sessionId}`);
    await ben.getByRole('heading', { name: 'Waiting for the host to let you in' }).waitFor();
    await ben.waitForTimeout(500);
    assert.equal(await stageOf(ben).count(), 0);
  });

  await step('An admitted student sees the presented page drawn by the audience renderer', async () => {
    await asha.goto(`${srv.base}/live/${sessionId}`);
    await teacher.locator('.live-panel').getByRole('button', { name: 'Admit Asha Iyer' }).click();
    await stageOf(asha).waitFor();
    await asha.getByText('Whiteboard · page 1 of 1').waitFor();
    await asha.waitForFunction(() => document.querySelectorAll('[data-testid="audience-stage"] path').length === 1);
  });

  await step('Ink appears for the audience while it is being written, and stays after pen-up', async () => {
    const surface = teacher.locator('.pane .surface').first();
    const b = await surface.boundingBox();
    await teacher.mouse.move(b.x + 160, b.y + 320); await teacher.mouse.down();
    for (let i = 1; i <= 14; i++) await teacher.mouse.move(b.x + 160 + i * 22, b.y + 320 - i * 6);
    // Still pressed: the stroke is already on the student's screen.
    await asha.waitForFunction(() => document.querySelectorAll('[data-testid="audience-stage"] path').length === 2);
    await teacher.mouse.up();
    await asha.waitForTimeout(400);
    assert.equal(await paths(asha).count(), 2, 'the finished stroke replaces the live one, not added twice');
  });

  await step('Two people writing at the board are both seen while they write', async () => {
    // The browser's test interface has one pen, so two are made in the page.
    const pens = (list) => teacher.evaluate((evs) => {
      const s = document.querySelector('.pane .surface'), b = s.getBoundingClientRect();
      s.setPointerCapture = () => {};
      for (const [type, id, x, y] of evs) s.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'pen', clientX: b.left + x, clientY: b.top + y, pressure: 0.6, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }));
    }, list);
    await pens([['pointerdown', 60, 160, 420], ['pointerdown', 61, 700, 420]]);
    for (let i = 1; i <= 12; i++) { await pens([['pointermove', 60, 160 + i * 14, 420 + i * 3], ['pointermove', 61, 700 + i * 14, 420 - i * 3]]); await teacher.waitForTimeout(16); }
    await asha.waitForFunction(() => document.querySelectorAll('[data-testid="audience-stage"] path').length === 4);
    await pens([['pointerup', 60, 328, 456]]);
    await pens([['pointermove', 61, 900, 380]]);
    await asha.waitForTimeout(300);
    assert.equal(await paths(asha).count(), 4, 'the second stroke stays when the first is finished');
    await pens([['pointerup', 61, 900, 380]]); await asha.waitForTimeout(300);
    assert.equal(await paths(asha).count(), 4);
    for (let i = 0; i < 2; i++) await teacher.getByRole('button', { name: 'Undo', exact: true }).click();
    await asha.waitForFunction(() => document.querySelectorAll('[data-testid="audience-stage"] path').length === 2);
  });

  await step('Text written on the board reaches the audience; private chat does not', async () => {
    await teacher.keyboard.press('t');
    const surface = teacher.locator('.pane .surface').first();
    const b = await surface.boundingBox();
    await teacher.mouse.click(b.x + 520, b.y + 140);
    await teacher.getByLabel('Text on board').fill('n₁ sin θ₁ = n₂ sin θ₂');
    await teacher.keyboard.press('Control+Enter');
    await stageOf(asha).locator('text', { hasText: 'n₁ sin θ₁ = n₂ sin θ₂' }).waitFor();
    const ap = asha.locator('.live-panel');
    await ap.getByLabel('Send to').selectOption({ label: 'Hosts only (private)' });
    await ap.getByLabel('Message').fill('I missed the last bit, sorry');
    await ap.getByRole('button', { name: 'Send' }).click();
    await teacher.locator('.live-panel').getByRole('tab', { name: /Chat/ }).click();
    await teacher.locator('.live-panel .msg', { hasText: 'I missed the last bit' }).waitFor();
    const stageText = await stageOf(asha).textContent();
    assert.ok(!stageText.includes('missed') && !stageText.includes('Asha'), 'the stage holds board content only');
  });

  await step('The laser pointer follows the teacher and disappears when they move away', async () => {
    await teacher.keyboard.press('l');
    const surface = teacher.locator('.pane .surface').first();
    const b = await surface.boundingBox();
    await teacher.mouse.move(b.x + 300, b.y + 250, { steps: 4 });
    await teacher.getByTestId('local-laser').waitFor();
    await asha.getByTestId('laser').waitFor();
    await shot(asha, 'm3-12-student-stage.png');
    await teacher.mouse.move(b.x + b.width + 200, b.y - 40, { steps: 3 });
    await asha.getByTestId('laser').waitFor({ state: 'detached' });
    await teacher.keyboard.press('p');
  });

  await step('Zooming reframes the audience view', async () => {
    const before = await stageOf(asha).getAttribute('viewBox');
    await teacher.getByRole('button', { name: 'Zoom in' }).first().click();
    await asha.waitForFunction((v) => document.querySelector('[data-testid="audience-stage"]').getAttribute('viewBox') !== v, before);
    const [, , w0] = before.split(' ').map(Number);
    const [, , w1] = (await stageOf(asha).getAttribute('viewBox')).split(' ').map(Number);
    assert.ok(w1 < w0, 'zoomed in means a smaller area of the page');
  });

  await step('An image placed on the board is sent once and shown to the audience', async () => {
    await teacher.locator('input[type=file][accept="image/*"]').setInputFiles({ name: 'prism.png', mimeType: 'image/png', buffer: png() });
    await stageOf(asha).locator('image[href^="data:image/png;base64,"]').waitFor();
  });

  await step('Audience view shows what the room sees and how to present it in other apps', async () => {
    await teacher.getByTestId('audience-view').click();
    const dlg = teacher.getByRole('dialog', { name: 'Audience view' });
    await dlg.getByRole('img', { name: /Audience view of Whiteboard/ }).waitFor();
    await dlg.getByRole('list', { name: 'Discord steps' }).getByText('Go Live').waitFor();
    await dlg.getByRole('tab', { name: 'YouTube Live' }).click();
    await dlg.getByText('Bright Board does not stream to YouTube itself yet.').waitFor();
    await dlg.getByRole('tab', { name: 'Zoom' }).click();
    await teacher.waitForTimeout(300);
    await shot(teacher, 'm3-13-audience-dialog.png');
    [share] = await Promise.all([teacher.context().waitForEvent('page'), dlg.getByRole('button', { name: 'Open share window' }).click()]);
    watch(share, 'share');
    await share.waitForLoadState();
    await share.setViewportSize({ width: 1280, height: 720 });
    await stageOf(share).waitFor();
    await share.waitForFunction(() => document.title.endsWith('Bright Board audience view'));
    assert.equal(await share.getByRole('button').count(), 0, 'no controls in the share window');
    assert.equal(await share.locator('.live-panel, .dock, .topbar, .toast').count(), 0);
    await share.locator('[data-testid="audience-stage"] image').waitFor();
    await shot(share, 'm3-14-share-window.png');
    await dlg.getByRole('button', { name: 'Done' }).click();
  });

  await step('The share window is not a person and adds no attendance', async () => {
    await teacher.locator('.live-panel').getByRole('tab', { name: /People/ }).click();
    await teacher.locator('.live-panel .person', { hasText: 'Meera Rao' }).waitFor();
    assert.equal(await teacher.locator('.live-panel .person', { hasText: 'Meera Rao' }).getByText('2 devices').count(), 0);
    const open = db.prepare('SELECT COUNT(*) n FROM attendance_intervals WHERE session_id = ? AND left_at IS NULL').get(sessionId).n;
    assert.equal(open, 2, 'teacher and Asha only');
  });

  await step('Ending the session clears the stage everywhere', async () => {
    await teacher.getByRole('button', { name: 'End', exact: true }).click();
    await teacher.getByRole('dialog', { name: 'End the session for everyone?' }).getByRole('button', { name: 'End session' }).click();
    await asha.getByRole('heading', { name: 'The session has ended' }).waitFor();
    await share.getByText('The session has ended. You can close this window.').waitFor();
    await ben.getByRole('heading', { name: /The session has ended|You cannot join/ }).waitFor();
  });

  await step('No page errors in any browser', async () => {
    assert.deepEqual(errors, []);
  });
} catch {
  // reported by step()
} finally {
  await browser.close();
  srv.finish('m3-stage.json');
}
