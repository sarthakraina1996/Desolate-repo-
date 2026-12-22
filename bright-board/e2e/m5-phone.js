// The board is for tablets and big screens. A phone gets a clear message, and still joins a
// live class. Also checks the edition with no account, as the packages carry it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium, root, out, startServer, teacherPage, memberPage } from './harness.js';

const { devices } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const { defaultBrowserType: _, ...pixel } = devices['Pixel 7'], { defaultBrowserType: __, ...iphone } = devices['iPhone 14'], { defaultBrowserType: ___, ...ipad } = devices['iPad Mini'];
const srv = await startServer('m5-phone');
const browser = await chromium.launch();
const results = [], errors = [];
let last;
async function step(name, fn) {
  try { await fn(); results.push(true); console.log(`  ✓ ${name}`); } catch (e) { results.push(false); console.log(`  ✗ ${name}\n    ${e.stack?.split('\n').slice(0, 6).join('\n    ')}`); throw e; }
}
const open = async (o) => { const c = await browser.newContext(o), p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); last = p; return p; };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.json': 'application/json' };
const files = http.createServer((q, r) => {
  const f = path.join(root, 'client', 'dist-device', new URL(q.url, 'http://x').pathname.replace(/\/$/, '/index.html'));
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
await new Promise((r) => { files.listen(0, '127.0.0.1', r); });
const alone = `http://127.0.0.1:${files.address().port}/`;

try {
  let teacher, student, board, session;
  await step('A teacher makes a board and schedules a class', async () => {
    teacher = await teacherPage(srv, browser); student = await memberPage(srv, browser, { email: 'asha@e2e.test', displayName: 'Asha Iyer', memberId: 'S-01', group: '7A' });
    const t = teacher.page; last = t;
    await t.getByRole('button', { name: /New board/ }).click(); await t.waitForURL(/\/board\//); board = new URL(t.url()).pathname;
    await t.locator('.pane .surface').first().waitFor();
    await t.goto(`${srv.base}/live`); await t.getByRole('button', { name: 'New session' }).click();
    await t.getByRole('textbox', { name: 'Title' }).fill('Light and prisms');
    await t.getByRole('button', { name: 'Create session' }).click(); await t.getByRole('dialog', { name: 'Light and prisms' }).waitFor();
    session = srv.app.locals.db.prepare('SELECT id FROM live_sessions').get().id;
  });
  await step('On the teacher’s phone the home page and the board show the message instead', async () => {
    const p = await open({ ...pixel, storageState: await teacher.ctx.storageState() });
    for (const at of ['/', board]) { await p.goto(srv.base + at); await p.getByTestId('big-screen-only').waitFor(); assert.equal(await p.locator('.surface').count(), 0); }
    await p.screenshot({ path: path.join(out, 'm5-phone-blocked.png') });
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await p.getByRole('button', { name: 'Join a live class' }).click();
    await p.getByRole('heading', { name: 'Live sessions' }).waitFor();
    await p.setViewportSize({ width: 915, height: 412 }); await p.goto(srv.base); await p.getByTestId('big-screen-only').waitFor();
  });
  await step('A student still joins the class from a phone', async () => {
    const p = await open({ ...iphone, storageState: await student.ctx.storageState() });
    await p.goto(`${srv.base}/live/${session}`);
    await p.getByRole('heading', { name: 'The session has not started yet' }).waitFor();
  });
  await step('A tablet, a panel that reports 540 and a small window are not taken for phones', async () => {
    const state = await teacher.ctx.storageState();
    for (const o of [ipad, { viewport: { width: 960, height: 540 }, screen: { width: 960, height: 540 }, hasTouch: true }, { viewport: { width: 420, height: 700 }, screen: { width: 1366, height: 768 } }]) {
      const p = await open({ ...o, storageState: state }); await p.goto(srv.base); await p.getByRole('button', { name: /New board/ }).click();
      await p.locator('.pane .surface').first().waitFor(); assert.equal(await p.getByTestId('big-screen-only').count(), 0);
    }
  });
  await step('The edition with no account opens a board on a tablet and refuses on a phone', async () => {
    const p = await open(pixel); await p.goto(alone); await p.getByTestId('big-screen-only').waitFor();
    assert.equal(await p.getByRole('button').count(), 0, 'nothing here leads anywhere without a server');
    const t = await open(ipad), outside = []; t.on('request', (r) => { if (!r.url().startsWith(alone) && /^http/.test(r.url())) outside.push(r.url()); });
    await t.goto(alone); await t.getByText('New board').first().click(); await t.locator('.pane .surface').first().waitFor();
    await t.screenshot({ path: path.join(out, 'm5-device-tablet.png') });
    assert.deepEqual(outside, []);
  });
  await step('In the Android app, files are handed to the device in pieces and arrive whole', async () => {
    const t = await open(ipad);
    await t.addInitScript(() => {
      const got = window.__saved = {}; let n = 0;
      window.BrightBoardApp = {
        saveStart: (name, mime) => { got[++n] = { name, mime, parts: [] }; return n; },
        savePiece: (id, b64) => { got[id].parts.push(b64); return true; }, saveEnd: (id) => { got[id].done = true; return true; }, saveCancel: (id) => { delete got[id]; }, menu: () => { window.__menu = true; },
      };
    });
    await t.goto(alone); await t.getByText('New board').first().click(); await t.locator('.pane .surface').first().waitFor();
    await t.getByRole('button', { name: 'Save', exact: true }).click(); await t.getByRole('button', { name: 'Save to device' }).click();
    await t.waitForFunction(() => Object.values(window.__saved).some((f) => f.done));
    const f = await t.evaluate(() => { const x = Object.values(window.__saved)[0]; return { name: x.name, mime: x.mime, head: atob(x.parts[0]).slice(0, 2) }; });
    assert.match(f.name, /\.brightboard$/); assert.equal(f.head, 'PK');
    await t.goto(alone); await t.getByRole('button', { name: 'Connect' }).click(); assert.equal(await t.evaluate(() => window.__menu), true);
  });
  await step('No page errors', async () => assert.deepEqual(errors, []));
} catch { await last?.screenshot({ path: path.join(out, 'failure-phone.png') }).catch(() => {}); } finally { files.close(); await browser.close(); await srv.close?.(); }
console.log(`\n${results.filter(Boolean).length}/${results.length} steps passed.`);
process.exit(results.every(Boolean) ? 0 : 1);
