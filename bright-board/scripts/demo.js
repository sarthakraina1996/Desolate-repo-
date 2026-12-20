// Local demo: builds the app if needed, starts a server with its own data folder and local mail
// capture, creates a demo organisation and prints the steps. Nothing is sent anywhere: addresses
// use the reserved .test domain and every message stays in the local outbox.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data', 'demo');
const port = process.env.BB_PORT || '4100';
fs.mkdirSync(dataDir, { recursive: true });

// A stable local secret so sign-ins and the admin authenticator survive restarts of the demo.
const secretFile = path.join(dataDir, '.secret');
if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
const env = {
  ...process.env, BB_ENV: 'development', BB_PORT: port, BB_PUBLIC_URL: `http://localhost:${port}`,
  BB_DATA_DIR: dataDir, BB_SECRET: fs.readFileSync(secretFile, 'utf8').trim(), BB_MAIL_TRANSPORT: 'capture',
};
const node = (args, opts = {}) => spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', ...args], { cwd: root, env, encoding: 'utf8', ...opts });

if (!fs.existsSync(path.join(root, 'client', 'dist', 'index.html'))) {
  console.log('Building the app…');
  const b = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', 'build', '--config', 'client/vite.config.js'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  if (b.status) process.exit(b.status);
}

const boot = node(['server/cli/bootstrap-admin.js', '--org-code', 'demo-school', '--org-name', 'Demo School', '--kind', 'both', '--name', 'Demo Owner', '--email', 'owner@demo.test']);
const already = /already has a primary owner/.test(boot.stderr);
if (boot.status && !already) { console.error(boot.stderr || boot.stdout); process.exit(1); }

console.log(`
Bright Board demo
─────────────────
App:            http://localhost:${port}
Local mailbox:  http://localhost:${port}/dev/mailbox   (captured mail, nothing is sent)
Organisation:   Demo School (code demo-school)
Owner email:    owner@demo.test
${already ? '\nThe demo organisation already exists; its data is kept in data/demo.\n' : ''}
Walkthrough (M1):
 1. Open the mailbox, click the owner invitation link.
 2. Confirm owner@demo.test, copy the six-digit code from the mailbox, continue.
 3. Add the setup key to any authenticator app, enter its code, save the recovery codes.
 4. Profile, then Display: confirm the diagonal, try Calibrate touch, Open Bright Board.
 5. Admin → Create member ID (leave email blank for an activation secret, or use name@demo.test).
 6. New board → write with the pen, hold at the end of a circle to straighten it, drag BR.
 7. Import samples/Physics textbook.pdf and samples/Rollout budget.xlsx (Insert → File).
 8. Save session → Save to device writes a .brightboard file. Close the tab, go offline, reopen.

Press Ctrl+C to stop.
`);
const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: 'inherit' });
process.on('SIGINT', () => { server.kill(); process.exit(); });
