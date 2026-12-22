// The Astra library: saved boards whose owners chose to let Astra search them. Each board in the
// library is read on the server (server/astra/ingest.js) into passages kept in a per-organisation
// full-text index. A search only ever returns passages from boards the asking person can open
// right now (owner or a current grant), in their own organisation, with server storage allowed.
// Revoking a grant, deleting a board or taking it out of the library takes effect at once;
// passages are rebuilt for every new version. Nothing here trains a model.
import { AppError } from './accounts.js';
import { can } from '../../shared/roles.js';
import { tx, now } from '../db.js';
import { extractBoard } from '../astra/ingest.js';
import { chunk, tokens, rank } from '../../shared/astra/retrieval.js';

const ID_RE = /^[A-Za-z0-9_-]{4,80}$/;
const fail = (status, code, message) => { throw new AppError(status, code, message); };

export function createLibrary({ db, accounts, storage, policy }) {
  const queue = [];
  const queued = new Set();
  let running = false;
  let idle = Promise.resolve();
  let wake = null;

  const entry = (tenantId, boardId) => db.prepare('SELECT * FROM astra_library WHERE tenant_id = ? AND board_id = ?').get(tenantId, boardId);

  function allowed(u) {
    const pu = accounts.publicUser(u);
    if (!can(pu, 'ai.use')) fail(403, 'not_allowed', 'Your account cannot use Astra. Ask an administrator.');
    if (!can(pu, 'storage.org')) fail(403, 'storage_not_allowed', 'The Astra library needs organisation storage, which is not enabled for your account.');
    const s = storage.settings(u.tenant_id);
    if (s.orgStorage === false) fail(403, 'storage_off', 'Your organisation has turned off server storage, so there is no library.');
    const p = policy(u.tenant_id);
    if (p.astra === false) fail(403, 'astra_off', 'Your organisation has turned Astra off.');
    if (p.astraLibrary === false) fail(403, 'library_off', 'Your organisation has turned off the Astra library.');
  }

  // ---------- indexing ----------
  function schedule(tenantId, boardId) {
    const key = `${tenantId}\u0000${boardId}`;
    if (queued.has(key)) return;
    queued.add(key);
    queue.push({ tenantId, boardId, key });
    if (!running) {
      running = true;
      idle = new Promise((resolve) => { wake = resolve; });
      setImmediate(drain);
    }
  }

  async function drain() {
    while (queue.length) {
      const job = queue.shift();
      queued.delete(job.key);
      try { await indexOne(job.tenantId, job.boardId); } catch { /* recorded on the entry */ }
    }
    running = false;
    wake?.();
  }

  async function indexOne(tenantId, boardId) {
    if (!entry(tenantId, boardId)) return;
    const setStatus = (status, fields = {}) => db.prepare('UPDATE astra_library SET status = ?, message = ?, indexed_version = COALESCE(?, indexed_version), passages = COALESCE(?, passages), updated_at = ? WHERE tenant_id = ? AND board_id = ?')
      .run(status, fields.message ?? null, fields.version ?? null, fields.passages ?? null, now(), tenantId, boardId);
    let head;
    try {
      head = await storage.readHead(tenantId, boardId);
    } catch {
      setStatus('failed', { message: 'The saved copy of this board could not be read.' });
      return;
    }
    if (!head) { setStatus('failed', { message: 'This board has no saved copy on the server.' }); return; }
    let extracted;
    try {
      extracted = await extractBoard(head.parsed);
    } catch {
      setStatus('failed', { message: 'The text of this board could not be read.' });
      return;
    }
    const rows = extracted.passages.flatMap((p) => chunk(p.text, 700).map((text) => ({ ...p, text })));
    tx(db, () => {
      // The board may have left the library or changed again while it was being read.
      const e = entry(tenantId, boardId);
      if (!e) return;
      db.prepare('DELETE FROM astra_passages WHERE tenant_id = ? AND board_id = ?').run(tenantId, boardId);
      const ins = db.prepare('INSERT INTO astra_passages (tenant_id, board_id, version, pane_id, pane_title, kind, page, range, label, text) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const r of rows) ins.run(tenantId, boardId, head.version, r.pane, r.paneTitle, r.kind, r.page, r.range, r.label, r.text);
      setStatus('ready', { version: head.version, passages: rows.length, message: extracted.notes.join(' ') || (rows.length ? null : 'No text was found on this board. Handwriting and pictures are not read.') });
    });
    const after = storage.boardRow(tenantId, boardId);
    if (after && after.head_version !== head.version && entry(tenantId, boardId)) schedule(tenantId, boardId);
  }

  function drop(tenantId, boardId) {
    tx(db, () => {
      db.prepare('DELETE FROM astra_passages WHERE tenant_id = ? AND board_id = ?').run(tenantId, boardId);
      db.prepare('DELETE FROM astra_library WHERE tenant_id = ? AND board_id = ?').run(tenantId, boardId);
    });
  }

  storage.subscribe((e) => {
    if (!entry(e.tenantId, e.boardId)) return;
    if (e.type === 'deleted') drop(e.tenantId, e.boardId);
    else {
      db.prepare("UPDATE astra_library SET status = 'pending', updated_at = ? WHERE tenant_id = ? AND board_id = ?").run(now(), e.tenantId, e.boardId);
      schedule(e.tenantId, e.boardId);
    }
  });

  // Picks up work that was interrupted by a restart.
  for (const r of db.prepare(`SELECT l.tenant_id, l.board_id FROM astra_library l JOIN boards b ON b.tenant_id = l.tenant_id AND b.id = l.board_id
      WHERE b.deleted_at IS NULL AND (l.status = 'pending' OR l.indexed_version != b.head_version)`).all()) schedule(r.tenant_id, r.board_id);

  // ---------- people ----------
  const summary = (u, l, b) => ({
    boardId: b.id, title: b.title, owner: b.owner_id === u.id ? null : accounts.userRow(b.owner_id)?.display_name || null,
    mine: b.owner_id === u.id, status: l.status, passages: l.passages, indexedVersion: l.indexed_version, headVersion: b.head_version,
    message: l.message, addedAt: l.added_at,
  });

  // Boards in the library that this person can open.
  function list(u) {
    allowed(u);
    const rows = db.prepare(`SELECT l.*, b.id bid FROM astra_library l
        JOIN boards b ON b.tenant_id = l.tenant_id AND b.id = l.board_id AND b.deleted_at IS NULL
        LEFT JOIN board_grants g ON g.tenant_id = b.tenant_id AND g.board_id = b.id AND g.user_id = ?
        WHERE l.tenant_id = ? AND (b.owner_id = ? OR g.user_id IS NOT NULL)
        ORDER BY b.title`).all(u.id, u.tenant_id, u.id);
    return { boards: rows.map((l) => summary(u, l, storage.boardRow(u.tenant_id, l.board_id))) };
  }

  function boardState(u, boardId) {
    allowed(u);
    if (!ID_RE.test(String(boardId || ''))) fail(400, 'bad_id', 'That board ID is not valid.');
    const b = storage.boardRow(u.tenant_id, boardId);
    const access = storage.accessOf(u, b);
    if (!b || !access) return { stored: false, inLibrary: false, canChange: false };
    const l = entry(u.tenant_id, boardId);
    return { stored: true, inLibrary: !!l, canChange: access === 'owner', ...(l ? summary(u, l, b) : {}) };
  }

  // Only the board's owner decides whether it is in the library.
  function setIncluded(u, boardId, include) {
    allowed(u);
    if (!ID_RE.test(String(boardId || ''))) fail(400, 'bad_id', 'That board ID is not valid.');
    const b = storage.boardRow(u.tenant_id, boardId);
    const access = storage.accessOf(u, b);
    if (!access) fail(404, 'not_found', 'Save this board to your organisation first. Only boards stored on the server can be in the library.');
    if (access !== 'owner') fail(403, 'not_owner', 'Only the board’s owner can add it to the Astra library or take it out.');
    const had = !!entry(u.tenant_id, boardId);
    if (include && !had) {
      db.prepare("INSERT INTO astra_library (tenant_id, board_id, added_by, added_at, status, updated_at) VALUES (?, ?, ?, ?, 'pending', ?)").run(u.tenant_id, boardId, u.id, now(), now());
      schedule(u.tenant_id, boardId);
    } else if (!include && had) drop(u.tenant_id, boardId);
    if (include !== had) accounts.audit({ tenantId: u.tenant_id, actorId: u.id, action: include ? 'astra.library.add' : 'astra.library.remove', targetType: 'board', targetId: boardId });
    return boardState(u, boardId);
  }

  // Passages for a query, from library boards this person can open now. Candidates come from the
  // full-text index; they are then ranked again with the same BM25 Astra uses for a board.
  function search(u, query, { limit = 12, candidates = 80 } = {}) {
    allowed(u);
    const terms = [...new Set(tokens(query))].slice(0, 24);
    if (!terms.length) return [];
    const match = terms.map((t) => `"${t.replace(/"/g, '""')}"*`).join(' OR ');
    let rows;
    try {
      rows = db.prepare(`SELECT p.id, p.board_id, p.version, p.pane_id, p.pane_title, p.kind, p.page, p.range, p.label, p.text, b.title board_title
          FROM astra_passages_fts f
          JOIN astra_passages p ON p.id = f.rowid
          JOIN astra_library l ON l.tenant_id = p.tenant_id AND l.board_id = p.board_id
          JOIN boards b ON b.tenant_id = p.tenant_id AND b.id = p.board_id AND b.deleted_at IS NULL
          LEFT JOIN board_grants g ON g.tenant_id = b.tenant_id AND g.board_id = b.id AND g.user_id = ?
          WHERE astra_passages_fts MATCH ? AND p.tenant_id = ? AND (b.owner_id = ? OR g.user_id IS NOT NULL)
          ORDER BY bm25(astra_passages_fts) LIMIT ?`).all(u.id, match, u.tenant_id, u.id, candidates);
    } catch {
      return [];
    }
    const passages = rows.map((r) => ({
      board: r.board_id, boardTitle: r.board_title, version: r.version, pane: r.pane_id, kind: r.kind, page: r.page, range: r.range,
      label: `${r.board_title} › ${r.label}`.slice(0, 160), text: r.text,
    }));
    return rank(passages, query).filter((p) => p.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
  }

  return { list, boardState, setIncluded, search, idle: () => idle };
}
