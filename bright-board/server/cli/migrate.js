// Applies pending database migrations and reports what ran.
import path from 'node:path';
import { loadConfig } from '../config.js';
import { openDatabase, migrate } from '../db.js';

const config = loadConfig();
const db = openDatabase(path.join(config.dataDir, 'bright-board.db'));
const applied = migrate(db);
console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
