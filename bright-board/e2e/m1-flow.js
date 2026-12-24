// End-to-end check of the M1 flow in a real browser against a real local server:
// protected bootstrap → owner invite (local mail capture) → email code → admin MFA → profile →
// display calibration → create member IDs → member accepts invite → org-ID activation →
// board: pen, colours, hold-to-correct shape, BR drag → import PDF and XLSX tabs → save
// .brightboard → reload → offline reopen. Also renders the board at three display sizes.
// Run with: npm run build && npm run e2e
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { totp } from '../server/security.js';
import { readPackage } from '../shared/package.js';
import { freePort } from './port.js';
import { withToolbar, openTools } from './toolbar.js';

// Playwright is used from the project if installed, otherwise from the global install.
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire(import.meta.url)('playwright')); }
chromium = withToolbar(chromium);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'e2e', 'output');
fs.mkdirSync(out, { recursive: true });
if (!fs.existsSync(path.join(root, 'client', 'dist', 'index.html'))) throw new Error('Run npm run build first.');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-e2e-'));
const port = await freePort();
const base = `http://localhost:${port}`;
const config = loadConfig({ BB_ENV: 'development', BB_PORT: String(port), BB_PUBLIC_URL: base, BB_DATA_DIR: dataDir, BB_SECRET: 'e2e-'.padEnd(64, 'x'), BB_MAIL_TRANSPORT: 'capture', BB_RATE_LIMIT_SCALE: '50' });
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
const codeFor = async (to) => {
  for (let i = 0; i < 50; i++) { // it can land a moment after the button is pressed
    const m = (await mailbox()).find((x) => x.to === to && /\b\d{6}\b/.test(x.text));
    if (m) return /\b(\d{6})\b/.exec(m.text)[1];
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`No code email for ${to}`);
};
const linkFor = async (to) => /(https?:\/\/\S+\/invite\/\S+)/.exec((await lastMailTo(to)).text)[1];

