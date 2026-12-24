// Session recordings and their delivery.
//
// A host records on their own device, reviews the recording, and only then saves it here. A
// saved recording is visible to the session's hosts alone until they share it through a link.
// Links are secure (random token, only its keyed hash stored), expire, can be revoked, and by
// default open only for signed-in people invited to the session; "anyone with the link" needs the
// organisation's permission. Emailing a link sends one message per recipient (no one sees who
// else got it), records queued/sent/failed per person, never mails the same person twice for one
// link, and lets failed sends be retried. Revoking a link cannot recall copies already downloaded.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { randomId, randomToken, keyedHash } from '../security.js';
import { can } from '../../shared/roles.js';
import { AppError } from './accounts.js';
import { now, later } from '../db.js';

const fail = (status, code, message) => { throw new AppError(status, code, message); };
const MIME = { 'video/webm': 'webm', 'video/mp4': 'mp4' };
const KEY_RE = /^[A-Za-z0-9_-]{8,80}$/;
const MB = 1024 * 1024;
const json = (s, d) => { try { return JSON.parse(s ?? ''); } catch { return d; } };
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);

export function createRecordings({ db, config, accounts, live, mailer, storage }) {
  const H = (v) => keyedHash(config.secret, v);
  const { audit, userRow, publicUser, tenantOf } = accounts;
  const root = path.join(config.dataDir, 'recordings');
  const fileOf = (r) => path.join(root, r.tenant_id, `${r.id}.${MIME[r.mime] || 'bin'}`);

  // ---------- access ----------
  function hostOf(u, sessionId) {
    const s = live.sessionRow(sessionId);
    const role = live.roleIn(s, u);
    if (!role) fail(404, 'not_found', 'No such session.');
    if (role !== 'host' && role !== 'cohost') fail(403, 'not_host', 'Only the session’s hosts manage its recordings.');
    return s;
  }
  function recording(u, id) {
    const r = db.prepare('SELECT * FROM live_recordings WHERE id = ? AND deleted_at IS NULL').get(String(id || ''));
    if (!r || r.tenant_id !== u.tenant_id) fail(404, 'not_found', 'No such recording.');
    hostOf(u, r.session_id);
    return r;
  }
  function share(u, id) {
    const sh = db.prepare('SELECT * FROM live_shares WHERE id = ?').get(String(id || ''));
    if (!sh || sh.tenant_id !== u.tenant_id) fail(404, 'not_found', 'No such link.');
    const r = recording(u, sh.recording_id);
    return { sh, r };
  }
  const stateOf = (sh) => (sh.revoked_at ? 'revoked' : sh.expires_at < now() ? 'expired' : 'active');
  function deliveries(shareId) {
    const rows = db.prepare('SELECT status, COUNT(*) n FROM live_deliveries WHERE share_id = ? GROUP BY status').all(shareId);
    const out = { queued: 0, sent: 0, failed: 0 };
    for (const r of rows) out[r.status] = r.n;
    return out;
  }
  const shareOut = (sh) => ({ id: sh.id, access: sh.access, allowDownload: !!sh.allow_download, expiresAt: sh.expires_at, revokedAt: sh.revoked_at, views: sh.views, state: stateOf(sh), createdAt: sh.created_at, deliveries: deliveries(sh.id) });
  const recOut = (r) => ({
    id: r.id, sessionId: r.session_id, alone: !!live.sessionRow(r.session_id)?.solo, title: r.title, mime: r.mime, sizeBytes: r.size_bytes, durationMs: r.duration_ms, createdAt: r.created_at,
    by: userRow(r.created_by)?.display_name || null,
    shares: db.prepare('SELECT * FROM live_shares WHERE recording_id = ? ORDER BY created_at DESC').all(r.id).map(shareOut),
  });

  // ---------- saving ----------
  const orgQuotaBytes = (tenantId) => (live.orgPolicy(tenantId).recordingQuotaMb ?? config.recordings.orgQuotaMb) * MB;
  const orgUsed = (tenantId) => Number(db.prepare('SELECT COALESCE(SUM(size_bytes), 0) n FROM live_recordings WHERE tenant_id = ? AND deleted_at IS NULL').get(tenantId).n);

  // Streams the upload to a temporary file (never fully in memory), hashing as it goes, then
  // checks the container signature and moves it into place.
  async function save(u, sessionId, req) {
    const s = hostOf(u, sessionId);
    if (!can(publicUser(u), 'media.record')) fail(403, 'record_not_allowed', 'Your account cannot record sessions.');
    if (live.orgPolicy(s.tenant_id).recording === false) fail(403, 'record_not_allowed', 'Your organisation has turned off recording.');
    const mime = String(req.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!MIME[mime]) fail(415, 'bad_type', 'Recordings are saved as WebM or MP4 video.');
    const key = String(req.get('x-bb-client-key') || '');
    if (!KEY_RE.test(key)) fail(400, 'bad_key', 'The recording is missing its ID.');
    const existing = db.prepare('SELECT * FROM live_recordings WHERE session_id = ? AND client_key = ? AND deleted_at IS NULL').get(s.id, key);
    if (existing) { req.resume(); return { recording: recOut(existing), duplicate: true }; }
    const max = config.recordings.maxMb * MB;
    const declared = Number(req.get('content-length') || 0);
    if (declared > max) fail(413, 'too_large', `Recordings up to ${config.recordings.maxMb} MB can be saved. Download this one instead.`);
    if (declared && orgUsed(s.tenant_id) + declared > orgQuotaBytes(s.tenant_id)) fail(507, 'quota', 'Your organisation’s recording storage is full. Delete old recordings or ask an admin for more space.');
    let title = 'Session recording';
    try { title = clean(decodeURIComponent(req.get('x-bb-title') || ''), 120) || title; } catch { /* keep default */ }
    const duration = Math.max(0, Math.min(Number(req.get('x-bb-duration')) || 0, 24 * 36e5));

    const id = randomId();
    const dir = path.join(root, s.tenant_id);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = path.join(dir, `${id}.${crypto.randomBytes(6).toString('hex')}.part`);
    const hash = crypto.createHash('sha256');
    let size = 0; let head = Buffer.alloc(0);
    await new Promise((resolve, reject) => {
      const out = fs.createWriteStream(tmp, { flags: 'wx' });
      const abort = (e) => { req.unpipe?.(out); out.destroy(); req.resume(); fs.rm(tmp, { force: true }, () => {}); reject(e); };
      req.on('data', (chunk) => {
        size += chunk.length;
        if (head.length < 16) head = Buffer.concat([head, chunk.subarray(0, 16 - head.length)]);
        if (size > max) return abort(new AppError(413, 'too_large', `Recordings up to ${config.recordings.maxMb} MB can be saved. Download this one instead.`));
        hash.update(chunk);
        if (!out.write(chunk)) { req.pause(); out.once('drain', () => req.resume()); }
        return undefined;
      });
      req.on('end', () => out.end(() => { try { const fd = fs.openSync(tmp, 'r+'); fs.fsyncSync(fd); fs.closeSync(fd); } catch { /* best effort */ } resolve(); }));
      req.on('error', abort);
      req.on('aborted', () => abort(new AppError(400, 'aborted', 'The upload was interrupted. Try again.')));
      out.on('error', abort);
    });
    const ok = mime === 'video/webm' ? head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) : head.subarray(4, 8).toString('latin1') === 'ftyp';
    if (!size || !ok) { fs.rmSync(tmp, { force: true }); fail(415, 'bad_file', 'That file is not a playable recording.'); }
    try { storage?.gates.store(s.tenant_id, size); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
    if (orgUsed(s.tenant_id) + size > orgQuotaBytes(s.tenant_id)) { fs.rmSync(tmp, { force: true }); fail(507, 'quota', 'Your organisation’s recording storage is full. Delete old recordings or ask an admin for more space.'); }
    const row = { id, tenant_id: s.tenant_id, mime };
    fs.renameSync(tmp, fileOf(row));
    try {
      db.prepare(`INSERT INTO live_recordings (id, tenant_id, session_id, title, mime, size_bytes, duration_ms, sha256, client_key, created_by, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, s.tenant_id, s.id, title, mime, size, Math.round(duration), hash.digest('hex'), key, u.id, now());
    } catch (e) {
      // Two uploads of the same recording at once: keep the first.
      fs.rmSync(fileOf(row), { force: true });
      const first = db.prepare('SELECT * FROM live_recordings WHERE session_id = ? AND client_key = ? AND deleted_at IS NULL').get(s.id, key);
      if (first) return { recording: recOut(first), duplicate: true };
      throw e;
    }
    audit({ tenantId: s.tenant_id, actorId: u.id, action: 'live.recording_saved', targetType: 'live_session', targetId: s.id, detail: { recording: id, bytes: size } });
    return { recording: recOut(db.prepare('SELECT * FROM live_recordings WHERE id = ?').get(id)) };
  }

  // A recording of the board made without a class. It gets a keeper of its own, so sending it works
  // exactly as for a session: nobody but its maker can open it until they choose who it is for.
  async function saveAlone(u, req) {
    if (!can(publicUser(u), 'session.run')) fail(403, 'not_allowed', 'Your account cannot save recordings.');
    live.gates.plan(u.tenant_id);
    const key = String(req.get('x-bb-client-key') || '');
    const was = KEY_RE.test(key) && db.prepare('SELECT r.session_id id FROM live_recordings r JOIN live_sessions s ON s.id = r.session_id WHERE s.host_id = ? AND s.solo = 1 AND r.client_key = ? AND r.deleted_at IS NULL').get(u.id, key);
    let title = ''; try { title = clean(decodeURIComponent(req.get('x-bb-title') || ''), 120); } catch { /* keep default */ }
    const s = was ? live.sessionRow(was.id) : live.createSolo(u, title || 'Recording');
    try { return await save(u, s.id, req); }
    catch (e) { if (!was) db.prepare('DELETE FROM live_sessions WHERE id = ?').run(s.id); throw e; }
  }
  // Everything this person has recorded, newest first, whether in a class or alone.
  function listMine(u) {
    const rows = db.prepare(`SELECT r.*, s.title session_title, s.solo FROM live_recordings r JOIN live_sessions s ON s.id = r.session_id
                             WHERE r.deleted_at IS NULL AND s.tenant_id = ? AND (s.host_id = ? OR s.id IN (SELECT session_id FROM live_cohosts WHERE user_id = ?)) ORDER BY r.created_at DESC LIMIT 300`).all(u.tenant_id, u.id, u.id);
    return { recordings: rows.map((r) => ({ ...recOut(r), session: r.solo ? null : r.session_title })), policy: { shareLinks: !!live.orgPolicy(u.tenant_id).shareLinks } };
  }
  // Who a recording made alone is for: a class, some people, or nobody again.
  function setAudience(u, id, input = {}) {
    const r = recording(u, id), s = live.sessionRow(r.session_id);
    if (!s.solo) fail(409, 'session_people', 'This recording belongs to a session, so it goes to the people of that session.');
    if (s.host_id !== u.id) fail(403, 'not_host', 'Only the person who made it can choose.');
    const n = live.setSoloAudience(u, s, input);
    audit({ tenantId: s.tenant_id, actorId: u.id, action: 'live.recording_audience', targetType: 'live_session', targetId: s.id, detail: { people: audienceOf(n, u.id).length } });
    return { people: audienceOf(n, u.id).length };
  }

  function list(u, sessionId) {
    const s = hostOf(u, sessionId);
    return { recordings: db.prepare('SELECT * FROM live_recordings WHERE session_id = ? AND deleted_at IS NULL ORDER BY created_at DESC').all(s.id).map(recOut), policy: { shareLinks: !!live.orgPolicy(s.tenant_id).shareLinks } };
  }
  function file(u, id) {
    const r = recording(u, id);
    return { path: fileOf(r), mime: r.mime, name: `${r.title.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'recording'}.${MIME[r.mime]}` };
  }
  function gone(r) {
    db.prepare('UPDATE live_recordings SET deleted_at = ? WHERE id = ?').run(now(), r.id);
    db.prepare('UPDATE live_shares SET revoked_at = COALESCE(revoked_at, ?) WHERE recording_id = ?').run(now(), r.id);
    fs.rmSync(fileOf(r), { force: true });
  }
  function remove(u, id) {
    const r = recording(u, id);
    gone(r);
    audit({ tenantId: r.tenant_id, actorId: u.id, action: 'live.recording_deleted', targetType: 'live_session', targetId: r.session_id, detail: { recording: r.id } });
    return { ok: true };
  }

  // ---------- links ----------
  function createShare(u, id, { access = 'members', expiresInHours = 168, allowDownload = false } = {}) {
    const r = recording(u, id);
    if (!can(publicUser(u), 'session.invite')) fail(403, 'not_allowed', 'Your account cannot share session material.');
    if (!['members', 'link'].includes(access)) fail(400, 'bad_access', 'Choose who can open the link.');
    if (access === 'link' && !live.orgPolicy(r.tenant_id).shareLinks) fail(403, 'policy', 'Your organisation allows recordings to be shared only with people invited to the session.');
    const hours = Number(expiresInHours);
    if (!Number.isFinite(hours) || hours < 1 || hours > 720) fail(400, 'bad_expiry', 'Links last between one hour and 30 days.');
    const token = randomToken();
    const shareId = randomId();
    db.prepare('INSERT INTO live_shares (id, tenant_id, session_id, recording_id, token_hash, access, allow_download, expires_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(shareId, r.tenant_id, r.session_id, r.id, H(`replay:${token}`), access, allowDownload ? 1 : 0, later(hours * 36e5), u.id, now());
    audit({ tenantId: r.tenant_id, actorId: u.id, action: 'live.share_created', targetType: 'live_session', targetId: r.session_id, detail: { recording: r.id, access, hours, download: !!allowDownload } });
    // The token is returned once; only its keyed hash is stored.
    return { share: { ...shareOut(db.prepare('SELECT * FROM live_shares WHERE id = ?').get(shareId)), url: `${config.publicUrl}/r/${token}` } };
  }
  function revokeShare(u, id) {
    const { sh } = share(u, id);
    if (!sh.revoked_at) {
      db.prepare('UPDATE live_shares SET revoked_at = ? WHERE id = ?').run(now(), sh.id);
      audit({ tenantId: sh.tenant_id, actorId: u.id, action: 'live.share_revoked', targetType: 'live_session', targetId: sh.session_id, detail: { share: sh.id } });
    }
    return { share: shareOut(db.prepare('SELECT * FROM live_shares WHERE id = ?').get(sh.id)) };
  }

  // People the session was for, or whom a recording made alone was sent to, plus its hosts.
  // Sessions joined only by link have no list; their hosts share the link themselves.
  function audienceOf(s, exceptId) {
    const hosts = db.prepare("SELECT u.* FROM users u WHERE u.status = 'active' AND (u.id = ? OR u.id IN (SELECT user_id FROM live_cohosts WHERE session_id = ?))").all(s.host_id, s.id);
    const by = new Map([...live.audienceOf(s), ...hosts].map((x) => [x.id, x]));
    by.delete(exceptId);
    return [...by.values()];
  }
  function preview(u, id) {
    const { sh, r } = share(u, id);
    const s = live.sessionRow(r.session_id);
    const people = audienceOf(s, u.id);
    return {
      content: { title: r.title, durationMs: r.duration_ms, sizeBytes: r.size_bytes, session: s.title },
      audience: { kind: s.only_invited ? 'people' : s.audience, groups: json(s.groups, []), people: people.length, withEmail: people.filter((p) => p.email).length, withoutEmail: people.filter((p) => !p.email).length },
      share: shareOut(sh),
      mail: mailer.transport,
    };
  }
  const mailFor = (r, s, sh, url) => ({
    subject: `Recording: ${r.title}`,
    text: `${userRow(sh.created_by)?.display_name || 'Your host'} shared the recording ${s.solo ? '' : 'of '}“${s.title}” (${tenantOf(s.tenant_id).name}).\n\nWatch it here: ${url}\n\n${sh.access === 'members' ? 'Sign in with your Bright Board account to watch. ' : ''}The link works until ${new Date(sh.expires_at).toUTCString()}.${sh.allow_download ? '' : ' It plays in the browser and cannot be downloaded.'}`,
  });
  async function drain(sh, url) {
    const r = db.prepare('SELECT * FROM live_recordings WHERE id = ?').get(sh.recording_id);
    const s = live.sessionRow(sh.session_id);
    const queued = db.prepare("SELECT * FROM live_deliveries WHERE share_id = ? AND status = 'queued'").all(sh.id);
    for (const d of queued) {
      const to = userRow(d.user_id);
      try {
        if (!to?.email || to.status !== 'active') throw new Error('No active email address');
        await mailer.send({ to: to.email, ...mailFor(r, s, sh, url) });
        db.prepare("UPDATE live_deliveries SET status = 'sent', attempts = attempts + 1, last_error = NULL, sent_at = ?, updated_at = ? WHERE id = ?").run(now(), now(), d.id);
      } catch (e) {
        db.prepare("UPDATE live_deliveries SET status = 'failed', attempts = attempts + 1, last_error = ?, updated_at = ? WHERE id = ?").run(clean(e?.message, 200), now(), d.id);
      }
    }
  }
  // The link's token is not stored, so the caller passes the URL it was given when creating it.
  async function email(u, id, { url, retry = false } = {}) {
    const { sh, r } = share(u, id);
    if (!mailer.on) fail(409, 'no_mail', 'This server has no mail. Copy the link and send it yourself.');
    if (stateOf(sh) !== 'active') fail(409, 'inactive', 'This link is no longer active. Create a new one.');
    const token = /\/r\/([A-Za-z0-9_-]+)$/.exec(String(url || ''))?.[1];
    if (!token || H(`replay:${token}`) !== sh.token_hash) fail(400, 'bad_link', 'Send the link you created.');
    const s = live.sessionRow(r.session_id);
    if (retry) db.prepare("UPDATE live_deliveries SET status = 'queued', updated_at = ? WHERE share_id = ? AND status = 'failed'").run(now(), sh.id);
    else {
      if (s.audience === 'links') fail(409, 'no_audience', 'This session was joined by link only, so there is no class or team to email. Copy the link and send it yourself.');
      const people = audienceOf(s, u.id).filter((p) => p.email);
      if (!people.length) fail(409, 'no_audience', 'No one invited to this session has an email address.');
      const ins = db.prepare("INSERT OR IGNORE INTO live_deliveries (id, tenant_id, share_id, channel, user_id, status, created_at, updated_at) VALUES (?, ?, ?, 'email', ?, 'queued', ?, ?)");
      let added = 0;
      for (const p of people) added += ins.run(randomId(), sh.tenant_id, sh.id, p.id, now(), now()).changes;
      audit({ tenantId: sh.tenant_id, actorId: u.id, action: 'live.share_emailed', targetType: 'live_session', targetId: sh.session_id, detail: { share: sh.id, recipients: added } });
    }
    await drain(sh, `${config.publicUrl}/r/${token}`);
    return { share: shareOut(db.prepare('SELECT * FROM live_shares WHERE id = ?').get(sh.id)) };
  }

  // ---------- opening a link ----------
  function resolve(token, u) {
    const sh = db.prepare('SELECT * FROM live_shares WHERE token_hash = ?').get(H(`replay:${String(token || '')}`));
    if (!sh) fail(404, 'link_invalid', 'This link is not valid. Ask the host for a new one.');
    if (sh.revoked_at) fail(410, 'link_revoked', 'The host turned this link off.');
    if (sh.expires_at < now()) fail(410, 'link_expired', 'This link has expired. Ask the host for a new one.');
    const r = db.prepare('SELECT * FROM live_recordings WHERE id = ? AND deleted_at IS NULL').get(sh.recording_id);
    if (!r) fail(410, 'link_revoked', 'This recording has been deleted.');
    const s = live.sessionRow(sh.session_id);
    if (sh.access === 'members') {
      if (!u) fail(401, 'signed_out', 'Sign in with your Bright Board account to watch this recording.');
      if (!live.roleIn(s, u)) fail(403, 'not_invited', 'This recording is for people invited to the session. Sign in with the account you were invited with.');
    }
    return { sh, r, s };
  }
  function open(token, u) {
    const { sh, r, s } = resolve(token, u);
    db.prepare('UPDATE live_shares SET views = views + 1 WHERE id = ?').run(sh.id);
    return { title: r.title, session: s.title, org: tenantOf(s.tenant_id).name, durationMs: r.duration_ms, sizeBytes: r.size_bytes, mime: r.mime,
      recordedAt: r.created_at, expiresAt: sh.expires_at, allowDownload: !!sh.allow_download, access: sh.access };
  }
  function openFile(token, u, { download } = {}) {
    const { sh, r } = resolve(token, u);
    if (download && !sh.allow_download) fail(403, 'no_download', 'The host has not allowed downloads of this recording.');
    return { path: fileOf(r), mime: r.mime, name: `${r.title.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'recording'}.${MIME[r.mime]}` };
  }

  return { gone, save, saveAlone, listMine, setAudience, list, file, remove, createShare, revokeShare, preview, email, open, openFile };
}
