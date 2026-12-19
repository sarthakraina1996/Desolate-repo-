// Development: API with auto-restart on :3000 and the Vite dev server on :5173.
import { spawn } from 'node:child_process';

const run = (cmd, args) => spawn(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' });
const api = run('node', ['--watch', '--env-file-if-exists=.env', '--disable-warning=ExperimentalWarning', 'server/index.js']);
const web = run('npx', ['vite', '--config', 'client/vite.config.js']);
const stop = () => {
  api.kill();
  web.kill();
  process.exit();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
