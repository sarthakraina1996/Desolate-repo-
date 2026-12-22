// Copies of everything a server keeps, and putting one back. A backup is a folder:
//   backup.json        what is in it, with a SHA-256 for every file
//   bright-board.db    a consistent copy of the database, made while the server runs
//   blobs/ recordings/ boards and recordings as they are stored
// The server's secret (BB_SECRET) is never put in a backup, because the backup is what gets
// carried around. The same secret is needed to read two-step codes and drive connections after
// a restore, so backup.json holds a fingerprint of it and a restore says if it differs.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase } from './db.js';
import { eraseAgain } from './services/privacy.js';

const FORMAT = 'bright-board-backup', VERSION = 1, DB = 'bright-board.db', DIRS = ['blobs', 'recordings'];
export const fingerprint = (secret) => crypto.createHmac('sha256', secret).update('bright-board backup').digest('hex').slice(0, 16);
export const snapshot = (db, file) => { fs.mkdirSync(path.dirname(file), { recursive: true }); db.prepare('VACUUM INTO ?').run(file); };

async function hashFile(file) {
  const h = crypto.createHash('sha256');
  for await (const c of fs.createReadStream(file)) h.update(c);
  return h.digest('hex');
}
function* walk(root, rel) {
  let list;
  try { list = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { return; }
  for (const e of list) {
    const r = path.posix.join(rel, e.name);
    if (e.isDirectory()) yield* walk(root, r); else if (e.isFile()) yield r;
  }
}

export async function createBackup({ config, to, at = new Date() }) {
  const live = path.join(config.dataDir, DB);
  if (!fs.existsSync(live)) throw new Error(`There is no Bright Board data in ${config.dataDir}.`);
  const dir = path.resolve(to, `Bright Board backup ${at.toISOString().slice(0, 19).replace('T', ' ').replaceAll(':', '-')}`);
  if (fs.existsSync(dir)) throw new Error(`${dir} already exists.`);
  const part = `${dir}.part`; // renamed when whole, so a backup cut short is never mistaken for one
  fs.rmSync(part, { recursive: true, force: true });
  fs.mkdirSync(part, { recursive: true });
  const db = new DatabaseSync(live);
  let migrations;
  try {
    db.exec('PRAGMA busy_timeout = 10000');
    snapshot(db, path.join(part, DB));
    migrations = db.prepare('SELECT name FROM schema_migrations ORDER BY name').all().map((r) => r.name);
  } finally { db.close(); }
  const files = {};
  const add = async (rel) => { const f = path.join(part, rel); files[rel] = { bytes: fs.statSync(f).size, sha256: await hashFile(f) }; };
  await add(DB);
  for (const d of DIRS) for (const rel of walk(config.dataDir, d)) {
    fs.mkdirSync(path.dirname(path.join(part, rel)), { recursive: true });
    // A board deleted since the database copy was made is simply no longer there.
    try { fs.copyFileSync(path.join(config.dataDir, rel), path.join(part, rel)); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
    await add(rel);
  }
  fs.writeFileSync(path.join(part, 'backup.json'), JSON.stringify({ format: FORMAT, version: VERSION, createdAt: at.toISOString(), migrations, secret: fingerprint(config.secret), files }, null, 2));
  fs.renameSync(part, dir);
  // The server check shows when the last backup was made.
  fs.writeFileSync(path.join(config.dataDir, 'last-backup.json'), JSON.stringify({ at: at.toISOString() }));
  return { dir, files: Object.keys(files).length, bytes: Object.values(files).reduce((n, f) => n + f.bytes, 0) };
}

// Reads every file and compares it. Paths in backup.json are data: only the known places count.
export async function checkBackup(dir) {
  let m;
  try { m = JSON.parse(fs.readFileSync(path.join(dir, 'backup.json'), 'utf8')); } catch { throw new Error('That folder is not a Bright Board backup (no readable backup.json).'); }
  if (m.format !== FORMAT || m.version !== VERSION || !m.files?.[DB]) throw new Error('That folder is not a Bright Board backup this version can read.');
  const root = path.resolve(dir);
  for (const [rel, want] of Object.entries(m.files)) {
    const known = rel === DB || DIRS.some((d) => rel.startsWith(`${d}/`));
    const file = path.resolve(root, rel);
    if (!known || rel.includes('\\') || !file.startsWith(root + path.sep)) throw new Error('This backup names a file outside itself, so it was not used.');
    if (!fs.existsSync(file)) throw new Error(`The backup is missing ${rel}.`);
    if (!fs.lstatSync(file).isFile() || fs.statSync(file).size !== want.bytes || await hashFile(file) !== want.sha256) throw new Error(`The backup is damaged: ${rel} has changed.`);
  }
  const db = new DatabaseSync(path.join(root, DB), { readOnly: true });
  try { if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('The database in this backup is damaged.'); } finally { db.close(); }
  return m;
}

// Puts a backup in place of the current data. The current data is moved aside, never deleted.
// The server must not be running.
export async function restoreBackup({ config, from, known, at = new Date() }) {
  const m = await checkBackup(from);
  const newer = m.migrations.filter((x) => !known.includes(x));
  if (newer.length) throw new Error('This backup was made by a newer Bright Board. Update first, then restore.');
  const part = `${config.dataDir}.restoring`;
  fs.rmSync(part, { recursive: true, force: true });
  for (const rel of Object.keys(m.files)) {
    fs.mkdirSync(path.dirname(path.join(part, rel)), { recursive: true });
    fs.copyFileSync(path.join(from, rel), path.join(part, rel));
  }
  let aside = null;
  if (fs.existsSync(config.dataDir)) { aside = `${config.dataDir}.before-restore-${at.toISOString().slice(0, 19).replaceAll(':', '-')}`; fs.renameSync(config.dataDir, aside); }
  try { fs.renameSync(part, config.dataDir); } catch (e) { if (aside) fs.renameSync(aside, config.dataDir); throw e; }
  // People erased after this backup was made must not come back with it.
  let erasedAgain = 0;
  if (aside && fs.existsSync(path.join(aside, DB))) {
    const before = new DatabaseSync(path.join(aside, DB), { readOnly: true }), after = openDatabase(path.join(config.dataDir, DB));
    try { erasedAgain = eraseAgain(before, after, config.dataDir); } finally { before.close(); after.close(); }
  }
  return { erasedAgain, aside, createdAt: m.createdAt, files: Object.keys(m.files).length, sameSecret: m.secret === fingerprint(config.secret) };
}
