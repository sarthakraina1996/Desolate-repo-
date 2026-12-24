// Browser check for M3 live rooms: a teacher schedules a session for class 7A, a student waits,
// the teacher presents a board from Live studio and admits them, then chat, announcements,
// moderated questions, polls, raised hands, a member join link, removal, a guest link, a
// dropped connection and the end of the session. Other classes cannot see or join it.
// Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m3-live.js
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium, startServer, teacherPage, memberPage, out } from './harness.js';

const srv = await startServer('live');
const step = (t, fn) => srv.step(t, fn);
const browser = await chromium.launch();
const shot = (page, name) => page.screenshot({ path: path.join(out, name) });
const db = srv.app.locals.db;
try {
  console.log(`Bright Board M3 live rooms on ${srv.base}`);
  let teacher; let asha; let ben; let cara; let guest;
  let sessionId; let memberLink;
  const errors = [];
  const watch = (p, who) => p.on('pageerror', (e) => { errors.push(`${who}: ${e.message}`); console.log(`    pageerror (${who}):`, e.message); });

  await step('Teacher and three students sign in', async () => {
    ({ page: teacher } = await teacherPage(srv, browser, { viewport: { width: 1600, height: 1000 } }));
    srv.page = teacher;
    ({ page: asha } = await memberPage(srv, browser, { email: 'asha@e2e.test', displayName: 'Asha Iyer', memberId: 'S-01', group: '7A' }));
    ({ page: ben } = await memberPage(srv, browser, { email: 'ben@e2e.test', displayName: 'Ben Das', memberId: 'S-02', group: '7A' }));
    ({ page: cara } = await memberPage(srv, browser, { email: 'cara@e2e.test', displayName: 'Cara Nair', memberId: 'S-03', group: '7B' }));
    // Teacher's class is 7A too, so the form suggests it.
    db.prepare("UPDATE users SET group_name = '7A' WHERE email = 'teacher@e2e.test'").run();
    for (const [p, n] of [[teacher, 'teacher'], [asha, 'asha'], [ben, 'ben'], [cara, 'cara']]) watch(p, n);
  });

  await step('Teacher schedules a private classroom for 7A and makes a member link', async () => {
    await teacher.goto(`${srv.base}/live`);
    await teacher.getByRole('heading', { name: 'Live sessions' }).waitFor();
    await teacher.getByText('No sessions yet').waitFor();
    await teacher.getByRole('button', { name: 'New session' }).click();
    await teacher.getByRole('textbox', { name: 'Title' }).fill('Light and prisms');
    await teacher.locator('.as-chip[aria-pressed="true"]', { hasText: '7A' }).waitFor(); // one class of theirs: already chosen
    await teacher.getByText('Room rules').click();
    // Peer private chat and guests are off by organisation policy.
    assert.equal(await teacher.locator('option[value="everyone"]', { hasText: 'Between participants' }).evaluate((o) => o.disabled), true, 'peer option');
    assert.equal(await teacher.getByLabel(/Allow guests/).isDisabled(), true, 'guests');
    await teacher.getByRole('button', { name: 'Create session' }).click();
    const dlg = teacher.getByRole('dialog', { name: 'Light and prisms' });
    await dlg.waitFor();
    await dlg.getByRole('button', { name: 'Links and room rules' }).click();
    await dlg.getByRole('button', { name: 'Create link' }).click();
    memberLink = await dlg.getByLabel('New join link').inputValue();
    assert.match(memberLink, /\/join\/[\w-]{40,}$/);
    await dlg.getByRole('img', { name: /QR code/ }).waitFor();
    await shot(teacher, 'm3-01-manage-links.png');
    await dlg.getByRole('button', { name: 'Done' }).click();
    await teacher.getByText('Coming up').waitFor();
    sessionId = db.prepare("SELECT id FROM live_sessions WHERE title = 'Light and prisms'").get().id;
  });

  await step('Another class does not see it and cannot open it', async () => {
    await cara.goto(`${srv.base}/live`);
    await cara.getByText('No sessions yet').waitFor();
    await cara.goto(`${srv.base}/live/${sessionId}`);
    await cara.getByRole('heading', { name: 'You cannot join this session' }).waitFor();
  });

  await step('A student who arrives early waits for the start', async () => {
    await asha.goto(`${srv.base}/live`);
    await asha.getByRole('button', { name: 'Join' }).click();
    await asha.getByRole('heading', { name: 'The session has not started yet' }).waitFor();
    await shot(asha, 'm3-02-waiting.png');
  });

  await step('Live studio shows the audience preview; starting puts the board live', async () => {
    await teacher.goto(srv.base);
    await teacher.getByRole('button', { name: /New board/ }).click();
    await teacher.waitForURL(/\/board\//);
    const surface = teacher.locator('.pane .surface').first();
    await surface.waitFor();
    const b = await surface.boundingBox();
    await teacher.mouse.move(b.x + 120, b.y + 160); await teacher.mouse.down();
    for (let i = 1; i <= 12; i++) await teacher.mouse.move(b.x + 120 + i * 24, b.y + 160 + Math.sin(i / 2) * 30);
    await teacher.mouse.up();
    await teacher.getByRole('button', { name: 'Live studio' }).click();
    const studio = teacher.getByRole('dialog', { name: 'Live studio' });
    await studio.getByText('Presenter view, private to you').waitFor();
    await studio.getByRole('img', { name: /Audience view of/ }).waitFor();
    await studio.getByText('Present in a scheduled session').waitFor();
    await shot(teacher, 'm3-03-studio.png');
    await studio.locator('.existing .listrow', { hasText: 'Light and prisms' }).getByRole('button', { name: 'Start' }).click();
    await teacher.getByTestId('live-pill').waitFor();
    assert.equal(db.prepare('SELECT status, board_id FROM live_sessions WHERE id = ?').get(sessionId).status, 'live');
    assert.ok(db.prepare('SELECT board_id FROM live_sessions WHERE id = ?').get(sessionId).board_id);
  });

  const panel = teacher.locator('.live-panel');
  await step('The waiting student is admitted from the presenter panel', async () => {
    await asha.getByRole('heading', { name: 'Waiting for the host to let you in' }).waitFor();
    await panel.getByRole('button', { name: 'Admit Asha Iyer' }).click();
    await asha.getByTestId('live-pill').waitFor();
    await asha.locator('.room-title', { hasText: 'Light and prisms' }).waitFor();
    await panel.getByRole('tab', { name: /People/ }).click();
    await panel.locator('.person', { hasText: 'Asha Iyer' }).waitFor();
    const iv = db.prepare('SELECT * FROM attendance_intervals WHERE session_id = ?').all(sessionId);
    assert.equal(iv.filter((x) => x.left_at === null).length, 2); // teacher and Asha
  });

  await step('Chat, announcements and a moderated question', async () => {
    const ap = asha.locator('.live-panel');
    await ap.getByLabel('Message').fill('Is violet bent the most?');
    await ap.getByRole('button', { name: 'Send' }).click();
    await panel.getByRole('tab', { name: /Chat/ }).click();
    await panel.locator('.msg', { hasText: 'Is violet bent the most?' }).waitFor();
    await panel.getByLabel('Send to').selectOption('announcement');
    await panel.getByLabel('Message').fill('Open page 12, please');
    await panel.getByRole('button', { name: 'Send' }).click();
    await ap.locator('.msg.announce', { hasText: 'Open page 12, please' }).waitFor();
    await ap.getByRole('tab', { name: /Q&A/ }).click();
    await ap.getByLabel('Your question').fill('Why does glass slow light down?');
    await ap.getByRole('button', { name: 'Ask' }).click();
    await ap.getByText('Sent to the host').waitFor();
    await panel.getByRole('tab', { name: /Q&A/ }).click();
    await panel.getByRole('button', { name: 'Approve' }).click();
    await ap.locator('.msg.question', { hasText: 'Why does glass slow light down?' }).getByText('Sent to the host').waitFor({ state: 'detached' });
  });

  await step('A poll collects votes and a raised hand reaches the host', async () => {
    await panel.getByRole('tab', { name: /Polls/ }).click();
    await panel.getByLabel('Poll question').fill('Which colour bends most?');
    await panel.getByLabel('Option 1').fill('Red');
    await panel.getByLabel('Option 2').fill('Violet');
    await panel.getByRole('button', { name: 'Start poll' }).click();
    const ap = asha.locator('.live-panel');
    await ap.getByRole('tab', { name: /Polls/ }).click();
    await ap.getByRole('button', { name: 'Violet' }).click();
    await ap.getByText('Violet · your vote').waitFor();
    await panel.locator('.poll-bar', { hasText: 'Violet' }).getByText('1 · 100%').waitFor();
    await asha.getByRole('button', { name: 'Raise hand' }).click();
    await panel.getByRole('tab', { name: /People/ }).click();
    await panel.locator('.person', { hasText: 'Asha Iyer' }).locator('.hand-up').waitFor();
    await shot(teacher, 'm3-04-presenting.png');
    await shot(asha, 'm3-05-student-room.png');
    // At a common laptop width the dock still fits beside the panel.
    await teacher.setViewportSize({ width: 1366, height: 768 });
    await teacher.waitForTimeout(200);
    const fits = await teacher.evaluate(() => { const d = document.querySelector('.dock'); const p = document.querySelector('.live-panel'); return d.scrollWidth <= d.clientWidth + 1 && d.getBoundingClientRect().right <= p.getBoundingClientRect().left; });
    await shot(teacher, 'm3-04b-presenting-1366.png');
    assert.ok(fits, 'dock overflows beside the live panel at 1366');
    // The bar keeps every live control on screen, side by side, from a small tablet to a big panel.
    for (const width of [834, 1024, 1180, 1366, 1600, 1920]) {
      await teacher.setViewportSize({ width, height: 800 });
      await teacher.waitForTimeout(120);
      const bad = await teacher.evaluate(() => {
        const els = [...document.querySelectorAll('.board-top .wordmark, .board-top .live-pill, .board-top button')].filter((e) => !e.parentElement.closest('.wordmark') && !e.querySelector('.wordmark'))
          .map((e) => ({ n: e.getAttribute('aria-label') || e.textContent, r: e.getBoundingClientRect() })).filter((e) => e.r.width);
        const out = els.filter((e) => e.r.left < 0 || e.r.right > innerWidth).map((e) => `${e.n} is off the screen`);
        els.forEach((x, i) => els.slice(i + 1).forEach((y) => {
          if (Math.min(x.r.right, y.r.right) - Math.max(x.r.left, y.r.left) > 1 && Math.min(x.r.bottom, y.r.bottom) - Math.max(x.r.top, y.r.top) > 1) out.push(`${x.n} lies over ${y.n}`);
        }));
        return out.join('; ');
      });
      await shot(teacher, `m3-04c-bar-${width}.png`);
      assert.equal(bad, '', `live bar at ${width}: ${bad}`);
    }
    await teacher.setViewportSize({ width: 1600, height: 1000 });
    await panel.locator('.person', { hasText: 'Asha Iyer' }).getByRole('button', { name: 'Lower' }).click();
    await asha.getByRole('button', { name: 'Raise hand' }).waitFor();
  });

  await step('A member link brings in a classmate; removing him blocks a return', async () => {
    await ben.goto(memberLink);
    await ben.getByRole('heading', { name: 'Light and prisms' }).waitFor();
    await ben.getByRole('button', { name: 'Join session' }).click();
    await ben.getByRole('heading', { name: 'Waiting for the host to let you in' }).waitFor();
    await panel.getByRole('button', { name: 'Admit Ben Das' }).click();
    await ben.getByTestId('live-pill').waitFor();
    await panel.getByRole('button', { name: 'More for Ben Das' }).click();
    await panel.locator('.person', { hasText: 'Ben Das' }).getByRole('button', { name: 'Remove Ben Das' }).click();
    await teacher.getByRole('dialog', { name: 'Remove Ben Das?' }).getByRole('button', { name: 'Remove from session' }).click();
    await ben.getByRole('heading', { name: 'You left the session' }).waitFor();
    await ben.goto(`${srv.base}/live/${sessionId}`);
    await ben.getByText('The host removed you from this session.').waitFor();
  });

  await step('With guests allowed, a guest joins by name through a guest link and is marked unverified', async () => {
    const owner = db.prepare("SELECT * FROM users WHERE email = 'owner@e2e-school.test'").get();
    srv.app.locals.admin.updateSettings(owner, { liveGuests: true });
    await teacher.getByRole('button', { name: 'Home' }).count(); // still on the board
    const tu = db.prepare("SELECT * FROM users WHERE email = 'teacher@e2e.test'").get();
    srv.app.locals.live.update(tu, sessionId, { settings: { allowGuests: true } });
    const { link } = srv.app.locals.live.createLink(tu, sessionId, { kind: 'guest', expiresInHours: 1 });
    const gctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    guest = await gctx.newPage();
    watch(guest, 'guest');
    await guest.goto(link.url);
    await guest.getByText('Join as a guest').waitFor();
    await guest.getByLabel('Your name').fill('Gita Menon');
    await guest.getByRole('button', { name: 'Ask to join' }).click();
    await guest.getByRole('heading', { name: 'Waiting for the host to let you in' }).waitFor();
    const w = panel.locator('.waiting-box .person', { hasText: 'Gita Menon (guest)' });
    await w.getByText('Guest · not verified').waitFor();
    await panel.getByRole('button', { name: 'Admit Gita Menon (guest)' }).click();
    await guest.getByTestId('live-pill').waitFor();
    // Guests ask questions but cannot post in public chat.
    await guest.locator('.live-panel').getByText('Guests read the chat and can ask the host in Q&A.').waitFor();
  });

  await step('A dropped connection reconnects with a fresh ticket and a new interval', async () => {
    const room = srv.app.locals.live.rooms.get(sessionId);
    const ashaId = db.prepare("SELECT id FROM users WHERE email = 'asha@e2e.test'").get().id;
    for (const c of room.conns) if (c.userId === ashaId) c.ws.terminate();
    await asha.locator('.room-title').waitFor();
    await asha.waitForFunction(() => document.querySelector('[data-testid="live-pill"]'));
    await new Promise((r) => setTimeout(r, 1500));
    await asha.getByTestId('live-pill').waitFor();
    const iv = db.prepare('SELECT * FROM attendance_intervals WHERE session_id = ? AND user_id = ? ORDER BY joined_at').all(sessionId, ashaId);
    assert.equal(iv.length, 2);
    assert.ok(iv[0].left_at && !iv[1].left_at);
  });

  await step('Ending the session closes every room and attendance interval', async () => {
    await teacher.getByRole('button', { name: 'End', exact: true }).click();
    await teacher.getByRole('dialog', { name: 'End the session for everyone?' }).getByRole('button', { name: 'End session' }).click();
    await asha.getByRole('heading', { name: 'The session has ended' }).waitFor();
    await guest.getByRole('heading', { name: 'The session has ended' }).waitFor();
    await teacher.getByTestId('live-pill').waitFor({ state: 'detached' });
    await teacher.getByRole('button', { name: 'Live studio' }).waitFor();
    assert.equal(db.prepare('SELECT COUNT(*) n FROM attendance_intervals WHERE session_id = ? AND left_at IS NULL').get(sessionId).n, 0);
    await shot(asha, 'm3-06-ended.png');
  });

  await step('No page errors in any browser', async () => {
    assert.deepEqual(errors, []);
  });
} catch {
  // reported by step()
} finally {
  await browser.close();
  srv.finish('m3-live.json');
}
