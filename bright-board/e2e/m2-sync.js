// End-to-end check of organisation storage across two devices of the same teacher, in a real
// browser against a real local server: save to the server → the board appears on a second
// display → both edit the same version → the later save keeps both → restore an old version →
// edits made offline sync when the connection returns.
// Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m2-sync.js
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { freePort } from './port.js';
import { withToolbar } from './toolbar.js';

let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire(import.meta.url)('playwright')); }
chromium = withToolbar(chromium);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'e2e', 'output');
fs.mkdirSync(out, { recursive: true });
if (!fs.existsSync(path.join(root, 'client', 'dist', 'index.html'))) throw new Error('Run npm run build first.');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-e2e-sync-'));
const port = await freePort();
const base = `http://localhost:${port}`;
const config = loadConfig({ BB_ENV: 'development', BB_PORT: String(port), BB_PUBLIC_URL: base, BB_DATA_DIR: dataDir, BB_SECRET: 'e2e-sync-'.padEnd(64, 'x'), BB_MAIL_TRANSPORT: 'capture', BB_RATE_LIMIT_SCALE: '50', BB_RESEND_SECONDS: '0' });
const app = createApp({ config });
const server = await new Promise((resolve) => { const s = app.listen(port, () => resolve(s)); });

const results = [];
const step = async (name, fn) => {
  const t = Date.now();
  try { await fn(); results.push({ name, ok: true, ms: Date.now() - t }); console.log(`  ✓ ${name} (${Date.now() - t} ms)`); }
  catch (e) { results.push({ name, ok: false, error: e.message }); console.log(`  ✗ ${name}\n    ${e.stack?.split('\n').slice(0, 4).join('\n    ')}`); throw e; }
};
const mailbox = async () => (await (await fetch(`${base}/api/dev/mailbox`)).json()).messages;
const lastMailTo = async (to) => (await mailbox()).find((m) => m.to === to);
// The code can land a moment after the button is pressed; wait for it.
const codeFor = async (to) => {
  for (let i = 0; i < 50; i++) {
    const m = (await mailbox()).find((x) => x.to === to && /\b\d{6}\b/.test(x.text));
    if (m) return /\b(\d{6})\b/.exec(m.text)[1];
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`No code email for ${to}`);
};
const linkFor = async (to) => /(https?:\/\/\S+\/invite\/\S+)/.exec((await lastMailTo(to)).text)[1];

// Draws a short stroke on the first whiteboard pane of a page.
async function draw(page, x0, y0) {
  const b = await page.locator('.pane .surface').first().boundingBox();
  await page.mouse.move(b.x + x0, b.y + y0);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(b.x + x0 + i * 18, b.y + y0 + Math.sin(i) * 12);
  await page.mouse.up();
}
const strokes = (page) => page.locator('.pane').first().locator('svg.ink > g > path[fill]:not(.live)').count();
const waitStrokes = (page, n) => page.waitForFunction((n) => document.querySelector('.pane')?.querySelectorAll('svg.ink > g > path[fill]:not(.live)').length === n, n, { timeout: 20_000 });
const status = (page) => page.getByTestId('sync-status');
const waitSynced = async (page, v) => {
  await status(page).filter({ hasText: v ? `Saved in the cloud · v${v}` : 'Saved in the cloud' }).waitFor({ timeout: 25_000 });
};
const versionOf = async (page) => Number(/v(\d+)/.exec(await status(page).textContent())?.[1] || 0);

