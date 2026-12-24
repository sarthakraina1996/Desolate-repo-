// The files behind boards and handed-in work: one file per content, named by its hash. Nothing here
// decides who may read one.
import fs from 'node:fs';
import path from 'node:path';
import { joinPackage } from '../shared/package.js';

export const blobFile = (dataDir, tenantId, sha) => path.join(dataDir, 'blobs', tenantId, sha.slice(0, 2), sha);

// One saved version as a whole board: a file on the disk, or put together from its parts. Null when a part is missing.
export function versionFile(db, dataDir, { tenantId, boardId, version, sha }) {
  const file = blobFile(dataDir, tenantId, sha);
  if (!fs.existsSync(file)) return null;
  const parts = db.prepare('SELECT sha256 FROM board_media WHERE tenant_id = ? AND board_id = ? AND version = ?').all(tenantId, boardId, version);
  if (!parts.length) return { file };
  if (!parts.every((p) => fs.existsSync(blobFile(dataDir, tenantId, p.sha256)))) return null;
  return { slim: file, bytes: () => joinPackage(new Uint8Array(fs.readFileSync(file)), (sha256) => new Uint8Array(fs.readFileSync(blobFile(dataDir, tenantId, sha256)))) };
}

// Saving by itself makes many versions. The last twenty stay, then one for every ten minutes of the last
// day, one a day for a month, and one a week before that. The newest is never removed.
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
export function spareVersions(rows, at = Date.now()) {
  const seen = new Set(), spare = [];
  [...rows].sort((a, b) => b.version - a.version).forEach((r, i) => {
    const t = Date.parse(r.at), age = at - t, step = age < DAY ? 10 * MIN : age < 30 * DAY ? DAY : 7 * DAY, slot = `${step}:${Math.floor(t / step)}`;
    if (i >= 20 && seen.has(slot)) spare.push(r.version);
    seen.add(slot);
  });
  return spare;
}
export function thinVersions(db, dataDir, tenantId, boardId) {
  const rows = db.prepare('SELECT version, created_at at FROM board_versions WHERE tenant_id = ? AND board_id = ?').all(tenantId, boardId);
  const spare = rows.length > 20 ? spareVersions(rows) : [], shas = new Set();
  for (const v of spare) {
    for (const t of ['board_versions', 'board_media']) for (const r of db.prepare(`SELECT sha256 FROM ${t} WHERE tenant_id = ? AND board_id = ? AND version = ?`).all(tenantId, boardId, v)) shas.add(r.sha256);
    for (const t of ['board_media', 'board_versions']) db.prepare(`DELETE FROM ${t} WHERE tenant_id = ? AND board_id = ? AND version = ?`).run(tenantId, boardId, v);
  }
  dropBlobs(db, dataDir, tenantId, [...shas]);
  return spare.length;
}

// Removes files nothing points at any more. A deleted board's versions still count until they go.
export function dropBlobs(db, dataDir, tenantId, shas) {
  let n = 0;
  for (const sha of new Set(shas.filter(Boolean))) {
    if (db.prepare('SELECT 1 FROM board_versions WHERE tenant_id = ? AND sha256 = ? LIMIT 1').get(tenantId, sha)) continue;
    if (db.prepare('SELECT 1 FROM board_media WHERE tenant_id = ? AND sha256 = ? LIMIT 1').get(tenantId, sha)) continue;
    if (db.prepare('SELECT 1 FROM stored_files WHERE tenant_id = ? AND sha256 = ? LIMIT 1').get(tenantId, sha)) continue;
    fs.rmSync(blobFile(dataDir, tenantId, sha), { force: true }); n += 1;
  }
  return n;
}

// Takes out some of a tenant's assignments (or one person's part in them) and says which files they had.
export function dropAssignments(db, tenantId, ids) {
  const shas = [];
  for (const id of ids) {
    const a = db.prepare('SELECT sheet_sha FROM assignments WHERE tenant_id = ? AND id = ?').get(tenantId, id);
    if (!a) continue;
    shas.push(a.sheet_sha, ...dropWork(db, tenantId, 'assignment_id', id));
    db.prepare('DELETE FROM assignments WHERE tenant_id = ? AND id = ?').run(tenantId, id);
  }
  return shas;
}
export function dropWork(db, tenantId, column, value) {
  const col = column === 'user_id' ? 'user_id' : 'assignment_id';
  const shas = db.prepare(`SELECT sha256 FROM assignment_submissions WHERE tenant_id = ? AND ${col} = ?`).all(tenantId, value).map((r) => r.sha256);
  for (const w of db.prepare(`SELECT pending_sha, draft_sha, result_sha FROM assignment_work WHERE tenant_id = ? AND ${col} = ?`).all(tenantId, value)) shas.push(w.pending_sha, w.draft_sha, w.result_sha);
  db.prepare(`DELETE FROM assignment_submissions WHERE tenant_id = ? AND ${col} = ?`).run(tenantId, value);
  db.prepare(`DELETE FROM assignment_work WHERE tenant_id = ? AND ${col} = ?`).run(tenantId, value);
  return shas;
}
