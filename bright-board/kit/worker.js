// The part of the kit that touches Bright Board's own data. It runs as the brightboard user, with the
// server's settings, never as the system's administrator. Answers with one line of JSON.
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../server/config.js';
import { migrationNames, openDatabase } from '../server/db.js';
import { linkBackup, backupSent, restoreBackup, checkBackup, snapshot } from '../server/backup.js';
import { startLine } from '../server/lines.js';
import { eraseAgain } from '../server/services/privacy.js';
import { DatabaseSync } from 'node:sqlite';

const [what, a, b] = process.argv.slice(2), config = loadConfig(), home = path.dirname(config.dataDir);
const live = path.join(config.dataDir, 'bright-board.db'), send = path.join(home, 'send'), seen = path.join(home, 'seen.json');
const say = (o) => console.log(JSON.stringify(o));
const done = (file) => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare('SELECT name FROM schema_migrations ORDER BY name').all().map((r) => r.name); } finally { db.close(); } };
const noOne = (file) => { const db = new DatabaseSync(file, { readOnly: true }); try { return !db.prepare('SELECT 1 FROM tenants LIMIT 1').get(); } catch { return true; } finally { db.close(); } };
try {
  if (what === 'link') { const r = await linkBackup({ config, dir: send, seen, at: new Date(Number(a)) }); say({ files: r.files, fresh: r.fresh, bytes: r.bytes }); }
  else if (what === 'sent') { backupSent({ config, dir: send, seen, at: new Date(Number(a)) }); say({ ok: true });
  } else if (what === 'unsent') { fs.rmSync(send, { recursive: true, force: true }); say({ ok: true }); }
  else if (what === 'check') { const m = await checkBackup(a); say({ files: Object.keys(m.files).length, createdAt: m.createdAt, newer: m.migrations.some((x) => !migrationNames().includes(x)) }); }
  else if (what === 'restore') { const r = await restoreBackup({ config, from: a, known: migrationNames(), move: true }); fs.rmSync(path.join(home, 'fetched'), { recursive: true, force: true }); say(r); }
  else if (what === 'schema') say({ here: fs.existsSync(live) ? done(live) : [], empty: fs.existsSync(live) && noOne(live) });
  else if (what === 'copy') { fs.mkdirSync(path.dirname(a), { recursive: true }); fs.rmSync(a, { force: true }); const db = new DatabaseSync(live); try { db.exec('PRAGMA busy_timeout = 10000'); snapshot(db, a); } finally { db.close(); } say({ bytes: fs.statSync(a).size }); }
  else if (what === 'try') { openDatabase(a).close(); say({ ok: true }); } // this version's changes, on a copy
  // The database as it was before an update. The newer one is kept beside it.
  else if (what === 'goback') {
    const aside = b, part = `${live}.back`;
    fs.copyFileSync(a, part);
    for (const x of ['-wal', '-shm']) fs.rmSync(`${part}${x}`, { force: true });
    const db = new DatabaseSync(live); try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } finally { db.close(); }
    fs.renameSync(live, aside); for (const x of ['-wal', '-shm']) fs.rmSync(`${live}${x}`, { force: true });
    fs.renameSync(part, live);
    const old = new DatabaseSync(aside, { readOnly: true }), now = openDatabase(live);
    try { startLine(now); say({ erasedAgain: eraseAgain(old, now, config.dataDir), aside }); } finally { old.close(); now.close(); }
  } else throw new Error(`Unknown: ${what}`);
} catch (e) { console.error(e.message); process.exitCode = 1; }
