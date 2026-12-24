// Browser check for M2 administration: editing a member's role, class, storage limit and
// feature switches; ending a member's signed-in device; issuing a new activation secret;
// organisation storage settings; and the ownership handover, with the fresh two-step prompt
// on both sides and an audit trail. Mail is captured locally.
// Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m2-admin.js
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { chromium, startServer, out } from './harness.js';
import { totp } from '../server/security.js';
import { newBoard } from '../shared/board-model.js';
import { writePackage } from '../shared/package.js';

const srv = await startServer('admin');
const step = (t, fn) => srv.step(t, fn);
const { accounts, db } = srv.app.locals;
const row = (sql, ...a) => db.prepare(sql).get(...a);
const staleMfa = (email) => db.prepare("UPDATE sessions SET mfa_at = '2000-01-01T00:00:00.000Z' WHERE user_id = (SELECT id FROM users WHERE email = ?) AND mfa_at IS NOT NULL").run(email);
const toast = (page, text) => page.locator('.toast', { hasText: text }).waitFor();

// An admin accepts their invitation, turns on two-step verification and reaches Home.
async function adminPage(browser, email, name) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 800 }, acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto(await srv.linkFor(email));
  await page.getByLabel('Confirm the invited email address').fill(email);
  await page.getByRole('button', { name: 'Send a one-time code' }).click();
  await page.getByLabel('Six-digit code').fill(await srv.codeFor(email));
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('heading', { name: 'Turn on two-step verification' }).waitFor();
  const secret = (await page.getByTestId('mfa-secret').textContent()).replace(/\s/g, '');
  await page.getByLabel('Six-digit code').fill(totp(secret));
  await page.getByRole('button', { name: 'Turn on' }).click();
  await page.getByRole('button', { name: /saved them/ }).click();
  await page.getByRole('heading', { name: 'How should we address you?' }).waitFor();
  await page.getByLabel('Display name').fill(name);
  await page.getByRole('button', { name: 'Set up display' }).click();
  await page.getByLabel('Diagonal').selectOption('laptop');
  await page.getByRole('button', { name: 'Open Bright Board' }).click();
  await page.getByRole('heading', { name: new RegExp(name) }).waitFor();
  return { ctx, page, secret };
}