const browser = await chromium.launch();
try {
  console.log(`Bright Board M2 sync end-to-end on ${base}`);
  const email = 'meera@sync.test';

  await step('Seed: organisation with one teacher invitation', async () => {
    await app.locals.accounts.bootstrapOwner({ orgCode: 'sync-school', orgName: 'Sync School', kind: 'education', ownerName: 'Owner', ownerEmail: 'owner@sync.test' });
    const owner = app.locals.db.prepare("SELECT * FROM users WHERE email = 'owner@sync.test'").get();
    await app.locals.accounts.createMember(owner, { displayName: 'Meera Rao', memberId: 'T-0001', email, role: 'teacher', workspace: 'education' });
  });

  const laptopCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const laptop = await laptopCtx.newPage();
  const errors = [];
  for (const p of [laptop]) p.on('pageerror', (e) => errors.push(e.message));

  await step('Laptop: accept the invite and choose the school server as default save location', async () => {
    await laptop.goto(await linkFor(email));
    await laptop.getByLabel('Confirm the invited email address').fill(email);
    await laptop.getByRole('button', { name: 'Send a one-time code' }).click();
    await laptop.getByLabel('Six-digit code').fill(await codeFor(email));
    await laptop.getByRole('button', { name: 'Continue' }).click();
    await laptop.getByRole('heading', { name: 'How should we address you?' }).waitFor();
    await laptop.getByLabel('Default save location').selectOption('organisation');
    await laptop.getByRole('button', { name: 'Set up display' }).click();
    await laptop.getByLabel('Diagonal').selectOption('laptop');
    await laptop.getByRole('button', { name: 'Open Bright Board' }).click();
    await laptop.getByRole('heading', { name: /Meera/ }).waitFor();
  });

  let boardPath;
  await step('Laptop: a new board syncs to the server and shows its version', async () => {
    await laptop.getByRole('button', { name: /New board/ }).click();
    await laptop.waitForURL(/\/board\//);
    boardPath = new URL(laptop.url()).pathname;
    await laptop.locator('.pane .surface').first().waitFor();
    await draw(laptop, 80, 100);
    await waitSynced(laptop);
    await laptop.screenshot({ path: `${out}/m2-01-laptop-synced.png` });
  });

  const panelCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const panel = await panelCtx.newPage();
  panel.on('pageerror', (e) => errors.push(e.message));

  await step('Panel: signing in on a second display brings the board down from the server', async () => {
    await panel.goto(base);
    await panel.getByRole('button', { name: 'Continue with email' }).click();
    await panel.getByLabel('Email address').fill(email);
    const sent = (await mailbox()).filter((m) => m.to === email).length;
    await panel.getByRole('button', { name: 'Send code' }).click();
    await panel.getByLabel('Six-digit code').waitFor();
    for (let i = 0; i < 100 && (await mailbox()).filter((m) => m.to === email).length === sent; i++) await new Promise((r) => setTimeout(r, 100));
    await panel.getByLabel('Six-digit code').fill(await codeFor(email));
    await panel.getByRole('button', { name: 'Continue' }).click();
    await panel.getByRole('heading', { name: /Meera/ }).waitFor();
    await panel.locator('.board-card').first().waitFor({ timeout: 20_000 });
    await panel.locator('.sync-chip').first().waitFor();
    await panel.screenshot({ path: `${out}/m2-02-panel-home.png` });
    await panel.goto(base + boardPath);
    await waitStrokes(panel, 1);
  });

  let v;
  await step('Both edit the same version: the later save keeps both and opens the server version', async () => {
    await waitSynced(laptop);
    v = await versionOf(laptop);
    await draw(panel, 120, 220);
    await waitSynced(panel, v + 1);
    // The laptop still has version v open and does not know about v + 1 yet.
    await draw(laptop, 80, 260);
    await laptop.getByText(/saved on another device/).first().waitFor({ timeout: 25_000 });
    await waitStrokes(laptop, 2); // now showing the panel's version
    await laptop.screenshot({ path: `${out}/m2-03-conflict.png` });
    await laptop.getByRole('button', { name: 'Open my copy' }).click();
    await laptop.waitForURL((u) => !u.pathname.endsWith(boardPath));
    await waitStrokes(laptop, 2); // original stroke + the laptop's own edit
    await laptop.goto(base);
    await laptop.getByText(/\(this device, /).first().waitFor({ timeout: 20_000 });
    assert.ok(await laptop.locator('.board-card').count() >= 2, 'both boards are listed');
  });

  await step('The kept copy is uploaded as its own server board', async () => {
    const tenant = app.locals.db.prepare("SELECT id FROM tenants WHERE code = 'sync-school'").get().id;
    const deadline = Date.now() + 20_000;
    let n = 0;
    while (Date.now() < deadline && (n = app.locals.db.prepare('SELECT COUNT(*) n FROM boards WHERE tenant_id = ? AND deleted_at IS NULL').get(tenant).n) < 2) await new Promise((r) => setTimeout(r, 500));
    assert.equal(n, 2);
  });

  await step('Restore version 1 from Save session; it becomes the newest version', async () => {
    await laptop.goto(base + boardPath);
    await waitStrokes(laptop, 2);
    await waitSynced(laptop);
    const before = await versionOf(laptop);
    await laptop.getByRole('button', { name: 'Save session' }).click();
    const list = laptop.getByTestId('versions');
    await list.waitFor();
    await laptop.waitForTimeout(400);
    await laptop.screenshot({ path: `${out}/m2-04-versions.png` });
    await list.locator('li', { hasText: /^v1 / }).getByRole('button', { name: 'Restore' }).click();
    await waitStrokes(laptop, 1);
    await waitSynced(laptop, before + 1);
  });

  await step('Offline edits are kept on the device and sync when the connection returns', async () => {
    const before = await versionOf(laptop);
    await laptopCtx.setOffline(true);
    await draw(laptop, 200, 140);
    await status(laptop).filter({ hasText: 'Offline' }).waitFor({ timeout: 20_000 });
    await laptopCtx.setOffline(false);
    await laptop.evaluate(() => window.dispatchEvent(new Event('online')));
    await waitSynced(laptop, before + 1);
    await waitStrokes(laptop, 2);
  });

  await step('No page errors', async () => {
    assert.deepEqual(errors, []);
  });
} finally {
  fs.writeFileSync(path.join(out, 'm2-results.json'), JSON.stringify(results, null, 2));
  await browser.close();
  server.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
  const ok = results.every((r) => r.ok);
  console.log(`\n${results.filter((r) => r.ok).length}/${results.length} steps passed.`);
  process.exitCode = ok ? 0 : 1;
}
