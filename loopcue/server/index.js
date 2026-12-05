import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

// LoopCue entry point. Runs on any BrainADZ-controlled machine with Node 22, ffmpeg and
// poppler-utils; everything is kept in DATA_DIR (database, media, renditions, captures).
const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.DATA_DIR || path.join(here, '..', '..', 'data', 'loopcue');
const { app } = createApp({
  dbFile: path.join(dataDir, 'loopcue.db'),
  dataDir,
  seed: process.env.SEED === 'empty' ? 'empty' : 'demo',
});

const port = Number(process.env.PORT) || 3100;
app.listen(port, process.env.HOST || '0.0.0.0', () => {
  console.log(`\n  LoopCue by BrainADZ Live is running on http://localhost:${port}`);
  console.log(`  Display player: http://localhost:${port}/player\n`);
});
