// End-to-end check of what teachers' devices do when their server is put back to a backup, in a real
// browser against a real local server: work saved after the backup was made goes back up by itself, a
// second device ends with the same, changes made meanwhile are kept, and a board that was deleted from
// the cloud is said to be so, once, without copies piling up.
// Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m8-restore.js
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadConfig } from '../server/config.js';
import { migrationNames } from '../server/db.js';
import { createApp } from '../server/app.js';
import { createBackup, restoreBackup } from '../server/backup.js';
import { freePort } from './port.js';
import { withToolbar } from './toolbar.js';

let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire(import.meta.url)('playwright')); }
chromium = withToolbar(chromium);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'e2e', 'output');
fs.mkdirSync(out, { recursive: true });
if (!fs.existsSync(path.join(root, 'client', 'dist', 'index.html'))) throw new Error('Run npm run build first.');
const place = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-e2e-restore-')), dataDir = path.join(place, 'data');
const port = await freePort(), base = `http://localhost:${port}`;
const config = loadConfig({ BB_ENV: 'development', BB_PORT: String(port), BB_PUBLIC_URL: base, BB_DATA_DIR: dataDir, BB_SECRET: 'e2e-restore-'.padEnd(64, 'x'), BB_MAIL_TRANSPORT: 'capture', BB_RATE_LIMIT_SCALE: '50', BB_RESEND_SECONDS: '0' });
let app, server;
const start = async () => { app = createApp({ config }); server = await new Promise((r) => { const s = app.listen(port, () => r(s)); }); };
const stop = async () => { server.closeAllConnections(); await new Promise((r) => server.close(r)); app.locals.db.close(); };
await start();

