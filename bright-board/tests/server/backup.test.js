import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase, migrationNames } from '../../server/db.js';
import { eraseUser } from '../../server/services/privacy.js';
import { createBackup, linkBackup, backupSent, checkBackup, restoreBackup, fingerprint } from '../../server/backup.js';

function place() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-backup-')), dataDir = path.join(root, 'data'), config = { dataDir, secret: 's'.repeat(40) };
  const db = openDatabase(path.join(dataDir, 'bright-board.db'));
  const add = (code) => db.prepare("INSERT INTO tenants (id, code, name, kind, created_at) VALUES (?, ?, ?, 'both', '2026-01-01')").run(code, code, code);
  add('first');
  fs.mkdirSync(path.join(dataDir, 'blobs', 't1'), { recursive: true }); fs.writeFileSync(path.join(dataDir, 'blobs', 't1', 'board.bin'), Buffer.from([1, 2, 3]));
  fs.mkdirSync(path.join(dataDir, 'recordings')); fs.writeFileSync(path.join(dataDir, 'recordings', 'r.webm'), 'film');
  return { root, dataDir, config, db, add, to: path.join(root, 'copies'), end: () => { try { db.close(); } catch { /* closed */ } fs.rmSync(root, { recursive: true, force: true }); } };
}
const codes = (dir) => { const d = new DatabaseSync(path.join(dir, 'bright-board.db')); const l = d.prepare('SELECT code FROM tenants ORDER BY code').all().map((r) => r.code); d.close(); return l; };

test('a backup made while the server writes is whole, and restoring brings it all back', async () => {
  const p = place();
  try {
    const b = await createBackup({ config: p.config, to: p.to });
    assert.equal(b.files, 3);
    const m = await checkBackup(b.dir);
    assert.equal(m.secret, fingerprint(p.config.secret)); assert.ok(!fs.readFileSync(path.join(b.dir, 'backup.json'), 'utf8').includes(p.config.secret));
    p.add('later'); fs.writeFileSync(path.join(p.dataDir, 'blobs', 't1', 'board.bin'), 'changed'); p.db.close();
    const r = await restoreBackup({ config: p.config, from: b.dir, known: migrationNames() });
    assert.equal(r.sameSecret, true);
    assert.deepEqual(codes(p.dataDir), ['first']); assert.deepEqual([...fs.readFileSync(path.join(p.dataDir, 'blobs', 't1', 'board.bin'))], [1, 2, 3]);
    assert.deepEqual(codes(r.aside), ['first', 'later'], 'what was there is kept');
    const again = openDatabase(path.join(p.dataDir, 'bright-board.db')); again.close();
    assert.equal((await restoreBackup({ config: { ...p.config, secret: 'z'.repeat(40) }, from: b.dir, known: migrationNames(), at: new Date(Date.now() + 5000) })).sameSecret, false);
  } finally { p.end(); }
});

test('a backup to be sent away takes no copy of the files and reads only new ones', async () => {
  const p = place(), dir = path.join(p.root, 'send'), seen = path.join(p.root, 'seen.json');
  try {
    fs.writeFileSync(path.join(p.dataDir, 'recordings', 'half.webm.part'), 'still arriving'); fs.utimesSync(path.join(p.dataDir, 'recordings', 'r.webm'), 1_700_000_000, 1_700_000_000);
    const a = await linkBackup({ config: p.config, dir, seen });
    assert.deepEqual([a.files, a.fresh], [3, 2]); assert.equal(Object.keys((await checkBackup(dir)).files).length, 3);
    assert.equal(fs.statSync(path.join(dir, 'recordings', 'r.webm')).ino, fs.statSync(path.join(p.dataDir, 'recordings', 'r.webm')).ino, 'a link, not a copy');
    backupSent({ config: p.config, dir, seen }); assert.ok(!fs.existsSync(dir)); fs.writeFileSync(path.join(p.dataDir, 'blobs', 't1', 'second.bin'), 'new');
    const b = await linkBackup({ config: p.config, dir, seen });
    assert.deepEqual([b.files, b.fresh], [4, 1]); await checkBackup(dir);
    // A file damaged on the disk since is not passed off as whole.
    backupSent({ config: p.config, dir, seen }); const f = path.join(p.dataDir, 'recordings', 'r.webm');
    fs.writeFileSync(f, 'fiml'); fs.utimesSync(f, 1_700_000_000, 1_700_000_000);
    await linkBackup({ config: p.config, dir, seen }); await assert.rejects(() => checkBackup(dir), /damaged/);
    fs.writeFileSync(f, 'film'); await linkBackup({ config: p.config, dir, seen });
    p.db.close(); const line = (d) => { const db = new DatabaseSync(path.join(d, 'bright-board.db')); const l = db.prepare('SELECT id FROM server_lines ORDER BY n').all().map((r) => r.id); db.close(); return l; };
    const r = await restoreBackup({ config: p.config, from: dir, known: migrationNames(), move: true });
    assert.ok(!fs.existsSync(path.join(dir, 'recordings', 'r.webm'))); assert.deepEqual(codes(p.dataDir), ['first']);
    assert.deepEqual(line(r.aside), ['0']); assert.equal(line(p.dataDir).length, 2, 'devices are told that this is an older copy');
  } finally { p.end(); }
});

