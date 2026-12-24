// Browser check for privacy, licences, the server check and the operator page: a member reads what
// is kept and downloads their copy; an administrator sets limits and a notice and erases someone
// who left; a licence is installed; a paused organisation can still read and download.
// Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m5-privacy.js
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import { chromium, startServer, out } from './harness.js';
import { totp } from '../server/security.js';
import { newBoard } from '../shared/board-model.js';
import { writePackage } from '../shared/package.js';
import { signLicence } from '../server/services/licence.js';

const pair = crypto.generateKeyPairSync('ed25519'), KEY = 'e2e-operator-key-0123456789-abcdefghij';
const inDays = (n) => new Date(Date.now() + n * 864e5).toISOString();
const licence = (f = {}) => signLicence({ id: 'BB-E2E', org: 'priv-e2e', plan: 'School', people: 40, storageGb: 50, issued: inDays(0), until: inDays(200), ...f }, pair.privateKey);
const srv = await startServer('privacy', { BB_LICENCE_PUBLIC_KEY: pair.publicKey.export({ type: 'spki', format: 'pem' }), BB_OPERATOR_KEY: KEY });
const step = (t, fn) => srv.step(t, fn);
const { accounts, storage, db } = srv.app.locals;
const row = (sql, ...a) => db.prepare(sql).get(...a);
const toast = (p, text) => p.locator('.toast', { hasText: text }).waitFor();
const shot = (p, name) => p.screenshot({ path: path.join(out, `m5-${name}.png`), fullPage: true });

const browser = await chromium.launch(), errors = [];
// Accepts an invitation; an administrator also turns on two-step verification.
async function person(email, name, admin) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 800 }, acceptDownloads: true }), page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(await srv.linkFor(email));
  await page.getByLabel('Confirm the invited email address').fill(email);
  await page.getByRole('button', { name: 'Send a one-time code' }).click();
  await page.getByLabel('Six-digit code').fill(await srv.codeFor(email));
  await page.getByRole('button', { name: 'Continue' }).click();
  let secret = null;
  if (admin) {
    await page.getByRole('heading', { name: 'Turn on two-step verification' }).waitFor();
    secret = (await page.getByTestId('mfa-secret').textContent()).replace(/\s/g, '');
    await page.getByLabel('Six-digit code').fill(totp(secret));
    await page.getByRole('button', { name: 'Turn on' }).click();
    await page.getByRole('button', { name: /saved them/ }).click();
  }
  await page.getByRole('heading', { name: 'How should we address you?' }).waitFor();
  await page.getByLabel('Display name').fill(name);
  await page.getByRole('button', { name: 'Set up display' }).click();
  await page.getByLabel('Diagonal').selectOption('laptop');
  await page.getByRole('button', { name: 'Open Bright Board' }).click();
  await page.getByRole('heading', { name: new RegExp(name) }).waitFor();
  return { page, secret };
}

