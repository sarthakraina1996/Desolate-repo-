// Runs the LoopCue API (with auto-restart) and its Vite dev server together.
import { spawn } from 'node:child_process';

const port = process.env.PORT || '3100';
const procs = [
  spawn(
    process.execPath,
    [
      '--env-file-if-exists=.env',
      '--disable-warning=ExperimentalWarning',
      '--watch-path=loopcue/server',
      '--watch-path=loopcue/shared',
      'loopcue/server/index.js',
    ],
    { stdio: 'inherit', env: { ...process.env, PORT: port } },
  ),
  spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', '--config', 'loopcue/client/vite.config.js'],
    {
      stdio: 'inherit',
      env: { ...process.env, PORT: port },
    },
  ),
];
const stop = () => procs.forEach((p) => p.kill());
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
procs.forEach((p) =>
  p.on('exit', (code) => {
    if (code) stop();
  }),
);