test('people erased after a backup was made are erased from it again when it is restored', async () => {
  const p = place(), file = path.join(p.dataDir, 'bright-board.db');
  try {
    const add = p.db.prepare("INSERT INTO users (id, tenant_id, member_id, display_name, email, role, status, created_at, updated_at) VALUES (?, 'first', ?, ?, ?, 'student', 'active', '2026-01-01', '2026-01-01')");
    add.run('u-zubin', 'S-77', 'Zubin Wadia', 'zubin@first.test'); add.run('u-asha', 'S-78', 'Asha Iyer', 'asha@first.test');
    p.db.prepare("INSERT INTO email_codes (id, email, code_hash, expires_at, created_at) VALUES ('c', 'zubin@first.test', 'x', '2026-01-01', '2026-01-01')").run();
    const { dir } = await createBackup({ config: p.config, to: p.to });
    eraseUser(p.db, p.dataDir, 'u-zubin'); p.db.close();
    assert.ok(!fs.readFileSync(file).includes('Zubin Wadia') && !fs.readFileSync(file).includes('zubin@'), 'what is deleted is overwritten in the file itself');
    const r = await restoreBackup({ config: p.config, from: dir, known: migrationNames() });
    assert.equal(r.erasedAgain, 1);
    assert.ok(!fs.readFileSync(file).includes('Zubin Wadia') && !fs.readFileSync(file).includes('zubin@')); assert.ok(fs.readFileSync(file).includes('Asha Iyer'));
  } finally { p.end(); }
});

test('a damaged, foreign, newer or hostile backup changes nothing', async () => {
  const p = place();
  try {
    const { dir } = await createBackup({ config: p.config, to: p.to }), file = path.join(dir, 'backup.json'), good = fs.readFileSync(file, 'utf8');
    const attempt = () => restoreBackup({ config: p.config, from: dir, known: migrationNames() });
    fs.writeFileSync(path.join(dir, 'recordings', 'r.webm'), 'fiml'); await assert.rejects(attempt, /damaged/);
    fs.rmSync(path.join(dir, 'recordings', 'r.webm')); await assert.rejects(attempt, /missing/);
    fs.writeFileSync(path.join(dir, 'recordings', 'r.webm'), 'film');
    fs.rmSync(path.join(dir, 'blobs', 't1', 'board.bin')); fs.symlinkSync('/etc/hostname', path.join(dir, 'blobs', 't1', 'board.bin')); await assert.rejects(attempt, /damaged/);
    for (const rel of ['../escape', 'blobs/../../escape', 'settings.env', 'blobs\\..\\x', '/etc/passwd']) {
      const m = JSON.parse(good); m.files[rel] = { bytes: 1, sha256: 'x' }; fs.writeFileSync(file, JSON.stringify(m)); await assert.rejects(attempt, /outside|damaged|missing/, rel);
    }
    fs.writeFileSync(file, good); fs.rmSync(path.join(dir, 'blobs', 't1', 'board.bin')); fs.writeFileSync(path.join(dir, 'blobs', 't1', 'board.bin'), Buffer.from([1, 2, 3]));
    await assert.rejects(() => restoreBackup({ config: p.config, from: dir, known: migrationNames().slice(0, -1) }), /newer/);
    await assert.rejects(() => checkBackup(p.root), /not a Bright Board backup/);
    assert.deepEqual(fs.readdirSync(p.root).sort(), ['copies', 'data']); assert.deepEqual(codes(p.dataDir), ['first']);
  } finally { p.end(); }
});

test('an update that changes the database keeps a copy of it first, and only the last five', () => {
  const p = place(), file = path.join(p.dataDir, 'bright-board.db'), kept = path.join(p.dataDir, 'before-update');
  try {
    p.db.close();
    openDatabase(file).close(); assert.ok(!fs.existsSync(kept), 'nothing to change, nothing to copy');
    const last = migrationNames().at(-1);
    // An older database: one that lacks the newest step. Undo it by its own tables.
    const sql = fs.readFileSync(new URL(`../../server/migrations/${last}`, import.meta.url), 'utf8');
    const d = new DatabaseSync(file); d.exec('PRAGMA foreign_keys = OFF');
    for (const [, v] of sql.matchAll(/CREATE VIEW (\w+)/gi)) d.exec(`DROP VIEW ${v}`);
    for (const [, t] of sql.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(\w+)/gi)) d.exec(`DROP TABLE ${t}`);
    for (const [, t, c] of sql.matchAll(/ALTER TABLE (\w+) ADD COLUMN (\w+)/gi)) d.exec(`ALTER TABLE ${t} DROP COLUMN ${c}`);
    d.prepare('DELETE FROM schema_migrations WHERE name = ?').run(last); d.close();
    fs.mkdirSync(kept); for (let i = 1; i <= 6; i++) fs.writeFileSync(path.join(kept, `2020-01-0${i}.db`), 'old');
    openDatabase(file).close();
    const left = fs.readdirSync(kept).sort(); assert.equal(left.length, 5); assert.equal(left[0], '2020-01-03.db');
    const copy = new DatabaseSync(path.join(kept, left[4])); assert.ok(!copy.prepare('SELECT 1 FROM schema_migrations WHERE name = ?').get(last)); copy.close();
    assert.deepEqual(codes(p.dataDir), ['first']);
  } finally { p.end(); }
});
