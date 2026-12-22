// Saving boards to a person's own Google Drive or OneDrive. This is a separate permission from
// signing in, asked for only when they press Connect, and as narrow as each service offers:
//   Google    drive.file: only files Bright Board itself created
//   Microsoft Files.ReadWrite.AppFolder: only this app's own folder
// The browser sends a board in pieces; each piece goes straight on to the drive, so nothing is
// kept here and an interrupted upload continues from the last piece the drive has. Refresh
// tokens are encrypted; access tokens live in memory; neither is ever sent to the browser.
import crypto from 'node:crypto';
import { now, later } from '../db.js';
import { randomId, randomToken, keyedHash, seal, unseal } from '../security.js';
import { AppError } from './accounts.js';

export const PIECE = 10 * 1024 * 1024; // a multiple of both services' required steps (256 KiB, 320 KiB)
const MAX_FILE = 2 * 1024 ** 3;
const MIME = 'application/vnd.brainadz.brightboard+zip';
const EXT = '.brightboard';
const FOLDER = 'Bright Board';
export const ORG_DRIVE_DEFAULTS = { cloudDrives: true };

const fail = (status, code, msg) => { throw new AppError(status, code, msg); };
const cleanName = (n) => String(n || 'Board').replace(/[\\/:*?"<>|#%\u0000-\u001f]+/g, '-').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 120) || 'Board';
const https = (u) => { const x = new URL(u); if (x.protocol !== 'https:') throw new Error('insecure upload address'); return x.toString(); };

// ---------- the two services, reduced to the same few calls ----------
const google = {
  id: 'google', label: 'Google Drive', scope: 'https://www.googleapis.com/auth/drive.file',
  authUrl: () => 'https://accounts.google.com/o/oauth2/v2/auth', tokenUrl: () => 'https://oauth2.googleapis.com/token',
  authParams: { access_type: 'offline', prompt: 'consent select_account', include_granted_scopes: 'false' },
  removeUrl: 'https://myaccount.google.com/connections',
  async who(call) { const { user } = await (await call('https://www.googleapis.com/drive/v3/about?fields=user(permissionId,emailAddress,displayName)')).json(); return { key: String(user.permissionId), name: user.emailAddress || user.displayName }; },
  async revoke(token, f) { await f('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }) }); return true; },
  file: (f) => ({ id: f.id, name: f.name, size: Number(f.size) || 0, modifiedAt: f.modifiedTime, revision: f.headRevisionId || f.md5Checksum || null, webUrl: f.webViewLink || null, boardId: f.appProperties?.board || null }),
  fields: 'id,name,size,modifiedTime,headRevisionId,md5Checksum,webViewLink,trashed,appProperties',
  async folder(call, known) {
    const q = `mimeType='application/vnd.google-apps.folder' and name='${FOLDER}' and trashed=false`;
    const { files } = await (await call(`https://www.googleapis.com/drive/v3/files?fields=files(id)&q=${encodeURIComponent(q)}`)).json();
    if (files.some((x) => x.id === known)) return known;
    if (files.length) return files[0].id;
    return (await (await call('https://www.googleapis.com/drive/v3/files?fields=id', { method: 'POST', json: { name: FOLDER, mimeType: 'application/vnd.google-apps.folder' } })).json()).id;
  },
  async list(call) { const q = `mimeType='${MIME}' and trashed=false`; return (await (await call(`https://www.googleapis.com/drive/v3/files?pageSize=100&orderBy=modifiedTime desc&fields=files(${this.fields})&q=${encodeURIComponent(q)}`)).json()).files.map(this.file); },
  async stat(call, id) { const f = await (await call(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=${this.fields}`)).json(); return f.trashed ? null : this.file(f); },
  read: (call, id) => call(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`, { signal: AbortSignal.timeout(9e5) }),
  async begin(call, { fileId, name, size, folder, boardId }) {
    const meta = { name: name + EXT, appProperties: { board: boardId } };
    const r = await call(`https://www.googleapis.com/upload/drive/v3/files${fileId ? `/${encodeURIComponent(fileId)}` : ''}?uploadType=resumable&fields=${this.fields}`, {
      method: fileId ? 'PATCH' : 'POST', json: fileId ? meta : { ...meta, mimeType: MIME, parents: [folder] }, headers: { 'x-upload-content-type': MIME, 'x-upload-content-length': String(size) } });
    return https(r.headers.get('location'));
  },
  async progress(f, url, size) { const r = await f(url, { method: 'PUT', headers: { 'content-length': '0', 'content-range': `bytes */${size}` } }); return this.answer(r); },
  // 308 means "carry on"; its Range header says what has arrived.
  async answer(r) {
    if (r.status === 308) { const m = /bytes=0-(\d+)/.exec(r.headers.get('range') || ''); return { sent: m ? Number(m[1]) + 1 : 0 }; }
    if (r.ok) return { done: this.file(await r.json()) };
    return { status: r.status };
  },
};
const G = 'https://graph.microsoft.com/v1.0/me/drive';
const microsoft = {
  id: 'microsoft', label: 'OneDrive', scope: 'openid profile email offline_access Files.ReadWrite.AppFolder',
  authUrl: (c) => `https://login.microsoftonline.com/${c.tenant}/oauth2/v2.0/authorize`, tokenUrl: (c) => `https://login.microsoftonline.com/${c.tenant}/oauth2/v2.0/token`,
  authParams: { prompt: 'select_account' },
  removeUrl: 'https://account.microsoft.com/privacy/app-access',
  // The identity token comes straight from Microsoft over TLS in this same exchange.
  async who(call, tokens) { const c = JSON.parse(Buffer.from(String(tokens.id_token || '').split('.')[1] || 'e30', 'base64url')); if (!c.sub) throw new Error('no identity'); return { key: `${c.tid || ''}:${c.oid || c.sub}`, name: c.email || c.preferred_username || c.name || 'Microsoft account' }; },
  async revoke() { return false; }, // Microsoft has no call for this; the person removes the app in their account
  file: (f) => ({ id: f.id, name: f.name, size: f.size || 0, modifiedAt: f.lastModifiedDateTime, revision: f.cTag || f.eTag || null, webUrl: f.webUrl || null, boardId: null }),
  async folder() { return 'approot'; },
  async list(call) { return (await (await call(`${G}/special/approot/children?$top=100&$orderby=name`)).json()).value.filter((f) => f.file && f.name.toLowerCase().endsWith(EXT)).map(this.file).sort((a, b) => (a.modifiedAt < b.modifiedAt ? 1 : -1)); },
  async stat(call, id) { return this.file(await (await call(`${G}/items/${encodeURIComponent(id)}`)).json()); },
  read: (call, id) => call(`${G}/items/${encodeURIComponent(id)}/content`, { signal: AbortSignal.timeout(9e5) }),
  async begin(call, { fileId, name }) {
    const url = fileId ? `${G}/items/${encodeURIComponent(fileId)}/createUploadSession` : `${G}/special/approot:/${encodeURIComponent(name + EXT)}:/createUploadSession`;
    return https((await (await call(url, { method: 'POST', json: { item: { '@microsoft.graph.conflictBehavior': fileId ? 'replace' : 'rename', name: name + EXT } } })).json()).uploadUrl);
  },
  async progress(f, url) { return this.answer(await f(url, {})); },
  async answer(r) {
    if (!r.ok) return { status: r.status };
    const d = await r.json();
    return d.id ? { done: this.file(d) } : { sent: Number(String(d.nextExpectedRanges?.[0] || '0').split('-')[0]) };
  },
};
const SERVICES = { google, microsoft };

export function createDrives({ config, db, storage, can, audit, fetchImpl = fetch }) {
  const H = (v) => keyedHash(config.secret, v);
  const access = new Map(); // connection id → { token, until }
  const policy = (tenantId) => storage.settings(tenantId).cloudDrives !== false;
  const available = () => Object.keys(SERVICES).filter((id) => config.drives?.[id]);
  const redirectUri = (id) => `${config.publicUrl}/api/drives/${id}/callback`;
  const connection = (u, id) => db.prepare('SELECT * FROM cloud_connections WHERE user_id = ? AND provider = ?').get(u.id, id);

  function service(u, id) {
    const s = SERVICES[id], c = config.drives?.[id];
    if (!s || !c) fail(404, 'drive_unavailable', 'This drive is not set up on this server.');
    if (!can(u, 'storage.cloud')) fail(403, 'drive_not_allowed', 'Your account cannot save to a personal drive.');
    if (!policy(u.tenant_id)) fail(403, 'drive_policy', 'Your organisation has turned off saving to personal drives.');
    return { s, c };
  }

  function list(u) {
    const allowed = can(u, 'storage.cloud') && policy(u.tenant_id);
    return { drives: Object.values(SERVICES).map((s) => {
      const c = connection(u, s.id);
      return { id: s.id, label: s.label, configured: available().includes(s.id), allowed, connected: !!c && c.state === 'ok', reconnect: c?.state === 'reconnect', account: c?.account_name || null };
    }) };
  }

  function start(u, id, returnTo) {
    const { s, c } = service(u, id);
    const state = randomToken(), verifier = randomToken(48);
    db.prepare('DELETE FROM cloud_flows WHERE expires_at < ?').run(now());
    db.prepare('INSERT INTO cloud_flows (state_hash, user_id, provider, verifier_sealed, return_to, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(H(state), u.id, id, seal(config.secret, verifier), /^\/(?!\/)[A-Za-z0-9/_\-]*$/.test(returnTo || '') ? returnTo : '/', later(10 * 6e4));
    const url = new URL(s.authUrl(c));
    url.search = new URLSearchParams({ response_type: 'code', client_id: c.clientId, redirect_uri: redirectUri(id), scope: s.scope, state, code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', ...s.authParams }).toString();
    return url.toString();
  }

  async function tokenCall(s, c, params) {
    const r = await fetchImpl(s.tokenUrl(c), { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, signal: AbortSignal.timeout(15_000),
      body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, ...params }) });
    return { ok: r.ok, status: r.status, body: await r.json().catch(() => ({})) };
  }

  // Finishes connecting. Only the person who started it, still signed in, can finish it.
  async function callback(u, id, { code, state, error }) {
    const flow = db.prepare('SELECT * FROM cloud_flows WHERE state_hash = ?').get(H(String(state || '')));
    db.prepare('DELETE FROM cloud_flows WHERE state_hash = ?').run(H(String(state || '')));
    if (!flow || flow.provider !== id || flow.expires_at < now() || flow.user_id !== u?.id) return { next: '/', error: 'bad_state' };
    const back = { next: flow.return_to };
    if (error || !code) return { ...back, error: 'declined' };
    try {
      const { s, c } = service(u, id);
      const t = await tokenCall(s, c, { grant_type: 'authorization_code', code: String(code), redirect_uri: redirectUri(id), code_verifier: unseal(config.secret, flow.verifier_sealed), ...(id === 'microsoft' ? { scope: s.scope } : {}) });
      if (!t.ok || !t.body.access_token || !t.body.refresh_token) return { ...back, error: 'exchange' };
      // People can untick the file permission on Google's screen; without it nothing would work.
      const need = s.scope.split(' ').pop();
      if (t.body.scope && !t.body.scope.toLowerCase().includes(need.toLowerCase())) return { ...back, error: 'scope' };
      const who = await s.who((url, o) => raw(t.body.access_token, url, o), t.body);
      const was = connection(u, id);
      const cid = was?.id || randomId();
      if (was) db.prepare("UPDATE cloud_connections SET account_key = ?, account_name = ?, token_sealed = ?, folder_id = CASE WHEN account_key = ? THEN folder_id END, state = 'ok', updated_at = ? WHERE id = ?").run(who.key, who.name, seal(config.secret, t.body.refresh_token), who.key, now(), cid);
      else db.prepare('INSERT INTO cloud_connections (id, user_id, provider, account_key, account_name, token_sealed, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(cid, u.id, id, who.key, who.name, seal(config.secret, t.body.refresh_token), now(), now());
      access.set(cid, { token: t.body.access_token, until: Date.now() + (Number(t.body.expires_in) || 3600) * 1000 });
      audit({ tenantId: u.tenant_id, actorId: u.id, action: 'drive.connected', targetType: 'drive', targetId: id });
      return { ...back, changed: !!was && was.account_key !== who.key };
    } catch (e) { return { ...back, error: e instanceof AppError ? e.code : 'exchange' }; }
  }

  async function raw(token, url, { json, headers, ...o } = {}) {
    const r = await fetchImpl(url, { signal: AbortSignal.timeout(60_000), ...o, headers: { authorization: `Bearer ${token}`, ...(json ? { 'content-type': 'application/json; charset=UTF-8' } : {}), ...headers }, ...(json ? { body: JSON.stringify(json) } : {}) });
    if (r.ok) return r;
    const d = await r.json().catch(() => ({}));
    throw Object.assign(new Error('drive_http'), { status: r.status, reason: d.error?.errors?.[0]?.reason || d.error?.code || d.error });
  }
  const refreshing = new Map();
  async function token(conn, s, c, fresh) {
    const a = access.get(conn.id);
    if (!fresh && a && a.until - Date.now() > 60_000) return a.token;
    if (refreshing.has(conn.id)) return refreshing.get(conn.id);
    const p = (async () => {
      const t = await tokenCall(s, c, { grant_type: 'refresh_token', refresh_token: unseal(config.secret, conn.token_sealed), ...(s.id === 'microsoft' ? { scope: s.scope } : {}) });
      if (!t.ok && t.status < 500 && t.status !== 429) { db.prepare("UPDATE cloud_connections SET state = 'reconnect', updated_at = ? WHERE id = ?").run(now(), conn.id); access.delete(conn.id); fail(409, 'drive_reconnect', `${s.label} needs you to connect again.`); }
      if (!t.ok) fail(503, 'drive_down', `${s.label} is not answering. Try again in a while.`);
      // Microsoft hands out a new refresh token each time; the old one stops working.
      if (t.body.refresh_token) db.prepare('UPDATE cloud_connections SET token_sealed = ?, updated_at = ? WHERE id = ?').run(seal(config.secret, t.body.refresh_token), now(), conn.id);
      access.set(conn.id, { token: t.body.access_token, until: Date.now() + (Number(t.body.expires_in) || 3600) * 1000 });
      return t.body.access_token;
    })().finally(() => refreshing.delete(conn.id));
    refreshing.set(conn.id, p);
    return p;
  }
  // Runs fn with a caller that renews the token once if the drive says it has expired.
  async function withDrive(u, id, fn) {
    const { s, c } = service(u, id), conn = connection(u, id);
    if (!conn) fail(409, 'drive_not_connected', `Connect ${s.label} first.`);
    if (conn.state === 'reconnect') fail(409, 'drive_reconnect', `${s.label} needs you to connect again.`);
    const call = async (url, o) => {
      try { return await raw(await token(conn, s, c), url, o); }
      catch (e) { if (e.status !== 401) throw e; return raw(await token(conn, s, c, true), url, o); }
    };
    try { return await fn(s, call, conn); } catch (e) { throw plain(e, s); }
  }
  function plain(e, s) {
    if (e instanceof AppError) return e;
    const r = String(e.reason || '');
    if (e.status === 507 || /quota|storageQuotaExceeded|insufficientStorage/i.test(r)) return new AppError(409, 'drive_full', `Your ${s.label} is full.`);
    if (e.status === 401) return new AppError(409, 'drive_reconnect', `${s.label} needs you to connect again.`);
    if (e.status === 403) return new AppError(403, 'drive_refused', `${s.label} refused this. A work or school account may not allow this app; ask its administrator.`);
    if (e.status === 404) return new AppError(404, 'drive_missing', `That file is no longer in your ${s.label}.`);
    if (e.status === 429) return new AppError(503, 'drive_busy', `${s.label} is busy. Try again in a while.`);
    return new AppError(503, 'drive_down', `${s.label} is not answering. Try again in a while.`);
  }

  async function disconnect(u, id) {
    const s = SERVICES[id], conn = connection(u, id);
    if (!s || !conn) return { revoked: true };
    let revoked = false;
    try { revoked = await s.revoke(unseal(config.secret, conn.token_sealed), (url, o) => fetchImpl(url, { ...o, signal: AbortSignal.timeout(10_000) })); } catch { /* it still goes from here */ }
    db.prepare('DELETE FROM cloud_uploads WHERE user_id = ? AND provider = ?').run(u.id, id);
    db.prepare('DELETE FROM cloud_connections WHERE id = ?').run(conn.id);
    access.delete(conn.id);
    audit({ tenantId: u.tenant_id, actorId: u.id, action: 'drive.disconnected', targetType: 'drive', targetId: id });
    return { revoked, removeUrl: revoked ? null : s.removeUrl };
  }

  const known = (u, id, conn, boardId) => db.prepare('SELECT * FROM cloud_files WHERE user_id = ? AND provider = ? AND account_key = ? AND board_id = ?').get(u.id, id, conn.account_key, boardId);
  const view = (f) => (f ? { fileId: f.file_id, name: f.name, webUrl: f.web_url, savedAt: f.saved_at } : null);
  function boardFile(u, id, boardId) { const conn = connection(u, id); return { file: conn ? view(known(u, id, conn, boardId)) : null }; }
  function remember(u, id, conn, boardId, f) {
    db.prepare(`INSERT INTO cloud_files (user_id, provider, account_key, board_id, file_id, revision, name, web_url, saved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (user_id, provider, account_key, board_id) DO UPDATE SET file_id = excluded.file_id, revision = excluded.revision, name = excluded.name, web_url = excluded.web_url, saved_at = excluded.saved_at`)
      .run(u.id, id, conn.account_key, boardId, f.id, f.revision, f.name, f.webUrl, now());
    return view(known(u, id, conn, boardId));
  }
  const boardIdOf = (v) => { if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(v || ''))) fail(400, 'bad_board', 'Unknown board.'); return String(v); };

  // Starts an upload. mode: 'save' refuses to replace a copy that changed elsewhere; 'replace'
  // does so knowingly; 'copy' leaves it and makes a new file.
  function begin(u, id, { boardId, name, size, mode = 'save' }) {
    const bid = boardIdOf(boardId);
    if (!Number.isInteger(size) || size < 1 || size > MAX_FILE) fail(400, 'bad_size', 'This board is too large to save to a drive.');
    return withDrive(u, id, async (s, call, conn) => {
      let target = mode === 'copy' ? null : known(u, id, conn, bid);
      if (target) {
        const there = await s.stat(call, target.file_id).catch((e) => { if (e.status === 404) return null; throw e; });
        if (!there) target = null; // deleted in the drive: a new file is made
        else if (mode !== 'replace' && target.revision && there.revision !== target.revision) fail(409, 'drive_changed', `The copy in your ${s.label} was changed elsewhere${there.modifiedAt ? ` on ${there.modifiedAt.slice(0, 10)}` : ''}.`);
      }
      const folder = target ? null : await s.folder(call, conn.folder_id);
      if (folder && folder !== conn.folder_id) db.prepare('UPDATE cloud_connections SET folder_id = ? WHERE id = ?').run(folder, conn.id);
      const nm = cleanName(name), url = await s.begin(call, { fileId: target?.file_id, name: nm, size, folder, boardId: bid });
      const uid = randomId();
      db.prepare('DELETE FROM cloud_uploads WHERE expires_at < ? OR (user_id = ? AND provider = ? AND board_id = ?)').run(now(), u.id, id, bid);
      db.prepare('INSERT INTO cloud_uploads (id, user_id, provider, account_key, board_id, name, size, url_sealed, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(uid, u.id, id, conn.account_key, bid, nm, size, seal(config.secret, url), later(24 * 36e5));
      return { upload: uid, piece: PIECE, sent: 0 };
    });
  }
  const uploadRow = (u, id, uid) => db.prepare('SELECT * FROM cloud_uploads WHERE id = ? AND user_id = ? AND provider = ? AND expires_at > ?').get(uid, u.id, id, now()) || fail(404, 'upload_gone', 'That upload has expired. Start again.');
  async function settle(u, id, s, conn, row, a) {
    if (a.done) {
      db.prepare('DELETE FROM cloud_uploads WHERE id = ?').run(row.id);
      if (a.done.size && a.done.size !== row.size) fail(502, 'drive_damaged', `${s.label} did not store the whole board. Save again.`);
      audit({ tenantId: u.tenant_id, actorId: u.id, action: 'drive.saved', targetType: 'board', targetId: row.board_id, detail: { drive: id, bytes: row.size } });
      return { done: true, file: remember(u, id, conn, row.board_id, a.done) };
    }
    if (a.status === 404 || a.status === 410) { db.prepare('DELETE FROM cloud_uploads WHERE id = ?').run(row.id); fail(404, 'upload_gone', 'That upload has expired. Start again.'); }
    if (a.status) throw Object.assign(new Error('drive_http'), { status: a.status });
    db.prepare('UPDATE cloud_uploads SET sent = ? WHERE id = ?').run(a.sent, row.id);
    return { sent: a.sent };
  }
  const direct = (url, o) => fetchImpl(url, { ...o, redirect: 'manual', signal: AbortSignal.timeout(120_000) });
  function progress(u, id, uid) {
    const row = uploadRow(u, id, uid);
    return withDrive(u, id, async (s, call, conn) => settle(u, id, s, conn, row, await s.progress(direct, unseal(config.secret, row.url_sealed), row.size)));
  }
  function piece(u, id, uid, offset, bytes) {
    const row = uploadRow(u, id, uid);
    if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > PIECE || !Number.isInteger(offset) || offset < 0 || offset + bytes.length > row.size) fail(400, 'bad_piece', 'That part of the upload is not valid.');
    if (offset + bytes.length < row.size && bytes.length !== PIECE) fail(400, 'bad_piece', 'That part of the upload is not valid.');
    return withDrive(u, id, async (s, call, conn) => {
      if (row.account_key !== conn.account_key) fail(409, 'drive_account', 'You connected a different account. Start again.');
      // The upload address itself is the permission, so the account's token is not sent with it.
      const r = await direct(unseal(config.secret, row.url_sealed), { method: 'PUT', body: bytes, headers: { 'content-length': String(bytes.length), 'content-range': `bytes ${offset}-${offset + bytes.length - 1}/${row.size}` } });
      return settle(u, id, s, conn, row, await s.answer(r));
    });
  }

  const files = (u, id) => withDrive(u, id, async (s, call) => ({ files: await s.list(call) }));
  function open(u, id, fileId) {
    return withDrive(u, id, async (s, call) => {
      const f = await s.stat(call, fileId);
      if (!f) fail(404, 'drive_missing', `That file is no longer in your ${s.label}.`);
      if (f.size > MAX_FILE) fail(413, 'too_large', 'That file is too large to open.');
      return { file: f, response: await s.read(call, fileId) };
    });
  }
  // After opening a file here, later saves go back to the same file.
  const link = (u, id, fileId, boardId) => withDrive(u, id, async (s, call, conn) => { const f = await s.stat(call, fileId); if (!f) fail(404, 'drive_missing', 'That file is gone.'); return { file: remember(u, id, conn, boardIdOf(boardId), f) }; });

  // Accounts that were cancelled keep no drive access here.
  function sweep() { db.prepare("DELETE FROM cloud_connections WHERE user_id IN (SELECT id FROM users WHERE status = 'cancelled')").run(); }
  sweep();
  return { list, start, callback, disconnect, boardFile, begin, progress, piece, files, open, link, sweep };
}
