// Installs the Windows package under Wine and uses it: the installer, the icon, the server
// running on Windows' own Node, first-run setup, backup, update, restore and uninstall. The
// pages are driven from this machine's Chromium; Edge is a stand-in that records how it was
// opened. Needs wine, wine32, xvfb-run and makensis, and a built package:
//   npm run package:windows && node e2e/m5-windows.js
// Wine is not Windows: this does not replace a run on a real Windows 11 laptop and panel.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { chromium, root, out } from './harness.js';
import { totp } from '../server/security.js';

// The installer of this very version: by name, 0.9.2 would come after 0.10.0.
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const exe = fs.readdirSync(path.join(root, 'packages')).filter((f) => f.includes(`-${version}-`) && f.endsWith('-setup.exe')).map((f) => path.join(root, 'packages', f)).pop();
if (!exe) throw new Error('Run npm run package:windows first.');
fs.mkdirSync(out, { recursive: true });
const prefix = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-wine-'));
const env = { PATH: '/usr/bin:/bin:/usr/sbin', HOME: os.homedir(), LANG: 'C.UTF-8', WINEPREFIX: prefix, WINEDEBUG: '-all', WINEDLLOVERRIDES: 'mscoree,mshtml=' };
const wine = (args, o = {}) => spawnSync('xvfb-run', ['-a', 'wine', ...args], { env, encoding: 'utf8', timeout: 90_000, ...o });
const wineBg = (args) => { const c = spawn('xvfb-run', ['-a', 'wine', ...args], { env, stdio: 'ignore' }); c.done = new Promise((r) => { c.once('exit', r); }); return c; };
const until = async (what, fn, ms = 30_000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error(`Waited too long for ${what}`); await new Promise((r) => { setTimeout(r, 150); }); } };

const results = [];
async function step(name, fn) {
  const t = Date.now();
  try { await fn(); results.push(true); console.log(`  ✓ ${name} (${Date.now() - t} ms)`); } catch (e) { results.push(false); console.log(`  ✗ ${name}\n    ${e.stack?.split('\n').slice(0, 5).join('\n    ')}`); throw e; }
}

wine(['wineboot', '-i']);
// Node asks newer Windows for a quick refusal on connections to the same machine, which Wine does
// not know. An older Windows 10 build number keeps Node from asking.
wine(['reg', 'add', 'HKLM\\Software\\Microsoft\\Windows NT\\CurrentVersion', '/v', 'CurrentBuildNumber', '/d', '14393', '/f']);
const local = path.join(prefix, 'drive_c', 'users', os.userInfo().username, 'AppData', 'Local');
const prog = path.join(local, 'Programs', 'Bright Board'), home = path.join(local, 'Bright Board'), app = path.join(prog, 'app');
const icon = path.join(prog, 'Bright Board.exe');
// What it said is read where the icon's program reads it: Wine loses a console's output.
const SAY = path.join(prefix, 'drive_c', 'said.txt');
const said = () => { try { return fs.readFileSync(SAY, 'utf16le').replace(/^\ufeff/, ''); } catch { return ''; } };
const con = fs.openSync(path.join(prefix, 'console.log'), 'a'); // Node under Wine cannot print to a Linux pipe
const script = (...a) => { fs.rmSync(SAY, { force: true }); const r = wine([path.join(app, 'runtime', 'node.exe'), '--disable-warning=ExperimentalWarning', path.join(app, 'desktop', 'launcher.js'), ...a], { stdio: ['ignore', con, con], env: { ...env, BB_SAY: 'C:\\said.txt' } }); return { status: r.status, stdout: r.status ? '' : said(), stderr: r.status ? said() : '' }; };
const winPath = (p) => `Z:${p.replaceAll('/', '\\')}`;
const edgeDir = path.join(prefix, 'drive_c', 'Program Files (x86)', 'Microsoft', 'Edge', 'Application');
const opened = () => { try { return fs.readFileSync(path.join(edgeDir, 'opened.txt'), 'utf8').trim().split(/\r?\n/); } catch { return []; } };
const run = () => JSON.parse(fs.readFileSync(path.join(home, 'running.json'), 'utf8'));
const closeWindow = async (c) => { fs.writeFileSync(path.join(edgeDir, 'close.txt'), ''); if (await Promise.race([c.done.then(() => 1), new Promise((r) => { setTimeout(r, 20_000); })]) !== 1) throw new Error('The program did not end when its window closed.'); fs.rmSync(path.join(edgeDir, 'close.txt')); };
const upNow = (url) => fetch(`${url}/api/health`).then((r) => r.ok, () => false);

