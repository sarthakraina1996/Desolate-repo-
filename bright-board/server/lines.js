// What a device's version of a board means after the server went back to an older copy of itself.
// See migrations/015_lines.sql. Whatever cannot be told apart for certain is kept twice, never dropped.
import { randomId } from './security.js';
import { now, tx } from './db.js';

export const lineOf = (db) => db.prepare('SELECT id FROM server_lines ORDER BY n DESC LIMIT 1').get().id;

// Called once on a copy that is about to take the place of newer data.
export function startLine(db) {
  const old = lineOf(db), id = randomId();
  tx(db, () => {
    db.prepare('INSERT OR REPLACE INTO board_lines (tenant_id, board_id, line, common) SELECT tenant_id, id, ?, head_version FROM boards WHERE deleted_at IS NULL').run(old);
    db.prepare('INSERT INTO server_lines (id, made_at) VALUES (?, ?)').run(id, now());
  });
  return id;
}

// Where a device stands that has `version` from `line`:
//   on     it is the server's version `base`
//   lost   newer than anything here: it can go on top of version `base`
//   behind what is here came after it
//   split  both went on separately
//   gone   the board was deleted
export function standing(db, tenantId, id, line, version) {
  if (line === lineOf(db)) return { is: 'on', base: version };
  const b = db.prepare('SELECT head_version head, deleted_at FROM boards WHERE tenant_id = ? AND id = ?').get(tenantId, id);
  if (!b) return { is: 'lost', base: 0 };
  if (b.deleted_at) return { is: 'gone' };
  const r = db.prepare('SELECT * FROM board_lines WHERE tenant_id = ? AND board_id = ? AND line = ?').get(tenantId, id, line);
  if (!r) return { is: 'split' };
  if (version <= r.common) return { is: 'on', base: version };
  if (r.was == null) return b.head === r.common ? { is: 'lost', base: b.head } : { is: 'split' };
  if (version === r.was && !r.changed) return { is: 'on', base: r.now_at };
  if (version <= r.was) return { is: 'behind' };
  return !r.changed && b.head === r.now_at ? { is: 'lost', base: b.head } : { is: 'split' };
}

// A device brought back what this server had lost.
export function broughtBack(db, tenantId, id, { line, version, changed, at }) {
  db.prepare(`INSERT INTO board_lines (tenant_id, board_id, line, common, was, changed, now_at) VALUES (?, ?, ?, 0, ?, ?, ?)
              ON CONFLICT (tenant_id, board_id, line) DO UPDATE SET was = excluded.was, changed = excluded.changed, now_at = excluded.now_at`).run(tenantId, id, line, version, changed ? 1 : 0, at);
}
