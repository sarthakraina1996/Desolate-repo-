// Runs Bright Board on a computer of its own: keeps its settings, starts the server, shows it in
// a window and stops the server when the window closes. The Windows installer puts a small
// program in front of this that hides the console, names a file in BB_SAY and shows what this
// run left in it.
//
//   node desktop/launcher.js open              the icon
//   node desktop/launcher.js serve             the server only, in this console (panels, services)
//   node desktop/launcher.js stop
//   node desktop/launcher.js backup [folder]
//   node desktop/launcher.js restore <backup>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import { parseEnv } from 'node:util';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const win = process.platform === 'win32';
export const home = process.env.BB_HOME || (win ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Bright Board') : path.join(os.homedir(), '.bright-board'));
const at = (...p) => path.join(home, ...p);
const SETTINGS = at('settings.env'), RUN = at('running.json'), LOG = at('server.log');
class Say extends Error {}
// Windows' message window reads UTF-16 with Windows line ends.
const leave = (text) => { if (process.env.BB_SAY) fs.writeFileSync(process.env.BB_SAY, Buffer.from(`\ufeff${text.replace(/\r?\n/g, '\r\n')}`, 'utf16le')); };

// Started from the icon there may be nowhere to print to.
const say = (kind, text) => { try { console[kind](text); } catch { /* BB_SAY has it */ } };

const free = (port) => new Promise((r) => { const s = net.createServer().once('error', () => r(false)).once('listening', () => s.close(() => r(true))).listen(port, '127.0.0.1'); });

// Made once and kept: boards written without an account belong to this address, so the port may
// not wander, and the secret protects sign-ins and two-step codes.
async function settings() {
  fs.mkdirSync(home, { recursive: true });
  if (!fs.existsSync(SETTINGS)) {
    let port = 4100;
    while (port < 4120 && !await free(port)) port += 1;
    fs.writeFileSync(SETTINGS, `# Bright Board on this computer. Keep this file private and keep a copy of it with care:
# BB_SECRET is needed to use a backup on another computer. Every setting is described in
# Setup guide.txt, in the folder where Bright Board is installed.
BB_SECRET=${crypto.randomBytes(32).toString('hex')}
BB_PORT=${port}
# Only this computer can reach Bright Board. For a classroom network, see "Let other devices in".
BB_HOST=127.0.0.1
BB_MAIL_TRANSPORT=none
`, { mode: 0o600 });
  }
  const s = parseEnv(fs.readFileSync(SETTINGS, 'utf8'));
  const port = s.BB_PORT || '4100', https = !!(s.BB_TLS_PFX || s.BB_TLS_CERT);
  return {
    port, https, shared: s.BB_HOST !== '127.0.0.1' && s.BB_HOST !== 'localhost',
    url: s.BB_PUBLIC_URL || `${https ? 'https' : 'http'}://localhost:${port}`,
    env: { ...process.env, BB_ENV: 'production', BB_DESKTOP: '1', BB_DATA_DIR: at('data'), ...s },
  };
}

const running = () => { try { return JSON.parse(fs.readFileSync(RUN, 'utf8')); } catch { return null; } };
// Always over this computer's own address, never out through the network and back. There the
// certificate, which names the organisation's address, proves nothing, so it is not checked.
const call = (r, method, p) => new Promise((done, no) => {
  const req = (r.https ? https : http).request({ host: '127.0.0.1', port: r.port, path: p, method, rejectUnauthorized: false, headers: { 'x-bb-launcher': r.key, 'x-bright-board': '1' }, timeout: 2500 }, (res) => {
    let body = '';
    res.on('data', (d) => { body += d; }).on('end', () => { if (res.statusCode !== 200) no(new Error(String(res.statusCode))); else try { done(JSON.parse(body)); } catch (e) { no(e); } });
  });
  req.on('timeout', () => req.destroy(new Error('no answer'))).on('error', no).end();
});
const alive = async (r) => { try { return r ? await call(r, 'GET', '/api/desktop') : null; } catch { return null; } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

export async function stop() {
  const r = running();
  if (await alive(r)) {
    await call(r, 'POST', '/api/desktop/stop').catch(() => {});
    for (let i = 0; i < 40 && await alive(r); i++) await wait(100);
    if (await alive(r)) throw new Say('Bright Board could not be stopped. Restart the computer and try again.');
  }
  fs.rmSync(RUN, { force: true });
}

async function start(s) {
  const was = running(), up = await alive(was);
  if (up?.version === version) return { ...was, mine: false };
  if (up) await stop(); // left over from before an update
  if (!await free(Number(s.port))) throw new Say(`Another program is using the address Bright Board needs (port ${s.port}). Close it, or restart the computer, and open Bright Board again.`);
  const key = crypto.randomBytes(24).toString('base64url');
  if (fs.existsSync(LOG) && fs.statSync(LOG).size > 2e6) fs.renameSync(LOG, `${LOG}.old`);
  const log = fs.openSync(LOG, 'a');
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(root, 'server', 'index.js')], { cwd: root, env: { ...s.env, BB_SETUP_KEY: key }, detached: true, windowsHide: true, stdio: ['ignore', log, log] });
  let ended = false; child.once('exit', () => { ended = true; }); child.once('error', () => { ended = true; });
  child.unref();
  const r = { port: s.port, https: s.https, key, version, pid: child.pid };
  fs.writeFileSync(RUN, JSON.stringify(r), { mode: 0o600 });
  for (let i = 0; i < 300; i++) {
    if (await alive(r)) return { ...r, mine: true };
    if (ended) break;
    await wait(100);
  }
  fs.rmSync(RUN, { force: true });
  if (!ended) try { process.kill(child.pid); } catch { /* it has gone */ }
  throw new Say(`Bright Board could not start. The reason is at the end of this file:\n${LOG}`);
}

