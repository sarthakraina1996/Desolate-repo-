// The files behind boards and handed-in work: one file per content, named by its hash. Nothing here
// decides who may read one.
import fs from 'node:fs';
import path from 'node:path';

export const blobFile = (dataDir, tenantId, sha) => path.join(dataDir, 'blobs', tenantId, sha.slice(0, 2), sha);

// Removes files nothing points at any more. A deleted board's versions still count until they go.
export function dropBlobs(db, dataDir, tenantId, shas) {
  let n = 0;
  for (const sha of new Set(shas.filter(Boolean))) {
    if (db.prepare('SELECT 1 FROM board_versions WHERE tenant_id = ? AND sha256 = ? LIMIT 1').get(tenantId, sha)) continue;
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
