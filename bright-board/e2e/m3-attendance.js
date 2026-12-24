// Browser check for M3 verified attendance: a teacher runs a live session for class 7A, one
// student joins online, two check in on site with the rotating code (one after signing in from
// the scan), a stale code is refused, the register updates, the host corrects a status with a
// reason, and the register exports to CSV and Excel.
// Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m3-attendance.js
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium, startServer, teacherPage, memberPage, out } from './harness.js';

const srv = await startServer('attendance');
const step = (t, fn) => srv.step(t, fn);
const browser = await chromium.launch();
const shot = (page, name) => page.screenshot({ path: path.join(out, name) });
const db = srv.app.locals.db;
const phone = { width: 390, height: 844 };
try {
  console.log(`Bright Board M3 attendance on ${srv.base}`);
  let teacher; let asha; let ben; let dev; let sessionId; let code;
  const errors = [];
  const watch = (p, who) => p.on('pageerror', (e) => { errors.push(`${who}: ${e.message}`); console.log(`    pageerror (${who}):`, e.message); });

  await step('Teacher and two students sign in; a third has an invitation only', async () => {
    ({ page: teacher } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } }));
    srv.page = teacher;
    ({ page: asha } = await memberPage(srv, browser, { email: 'asha@e2e.test', displayName: 'Asha Iyer', memberId: 'S-01', group: '7A' }));
    ({ page: ben } = await memberPage(srv, browser, { email: 'ben@e2e.test', displayName: 'Ben Das', memberId: 'S-02', group: '7A', viewport: phone }));
    const owner = db.prepare("SELECT * FROM users WHERE email = 'owner@e2e-school.test'").get();
    await srv.app.locals.accounts.createMember(owner, { displayName: 'Dev Mehta', memberId: 'S-03', email: 'dev@e2e.test', role: 'student', workspace: 'education', group: '7A' });
    db.prepare("UPDATE users SET group_name = '7A' WHERE email = 'teacher@e2e.test'").run();
    for (const [p, n] of [[teacher, 'teacher'], [asha, 'asha'], [ben, 'ben']]) watch(p, n);
  });

  await step('Teacher schedules and starts a session; one student joins online', async () => {
    await teacher.goto(`${srv.base}/live`);
    await teacher.getByRole('button', { name: 'New session' }).click();
    await teacher.getByRole('textbox', { name: 'Title' }).fill('Fractions review');
    await teacher.locator('.as-chip[aria-pressed="true"]', { hasText: '7A' }).waitFor();
    await teacher.getByRole('button', { name: 'Create session' }).click();
    await teacher.getByRole('dialog', { name: 'Fractions review' }).getByRole('button', { name: 'Done' }).click();
    sessionId = db.prepare("SELECT id FROM live_sessions WHERE title = 'Fractions review'").get().id;
    await teacher.getByRole('button', { name: 'Open room' }).click();
    await teacher.getByRole('button', { name: 'Start session' }).click();
    await teacher.getByTestId('live-pill').waitFor();
    await asha.goto(`${srv.base}/live`);
    await asha.getByRole('button', { name: 'Join' }).click();
    await asha.getByRole('heading', { name: 'Waiting for the host to let you in' }).waitFor();
    await teacher.getByRole('button', { name: 'Admit Asha Iyer' }).click();
    await asha.getByText('The host has not shared a board yet', { exact: false }).waitFor();
  });

  await step('The host shows a rotating check-in code', async () => {
    await teacher.getByRole('tab', { name: /People/ }).click();
    await teacher.getByRole('button', { name: 'Check-in code' }).click();
    const dlg = teacher.getByRole('dialog', { name: 'In-person check-in' });
    await dlg.getByRole('img', { name: /Check-in code for Fractions review/ }).waitFor();
    code = (await dlg.getByTestId('checkin-code').textContent()).replace('Code ', '').trim();
    assert.match(code, /^[\w-]{10}$/);
    await teacher.waitForTimeout(400); // let the dialog finish fading in
    await shot(teacher, 'm3-07-checkin-code.png');
    await dlg.getByRole('button', { name: 'Done' }).click();
  });

  await step('A student scans it on a phone and is checked in once', async () => {
    await ben.goto(`${srv.base}/checkin/${sessionId}?c=${code}`);
    await ben.getByRole('heading', { name: 'You are checked in' }).waitFor();
    await ben.getByText('Fractions review', { exact: false }).waitFor();
    await shot(ben, 'm3-08-checked-in-phone.png');
    await ben.reload();
    await ben.getByRole('heading', { name: 'You are already checked in' }).waitFor();
    assert.equal(db.prepare("SELECT COUNT(*) n FROM attendance_intervals WHERE session_id = ? AND source = 'qr'").get(sessionId).n, 1);
  });

  await step('A stale or wrong code is refused', async () => {
    await ben.goto(`${srv.base}/checkin/${sessionId}?c=not-a-code`);
    await ben.getByRole('heading', { name: 'Check-in did not work' }).waitFor();
    await ben.getByText('This code has changed', { exact: false }).waitFor();
  });

  await step('A student who is signed out scans, signs in and lands checked in', async () => {
    const ctx = await browser.newContext({ viewport: phone });
    dev = await ctx.newPage();
    watch(dev, 'dev');
    await dev.goto(`${srv.base}/checkin/${sessionId}?c=${code}`);
    await dev.waitForFunction(() => sessionStorage.getItem('bb-return')?.startsWith('/checkin/'));
    // The invitation opens in the same tab, as it would from the student's mail app.
    await dev.goto(await srv.linkFor('dev@e2e.test'));
    await dev.getByLabel('Confirm the invited email address').fill('dev@e2e.test');
    await dev.getByRole('button', { name: 'Send a one-time code' }).click();
    await dev.getByLabel('Six-digit code').fill(await srv.codeFor('dev@e2e.test'));
    await dev.getByRole('button', { name: 'Continue' }).click();
    await dev.getByRole('button', { name: 'Set up display' }).click();
    await dev.getByLabel('Diagonal').selectOption('laptop');
    await dev.getByRole('button', { name: 'Open Bright Board' }).click();
    // The code may have rotated during sign-in; the current or previous one is accepted.
    await dev.getByRole('heading', { name: /You are checked in|Check-in did not work/ }).waitFor();
    if (await dev.getByRole('heading', { name: 'Check-in did not work' }).isVisible()) {
      const fresh = await (await teacher.request.get(`${srv.base}/api/live/sessions/${sessionId}/checkin-code`, { headers: { 'x-bright-board': '1' } })).json();
      await dev.goto(`${srv.base}/checkin/${sessionId}?c=${fresh.code}`);
      await dev.getByRole('heading', { name: 'You are checked in' }).waitFor();
    }
  });

  await step('The live register shows online and on-site attendance', async () => {
    await teacher.getByRole('button', { name: 'Attendance' }).click();
    const dlg = teacher.getByRole('dialog', { name: 'Attendance' });
    await dlg.getByText('updating live', { exact: false }).waitFor();
    const rowOf = (n) => dlg.getByRole('row').filter({ hasText: n });
    await rowOf('Asha Iyer').getByText('Present').waitFor();
    await rowOf('Ben Das').getByText('Checked in on site', { exact: false }).waitFor();
    await rowOf('Dev Mehta').getByText('Checked in on site', { exact: false }).waitFor();
    // The host is not on the register.
    assert.equal(await rowOf('Meera Rao').count(), 0);
    await teacher.waitForTimeout(400);
    await shot(teacher, 'm3-09-register-live.png');
    await dlg.getByRole('button', { name: 'Done' }).click();
  });

  await step('After the session, thresholds mark late and partial attendance', async () => {
    await teacher.getByRole('button', { name: 'End session' }).click();
    await teacher.getByRole('dialog').getByRole('button', { name: 'End session' }).click();
    await asha.getByRole('heading', { name: 'The session has ended' }).waitFor();
    // Place the hour-long session in the past so the thresholds have something to judge.
    const end = Date.parse(db.prepare('SELECT ended_at FROM live_sessions WHERE id = ?').get(sessionId).ended_at);
    const at = (m) => new Date(end - (60 - m) * 60_000).toISOString();
    db.prepare('UPDATE live_sessions SET started_at = ? WHERE id = ?').run(at(0), sessionId);
    const uid = (e) => db.prepare('SELECT id FROM users WHERE email = ?').get(e).id;
    db.prepare('UPDATE attendance_intervals SET joined_at = ? WHERE session_id = ? AND user_id = ?').run(at(30), sessionId, uid('asha@e2e.test'));
    db.prepare('UPDATE attendance_intervals SET joined_at = ? WHERE session_id = ? AND user_id = ?').run(at(1), sessionId, uid('ben@e2e.test'));
    db.prepare('UPDATE attendance_intervals SET joined_at = ? WHERE session_id = ? AND user_id = ?').run(at(14), sessionId, uid('dev@e2e.test'));
    await teacher.goto(`${srv.base}/live`);
    await teacher.getByText('Recently ended').waitFor();
    await teacher.getByRole('button', { name: 'Attendance' }).last().click();
    const dlg = teacher.getByRole('dialog', { name: 'Attendance' });
    const rowOf = (n) => dlg.getByRole('row').filter({ hasText: n });
    await rowOf('Asha Iyer').getByText('Partial').waitFor();
    await rowOf('Ben Das').getByText('Present').waitFor();
    await rowOf('Dev Mehta').getByText('Late').waitFor();
    await dlg.getByText('Present 1').waitFor();
  });

  await step('A correction needs a reason, keeps the calculated status and is audited', async () => {
    const dlg = teacher.getByRole('dialog', { name: 'Attendance' });
    await dlg.getByRole('button', { name: 'Correct Asha Iyer' }).click();
    const fix = teacher.getByRole('dialog', { name: 'Correct Asha Iyer' });
    await fix.getByText('Calculated from join times: Partial', { exact: false }).waitFor();
    await fix.getByLabel('New status').selectOption('excused');
    assert.equal(await fix.getByRole('button', { name: 'Save correction' }).isDisabled(), true);
    await fix.getByLabel('Reason').fill('Network outage in Room 4');
    await fix.getByRole('button', { name: 'Save correction' }).click();
    await dlg.getByRole('row').filter({ hasText: 'Asha Iyer' }).getByText('Excused · corrected').waitFor();
    const a = db.prepare("SELECT detail FROM audit_events WHERE action = 'attendance.corrected'").get();
    assert.ok(a && !a.detail.includes('Network'), 'audit holds metadata only');
    await shot(teacher, 'm3-10-register-corrected.png');
  });

  await step('The register exports to CSV and Excel', async () => {
    const dlg = teacher.getByRole('dialog', { name: 'Attendance' });
    const [csv] = await Promise.all([teacher.waitForEvent('download'), dlg.getByRole('button', { name: 'CSV' }).click()]);
    const text = fs.readFileSync(await csv.path(), 'utf8');
    assert.ok(text.startsWith('\uFEFFDate,Session'));
    assert.ok(text.includes('Asha Iyer') && text.includes('excused') && text.includes('Network outage in Room 4'));
    const [xlsx] = await Promise.all([teacher.waitForEvent('download'), dlg.getByRole('button', { name: 'Excel' }).click()]);
    assert.match(xlsx.suggestedFilename(), /^attendance-.*\.xlsx$/);
    assert.equal(fs.readFileSync(await xlsx.path()).subarray(0, 2).toString(), 'PK');
    await dlg.getByRole('button', { name: 'Done' }).click();
  });

  await step('The date-range report lists the session for its host', async () => {
    await teacher.getByRole('button', { name: 'Attendance' }).first().click();
    const dlg = teacher.getByRole('dialog', { name: 'Attendance reports' });
    await dlg.getByTestId('att-summary').filter({ hasText: '1 session · 3 records' }).waitFor();
    await dlg.getByLabel('Person').fill('S-02');
    await dlg.getByTestId('att-summary').filter({ hasText: '1 record' }).waitFor();
    await shot(teacher, 'm3-11-report.png');
    await dlg.getByRole('button', { name: 'Done' }).click();
  });

  await step('Students cannot open the register', async () => {
    const r = await asha.request.get(`${srv.base}/api/live/sessions/${sessionId}/attendance`, { headers: { 'x-bright-board': '1' } });
    assert.equal(r.status(), 404);
  });

  await step('No page errors in any browser', async () => {
    assert.deepEqual(errors, []);
  });
} catch {
  // reported by step()
} finally {
  await browser.close();
  srv.finish('m3-attendance.json');
}