function browser() {
  if (process.env.BB_BROWSER) return process.env.BB_BROWSER;
  if (!win) return null;
  const roots = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
  for (const app of ['Microsoft\\Edge\\Application\\msedge.exe', 'Google\\Chrome\\Application\\chrome.exe']) for (const r of roots) { const f = path.join(r, app); if (fs.existsSync(f)) return f; }
  return null;
}

async function open() {
  const s = await settings(), r = await start(s);
  // Only a computer with no organisation yet needs the key in the page.
  const setup = (await call(r, 'GET', '/api/me')).setup;
  const page = setup ? `${s.url}/#setup=${r.key}` : `${s.url}/`;
  const exe = browser();
  if (!exe) {
    // No Edge or Chrome where they are usually kept: the default browser shows it, and since
    // nothing tells when that page closes, the server is left running.
    if (win) spawn('rundll32', ['url.dll,FileProtocolHandler', page], { detached: true, stdio: 'ignore' }).unref();
    else console.log(`Open ${page}`);
    return;
  }
  // A window of its own, with its own profile, so clearing the everyday browser never clears
  // the boards kept here.
  const w = spawn(exe, [`--app=${page}`, `--user-data-dir=${at('window')}`, '--start-maximized', '--no-first-run', '--no-default-browser-check', '--disable-background-mode', ...(process.env.BB_BROWSER_ARGS?.split(' ') || [])], { stdio: 'ignore' });
  let open = true;
  const closed = new Promise((done, no) => { w.once('exit', () => { open = false; done(); }); w.once('error', () => { open = false; no(new Say('The window could not be opened.')); }); });
  // When the server is stopped from elsewhere (an update, for one) the window has nothing left to
  // show, so it is asked to close, and the program's files are free.
  const watch = (async () => {
    for (let missed = 0; open; await wait(500)) { missed = await alive(r) ? 0 : missed + 1; if (missed === 3) break; }
    if (!open) return;
    if (win) spawn('taskkill', ['/PID', String(w.pid)], { stdio: 'ignore', windowsHide: true }).on('error', () => {});
    for (let i = 0; i < 20 && open; i++) await wait(200);
    if (open) w.kill();
  })();
  await closed;
  await watch;
  // A second click on the icon opens another page in the first window, and ends here at once.
  if (r.mine && !s.shared) await stop();
}

async function tool(args) {
  const s = await settings();
  const c = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(root, 'server', 'cli', 'backup.js'), ...args], { cwd: root, env: s.env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let out = '';
  for (const p of [c.stdout, c.stderr]) p.on('data', (d) => { out += d; });
  const code = await new Promise((r) => { c.once('close', r); });
  if (code) throw new Say(out.trim());
  return out.trim();
}

const COMMANDS = {
  open, stop,
  async serve() { const s = await settings(); Object.assign(process.env, s.env, { BB_SETUP_KEY: crypto.randomBytes(24).toString('base64url') }); await import('../server/index.js'); },
  async backup(to = path.join(os.homedir(), 'Documents', 'Bright Board backups')) {
    if (!fs.existsSync(at('data', 'bright-board.db'))) throw new Say('There is no organisation on this computer to back up. Boards written without an account are saved one by one with Save.');
    fs.mkdirSync(to, { recursive: true });
    return tool(['--to', to]);
  },
  async restore(from) { if (!from) throw new Say('Name the backup folder to restore.'); await stop(); return tool(['--from', from, '--confirm']); },
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd = 'open', ...rest] = process.argv.slice(2);
  fs.mkdirSync(home, { recursive: true });
  try {
    if (!COMMANDS[cmd]) throw new Say(`Unknown command: ${cmd}`);
    const said = await COMMANDS[cmd](...rest);
    if (said) { leave(said); say('log', said); }
    if (cmd !== 'serve') process.exit(0);
  } catch (e) {
    const text = e instanceof Say ? e.message : `Bright Board could not start.\n${e.message}`;
    leave(text); say('error', text);
    process.exit(1);
  }
}
