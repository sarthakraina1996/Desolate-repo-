// SQLite through Node's built-in node:sqlite driver, with ordered, recorded migrations.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

export const migrationNames = () => fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();

// An update that changes the database first keeps a copy of it as it was (the last five).
function keepCopy(db, file) {
  let done;
  try { done = new Set(db.prepare('SELECT name FROM schema_migrations').all().map((r) => r.name)); } catch { return; }
  if (!done.size || migrationNames().every((n) => done.has(n))) return;
  const dir = path.join(path.dirname(file), 'before-update');
  fs.mkdirSync(dir, { recursive: true });
  db.prepare('VACUUM INTO ?').run(path.join(dir, `${new Date().toISOString().replaceAll(':', '-')}.db`));
  for (const old of fs.readdirSync(dir).filter((f) => f.endsWith('.db')).sort().slice(0, -5)) fs.rmSync(path.join(dir, old));
}

export function openDatabase(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA secure_delete = ON;');
  // secure_delete: what is deleted is overwritten, not left readable in the file.
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  if (file !== ':memory:') keepCopy(db, file);
  migrate(db);
  return db;
}

// Applies every migration file not yet recorded, each inside its own transaction.
export function migrate(db) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const done = new Set(db.prepare('SELECT name FROM schema_migrations').all().map((r) => r.name));
  const files = migrationNames();
  const applied = [];
  for (const name of files) {
    if (done.has(name)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, name), 'utf8');
    tx(db, () => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(name, now());
    });
    applied.push(name);
  }
  return applied;
}

// Runs fn inside a transaction; rolls back on any error.
export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export const now = () => new Date().toISOString();
export const later = (ms) => new Date(Date.now() + ms).toISOString();