try {
  console.log(`Bright Board privacy, licence and operator on ${srv.base}`);
  let owner, meera, op;
  const ownerRow = () => row("SELECT * FROM users WHERE email = 'owner@priv-e2e.test'");
  await step('Two people sign in; one of them leaves', async () => {
    await accounts.bootstrapOwner({ orgCode: 'priv-e2e', orgName: 'Riverside School', kind: 'both', ownerName: 'Asha Verma', ownerEmail: 'owner@priv-e2e.test' });
    owner = await person('owner@priv-e2e.test', 'Asha', true); srv.page = owner.page;
    for (const [displayName, memberId, email, role] of [['Meera Rao', 'T-1', 'meera@priv-e2e.test', 'teacher'], ['Kabir Shah', 'T-2', 'kabir@priv-e2e.test', 'teacher']]) await accounts.createMember(ownerRow(), { displayName, memberId, email, role, workspace: 'education' });
    meera = await person('meera@priv-e2e.test', 'Meera');
    for (const [who, title] of [['T-1', 'Lens notes'], ['T-2', 'Old plan']]) {
      db.prepare("UPDATE users SET status = 'active' WHERE member_id = ?").run(who);
      const b = newBoard({ title }); await storage.putVersion(row('SELECT * FROM users WHERE member_id = ?', who), b.id, { bytes: await writePackage(b, {}), baseVersion: 0, opId: `op-${b.id}`, deviceId: null, note: null });
    }
    accounts.setMemberStatus(ownerRow(), row("SELECT id FROM users WHERE member_id = 'T-2'").id, 'cancel');
  });

  await step('An administrator installs the licence and reads the server check', async () => {
    const p = owner.page;
    await p.reload(); await p.getByTestId('licence-note').getByText('No licence is installed yet').waitFor();
    await p.getByRole('button', { name: 'Licence' }).click();
    const card = p.getByTestId('licence');
    await card.getByLabel('Install your licence').fill(licence({ org: 'someone-else' })); await card.getByRole('button', { name: 'Install' }).click();
    await card.getByRole('alert').getByText('someone-else').waitFor();
    await card.getByLabel('Install your licence').fill(licence()); await card.getByRole('button', { name: 'Install' }).click();
    await card.getByText('Active').waitFor(); await card.getByText('2 of 40').waitFor();
    const check = p.getByTestId('server-check'); await check.getByText('No backup has been made').waitFor();
    const [d] = await Promise.all([p.waitForEvent('download'), check.getByRole('button', { name: /Download for support/ }).click()]);
    const text = fs.readFileSync(await d.path(), 'utf8'); for (const no of ['Meera', 'Asha', '@', 'Lens']) assert.ok(!text.includes(no), no);
    await shot(p, 'licence');
  });

  await step('The organisation’s logo is redrawn small and shown on everyone’s home', async () => {
    const p = owner.page;
    await p.getByTestId('logo').locator('input[type=file]').setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="300"><rect width="900" height="300" rx="60" fill="#1c7c6c"/><text x="450" y="195" font-size="150" text-anchor="middle" fill="#fff" font-family="sans-serif">Riverside</text></svg>') });
    await p.getByAltText('Your logo').waitFor();
    const kept = JSON.parse(row('SELECT data FROM tenant_settings').data).logo; assert.match(kept, /^data:image\/png;base64,/); assert.ok(kept.length <= 48_000);
    await meera.page.reload(); await meera.page.locator('.org-logo').waitFor();
  });

  await step('Limits and the privacy notice are set, with a warning before anything is deleted', async () => {
    const p = owner.page;
    await p.getByRole('tab', { name: 'Privacy' }).click();
    await p.getByTestId('keepMessagesDays').selectOption('90');
    await p.getByRole('dialog').getByText('cannot be undone').waitFor(); await p.getByRole('button', { name: 'Cancel' }).click();
    assert.equal(await p.getByTestId('keepMessagesDays').inputValue(), '');
    await p.getByTestId('keepMessagesDays').selectOption('90'); await p.getByRole('button', { name: 'Delete anything older' }).click(); await toast(p, 'Saved');
    await p.getByLabel('Your privacy notice').fill('We use Bright Board to teach.\nWe keep attendance for the school year.');
    await p.getByLabel('Who to contact').fill('the school office'); await p.getByRole('button', { name: 'Save', exact: true }).click(); await toast(p, 'Members see this');
    await shot(p, 'privacy');
  });

  await step('Erasing someone who left: their board is given on, a fresh code is asked for, and what remains is said', async () => {
    const p = owner.page;
    db.prepare("UPDATE sessions SET mfa_at = '2000-01-01T00:00:00.000Z' WHERE user_id = ?").run(ownerRow().id); db.prepare('UPDATE users SET mfa_last_step = NULL').run();
    await p.getByTestId('left').getByRole('button', { name: 'Erase Kabir Shah' }).click();
    const dlg = p.getByRole('dialog', { name: 'Erase Kabir Shah?' }), go = dlg.getByRole('button', { name: 'Erase for good' });
    assert.ok(await go.isDisabled()); await dlg.getByText('Deleted with every version').waitFor();
    await dlg.getByTestId('erase-boards').selectOption('T-1'); await dlg.getByLabel('Type T-2 to confirm').fill('T-2'); await go.click();
    await p.getByRole('dialog', { name: 'Confirm it’s you' }).getByLabel('Six-digit code').fill(totp(owner.secret)); await p.getByRole('button', { name: 'Confirm' }).click();
    const done = p.getByRole('dialog', { name: 'Kabir Shah was erased' }); await done.getByText('Backups made before today').waitFor(); await shot(p, 'erased');
    await done.getByRole('button', { name: 'Done' }).click(); await p.getByText('No one is waiting').waitFor();
    assert.equal(row("SELECT COUNT(*) n FROM users WHERE display_name = 'Kabir Shah' OR email LIKE 'kabir%'").n, 0);
    assert.equal(row("SELECT COUNT(*) n FROM boards WHERE title = 'Old plan' AND deleted_at IS NULL").n, 1);
  });

  await step('A member reads what is kept and downloads a copy with their boards', async () => {
    const p = meera.page;
    await p.getByRole('button', { name: /^Your account/ }).click(); await p.getByRole('button', { name: 'Your data' }).click();
    await p.getByText('We keep attendance for the school year.').waitFor(); await p.getByText('the school office').waitFor(); await p.getByRole('cell', { name: '90 days', exact: true }).waitFor();
    const [d] = await Promise.all([p.waitForEvent('download'), p.getByTestId('take-copy').click()]);
    const z = unzipSync(fs.readFileSync(await d.path())); assert.deepEqual(Object.keys(z).sort(), ['boards/Lens notes.brightboard', 'boards/Old plan.brightboard', 'records.json']);
    assert.equal(JSON.parse(strFromU8(z['records.json'])).account.email, 'meera@priv-e2e.test'); await shot(p, 'your-data');
  });

  await step('The operator page needs its key, shows counts and adds an organisation', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 800 } }); op = await ctx.newPage(); op.on('pageerror', (e) => errors.push(e.message));
    await op.goto(`${srv.base}/operator`); await op.getByLabel('Operator key').fill('wrong-key-wrong-key-wrong-key-wrong'); await op.getByRole('button', { name: 'Open' }).click(); await op.getByText('not valid').waitFor();
    await op.getByLabel('Operator key').fill(KEY); await op.getByRole('button', { name: 'Open' }).click();
    const o = op.getByTestId('organisation'); await o.locator('b', { hasText: 'Riverside School' }).waitFor(); await o.getByText('2 boards').waitFor();
    assert.ok(!/Meera|Asha|Lens/.test(await op.locator('main').textContent()));
    await op.getByRole('button', { name: 'Add' }).click();
    for (const [l, v] of [['Organisation name', 'Hill College'], ['Organisation code', 'hill'], ['Owner’s name', 'Nina'], ['Owner’s email', 'nina@hill.test']]) await op.getByLabel(l).fill(v);
    await op.getByRole('button', { name: 'Add and invite the owner' }).click(); await toast(op, 'Hill College added'); await op.getByTestId('organisation').nth(1).waitFor(); assert.equal(await op.getByTestId('organisation').count(), 2); await srv.linkFor('nina@hill.test');
    await shot(op, 'operator');
  });

  await step('A paused organisation still opens and downloads; resuming brings saving back', async () => {
    await op.getByRole('button', { name: 'Pause Riverside School' }).click(); await op.getByLabel('Reason').fill('Unpaid invoice'); await op.getByRole('dialog').getByRole('button', { name: 'Pause' }).click(); await toast(op, 'Riverside School paused');
    const p = meera.page; await p.reload(); await p.getByText('Riverside School is paused.').waitFor();
    const [d] = await Promise.all([p.waitForEvent('download'), p.getByTestId('take-copy').click()]); assert.ok(unzipSync(fs.readFileSync(await d.path()))['boards/Lens notes.brightboard']);
    await p.getByRole('button', { name: 'Home', exact: true }).click(); await p.getByRole('button', { name: 'Open Lens notes' }).click(); await p.locator('main.stage').waitFor();
    await op.getByRole('button', { name: 'Resume Riverside School' }).click(); await toast(op, 'Riverside School resumed');
    await owner.page.getByRole('tab', { name: 'Audit log' }).click(); await owner.page.getByRole('cell', { name: 'org paused' }).waitFor();
  });
  await step('Switches turned off for one person: no new boards, no picture exports, less of Admin', async () => {
    const id = row("SELECT id FROM users WHERE member_id = 'T-1'").id, set = (who, f) => db.prepare('UPDATE users SET features = ? WHERE id = ?').run(JSON.stringify(f), who);
    set(id, { 'board.create': false, 'board.export': false }); const p = meera.page;
    await p.goto(srv.base); await p.getByRole('button', { name: 'Open Lens notes' }).waitFor(); assert.equal(await p.getByText('New board').count(), 0);
    await p.getByRole('button', { name: 'Open Lens notes' }).click(); await p.locator('main.stage').waitFor();
    await p.getByRole('button', { name: /^Save/ }).first().click(); await p.getByRole('button', { name: 'Save to device' }).waitFor();
    assert.equal(await p.getByRole('button', { name: 'Page as PNG' }).count(), 0); assert.ok(await p.getByRole('button', { name: 'Save to device' }).isEnabled());
    set(ownerRow().id, { 'audit.view': false }); const o = owner.page; await o.goto(`${srv.base}/admin`); await o.getByRole('tab', { name: 'Members' }).waitFor();
    assert.equal(await o.getByRole('tab', { name: 'Audit log' }).count(), 0); set(ownerRow().id, {}); set(id, {});
  });
  assert.deepEqual(errors, []);
} catch (e) { console.error(e.message.split('\n')[0]); process.exitCode = 1; }
finally { await browser.close(); srv.finish('m5-privacy-results.json'); }
