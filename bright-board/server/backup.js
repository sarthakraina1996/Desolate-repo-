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
import { startLine } from './lines.js';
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
  noteBackup(config, at);
  return { dir, files: Object.keys(files).length, bytes: Object.values(files).reduce((n, f) => n + f.bytes, 0) };
}

// The server check shows when the last backup was made.
export const noteBackup = (config, at) => fs.writeFileSync(path.join(config.dataDir, 'last-backup.json'), JSON.stringify({ at: at.toISOString() }));

// The same folder for a backup that is sent away often: its files are links, so it takes no room and
// no time to copy, and only files that are new since `seen` (a file this keeps) are read for their hash.
// The folder must be on the same disk as the data, and is only good until it has been sent.
export async function linkBackup({ config, dir, seen, at = new Date() }) {
  const live = path.join(config.dataDir, DB);
  if (!fs.existsSync(live)) throw new Error(`There is no Bright Board data in ${config.dataDir}.`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  let old = {};
  try { old = JSON.parse(fs.readFileSync(seen, 'utf8')); } catch { /* the first time */ }
  const linked = new Set();
  const link = () => {
    for (const d of DIRS) for (const rel of walk(config.dataDir, d)) {
      if (linked.has(rel) || /\.(tmp|part)$/.test(rel)) continue; // still being received
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      try { fs.linkSync(path.join(config.dataDir, rel), path.join(dir, rel)); linked.add(rel); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
  };
  // Once before the database is copied and once after: whatever the copy names is then here, even if it
  // was removed or saved in between.
  link();
  const db = new DatabaseSync(live);
  let migrations;
  try {
    db.exec('PRAGMA busy_timeout = 10000');
    snapshot(db, path.join(dir, DB));
    migrations = db.prepare('SELECT name FROM schema_migrations ORDER BY name').all().map((r) => r.name);
  } finally { db.close(); }
  link();
  const files = {};
  let fresh = 0;
  for (const rel of [DB, ...linked]) {
    const f = path.join(dir, rel), s = fs.statSync(f), o = rel === DB ? null : old[rel];
    const same = o && o.bytes === s.size && o.at === Math.floor(s.mtimeMs);
    files[rel] = { bytes: s.size, sha256: same ? o.sha256 : await hashFile(f) };
    if (rel !== DB && !same) fresh += 1;
  }
  fs.writeFileSync(path.join(dir, 'backup.json'), JSON.stringify({ format: FORMAT, version: VERSION, createdAt: at.toISOString(), migrations, secret: fingerprint(config.secret), files }));
  return { files: linked.size + 1, fresh, bytes: Object.values(files).reduce((n, f) => n + f.bytes, 0) };
}
// It has arrived: what was read need not be read again, and nothing deleted stays behind in a link.
export function backupSent({ config, dir, seen, at = new Date() }) {
  const { files } = JSON.parse(fs.readFileSync(path.join(dir, 'backup.json'), 'utf8')), next = {};
  for (const [rel, f] of Object.entries(files)) if (rel !== DB) next[rel] = { ...f, at: Math.floor(fs.statSync(path.join(dir, rel)).mtimeMs) };
  fs.writeFileSync(`${seen}.part`, JSON.stringify(next));
  fs.renameSync(`${seen}.part`, seen);
  noteBackup(config, at);
  fs.rmSync(dir, { recursive: true, force: true });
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
// move: the backup's own files are used, for one that was fetched only to be restored.
export async function restoreBackup({ config, from, known, move = false, at = new Date() }) {
  const m = await checkBackup(from);
  const newer = m.migrations.filter((x) => !known.includes(x));
  if (newer.length) throw new Error('This backup was made by a newer Bright Board. Update first, then restore.');
  const part = `${config.dataDir}.restoring`;
  fs.rmSync(part, { recursive: true, force: true });
  for (const rel of Object.keys(m.files)) {
    fs.mkdirSync(path.dirname(path.join(part, rel)), { recursive: true });
    if (move) fs.renameSync(path.join(from, rel), path.join(part, rel)); else fs.copyFileSync(path.join(from, rel), path.join(part, rel));
  }
  let aside = null;
  if (fs.existsSync(config.dataDir)) { aside = `${config.dataDir}.before-restore-${at.toISOString().slice(0, 19).replaceAll(':', '-')}`; fs.renameSync(config.dataDir, aside); }
  try { fs.renameSync(part, config.dataDir); } catch (e) { if (aside) fs.renameSync(aside, config.dataDir); throw e; }
  let erasedAgain = 0;
  const after = openDatabase(path.join(config.dataDir, DB));
  try {
    startLine(after); // devices that saved since then can tell, and send their boards again
    // People erased after this backup was made must not come back with it.
    if (aside && fs.existsSync(path.join(aside, DB))) {
      const before = new DatabaseSync(path.join(aside, DB), { readOnly: true });
      try { erasedAgain = eraseAgain(before, after, config.dataDir); } finally { before.close(); }
    }
  } finally { after.close(); }
  return { erasedAgain, aside, createdAt: m.createdAt, files: Object.keys(m.files).length, sameSecret: m.secret === fingerprint(config.secret) };
}