const browser = await chromium.launch();
let first, url, key, secretCode, organisation;
const errors = [];
const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
const page = await context.newPage();
page.on('pageerror', (e) => errors.push(e.message));
const outside = [];
page.on('request', (r) => { if (/^https?:/.test(r.url()) && !/^http:\/\/localhost:/.test(r.url())) outside.push(r.url()); });
const newCode = async (secret) => { // a code counts once, so wait for the next one when needed
  const code = totp(secret); if (code !== newCode.last) { newCode.last = code; return code; }
  await until('the next code', () => totp(secret) !== newCode.last, 32_000); newCode.last = totp(secret); return newCode.last;
};

try {
  await step('It installs for one person, with its icons and its own uninstaller', async () => {
    const r = wine([exe, '/S']);
    assert.equal(r.status, 0, r.stderr);
    for (const f of ['Bright Board.exe', 'Uninstall.exe', 'Setup guide.txt', 'Third-party notices.txt', 'app/runtime/node.exe', 'app/client/dist/index.html', 'app/client/dist-device/index.html']) assert.ok(fs.existsSync(path.join(prog, f)), f);
    assert.ok(!fs.existsSync(home), 'nothing is written beside the program yet');
    const links = spawnSync('find', [path.join(prefix, 'drive_c'), '-name', '*.lnk'], { encoding: 'utf8' }).stdout;
    for (const n of ['Desktop/Bright Board.lnk', 'Programs/Bright Board/Bright Board.lnk', 'Back up Bright Board.lnk']) assert.match(links, new RegExp(n));
    assert.match(fs.readFileSync(path.join(prog, 'Third-party notices.txt'), 'utf8'), /Node\.js 22[\s\S]*web-ifc[\s\S]*Mozilla Public License/i);
    fs.mkdirSync(edgeDir, { recursive: true });
    execFileSync('makensis', ['-V1', `-DOUT=${path.join(edgeDir, 'msedge.exe')}`, path.join(root, 'tests', 'fixtures', 'fake-edge.nsi')]);
  });

  await step('The icon starts it and opens one window of its own, for this computer only', async () => {
    first = wineBg([icon]);
    await until('the window', () => opened().length === 1, 40_000);
    const line = opened()[0];
    assert.match(line, /--app=http:\/\/localhost:\d+\/#setup=[\w-]{20,}/);
    assert.match(line, /--user-data-dir=.*Bright Board\\window/);
    url = /--app=(http:\/\/localhost:\d+)/.exec(line)[1]; key = /#setup=([\w-]+)/.exec(line)[1];
    const h = await (await fetch(`${url}/api/health`)).json();
    assert.equal(h.mode, 'production');
    const others = Object.values(os.networkInterfaces()).flat().filter((n) => n.family === 'IPv4' && !n.internal);
    for (const n of others) assert.equal(await fetch(`http://${n.address}:${new URL(url).port}/api/health`, { signal: AbortSignal.timeout(1500) }).then(() => 'open', () => 'closed'), 'closed');
    assert.match(fs.readFileSync(path.join(home, 'settings.env'), 'utf8'), /BB_SECRET=[0-9a-f]{64}/);
  });

  await step('Someone writes straight away without an account, and it is there next time', async () => {
    await page.goto(`${url}/#setup=${key}`);
    assert.ok(!(await page.evaluate(() => location.href)).includes(key), 'the key leaves the address at once');
    await page.getByText('How will you use it on this computer?').waitFor();
    await page.screenshot({ path: path.join(out, 'w1-welcome.png') });
    await page.getByRole('button', { name: /Start writing/ }).click();
    await page.waitForURL(/\/device\//);
    await page.getByText('New board').first().click();
    const pane = page.locator('.pane').first(); await pane.waitFor();
    const box = await page.locator('canvas, svg.surface, .surface').first().boundingBox();
    await page.mouse.move(box.x + 200, box.y + 200); await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(box.x + 200 + i * 14, box.y + 200 + Math.sin(i) * 30);
    await page.mouse.up();
    await page.getByLabel('Board title').fill('No account needed');
    await page.waitForTimeout(1200);
    assert.equal(await page.getByRole('button', { name: 'Live studio' }).count(), 0);
    await page.screenshot({ path: path.join(out, 'w2-device-board.png') });
    await page.goto(`${url}/`);
    await page.waitForURL(/\/device\//);
    await page.getByRole('button', { name: /Open No account needed/ }).waitFor();
    await page.getByText(/only on this device/).first().waitFor();
    await page.screenshot({ path: path.join(out, 'w3-device-home.png') });
  });

  await step('A copy is saved as a .brightboard file, and Astra finds without a model', async () => {
    await page.getByRole('button', { name: /Open No account needed/ }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    assert.equal(await page.getByTestId('org-storage').count(), 0);
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save to device' }).click()]);
    assert.match(d.suggestedFilename(), /\.brightboard$/);
    await page.getByRole('button', { name: 'Back to board' }).click();
    await page.getByTestId('open-astra').click();
    await page.getByTestId('astra-no-model').getByText(/organisation’s server/).waitFor();
  });

  await step('The same computer sets up an organisation, once, with two-step verification', async () => {
    await page.goto(`${url}/device/`);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('button', { name: /Set up a school or company/ }).click();
    await page.getByLabel('Organisation name').fill('Lakeside School');
    assert.equal(await page.getByLabel('Organisation code').inputValue(), 'lakeside-school');
    await page.getByLabel('Your name').fill('Asha Menon');
    await page.getByLabel('Choose a password').fill('correct horse 9'); await page.getByLabel('Confirm password').fill('correct horse 9');
    await page.screenshot({ path: path.join(out, 'w4-setup.png') });
    await page.getByRole('button', { name: 'Create organisation' }).click();
    const code = page.locator('code').first(); await code.waitFor();
    organisation = (await code.textContent()).replace(/\s/g, '');
    await page.locator('input.code, input[inputmode=numeric]').first().fill(await newCode(organisation));
    await page.keyboard.press('Enter');
    await page.getByText(/recovery codes/i).first().waitFor();
    const again = await fetch(`${url}/api/setup`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-bright-board': '1' }, body: JSON.stringify({ token: key, orgName: 'Other', orgCode: 'other-one', name: 'X', memberId: 'A-1', password: 'long enough 1' }) });
    assert.equal(again.status, 409);
    const wrong = await fetch(`${url}/api/setup`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-bright-board': '1' }, body: JSON.stringify({ token: 'x'.repeat(32), orgName: 'Other' }) });
    assert.equal(wrong.status, 403);
  });

  await step('Without a mail server, a teacher with an email still gets a secret to be handed', async () => {
    const r = await page.evaluate(async () => { const x = await fetch('/api/admin/members', { method: 'POST', headers: { 'content-type': 'application/json', 'x-bright-board': '1' }, body: JSON.stringify({ displayName: 'Ravi Iyer', memberId: 'T-1', email: 'ravi@lakeside.test', role: 'teacher', workspace: 'education' }) }); return { status: x.status, body: await x.json() }; });
    assert.ok(r.status < 300, JSON.stringify(r)); secretCode = r.body.activationSecret; assert.match(secretCode, /^\w{4}-\w{4}-\w{4}$/);
    const c2 = await browser.newContext({ viewport: { width: 1366, height: 768 } }), p2 = await c2.newPage();
    await p2.goto(url);
    await p2.getByRole('button', { name: /Sign in to your organisation/ }).click();
    await p2.getByRole('tab', { name: 'First time here' }).click();
    await p2.getByLabel('Organisation code').fill('lakeside-school'); await p2.getByLabel('Member ID').fill('T-1');
    await p2.getByLabel(/Activation secret/).fill(secretCode); await p2.getByLabel(/Choose a password/).fill('teacher pass 77'); await p2.getByLabel('Confirm password').fill('teacher pass 77');
    await p2.getByRole('button', { name: 'Activate and sign in' }).click();
    await p2.getByText('How should we address you?').waitFor();
    await c2.close();
  });

  await step('A second click on the icon uses the same server', async () => {
    const pid = run().pid, second = wineBg([icon]);
    await until('the second window', () => opened().length === 2, 40_000);
    assert.equal(run().pid, pid);
    assert.ok(!opened()[1].includes('#setup='), 'the key is not handed out once an organisation exists');
    second.kill();
  });

  let backup;
  await step('Backing up while it runs makes a whole, dated copy without the secret', async () => {
    const to = path.join(prefix, 'drive_c', 'copies'); fs.mkdirSync(to);
    const r = script('backup', 'C:\\copies');
    assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /Backed up \d+ files/);
    const name = fs.readdirSync(to); assert.equal(name.length, 1); backup = path.join(to, name[0]);
    const secret = /BB_SECRET=(\w+)/.exec(fs.readFileSync(path.join(home, 'settings.env'), 'utf8'))[1];
    for (const f of fs.readdirSync(backup)) assert.ok(!fs.readFileSync(path.join(backup, f)).includes(secret), f);
    assert.ok(await upNow(url));
  });

  await step('Closing the window stops it', async () => {
    await closeWindow(first);
    await until('the server to stop', async () => !await upNow(url), 10_000);
    assert.ok(!fs.existsSync(path.join(home, 'running.json')));
  });

  await step('Installing over an open one closes it, replaces it and keeps everything', async () => {
    first = wineBg([icon]); await until('the server', () => upNow(url), 40_000);
    fs.writeFileSync(path.join(app, 'from-the-old-version.txt'), 'x');
    const before = fs.readFileSync(path.join(home, 'settings.env'), 'utf8');
    await until('its window', () => opened().length > 2, 20_000);
    const r = wine([exe, '/S']); assert.equal(r.status, 0);
    assert.ok(!await upNow(url)); assert.ok(!fs.existsSync(path.join(app, 'from-the-old-version.txt')));
    assert.equal(fs.readFileSync(path.join(home, 'settings.env'), 'utf8'), before);
    await Promise.race([first.done, new Promise((_, no) => { setTimeout(() => no(new Error('the old window stayed')), 5000); })]);
    const n = opened().length; first = wineBg([icon]); await until('the window', () => opened().length > n, 40_000);
    const login = await fetch(`${url}/api/auth/org/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-bright-board': '1' }, body: JSON.stringify({ orgCode: 'lakeside-school', memberId: 'T-1', password: 'teacher pass 77' }) });
    assert.equal(login.status, 200);
  });

  await step('A backup is put back, and what was there is moved aside', async () => {
    const r = script('restore', `C:\\copies\\${path.basename(backup)}`);
    assert.equal(r.status, 0, r.stderr + r.stdout); assert.match(r.stdout, /Restored \d+ files/); assert.ok(!/different BB_SECRET/.test(r.stdout));
    assert.ok(fs.readdirSync(home).some((f) => f.startsWith('data.before-restore-')));
    await closeWindow(first);
    fs.appendFileSync(path.join(backup, 'bright-board.db'), 'x');
    const bad = script('restore', `C:\\copies\\${path.basename(backup)}`);
    assert.equal(bad.status, 1); assert.match(bad.stderr, /damaged/);
  });

  await step('When another program has its address it says so and does not move', async () => {
    const net = await import('node:net'); const s = net.createServer().listen(Number(new URL(url).port), '127.0.0.1'); await new Promise((r) => { s.once('listening', r); });
    const r = script('open'); s.close();
    assert.equal(r.status, 1); assert.match(r.stderr, /Another program is using the address/);
  });

  await step('Uninstalling removes the program and keeps the boards unless told otherwise', async () => {
    fs.writeFileSync(path.join(prog, 'my own notes.txt'), 'mine');
    wine([path.join(prog, 'Uninstall.exe'), '/S']);
    await until('the program to go', () => !fs.existsSync(icon), 30_000);
    assert.ok(!fs.existsSync(app)); assert.ok(fs.existsSync(path.join(prog, 'my own notes.txt')), 'someone else’s file stays');
    assert.ok(fs.existsSync(path.join(home, 'data', 'bright-board.db')));
    assert.equal(spawnSync('find', [path.join(prefix, 'drive_c'), '-name', '*right Board*.lnk'], { encoding: 'utf8' }).stdout.trim(), '');
  });
  await step('No page errors, and nothing was asked of the internet', async () => { assert.deepEqual(errors, []); assert.deepEqual(outside, []); });
} catch { await page.screenshot({ path: path.join(out, 'failure-windows.png') }).catch(() => {}); } finally {
  await browser.close();
  spawnSync('/usr/lib/wine/wineserver64', ['-k'], { env });
  await new Promise((r) => { setTimeout(r, 500); });
  fs.rmSync(prefix, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
console.log(`\n${results.filter(Boolean).length}/${results.length} steps passed.`);
process.exit(results.every(Boolean) ? 0 : 1);
