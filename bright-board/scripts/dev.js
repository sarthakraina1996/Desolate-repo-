// Local development: the API server (port 4100, mail captured locally) plus the Vite dev server
// (port 5180) with hot reload, which proxies /api to the server. Ctrl+C stops both.
import { spawn } from 'node:child_process';

const env = { ...process.env, BB_PUBLIC_URL: process.env.BB_PUBLIC_URL || 'http://localhost:5180' };
const run = (cmd, args) => spawn(cmd, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
const procs = [
  run(process.execPath, ['--env-file-if-exists=.env', '--disable-warning=ExperimentalWarning', '--watch-path=server', '--watch-path=shared', 'server/index.js']),
  run(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--config', 'client/vite.config.js']),
];
const stop = () => { for (const p of procs) p.kill(); process.exit(); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const p of procs) p.on('exit', (code) => { if (code) stop(); });
