// Organisation storage: versioned .brightboard packages kept on this server for members who
// choose it. Every upload names the version it was based on; if someone else saved first the
// upload is refused with the current head so the client can keep both copies. Uploads carry an
// idempotency key, so a retry after a lost response never creates a second version.
//
// Package bytes are validated with the same reader the client uses, then written once to a
// content-addressed file (write to a temporary name, then rename). Rows hold metadata only.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { readPackage, splitPackage, LIMITS, PackageError } from '../../shared/package.js';
import { can } from '../../shared/roles.js';
import { AppError } from './accounts.js';
import { tx, now } from '../db.js';
import { blobFile, dropBlobs, versionFile, thinVersions } from '../blobs.js';
import { lineOf, standing, broughtBack } from '../lines.js';

const ID_RE = /^[A-Za-z0-9_-]{4,80}$/;
const OP_RE = /^[A-Za-z0-9_:.-]{8,120}$/;
const LINE_RE = /^[\w-]{1,64}$/;
const MB = 1024 * 1024;

export function createStorage({ db, config, accounts }) {
  const limits = config.storage;
  const gates = { store: () => {} }; // the licence, see services/licence.js
  // Other services (the Astra library) hear about new versions and deletions.
  const listeners = new Set();
  const emit = (e) => { for (const fn of listeners) { try { fn(e); } catch { /* a listener never breaks a save */ } } };

  const checkId = (id) => { if (!ID_RE.test(String(id || ''))) throw new AppError(400, 'bad_id', 'That board ID is not valid.'); };
  const boardRow = (tenantId, id) => db.prepare('SELECT * FROM boards WHERE tenant_id = ? AND id = ? AND deleted_at IS NULL').get(tenantId, id);

  // owner, edit, view or null. Admins can see and restore every board in their organisation
  // only through the admin export path, not here: being an admin does not open someone's board.
  function accessOf(user, board) {
    if (!board || board.tenant_id !== user.tenant_id) return null;
    if (board.owner_id === user.id) return 'owner';
    const g = db.prepare('SELECT access FROM board_grants WHERE tenant_id = ? AND board_id = ? AND user_id = ?').get(user.tenant_id, board.id, user.id);
    return g?.access || null;
  }

  function requireOrgStorage(user) {
    if (!can(accounts.publicUser(user), 'storage.org')) throw new AppError(403, 'storage_not_allowed', 'Organisation storage is not enabled for your account.');
    if (settings(user.tenant_id).orgStorage === false) throw new AppError(403, 'storage_off', 'Your organisation has turned off server storage. Boards stay on this device.');
  }

  function settings(tenantId) {
    const r = db.prepare('SELECT data FROM tenant_settings WHERE tenant_id = ?').get(tenantId);
    try { return r ? JSON.parse(r.data) : {}; } catch { return {}; }
  }

  function usage(user) {
    const owner = typeof user === 'string' ? accounts.userRow(user) : user;
    // Distinct packages only: restoring an old version reuses its bytes.
    const used = db.prepare(`SELECT COALESCE(SUM(size_bytes), 0) n FROM (
        SELECT DISTINCT sha256, size_bytes FROM stored_files WHERE tenant_id = ? AND owner_id = ?)`).get(owner.tenant_id, owner.id).n;
    const limitMb = owner.storage_limit_mb ?? settings(owner.tenant_id).defaultQuotaMb ?? limits.defaultQuotaMb;
    return { usedBytes: Number(used), limitBytes: limitMb * MB };
  }

  const blobPath = (tenantId, sha) => blobFile(config.dataDir, tenantId, sha);

  function writeBlob(tenantId, sha, bytes) {
    const file = blobPath(tenantId, sha);
    if (fs.existsSync(file)) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeSync(fd, bytes);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, file);
  }

  function summary(user, b) {
    const head = db.prepare('SELECT size_bytes, created_at, device_id FROM board_versions WHERE tenant_id = ? AND board_id = ? AND version = ?').get(b.tenant_id, b.id, b.head_version);
    const owner = b.owner_id === user.id ? null : accounts.userRow(b.owner_id);
    return {
      id: b.id, title: b.title, workspace: b.workspace, headVersion: b.head_version,
      updatedAt: b.updated_at, createdAt: b.created_at, sizeBytes: head?.size_bytes || 0,
      access: accessOf(user, b), owner: owner ? owner.display_name : null,
    };
  }

  function list(user) {
    requireOrgStorage(user);
    const rows = db.prepare(`SELECT b.* FROM boards b
        LEFT JOIN board_grants g ON g.tenant_id = b.tenant_id AND g.board_id = b.id AND g.user_id = ?
        WHERE b.tenant_id = ? AND b.deleted_at IS NULL AND (b.owner_id = ? OR g.user_id IS NOT NULL)
        ORDER BY b.updated_at DESC`).all(user.id, user.tenant_id, user.id);
    return { boards: rows.map((b) => summary(user, b)), usage: usage(user), line: lineOf(db) };
  }

  function get(user, id) {
    requireOrgStorage(user);
    checkId(id);
    const b = boardRow(user.tenant_id, id);
    if (!accessOf(user, b)) throw new AppError(404, 'not_found', 'Board not found.');
    const versions = db.prepare(`SELECT v.version, v.size_bytes + COALESCE((SELECT SUM(m.size_bytes) FROM board_media m WHERE m.tenant_id = v.tenant_id AND m.board_id = v.board_id AND m.version = v.version), 0) sizeBytes, v.base_version baseVersion, v.note, v.created_at createdAt,
          u.display_name author
        FROM board_versions v JOIN users u ON u.id = v.created_by
        WHERE v.tenant_id = ? AND v.board_id = ? ORDER BY v.version DESC LIMIT 100`).all(user.tenant_id, id);
    return { board: summary(user, b), versions };
  }

  function readVersion(user, id, version) {
    requireOrgStorage(user);
    checkId(id);
    const b = boardRow(user.tenant_id, id);
    if (!accessOf(user, b)) throw new AppError(404, 'not_found', 'Board not found.');
    const v = version === 'head' ? b.head_version : Number(version);
    const row = db.prepare('SELECT * FROM board_versions WHERE tenant_id = ? AND board_id = ? AND version = ?').get(user.tenant_id, id, v);
    if (!row) throw new AppError(404, 'not_found', 'That version does not exist.');
    const kept = versionFile(db, config.dataDir, { tenantId: user.tenant_id, boardId: id, version: v, sha: row.sha256 });
    if (!kept) throw new AppError(500, 'blob_missing', 'The stored copy of this version is missing on the server.');
    return { ...kept, line: lineOf(db), version: row.version, sha256: row.sha256, title: b.title };
  }

  // Is this really a board, and not too large?
  async function checked(bytes, have) {
    if (!bytes?.length) throw new AppError(400, 'empty', 'The upload was empty.');
    if (bytes.length > limits.maxPackageMb * MB) throw new AppError(413, 'too_large', `Boards over ${limits.maxPackageMb} MB cannot be stored on this server.`);
    try {
      return await readPackage(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), LIMITS, have);
    } catch (e) {
      throw new AppError(400, 'bad_package', e instanceof PackageError ? e.message : 'The upload is not a valid Bright Board file.');
    }
  }
  // Writes it into this person's space, if there is room.
  function write(owner, bytes, media = new Map()) {
    const u = usage(owner);
    const mine = db.prepare('SELECT 1 FROM stored_files WHERE tenant_id = ? AND owner_id = ? AND sha256 = ? LIMIT 1');
    const added = [...media].filter(([h]) => !mine.get(owner.tenant_id, owner.id, h)).reduce((n, [, b]) => n + b.byteLength, bytes.length);
    if (u.usedBytes + added > u.limitBytes) {
      throw new AppError(507, 'quota_exceeded', `Storage limit reached (${Math.round(u.limitBytes / MB)} MB). Delete old boards or ask your administrator for more space.`);
    }
    gates.store(owner.tenant_id, added);
    for (const [h, b] of media) writeBlob(owner.tenant_id, h, b);
    const sha = crypto.createHash('sha256').update(bytes).digest('hex');
    writeBlob(owner.tenant_id, sha, bytes);
    return { sha, size: bytes.length };
  }
  // Keeps a board that is not one of someone's boards (a worksheet, handed-in work). record is called
  // in one transaction with what was written and returns the names of files it replaced.
  async function keepFile(user, bytes, record) {
    await checked(bytes);
    if (accounts.userRow(user.id)?.status !== 'active') throw new AppError(401, 'signed_out', 'Sign in to continue.');
    const kept = write(user, bytes);
    let old = [kept.sha];
    try { old = tx(db, () => record(kept)) || []; } finally { dropBlobs(db, config.dataDir, user.tenant_id, old); }
    return kept;
  }
  function fileOf(tenantId, sha) {
    const file = sha && blobPath(tenantId, sha);
    if (!file || !fs.existsSync(file)) throw new AppError(404, 'not_found', 'There is no file here.');
    return file;
  }

  // For boards a device saved before this server went back to an older copy: what to do with each.
  // same: it is version n here · send: it is newer, send it · take: a newer one is here ·
  // both: keep the two apart · wait: whoever may save it has to send it · gone: leave it be
  function compare(user, items) {
    requireOrgStorage(user);
    if (!Array.isArray(items) || items.length > 500) throw new AppError(400, 'bad_list', 'Send up to 500 boards at a time.');
    const answers = items.map((x) => {
      const id = String(x?.id || ''), version = Number(x?.version), line = String(x?.line || '');
      checkId(id);
      if (!LINE_RE.test(line) || !Number.isInteger(version) || version < 1) throw new AppError(400, 'bad_list', 'That list is not valid.');
      const s = standing(db, user.tenant_id, id, line, version), b = boardRow(user.tenant_id, id), access = b && accessOf(user, b);
      if (b && !access) return { id, do: 'gone' };
      const act = { on: 'same', lost: 'send', behind: 'take', split: 'both', gone: 'gone' }[s.is];
      // Someone it was only shared with does not become its owner, and a viewer sends nothing.
      if (act === 'send' && (access ? access === 'view' : x.access && x.access !== 'owner')) return { id, do: 'wait' };
      if (act === 'both' && access === 'view') return { id, do: 'take' };
      return { id, do: act, ...(s.is === 'on' ? { version: s.base } : {}) };
    });
    return { line: lineOf(db), boards: answers };
  }

  // Saves a new version. baseVersion is the head the client last had (0 for a new board), and line the
  // line of history it had it on. same: nothing was changed since.
  async function putVersion(user, id, { bytes, baseVersion, opId, deviceId, line, same = false }) {
    requireOrgStorage(user);
    checkId(id);
    if (!OP_RE.test(String(opId || ''))) throw new AppError(400, 'bad_op', 'Missing upload ID.');
    const base = Number(baseVersion);
    if (!Number.isInteger(base) || base < 0) throw new AppError(400, 'bad_base', 'Missing base version.');
    if (!can(accounts.publicUser(user), 'board.edit')) throw new AppError(403, 'read_only', 'Your role cannot save boards.');

    const existing = boardRow(user.tenant_id, id);
    const access = existing ? accessOf(user, existing) : 'owner';
    if (existing && !access) throw new AppError(404, 'not_found', 'Board not found.');
    if (!existing && !can(accounts.publicUser(user), 'board.create')) throw new AppError(403, 'no_create', 'Your account cannot create boards.');
    if (access === 'view') throw new AppError(403, 'read_only', 'You can view this board but not save changes to it.');

    if (line != null && !LINE_RE.test(line)) throw new AppError(400, 'bad_base', 'Missing base version.');
    const dup = db.prepare('SELECT version FROM board_versions WHERE tenant_id = ? AND board_id = ? AND op_id = ?').get(user.tenant_id, id, opId);
    if (dup) return { version: dup.version, duplicate: true, line: lineOf(db) };

    // Files that this same board already has here need not be sent again. Of any other file only its name is
    // known, and knowing a name must never open someone else's file: it has to be sent.
    const here = new Map(!existing ? [] : db.prepare('SELECT DISTINCT sha256, size_bytes FROM board_media WHERE tenant_id = ? AND board_id = ?').all(user.tenant_id, id).map((r) => [r.sha256, r.size_bytes]));
    const wanting = [];
    const parsed = await checked(bytes, (h) => { if (here.has(h) && fs.existsSync(blobPath(user.tenant_id, h))) return true; wanting.push(h); return true; });
    if (wanting.length) throw new AppError(428, 'media_missing', 'Send the board with its files.', { missing: wanting.slice(0, 100) });
    if (parsed.board.id !== id) throw new AppError(400, 'id_mismatch', 'The file belongs to a different board.');
    const { slim, media } = splitPackage(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    const shown = [...parsed.media.keys()].map((h) => ({ sha: h, size: media.get(h)?.byteLength ?? here.get(h) }));
    const { sha, size } = write(existing ? accounts.userRow(existing.owner_id) : user, Buffer.from(slim.buffer, slim.byteOffset, slim.byteLength), media);
    const title = String(parsed.board.title || 'Board').slice(0, 120);

    let result;
    try { result = tx(db, () => {
      // Reading the file took a moment: someone removed or erased meanwhile leaves nothing behind.
      if (accounts.userRow(user.id)?.status !== 'active') throw new AppError(401, 'signed_out', 'Sign in to continue.');
      const b = boardRow(user.tenant_id, id);
      const head = b ? b.head_version : 0;
      const st = base && line != null ? standing(db, user.tenant_id, id, line, base) : { is: 'on', base };
      if (head !== st.base) {
        throw new AppError(409, 'conflict', 'This board was saved from another device.', { headVersion: head });
      }
      const t = now();
      if (!b) {
        // A deleted board with the same id is replaced, never resurrected with its old grants.
        db.prepare('DELETE FROM board_grants WHERE tenant_id = ? AND board_id = ?').run(user.tenant_id, id);
        for (const t of ['board_lines', 'board_media', 'board_versions']) db.prepare(`DELETE FROM ${t} WHERE tenant_id = ? AND board_id = ?`).run(user.tenant_id, id);
        db.prepare('DELETE FROM boards WHERE tenant_id = ? AND id = ?').run(user.tenant_id, id);
        db.prepare('INSERT INTO boards (tenant_id, id, owner_id, title, workspace, head_version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)')
          .run(user.tenant_id, id, user.id, title, parsed.board.workspace || null, t, t);
      }
      const version = head + 1;
      db.prepare(`INSERT INTO board_versions (tenant_id, board_id, version, sha256, size_bytes, base_version, op_id, device_id, created_by, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(user.tenant_id, id, version, sha, size, base, opId, deviceId, user.id, t);
      for (const m of shown) db.prepare('INSERT INTO board_media (tenant_id, board_id, version, sha256, size_bytes) VALUES (?, ?, ?, ?, ?)').run(user.tenant_id, id, version, m.sha, m.size);
      db.prepare('UPDATE boards SET head_version = ?, title = ?, updated_at = ? WHERE tenant_id = ? AND id = ?').run(version, title, t, user.tenant_id, id);
      if (st.is === 'lost') broughtBack(db, user.tenant_id, id, { line, version: base, changed: !same, at: version });
      if (!b) accounts.audit({ tenantId: user.tenant_id, actorId: user.id, action: 'board.stored', targetType: 'board', targetId: id });
      return { version, duplicate: false, line: lineOf(db), media: shown.map((m) => m.sha) };
    }); } catch (e) { dropBlobs(db, config.dataDir, user.tenant_id, [sha, ...media.keys()]); throw e; }
    thinVersions(db, config.dataDir, user.tenant_id, id);
    emit({ type: 'version', tenantId: user.tenant_id, boardId: id, version: result.version });
    return result;
  }

  // Restoring makes the old version the newest one; history is never rewritten.
  function restore(user, id, { version, baseVersion, opId }) {
    requireOrgStorage(user);
    checkId(id);
    const b = boardRow(user.tenant_id, id);
    const access = accessOf(user, b);
    if (!access) throw new AppError(404, 'not_found', 'Board not found.');
    if (access === 'view') throw new AppError(403, 'read_only', 'You can view this board but not restore versions.');
    if (!OP_RE.test(String(opId || ''))) throw new AppError(400, 'bad_op', 'Missing request ID.');
    const result = tx(db, () => {
      const dup = db.prepare('SELECT version FROM board_versions WHERE tenant_id = ? AND board_id = ? AND op_id = ?').get(user.tenant_id, id, opId);
      if (dup) return { version: dup.version, duplicate: true };
      const cur = boardRow(user.tenant_id, id);
      if (cur.head_version !== Number(baseVersion)) throw new AppError(409, 'conflict', 'This board changed since you opened its history.', { headVersion: cur.head_version });
      const old = db.prepare('SELECT * FROM board_versions WHERE tenant_id = ? AND board_id = ? AND version = ?').get(user.tenant_id, id, Number(version));
      if (!old) throw new AppError(404, 'not_found', 'That version does not exist.');
      const next = cur.head_version + 1;
      const t = now();
      db.prepare(`INSERT INTO board_versions (tenant_id, board_id, version, sha256, size_bytes, base_version, op_id, device_id, created_by, note, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`).run(user.tenant_id, id, next, old.sha256, old.size_bytes, cur.head_version, opId, user.id, `Restored from version ${old.version}`, t);
      db.prepare('INSERT INTO board_media SELECT tenant_id, board_id, ?, sha256, size_bytes FROM board_media WHERE tenant_id = ? AND board_id = ? AND version = ?').run(next, user.tenant_id, id, old.version);
      db.prepare('UPDATE boards SET head_version = ?, updated_at = ? WHERE tenant_id = ? AND id = ?').run(next, t, user.tenant_id, id);
      accounts.audit({ tenantId: user.tenant_id, actorId: user.id, action: 'board.restored', targetType: 'board', targetId: id, detail: { from: old.version, to: next } });
      return { version: next, duplicate: false };
    });
    result.line = lineOf(db);
    if (!result.duplicate) emit({ type: 'version', tenantId: user.tenant_id, boardId: id, version: result.version });
    return result;
  }

  function remove(user, id) {
    requireOrgStorage(user);
    checkId(id);
    const b = boardRow(user.tenant_id, id);
    const access = accessOf(user, b);
    if (!access) throw new AppError(404, 'not_found', 'Board not found.');
    if (access !== 'owner') throw new AppError(403, 'not_owner', 'Only the owner can delete this board from the server.');
    db.prepare('UPDATE boards SET deleted_at = ? WHERE tenant_id = ? AND id = ?').run(now(), user.tenant_id, id);
    accounts.audit({ tenantId: user.tenant_id, actorId: user.id, action: 'board.deleted', targetType: 'board', targetId: id });
    emit({ type: 'deleted', tenantId: user.tenant_id, boardId: id });
    return { ok: true };
  }

  // Shares one board with another member of the same organisation.
  function grant(user, id, { memberId, access }) {
    requireOrgStorage(user);
    checkId(id);
    const b = boardRow(user.tenant_id, id);
    if (accessOf(user, b) !== 'owner') throw new AppError(404, 'not_found', 'Board not found.');
    if (!['view', 'edit', 'none'].includes(access)) throw new AppError(400, 'bad_access', 'Choose view, edit or none.');
    const target = db.prepare("SELECT * FROM users WHERE tenant_id = ? AND member_id = ? AND status = 'active'").get(user.tenant_id, String(memberId || ''));
    if (!target) throw new AppError(404, 'member_not_found', 'No active member has that ID in your organisation.');
    if (target.id === user.id) throw new AppError(400, 'self', 'You already own this board.');
    if (access === 'none') {
      db.prepare('DELETE FROM board_grants WHERE tenant_id = ? AND board_id = ? AND user_id = ?').run(user.tenant_id, id, target.id);
    } else {
      db.prepare(`INSERT INTO board_grants (tenant_id, board_id, user_id, access, granted_by, created_at) VALUES (?, ?, ?, ?, ?, ?)
                  ON CONFLICT (tenant_id, board_id, user_id) DO UPDATE SET access = excluded.access`).run(user.tenant_id, id, target.id, access, user.id, now());
    }
    accounts.audit({ tenantId: user.tenant_id, actorId: user.id, action: 'board.grant', targetType: 'board', targetId: id, detail: { member: target.member_id, access } });
    return { ok: true };
  }

  function grants(user, id) {
    checkId(id);
    const b = boardRow(user.tenant_id, id);
    if (accessOf(user, b) !== 'owner') throw new AppError(404, 'not_found', 'Board not found.');
    return db.prepare(`SELECT u.member_id memberId, u.display_name name, g.access FROM board_grants g JOIN users u ON u.id = g.user_id
                       WHERE g.tenant_id = ? AND g.board_id = ? ORDER BY u.display_name`).all(user.tenant_id, id);
  }

  // The head package of a board, for server-side readers that already checked access.
  async function readHead(tenantId, id) {
    const b = boardRow(tenantId, id);
    if (!b || !b.head_version) return null;
    const row = db.prepare('SELECT sha256 FROM board_versions WHERE tenant_id = ? AND board_id = ? AND version = ?').get(tenantId, id, b.head_version);
    const kept = row && versionFile(db, config.dataDir, { tenantId, boardId: id, version: b.head_version, sha: row.sha256 });
    if (!kept) return null;
    const bytes = kept.file ? fs.readFileSync(kept.file) : kept.bytes();
    return { board: b, version: b.head_version, parsed: await readPackage(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)) };
  }

  return { gates, requireOrgStorage, keepFile, fileOf, list, get, readVersion, compare, putVersion, restore, remove, grant, grants, usage, settings, accessOf, boardRow, readHead, subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
}
