// Deletes the database so the next start loads a fresh demo company.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './db.js';

for (const f of ['meridian.db', 'meridian.db-wal', 'meridian.db-shm']) fs.rmSync(path.join(DATA_DIR, f), { force: true });
console.log('Database removed. Start the server to load the demo again.');