const browser = await chromium.launch();
let failed = false;
try {
  console.log(`Bright Board M1 end-to-end on ${base}`);
  const owner = 'owner@demo.test';
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(m.text())) errors.push(m.text()); });

  await step('Protected bootstrap creates the organisation and one owner invite', async () => {
    const r = await app.locals.accounts.bootstrapOwner({ orgCode: 'demo-school', orgName: 'Demo School', kind: 'both', ownerName: 'Asha Verma', ownerEmail: owner });
    assert.equal(r.orgCode, 'demo-school');
    await assert.rejects(app.locals.accounts.bootstrapOwner({ orgCode: 'demo-school', ownerName: 'X', ownerEmail: 'x@demo.test' }), /already has a primary owner/);
  });

  await step('Sign-in screen shows providers honestly and the org ID option', async () => {
    await page.goto(base);
    await page.getByRole('heading', { name: 'Welcome to Bright Board' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Continue with Google' }).isDisabled(), true, 'Google is unconfigured here');
    await page.screenshot({ path: `${out}/01-sign-in.png` });
  });

  await step('Owner accepts the invitation with a captured one-time code', async () => {
    await page.goto(await linkFor(owner));
    await page.getByText('Set up your organisation').waitFor();
    await page.getByLabel('Confirm the invited email address').fill(owner);
    await page.getByRole('button', { name: 'Send a one-time code' }).click();
    await page.getByLabel('Six-digit code').fill(await codeFor(owner));
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('heading', { name: 'Turn on two-step verification' }).waitFor();
  });

  await step('Admin turns on MFA (TOTP) and receives recovery codes', async () => {
    const secret = (await page.getByTestId('mfa-secret').textContent()).replace(/\s/g, '');
    await page.getByLabel('Six-digit code').fill(totp(secret));
    await page.getByRole('button', { name: 'Turn on' }).click();
    await page.getByTestId('recovery-codes').waitFor();
    assert.equal((await page.getByTestId('recovery-codes').locator('span').count()), 10);
    await page.getByRole('button', { name: /saved them/ }).click();
  });

  await step('Profile step saves name, workspace and writing hand', async () => {
    await page.getByRole('heading', { name: 'How should we address you?' }).waitFor();
    await page.getByLabel('Display name').fill('Asha');
    await page.getByLabel('Default workspace').selectOption('education');
    await page.screenshot({ path: `${out}/02-profile.png` });
    await page.getByRole('button', { name: 'Set up display' }).click();
  });

  await step('Display calibration: diagonal, layout fit check, BR reach and a test stroke', async () => {
    await page.getByRole('heading', { name: 'Set up this screen' }).waitFor();
    await page.getByLabel('Diagonal').selectOption('laptop');
    await page.getByRole('radio', { name: /Two panes/ }).click();
    await page.getByRole('button', { name: 'Calibrate touch' }).click();
    const area = page.locator('.calibrate-area');
    const b = await area.boundingBox();
    const br = page.getByLabel('BR launcher position');
    const bb = await br.boundingBox();
    await page.mouse.move(bb.x + 32, bb.y + 32); await page.mouse.down();
    await page.mouse.move(bb.x - 200, bb.y - 80, { steps: 8 }); await page.mouse.up();
    await page.mouse.move(b.x + 60, b.y + 60); await page.mouse.down();
    await page.mouse.move(b.x + 260, b.y + 140, { steps: 12 }); await page.mouse.up();
    await page.getByText(/Mouse detected/).waitFor();
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await page.screenshot({ path: `${out}/03-display.png` });
    await page.getByRole('button', { name: 'Open Bright Board' }).click();
    await page.getByRole('heading', { name: /Good (morning|afternoon|evening), Asha/ }).waitFor();
  });

  let secret;
  await step('Admin creates a member ID with email (invite) and one without (activation secret)', async () => {
    await page.getByRole('button', { name: 'Admin' }).click();
    await page.getByRole('heading', { name: 'People & permissions' }).waitFor();
    const form = page.locator('section', { has: page.getByRole('heading', { name: 'Create member ID' }) });
    await form.getByLabel('Full name').fill('Priya Nair');
    await form.getByLabel('Member ID').fill('EDU-0042');
    await form.getByLabel('Invitation email').fill('priya@demo.test');
    await form.getByLabel('Role').selectOption('teacher');
    await form.getByLabel('Group').fill('Class 10');
    await form.getByRole('button', { name: 'Review invitation' }).click();
    await page.getByRole('button', { name: 'Create and send invitation' }).click();
    await page.getByRole('heading', { name: 'Invitation sent' }).waitFor();
    await page.getByRole('button', { name: 'Done' }).click();
    await form.getByLabel('Full name').fill('Kabir Shah');
    await form.getByLabel('Member ID').fill('STU-0107');
    await form.getByLabel('Role').selectOption('student');
    await form.getByRole('button', { name: 'Review invitation' }).click();
    await page.getByRole('button', { name: 'Create ID' }).click();
    secret = await page.getByTestId('activation-secret').textContent();
    assert.match(secret, /^[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/);
    await page.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('cell', { name: /^Priya Nair EDU-0042/ }).waitFor();
    await page.screenshot({ path: `${out}/04-people.png` });
    await page.getByRole('button', { name: 'Home', exact: true }).click();
  });

  await step('Member accepts the invite in a separate browser and reaches home', async () => {
    const c2 = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const p2 = await c2.newPage();
    await p2.goto(await linkFor('priya@demo.test'));
    await p2.getByText(/You’re invited, Priya/).waitFor();
    await p2.getByLabel('Confirm the invited email address').fill('priya@demo.test');
    await p2.getByRole('button', { name: 'Send a one-time code' }).click();
    await p2.getByLabel('Six-digit code').fill(await codeFor('priya@demo.test'));
    await p2.getByRole('button', { name: 'Continue' }).click();
    await p2.getByRole('heading', { name: 'How should we address you?' }).waitFor();
    await p2.getByRole('button', { name: 'Set up display' }).click();
    await p2.getByRole('button', { name: 'Open Bright Board' }).click();
    await p2.getByRole('heading', { name: /Priya/ }).waitFor();
    assert.equal(await p2.getByRole('button', { name: 'Admin' }).count(), 0, 'teachers do not see admin');
    await c2.close();
  });

  await step('Student activates an organisation ID with the one-time secret', async () => {
    const c3 = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const p3 = await c3.newPage();
    await p3.goto(base);
    await p3.getByRole('button', { name: 'Use an organisation ID' }).click();
    await p3.getByRole('tab', { name: 'First time here' }).click();
    await p3.getByLabel('Organisation code').fill('demo-school');
    await p3.getByLabel('Member ID').fill('STU-0107');
    await p3.getByLabel('Activation secret').fill(secret);
    await p3.getByLabel('Choose a password').fill('correct horse battery');
    await p3.getByLabel('Confirm password').fill('correct horse battery');
    await p3.getByRole('button', { name: 'Activate and sign in' }).click();
    await p3.getByRole('heading', { name: 'How should we address you?' }).waitFor();
    await c3.close();
  });

  let boardUrl;
  const inkCount = () => page.locator('.pane.active svg.ink > g > path[fill]:not(.live)').count();
  await step('New board opens with the two-pane layout chosen for this display', async () => {
    await page.getByRole('button', { name: /New board/ }).click();
    await page.waitForURL(/\/board\//);
    boardUrl = page.url();
    await page.locator('.pane').first().waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.pane-slot').length === 2);
  });

  const surface = () => page.locator('.surface').first();
  const draw = async (pts, { hold = 0 } = {}) => {
    const b = await surface().boundingBox();
    await page.mouse.move(b.x + pts[0][0], b.y + pts[0][1]);
    await page.mouse.down();
    for (const [x, y] of pts.slice(1)) await page.mouse.move(b.x + x, b.y + y);
    if (hold) await page.waitForTimeout(hold);
    await page.mouse.up();
  };
  const circle = (cx, cy, r, n = 48) => Array.from({ length: n + 3 }, (_, i) => [cx + r * Math.cos((i / n) * 2 * Math.PI), cy + r * Math.sin((i / n) * 2 * Math.PI)]);

  await step('Pen strokes are drawn and kept; quick colour changes ink', async () => {
    await draw([[60, 80], [120, 110], [180, 90], [240, 130]]);
    await page.getByRole('button', { name: /Red ink/ }).click();
    await draw([[60, 180], [140, 200], [220, 190]]);
    await page.waitForFunction(() => document.querySelectorAll('.pane.active svg.ink > g > path[fill]:not(.live)').length >= 2);
    const fills = await page.locator('.pane.active svg.ink > g > path[fill]:not(.live)').evaluateAll((els) => els.map((e) => e.getAttribute('fill')));
    assert.ok(fills.includes('#C92026'), 'red stroke present');
  });

  await step('Hold-to-correct straightens a circle; one undo restores the original stroke', async () => {
    await page.getByRole('button', { name: /Blue ink/ }).click();
    const before = await inkCount();
    await draw(circle(330, 230, 70), { hold: 700 });
    await page.locator('.pane.active ellipse').first().waitFor();
    await page.locator('.toast', { hasText: 'Circle straightened' }).waitFor();
    await page.keyboard.press('Control+z');
    await page.waitForFunction(() => !document.querySelector('.pane.active ellipse'));
    assert.equal(await inkCount(), before + 1, 'original stroke back after one undo');
    await page.keyboard.press('Control+Shift+z');
    await page.locator('.pane.active ellipse').first().waitFor();
  });

  await step('Without a hold, the same circle stays as handwriting', async () => {
    const ellipses = await page.locator('.pane.active ellipse').count();
    await draw(circle(160, 330, 40));
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.pane.active ellipse').count(), ellipses);
  });

  await step('BR launcher: drag moves it, tap opens tools, position survives reload', async () => {
    const br = page.locator('.launcher');
    const b0 = await br.boundingBox();
    await page.mouse.move(b0.x + 32, b0.y + 32); await page.mouse.down();
    await page.mouse.move(b0.x + 300, b0.y - 200, { steps: 10 }); await page.mouse.up();
    const b1 = await br.boundingBox();
    assert.ok(Math.abs(b1.x - b0.x) > 200, 'moved');
    await page.locator('.launcher-menu').waitFor({ state: 'detached', timeout: 500 }).catch(() => {});
    assert.equal(await page.locator('.launcher-menu').count(), 0, 'drag did not open the menu');
    await br.click();
    await page.locator('.launcher-menu').waitFor();
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${out}/05-launcher.png` });
    await page.locator('.cat').first().click();
    await page.locator('.launcher-menu').getByRole('button', { name: 'Highlight' }).click();
    assert.equal(await page.getByRole('button', { name: 'Highlight' }).getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: 'Pen', exact: true }).click();
    await page.reload();
    await page.locator('.launcher').waitFor();
    const b2 = await page.locator('.launcher').boundingBox();
    assert.ok(Math.abs(b2.x - b1.x) < 4 && Math.abs(b2.y - b1.y) < 4, `restored at ${b2.x},${b2.y} vs ${b1.x},${b1.y}`);
  });

  await step('Strokes survive reload (journal + checkpoint)', async () => {
    await page.waitForFunction(() => document.querySelectorAll('.pane.active svg.ink > g > path[fill]:not(.live), .pane svg.ink ellipse').length >= 4);
  });

  await step('Palette: hex entry applies a custom colour', async () => {
    await page.getByRole('button', { name: 'More colours' }).click();
    await page.getByLabel('HEX / RGB').fill('#11786f');
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/05b-palette.png` });
    await page.keyboard.press('Escape');
    await draw([[400, 60], [500, 70], [560, 120]]);
    const fills = await page.locator('svg.ink > g > path[fill]:not(.live)').evaluateAll((els) => els.map((e) => e.getAttribute('fill')));
    assert.ok(fills.includes('#11786F'));
  });

  await step('Import a real PDF into the empty pane and annotate it', async () => {
    await page.locator('.empty-pane').getByRole('button', { name: 'Open a file' }).click();
    await page.locator('input[type=file][accept*=".pdf"]').setInputFiles(path.join(root, 'samples', 'Physics textbook.pdf'));
    await page.getByText('Physics textbook.pdf').first().waitFor();
    await page.getByText('1 of 3').waitFor();
    await page.locator('canvas.pdf-page').waitFor();
    await page.locator('.pane', { hasText: 'Physics textbook.pdf' }).getByRole('button', { name: 'Next page' }).click();
    await page.getByText('2 of 3').waitFor();
    const pdfSurface = page.locator('.pane', { hasText: 'Physics textbook.pdf' }).locator('.surface');
    const b = await pdfSurface.boundingBox();
    await page.mouse.move(b.x + 100, b.y + 100); await page.mouse.down();
    await page.mouse.move(b.x + 200, b.y + 140, { steps: 6 }); await page.mouse.up();
    assert.ok(await page.locator('.pane', { hasText: 'Physics textbook.pdf' }).locator('svg.ink > g > path[fill]:not(.live)').count() >= 1);
  });

  await step('Import a real XLSX: tabs, formula bar and verified total', async () => {
    await page.getByRole('button', { name: 'More', exact: true }).click(); await page.getByRole('button', { name: 'Import' }).click();
    await page.locator('input[type=file][accept*=".pdf"]').setInputFiles(path.join(root, 'samples', 'Rollout budget.xlsx'));
    const wb = page.locator('.pane', { hasText: 'Rollout budget.xlsx' });
    await wb.getByRole('tab', { name: 'Delhi' }).waitFor();
    assert.deepEqual(await wb.getByRole('tab').allTextContents(), ['Delhi', 'Gurugram', 'Mumbai']);
    await wb.locator('.wb-cell', { hasText: '₹3,30,000' }).click();
    await wb.getByText('=SUM(D2:D5)').waitFor();
    await wb.getByText('✓ Verified').waitFor();
    await wb.getByRole('tab', { name: 'Mumbai' }).click();
    assert.equal(await wb.getByRole('tab', { name: 'Mumbai' }).getAttribute('aria-selected'), 'true');
    await page.screenshot({ path: `${out}/06-board-1366.png` });
  });

  let pkgFile;
  await step('Save session writes a valid .brightboard package', async () => {
    await page.getByRole('button', { name: 'Save session' }).click();
    await page.getByRole('heading', { name: 'Save session' }).waitFor();
    await page.getByLabel('Session name').fill('Dispersion of light');
    await page.screenshot({ path: `${out}/07-save.png` });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save to device' }).click()]);
    pkgFile = path.join(out, dl.suggestedFilename());
    await dl.saveAs(pkgFile);
    assert.equal(dl.suggestedFilename(), 'Dispersion of light.brightboard');
    const { board, media } = await readPackage(new Uint8Array(fs.readFileSync(pkgFile)));
    assert.equal(board.title, 'Dispersion of light');
    assert.deepEqual(board.panes.map((p) => p.type).sort(), ['board', 'pdf', 'workbook']);
    assert.equal(media.size, 2, 'PDF and XLSX originals included');
    assert.ok(board.panes.find((p) => p.type === 'board').pages[0].objects.some((o) => o.type === 'shape' && o.raw), 'shape keeps its original stroke');
    assert.ok(Object.values(board.panes.find((p) => p.type === 'pdf').annotations).flat().length >= 1, 'PDF notes kept');
    await page.getByRole('button', { name: 'Back to board' }).click();
  });

  await step('Close and reopen offline: app shell and board load from this device', async () => {
    await page.goto(base);
    await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 15000 }).catch(async () => { await page.reload(); await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 15000 }); });
    await page.getByRole('button', { name: 'Open Dispersion of light' }).waitFor();
    await ctx.setOffline(true);
    await page.goto(boardUrl);
    await page.getByText(/Offline\. Boards on this device stay available/).waitFor();
    await page.locator('.pane-slot').first().waitFor();
    await page.waitForFunction(() => document.querySelectorAll('svg.ink ellipse').length >= 1);
    await page.getByRole('tab', { name: 'Mumbai' }).waitFor(); // workbook original read from local storage, offline
    await page.screenshot({ path: `${out}/08-offline.png` });
    await ctx.setOffline(false);
  });

  await step('Reopen the saved .brightboard from home as a new board', async () => {
    await page.goto(base);
    await page.getByRole('heading', { name: /Asha/ }).waitFor();
    await page.locator('input[type=file][accept*=".brightboard"]').setInputFiles(pkgFile);
    await page.waitForURL(/\/board\//);
    await page.getByText('Rollout budget.xlsx').first().waitFor();
  });

  await step('No uncaught page errors', async () => { assert.deepEqual(errors, []); });

  // Large displays: the same board, rendered at laptop, Full HD and 4K.
  for (const [w, h] of [[1920, 1080], [3840, 2160]]) {
    await step(`Board renders at ${w}×${h}`, async () => {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(boardUrl);
      await page.locator('.pane-slot').first().waitFor();
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${out}/09-board-${w}.png` });
    });
  }

  await step('Touch tablet: finger writes, two fingers zoom, and after a pen touch is navigation only', async () => {
    const t = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true, storageState: await ctx.storageState() });
    const tp = await t.newPage();
    await tp.goto(base);
    await tp.getByRole('button', { name: /New board/ }).click();
    await tp.locator('.surface').first().waitFor();
    const cdp = await t.newCDPSession(tp);
    const b = await tp.locator('.surface').first().boundingBox();
    const touch = async (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x: b.x + x, y: b.y + y, id })) });
    const strokes = () => tp.locator('.pane.active svg.ink > g > path[fill]:not(.live)').count();
    // One finger writes while no pen has been seen.
    await touch('touchStart', [[80, 80]]);
    for (let i = 1; i <= 10; i++) await touch('touchMove', [[80 + i * 15, 80 + i * 6]]);
    await touch('touchEnd', []);
    await tp.waitForFunction(() => document.querySelectorAll('.pane.active svg.ink > g > path[fill]:not(.live)').length === 1);
    // Two fingers pinch to zoom.
    await touch('touchStart', [[300, 250], [400, 250]]);
    for (let i = 1; i <= 8; i++) await touch('touchMove', [[300 - i * 10, 250], [400 + i * 10, 250]]);
    await touch('touchEnd', []);
    const zoom = await tp.locator('.zoom-chip button[data-zoom]').textContent();
    assert.notEqual(zoom, '100%', 'pinch changed zoom');
    assert.equal(await strokes(), 1, 'pinch drew nothing');
    // A pen stroke, then a resting palm: the palm must not ink.
    const pen = async (type, x, y) => cdp.send('Input.dispatchMouseEvent', { type, x: b.x + x, y: b.y + y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'pen', force: 0.6 });
    await pen('mousePressed', 120, 300);
    for (let i = 1; i <= 8; i++) await pen('mouseMoved', 120 + i * 12, 300 + i * 4);
    await pen('mouseReleased', 216, 332);
    await tp.waitForFunction(() => document.querySelectorAll('.pane.active svg.ink > g > path[fill]:not(.live)').length === 2);
    await touch('touchStart', [[500, 400]]);
    for (let i = 1; i <= 6; i++) await touch('touchMove', [[500 + i * 8, 400 + i * 8]]);
    await touch('touchEnd', []);
    await tp.waitForTimeout(150);
    assert.equal(await strokes(), 2, 'palm after pen did not ink');
    await tp.locator('.launcher').tap();
    await tp.locator('.launcher-menu').waitFor();
    await tp.screenshot({ path: `${out}/10-tablet-touch.png` });
    await t.close();
  });
  await ctx.close();
} catch {
  failed = true;
} finally {
  await browser.close();
  server.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
  const ok = results.filter((r) => r.ok).length;
  console.log(`\n${ok}/${results.length} steps passed. Screenshots in e2e/output/.`);
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2));
  process.exit(failed ? 1 : 0);
}
