// Shared pieces for browser checks: an in-process server with capture mail, a step runner and a
// teacher who signs in through the real invitation and email-code screens.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { freePort } from './port.js';
import { withToolbar } from './toolbar.js';

let playwright;
try { playwright = await import('playwright'); } catch { playwright = createRequire(import.meta.url)('playwright'); }
export const chromium = withToolbar(playwright.chromium);

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const out = path.join(root, 'e2e', 'output');

export async function startServer(name, env = {}, { fetchImpl } = {}) {
  fs.mkdirSync(out, { recursive: true });
  if (!fs.existsSync(path.join(root, 'client', 'dist', 'index.html'))) throw new Error('Run npm run build first.');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), `bb-e2e-${name}-`));
  const port = await freePort();
  const base = `http://localhost:${port}`;
  const config = loadConfig({ BB_ENV: 'development', BB_PORT: String(port), BB_PUBLIC_URL: base, BB_DATA_DIR: dataDir, BB_SECRET: `e2e-${name}-`.padEnd(64, 'x'), BB_MAIL_TRANSPORT: 'capture', BB_RATE_LIMIT_SCALE: '50', BB_RESEND_SECONDS: '0', ...env });
  const app = createApp({ config, fetchImpl });
  const server = await new Promise((resolve) => { const s = app.listen(port, () => resolve(s)); });
  const mailbox = async () => (await (await fetch(`${base}/api/dev/mailbox`)).json()).messages;
  const results = [];
  return {
    app, base, results, mailbox,
    async step(title, fn) {
      const t = Date.now();
      try { await fn(); results.push({ name: title, ok: true, ms: Date.now() - t }); console.log(`  ✓ ${title} (${Date.now() - t} ms)`); }
      catch (e) {
        if (this.page) await this.page.screenshot({ path: path.join(out, `failure-${results.length + 1}.png`) }).catch(() => {});
        results.push({ name: title, ok: false, error: e.message }); console.log(`  ✗ ${title}\n    ${e.stack?.split('\n').slice(0, 4).join('\n    ')}`); throw e;
      }
    },
    // The code email can land a moment after the button is pressed; wait for it.
    async codeFor(to) {
      for (let i = 0; i < 50; i++) {
        const m = (await mailbox()).find((x) => x.to === to && /\b\d{6}\b/.test(x.text));
        if (m) return /\b(\d{6})\b/.exec(m.text)[1];
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error(`No code email for ${to}`);
    },
    async linkFor(to) { return /(https?:\/\/\S+\/invite\/\S+)/.exec((await mailbox()).find((m) => m.to === to).text)[1]; },
    finish(file) {
      fs.writeFileSync(path.join(out, file), JSON.stringify(results, null, 2));
      server.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
      console.log(`\n${results.filter((r) => r.ok).length}/${results.length} steps passed.`);
      process.exitCode = results.every((r) => r.ok) ? 0 : 1;
    },
  };
}

// Seeds an organisation with a teacher and signs them in on a new page; returns the page.
export async function teacherPage(srv, browser, { email = 'teacher@e2e.test', viewport = { width: 1366, height: 768 }, org = 'e2e-school', saveTo } = {}) {
  await srv.app.locals.accounts.bootstrapOwner({ orgCode: org, orgName: 'E2E School', kind: 'education', ownerName: 'Owner', ownerEmail: `owner@${org}.test` });
  const owner = srv.app.locals.db.prepare('SELECT * FROM users WHERE email = ?').get(`owner@${org}.test`);
  await srv.app.locals.accounts.createMember(owner, { displayName: 'Meera Rao', memberId: 'T-0001', email, role: 'teacher', workspace: 'education' });
  return acceptInvite(srv, browser, { email, viewport, heading: /Meera/, saveTo });
}

// Creates another member in an existing organisation and signs them in on a new page.
export async function memberPage(srv, browser, { org = 'e2e-school', email, displayName, memberId, role = 'student', group, viewport = { width: 1366, height: 768 }, saveTo }) {
  const owner = srv.app.locals.db.prepare('SELECT * FROM users WHERE email = ?').get(`owner@${org}.test`);
  await srv.app.locals.accounts.createMember(owner, { displayName, memberId, email, role, workspace: 'education', group });
  return acceptInvite(srv, browser, { email, viewport, heading: new RegExp(displayName.split(' ')[0]), saveTo });
}

async function acceptInvite(srv, browser, { email, viewport, heading, saveTo }) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto(await srv.linkFor(email));
  await page.getByLabel('Confirm the invited email address').fill(email);
  await page.getByRole('button', { name: 'Send a one-time code' }).click();
  await page.getByLabel('Six-digit code').fill(await srv.codeFor(email));
  await page.getByRole('button', { name: 'Continue' }).click();
  if (saveTo) await page.getByLabel('Default save location').selectOption(saveTo);
  await page.getByRole('button', { name: 'Set up display' }).click();
  await page.getByLabel('Diagonal').selectOption('laptop');
  await page.getByRole('button', { name: 'Open Bright Board' }).click();
  await page.getByRole('heading', { name: heading }).waitFor();
  return { ctx, page };
}