const results = [];
const step = async (name, fn) => {
  const t = Date.now();
  try { await fn(); results.push({ name, ok: true }); console.log(`  ✓ ${name} (${Date.now() - t} ms)`); }
  catch (e) { results.push({ name, ok: false, error: e.message }); console.log(`  ✗ ${name}\n    ${e.stack?.split('\n').slice(0, 4).join('\n    ')}`); throw e; }
};
const until = async (what, fn, ms = 20_000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 200)); } throw new Error(`Timed out: ${what}`); };
const email = 'meera@restore.test';
const mails = async () => (await (await fetch(`${base}/api/dev/mailbox`)).json()).messages.filter((m) => m.to === email);
const boards = () => app.locals.db.prepare('SELECT id, title, head_version head FROM boards WHERE deleted_at IS NULL ORDER BY created_at').all();
async function draw(page, x0, y0) {
  const b = await page.locator('.pane .surface').first().boundingBox();
  await page.mouse.move(b.x + x0, b.y + y0); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(b.x + x0 + i * 18, b.y + y0 + Math.sin(i) * 12);
  await page.mouse.up();
}
const waitStrokes = (page, n) => page.waitForFunction((n) => document.querySelector('.pane')?.querySelectorAll('svg.ink > g > path[fill]:not(.live)').length === n, n, { timeout: 20_000 });
const synced = async (page) => { await page.waitForTimeout(300); await page.getByTestId('sync-status').filter({ hasText: 'Saved in the cloud' }).waitFor({ timeout: 25_000 }); };
const kick = (page) => page.evaluate(() => window.dispatchEvent(new Event('online')));
const signIn = async (page) => {
  await page.goto(base); await page.getByRole('button', { name: 'Continue with email' }).click();
  await page.getByLabel('Email address').fill(email); const n = (await mails()).length;
  await page.getByRole('button', { name: 'Send code' }).click(); await page.getByLabel('Six-digit code').waitFor();
  const code = await until('the code', async () => { const l = await mails(); return l.length > n && /\b(\d{6})\b/.exec(l[0].text)?.[1]; });
  await page.getByLabel('Six-digit code').fill(code); await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('heading', { name: /Meera/ }).waitFor();
};
async function newBoard(page) {
  await page.goto(base); await page.getByRole('button', { name: /New board/ }).click(); await page.waitForURL(/\/board\//);
  await page.locator('.pane .surface').first().waitFor(); await draw(page, 80, 100); await synced(page);
  return new URL(page.url()).pathname;
}

const browser = await chromium.launch();
try {
  console.log(`Bright Board restored server end-to-end on ${base}`);
  const errors = [], pageOf = async (w, h) => { const c = await browser.newContext({ viewport: { width: w, height: h } }), p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); return { c, p }; };
  const { p: laptop } = await pageOf(1366, 768), { c: panelC, p: panel } = await pageOf(1920, 1080);
  let first, later, backup;

  await step('A teacher saves a board from a laptop, and a classroom panel has it too', async () => {
    await app.locals.accounts.bootstrapOwner({ orgCode: 'restore-school', orgName: 'Restore School', kind: 'education', ownerName: 'Owner', ownerEmail: 'owner@restore.test' });
    const owner = app.locals.db.prepare("SELECT * FROM users WHERE email = 'owner@restore.test'").get();
    await app.locals.accounts.createMember(owner, { displayName: 'Meera Rao', memberId: 'T-0001', email, role: 'teacher', workspace: 'education' });
    await laptop.goto(/(https?:\/\/\S+\/invite\/\S+)/.exec((await mails())[0].text)[1]);
    await laptop.getByLabel('Confirm the invited email address').fill(email); await laptop.getByRole('button', { name: 'Send a one-time code' }).click();
    const code = await until('the code', async () => /\b(\d{6})\b/.exec((await mails())[0].text)?.[1]);
    await laptop.getByLabel('Six-digit code').fill(code); await laptop.getByRole('button', { name: 'Continue' }).click();
    await laptop.getByRole('heading', { name: 'How should we address you?' }).waitFor(); await laptop.getByRole('button', { name: 'Set up display' }).click();
    await laptop.getByLabel('Diagonal').selectOption('laptop'); await laptop.getByRole('button', { name: 'Open Bright Board' }).click(); await laptop.getByRole('heading', { name: /Meera/ }).waitFor();
    first = await newBoard(laptop);
    await signIn(panel); await panel.locator('.board-card').first().waitFor({ timeout: 20_000 }); await panel.goto(base + first); await waitStrokes(panel, 1);
  });

  await step('The backup is made; more is written after it, and a second board', async () => {
    backup = (await createBackup({ config, to: path.join(place, 'copies') })).dir;
    await draw(laptop, 80, 260); await synced(laptop); await until('the newer version', () => boards()[0].head > 1);
    later = await newBoard(laptop); await until('two boards', () => boards().length === 2);
    await laptop.goto(base); await laptop.getByRole('heading', { name: /Meera/ }).waitFor();
  });

  await step('The server is lost and put back from the backup: it has the older board only', async () => {
    await stop(); fs.renameSync(dataDir, `${dataDir}-lost`); // as on a new computer: nothing of it left
    await restoreBackup({ config, from: backup, known: migrationNames() }); await start();
    assert.equal(boards().length, 1); assert.equal(boards()[0].head, 1);
  });

  await step('The laptop sends both back by itself, and the panel gets the newest', async () => {
    // The sign-in made before the backup still counts.
    await laptop.reload(); await laptop.getByRole('heading', { name: /Meera/ }).waitFor(); await kick(laptop);
    await until('both boards back', () => { const l = boards(); return l.length === 2 && l.find((b) => first.endsWith(b.id)).head === 2; });
    assert.ok(later.endsWith(boards().find((b) => !first.endsWith(b.id)).id));
    await panel.goto(base); await kick(panel);
    await until('the panel has two', async () => (await panel.locator('.board-card').count()) === 2);
    await panel.goto(base + first); await waitStrokes(panel, 2);
    assert.equal(boards().length, 2, 'and no copies were made');
  });

  await step('Writing carries on as before on both', async () => {
    await draw(panel, 120, 420); await synced(panel); await until('the panel’s version', () => boards().find((b) => first.endsWith(b.id)).head === 3);
    await laptop.goto(base); await kick(laptop); await laptop.waitForTimeout(1500); await laptop.goto(base + first); await waitStrokes(laptop, 3);
  });

  await step('Put back again while the panel holds changes it never sent: nothing is lost', async () => {
    const b2 = (await createBackup({ config, to: path.join(place, 'copies') })).dir;
    await draw(laptop, 300, 500); await synced(laptop); await until('version 4', () => boards().find((b) => first.endsWith(b.id)).head === 4);
    await laptop.goto(base);
    await panelC.setOffline(true); await draw(panel, 600, 200); await waitStrokes(panel, 4); await panel.waitForTimeout(2500);
    await stop(); fs.rmSync(`${dataDir}-lost`, { recursive: true }); fs.renameSync(dataDir, `${dataDir}-lost`); await restoreBackup({ config, from: b2, known: migrationNames() }); await start();
    await laptop.reload(); await kick(laptop); await until('the laptop’s work', () => boards().find((b) => first.endsWith(b.id)).head === 4);
    await panelC.setOffline(false); await kick(panel);
    await until('the panel’s own copy beside it', () => boards().length === 3, 30_000);
    assert.match(boards().at(-1).title, /this device/);
  });

  await step('A board deleted from the cloud stays on the other device, said once and with no copies', async () => {
    await panel.goto(base); await until('the panel is settled', async () => (await panel.locator('.board-card').count()) === 3);
    await laptop.goto(base + later); await synced(laptop);
    const card = panel.locator('.board-card').filter({ has: panel.locator('.board-open') });
    const tenant = app.locals.db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    app.locals.storage.remove(tenant, later.split('/').at(-1));
    await draw(laptop, 80, 300); await laptop.getByTestId('sync-status').filter({ hasText: 'Not in the cloud yet' }).waitFor({ timeout: 25_000 });
    assert.match(await laptop.getByTestId('sync-status').getAttribute('title'), /deleted there/);
    await laptop.screenshot({ path: `${out}/m8-gone.png` });
    await draw(laptop, 80, 380); await laptop.waitForTimeout(12_000);
    assert.equal(boards().length, 2, 'it did not come back, and no copies were made'); assert.ok(card);
    await panel.reload(); await kick(panel); await panel.waitForTimeout(1500);
    assert.equal(await panel.locator('.sync-chip.sync-failed').count(), 1);
    // Keeping it in the cloud again is the teacher's own choice.
    await laptop.getByRole('button', { name: 'Save session' }).click();
    await laptop.getByRole('button', { name: 'Stop saving here' }).click(); await laptop.getByRole('button', { name: 'Keep in the cloud' }).click();
    await until('it is back by choice', () => boards().length === 3);
  });

  await step('No page errors', async () => { assert.deepEqual(errors, []); });
} finally {
  await browser.close(); try { await stop(); } catch { /* stopped */ }
  fs.rmSync(place, { recursive: true, force: true });
  console.log(`\n${results.filter((r) => r.ok).length}/${results.length} steps passed.`);
  process.exitCode = results.length && results.every((r) => r.ok) ? 0 : 1;
}