const browser = await chromium.launch();
try {
  console.log(`Bright Board M2 administration on ${srv.base}`);
  const errors = [];
  let owner; let deputy; let teacherCtx;
  const ownerRow = () => row('SELECT * FROM users WHERE email = ?', 'owner@admin-e2e.test');

  await step('Owner signs in with two-step verification; a teacher signs in on another device', async () => {
    await accounts.bootstrapOwner({ orgCode: 'admin-e2e', orgName: 'Riverside School', kind: 'both', ownerName: 'Asha Verma', ownerEmail: 'owner@admin-e2e.test' });
    owner = await adminPage(browser, 'owner@admin-e2e.test', 'Asha');
    srv.page = owner.page;
    owner.page.on('pageerror', (e) => errors.push(e.message));
    await accounts.createMember(ownerRow(), { displayName: 'Meera Rao', memberId: 'T-0001', email: 'meera@admin-e2e.test', role: 'teacher', workspace: 'education' });
    teacherCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const tp = await teacherCtx.newPage();
    await tp.goto(await srv.linkFor('meera@admin-e2e.test'));
    await tp.getByLabel('Confirm the invited email address').fill('meera@admin-e2e.test');
    await tp.getByRole('button', { name: 'Send a one-time code' }).click();
    await tp.getByLabel('Six-digit code').fill(await srv.codeFor('meera@admin-e2e.test'));
    await tp.getByRole('button', { name: 'Continue' }).click();
    await tp.getByRole('button', { name: 'Set up display' }).waitFor();
    teacherCtx.page = tp;
  });

  const openMember = async (name) => {
    const p = owner.page;
    await p.getByRole('button', { name: `Manage ${name}` }).click();
    const dlg = p.getByRole('dialog', { name });
    await dlg.getByRole('heading', { name: 'Signed-in devices' }).waitFor();
    return dlg;
  };

  await step('Admin edits role, class, storage limit and a feature switch; it applies at once', async () => {
    const p = owner.page;
    await p.getByRole('button', { name: 'Admin' }).click();
    await p.getByRole('heading', { name: 'People & permissions' }).waitFor();
    const dlg = await openMember('Meera Rao');
    assert.equal(await dlg.getByTestId('member-sessions').locator('.listrow').count(), 1);
    await dlg.getByTestId('member-role').selectOption('editor');
    await dlg.getByLabel('Class or team').fill('Physics 9B');
    await dlg.getByTestId('member-quota').fill('64');
    await dlg.getByLabel('Export pages as pictures').uncheck();
    await p.screenshot({ path: `${out}/m2-20-member.png` });
    // On a short screen the middle scrolls; the name and Save changes never leave it.
    const size = p.viewportSize();
    await p.setViewportSize({ width: 1280, height: 600 });
    for (const to of [0, 1e5]) {
      const r = await dlg.evaluate((d, y) => { const b = d.querySelector('.dialog-body'); b.scrollTop = y; const at = (s) => d.querySelector(s).getBoundingClientRect(); return { scrolls: b.scrollHeight > b.clientHeight, top: at('.dialog-head').top, foot: at('.dialog-foot').bottom, h: innerHeight }; }, to);
      assert.ok(r.scrolls && r.top >= 0 && r.foot <= r.h, `title or buttons left the screen: ${JSON.stringify(r)}`);
    }
    await p.setViewportSize(size);
    await dlg.getByTestId('member-save').click();
    await toast(p, 'Changes saved');
    const u = row("SELECT * FROM users WHERE member_id = 'T-0001'");
    assert.equal(u.role, 'editor');
    assert.equal(u.group_name, 'Physics 9B');
    assert.equal(u.storage_limit_mb, 64);
    assert.deepEqual(JSON.parse(u.features), { 'board.export': false });
    await dlg.getByText('64.0 MB').or(dlg.getByText('64 MB')).first().waitFor();
  });

  await step('The boxes of a form are wide enough to write in', async () => {
    const p = owner.page, narrow = await p.locator('.form-grid .field:visible').evaluateAll((l) => l.map((e) => e.getBoundingClientRect().width).filter((w) => w < 120));
    assert.ok(await p.locator('.form-grid .field:visible').count() > 2); assert.deepEqual(narrow, []);
  });

  await step('Admin signs the teacher out of their device; the teacher is back at sign-in', async () => {
    const p = owner.page;
    const dlg = p.getByRole('dialog', { name: 'Meera Rao' });
    await dlg.getByTestId('member-sessions').getByRole('button', { name: 'Sign out' }).click();
    await toast(p, 'That device is signed out');
    await dlg.getByText('Not signed in anywhere.').waitFor();
    await dlg.getByRole('button', { name: 'Close' }).last().click();
    const tp = teacherCtx.page;
    await tp.reload();
    await tp.getByRole('heading', { name: 'Welcome to Bright Board' }).waitFor();
  });

  await step('Organisation-ID member gets a new activation secret; only the new one works', async () => {
    const p = owner.page;
    const made = await accounts.createMember(ownerRow(), { displayName: 'Kabir Shah', memberId: 'STU-0107', role: 'student', workspace: 'education' });
    await p.getByRole('tab', { name: 'Audit log' }).click();
    await p.getByRole('tab', { name: 'Members' }).click();
    const dlg = await openMember('Kabir Shah');
    await dlg.getByRole('button', { name: 'New activation secret' }).click();
    await p.getByRole('dialog', { name: 'Issue a new activation secret?' }).getByRole('button', { name: 'Issue new secret' }).click();
    const secret = (await p.getByTestId('reset-secret').textContent()).trim();
    assert.match(secret, /^[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/);
    await p.screenshot({ path: `${out}/m2-21-reset.png` });
    const activate = (s) => fetch(`${srv.base}/api/auth/org/activate`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-bright-board': '1', 'x-bb-device': 'e2e-device-0000000001' }, body: JSON.stringify({ orgCode: 'admin-e2e', memberId: 'STU-0107', secret: s, password: 'a long classroom passphrase' }) });
    assert.equal((await activate(made.activationSecret)).status, 400, 'the old secret no longer works');
    assert.equal((await activate(secret)).status, 200, 'the new secret activates');
    await p.getByRole('dialog', { name: 'New activation details' }).getByRole('button', { name: 'Done' }).click();
    await dlg.getByRole('button', { name: 'Close' }).last().click();
  });

  await step('Organisation settings set the default storage per person', async () => {
    const p = owner.page;
    await p.getByRole('tab', { name: 'Organisation' }).click();
    await p.getByTestId('org-quota').fill('256');
    await p.locator('form', { has: p.getByTestId('org-quota') }).getByRole('button', { name: 'Save', exact: true }).click();
    await toast(p, 'Organisation settings saved');
    const s = JSON.parse(row('SELECT data FROM tenant_settings WHERE tenant_id = ?', ownerRow().tenant_id).data);
    assert.equal(s.defaultQuotaMb, 256);
    assert.equal(await p.getByTestId('ownership').getByText('To hand over, first add another admin').count(), 1);
    // Live-session policy: guests and peer private chat stay off until an admin allows them.
    assert.equal(await p.getByTestId('live-guests').isChecked(), false);
    await p.getByTestId('live-guests').click();
    await toast(p, 'Organisation settings saved');
    await p.getByTestId('late-minutes').fill('15');
    await p.locator('form', { has: p.getByTestId('late-minutes') }).getByRole('button', { name: 'Save' }).click();
    await toast(p, 'Organisation settings saved');
    const s2 = JSON.parse(row('SELECT data FROM tenant_settings WHERE tenant_id = ?', ownerRow().tenant_id).data);
    assert.equal(s2.liveGuests, true);
    assert.equal(s2.lateMinutes, 15);
    await p.getByTestId('live-guests').click();
    await toast(p, 'Organisation settings saved');
  });

  await step('A second admin joins with two-step verification', async () => {
    await accounts.createMember(ownerRow(), { displayName: 'Dev Malhotra', memberId: 'A-0002', email: 'dev@admin-e2e.test', role: 'admin', workspace: 'both' });
    deputy = await adminPage(browser, 'dev@admin-e2e.test', 'Dev');
    deputy.page.on('pageerror', (e) => errors.push(e.message));
  });

  await step('Create ID shares a board; a member\'s boards move to a colleague', async () => {
    const { storage } = srv.app.locals;
    const seed = async (user, title) => {
      const b = newBoard({ title });
      await storage.putVersion(user, b.id, { bytes: await writePackage(b, {}), baseVersion: 0, opId: `seed-${b.id}`, deviceId: 'seed-device-0001' });
      return b.id;
    };
    const handbook = await seed(ownerRow(), 'Staff handbook');
    await seed(row("SELECT * FROM users WHERE member_id = 'T-0001'"), 'Optics lesson');
    const p = owner.page;
    await p.reload();
    await p.getByRole('tab', { name: 'Members' }).click();
    const form = p.locator('section', { has: p.getByRole('heading', { name: 'Create member ID' }) });
    await form.getByLabel('Full name').fill('Ravi Kumar');
    await form.getByLabel('Member ID').fill('T-0002');
    await form.getByLabel('Invitation email').fill('ravi@admin-e2e.test');
    await form.getByLabel('Role').selectOption('teacher');
    await form.getByLabel('Staff handbook').check();
    await form.getByLabel('Access to Staff handbook').selectOption('edit');
    await form.getByRole('button', { name: 'Review invitation' }).click();
    await p.getByRole('dialog', { name: 'Review invitation' }).getByText('Staff handbook (can edit)').waitFor();
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${out}/m2-25-create-share.png` });
    await p.getByRole('button', { name: 'Create and send invitation' }).click();
    await p.getByRole('button', { name: 'Done' }).click();
    const ravi = row("SELECT id FROM users WHERE member_id = 'T-0002'");
    assert.equal(row('SELECT access FROM board_grants WHERE board_id = ? AND user_id = ?', handbook, ravi.id).access, 'edit');

    const dlg = await openMember('Meera Rao');
    await dlg.getByText('1 board. Move them').waitFor();
    await dlg.getByTestId('move-to').selectOption('A-0002');
    await dlg.getByLabel('Meera Rao keeps').selectOption('view');
    await dlg.getByRole('button', { name: 'Move', exact: true }).click();
    await p.getByRole('dialog', { name: 'Move boards?' }).getByRole('button', { name: 'Move boards' }).click();
    await toast(p, 'Moved 1 board to Dev Malhotra');
    const moved = row("SELECT b.owner_id, u.email FROM boards b JOIN users u ON u.id = b.owner_id WHERE b.title = 'Optics lesson'");
    assert.equal(moved.email, 'dev@admin-e2e.test');
    await dlg.getByRole('button', { name: 'Close' }).last().click();
  });

  await step('Owner requests a handover; an old verification asks for a fresh code first', async () => {
    const p = owner.page;
    await p.reload();
    await p.getByRole('tab', { name: 'Organisation' }).click();
    await p.getByTestId('handover-target').selectOption({ label: 'Dev Malhotra · A-0002' });
    await p.getByRole('button', { name: 'Request handover' }).click();
    staleMfa('owner@admin-e2e.test');
    await p.getByRole('dialog', { name: 'Request ownership handover?' }).getByRole('button', { name: 'Send request' }).click();
    const re = p.getByRole('dialog', { name: 'Confirm it’s you' });
    await re.waitFor();
    await re.getByTestId('reauth-code').fill(totp(owner.secret, Date.now() + 30_000)); // the next step: each code counts once
    await re.getByRole('button', { name: 'Confirm' }).click();
    await toast(p, 'Ownership request sent to Dev Malhotra');
    await p.getByText('Waiting for Dev Malhotra to accept ownership.').waitFor();
    assert.ok((await srv.mailbox()).some((m) => m.to === 'dev@admin-e2e.test' && /owner of Riverside School/.test(m.subject)));
    await p.screenshot({ path: `${out}/m2-22-handover-sent.png` });
  });

  await step('The new admin accepts with a fresh code; exactly one owner afterwards', async () => {
    const p = deputy.page;
    await p.getByRole('button', { name: 'Admin' }).click();
    await p.getByRole('tab', { name: 'Organisation' }).click();
    await p.getByText('Asha Verma wants to make you the primary owner.').waitFor();
    await p.screenshot({ path: `${out}/m2-23-handover-accept.png` });
    await p.getByRole('button', { name: 'Accept ownership' }).click();
    staleMfa('dev@admin-e2e.test');
    await p.getByRole('dialog', { name: 'Accept ownership?' }).getByRole('button', { name: 'Accept ownership' }).click();
    const re = p.getByRole('dialog', { name: 'Confirm it’s you' });
    await re.getByTestId('reauth-code').fill(totp(deputy.secret, Date.now() + 30_000));
    await re.getByRole('button', { name: 'Confirm' }).click();
    await toast(p, 'You are now the primary owner');
    await p.getByTestId('ownership').getByText('Dev Malhotra · A-0002').waitFor();
    const owners = db.prepare('SELECT email FROM users WHERE tenant_id = ? AND is_owner = 1').all(ownerRow().tenant_id);
    assert.deepEqual(owners.map((o) => o.email), ['dev@admin-e2e.test']);
    await p.getByRole('tab', { name: 'Audit log' }).click();
    await p.getByText('owner handover accepted').waitFor();
    await p.getByText('owner handover started').waitFor();
    await p.getByText('member access reset').waitFor();
    await p.screenshot({ path: `${out}/m2-24-audit.png` });
    const [download] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Export CSV' }).click()]);
    assert.match(download.suggestedFilename(), /^audit-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = fs.readFileSync(await download.path(), 'utf8').replace(/^\uFEFF/, '');
    assert.equal(csv.split('\r\n')[0], 'time,actor,actor_member_id,action,target_type,target,detail');
    assert.ok(csv.includes('owner.handover_accepted') && csv.includes('member.work_reassigned'));
  });

  await step('The admin attendance tab reports across sessions, empty before any live session', async () => {
    const p = deputy.page;
    await p.getByRole('tab', { name: 'Attendance' }).click();
    await p.getByRole('heading', { name: 'Attendance' }).waitFor();
    await p.getByText('No attendance in this range.').waitFor();
    await p.getByTestId('att-summary').filter({ hasText: '0 sessions · 0 records' }).waitFor();
  });

  await step('No page errors', async () => {
    assert.deepEqual(errors, []);
  });
} finally {
  await browser.close();
  srv.finish('m2-admin-results.json');
}
