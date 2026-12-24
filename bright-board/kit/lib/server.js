// This server: its settings, its programs, and the two ways to run something on it.
import fs from 'node:fs';
import net from 'node:net';
import tls from 'node:tls';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PLACES as P, USER } from './files.js';
import { readEnv } from './envfile.js';

export const RELEASE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const VERSION = JSON.parse(fs.readFileSync(path.join(RELEASE, 'package.json'), 'utf8')).version;
export const FILES = { server: `${P.etc}/server.env`, backup: `${P.etc}/backup.env`, kit: `${P.etc}/kit.json` };
export class Say extends Error {} // a message for the person, not a fault of the kit

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const readJson = (f, or = {}) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return or; } };
export function writePrivate(file, text) { const t = `${file}.part`; fs.rmSync(t, { force: true }); fs.writeFileSync(t, text, { mode: 0o600, flag: 'wx' }); fs.renameSync(t, file); }
export const kitInfo = () => readJson(FILES.kit);
export const saveInfo = (o) => writePrivate(FILES.kit, `${JSON.stringify({ ...kitInfo(), ...o }, null, 2)}\n`);
export const env = (f) => { try { return readEnv(fs.readFileSync(f, 'utf8')); } catch { return {}; } };
export const state = { read: (n, or) => readJson(`${P.kit}/${n}.json`, or), write: (n, o) => writePrivate(`${P.kit}/${n}.json`, JSON.stringify(o)) };

// A system program, quietly. Throws with its last words when it fails, unless `ok` says that is fine.
export function run(cmd, args = [], { ok = false, ...o } = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26, ...o });
  if (r.error?.code === 'ENOENT' && ok) return { code: 127, out: '', err: '' }; // the program is not on this server
  if (r.error) throw new Say(`${cmd} could not be started (${r.error.code}).`);
  if (r.status && !ok) throw new Say(`${cmd} ${args[0] || ''} did not work: ${(r.stderr || r.stdout || '').trim().split('\n').slice(-3).join(' ').slice(0, 600)}`);
  return { code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}
export const svc = (verb, unit = 'bright-board.service', o) => run('systemctl', [verb, unit], o);

let ids = null;
export function userIds() { ids ||= { uid: Number(run('id', ['-u', USER]).out), gid: Number(run('id', ['-g', USER]).out) }; return ids; }
const plain = { PATH: '/usr/sbin:/usr/bin:/sbin:/bin', LANG: 'C.UTF-8', HOME: P.home };

// Runs as the brightboard user, who can reach the boards and nothing else of the system.
// The one line of a program's last words that says what was wrong.
export const reason = (text) => { const l = String(text || '').split('\n').map((x) => x.trim()).filter((x) => x && !/^(Node\.js v|at |[{}^]|code:|url:)/.test(x)); return (l.find((x) => /Error\b.*: /.test(x)) || l.at(-1) || '').slice(0, 400); };
export function asUser(cmd, args, { extra = {}, cwd = '/', ok = false, signal } = {}) {
  return new Promise((resolve, reject) => {
    const c = spawn(cmd, args, { cwd, env: { ...plain, ...extra }, ...userIds(), stdio: ['ignore', 'pipe', 'pipe'], signal });
    let out = '', err = '';
    c.stdout.on('data', (d) => { out += d; if (out.length > 1 << 26) c.kill(); });
    c.stderr.on('data', (d) => { err = (err + d).slice(-8000); });
    c.on('error', (e) => e.name !== 'AbortError' && reject(new Say(`${path.basename(cmd)} could not be started (${e.code}).`)));
    c.on('close', (code) => (code && !ok ? reject(new Say(reason(err) || `${path.basename(cmd)} ended with ${code}.`)) : resolve({ code, out: out.trim(), err: err.trim() })));
  });
}
// kit/worker.js of one release, on this server's data.
export async function worker(args, { release = `${P.app}/current`, extra = {} } = {}) {
  const real = fs.realpathSync(release);
  const r = await asUser(`${real}/runtime/node`, ['--disable-warning=ExperimentalWarning', `${real}/kit/worker.js`, ...args.map(String)], { cwd: real, extra: { ...env(FILES.server), BB_DATA_DIR: `${P.home}/data`, ...extra } });
  return JSON.parse(r.out.split('\n').at(-1));
}

export async function health(port = 4100) {
  try { const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(5000) }); return r.ok ? (await r.json()).version : null; } catch { return null; }
}
export async function untilHealthy(version, seconds = 60, port = 4100) {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    if (await health(port) === version) return true;
    // One that has fallen over three times since it was started will not come up; do not make people wait.
    if (port === 4100 && Number(run('systemctl', ['show', 'bright-board', '-p', 'NRestarts', '--value'], { ok: true }).out) >= 3) return false;
    await sleep(500);
  }
  return false;
}
// The certificate that visitors are shown, asked for on this server itself.
export const certificate = (address, { ca } = {}) => new Promise((resolve) => {
  const s = tls.connect({ host: '127.0.0.1', port: 443, servername: address, timeout: 8000, ...(ca ? { ca } : {}) }, () => { const c = s.getPeerCertificate(); s.destroy(); resolve({ until: Date.parse(c.valid_to) }); });
  s.on('timeout', () => { s.destroy(); resolve({ error: 'no answer on port 443' }); });
  s.on('error', (e) => resolve({ error: /handshake|alert/i.test(e.message) ? 'none has been given out yet' : e.code || e.message }));
});
export const free = (port) => new Promise((r) => { const s = net.createServer().once('error', () => r(false)).once('listening', () => s.close(() => r(true))).listen(port); });
export function disk(dir = P.home) { const s = fs.statfsSync(dir); return { free: s.bavail * s.bsize, size: s.blocks * s.bsize }; }

// One change at a time: an update, a restore and the watch must not cross.
const LOCK = '/run/bright-board.lock';
export const locked = () => { try { const pid = Number(fs.readFileSync(LOCK, 'utf8')); process.kill(pid, 0); return pid !== process.pid; } catch { return false; } };
export async function alone(fn) {
  if (locked()) throw new Say('Another Bright Board command is changing this server. Wait until it has finished.');
  fs.writeFileSync(LOCK, String(process.pid));
  try { return await fn(); } finally { fs.rmSync(LOCK, { force: true }); }
}

export async function sendMail(subject, text) {
  const s = env(FILES.server), { alerts, address } = kitInfo();
  if (s.BB_MAIL_TRANSPORT !== 'smtp' || !alerts) return false;
  const [{ createMailer }, { loadConfig }] = await Promise.all([import('../../server/mail.js'), import('../../server/config.js')]);
  await createMailer(loadConfig(s)).send({ to: alerts, subject: `[Bright Board] ${subject}`, text: `${text}\n\nServer: ${address}\n“sudo bright-board status” on the server shows everything at once.` });
  return true;
}
