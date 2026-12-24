// Privacy: what is kept about people, for how long, a person's own copy of it, and erasing someone.
// DATA_MAP names every table in the database; a test fails if a migration adds one that is not here.
import fs from 'node:fs';
import path from 'node:path';
import { Zip, ZipDeflate, ZipPassThrough, strToU8 } from 'fflate';
import { AppError } from './accounts.js';
import { tx, now, later } from '../db.js';
import { versionFile, thinVersions, dropBlobs, dropAssignments, dropWork } from '../blobs.js';

const DAY = 864e5;
const fail = (status, code, message) => { throw new AppError(status, code, message); };
const json = (s, d = {}) => { try { return JSON.parse(s || ''); } catch { return d; } };

export const PRIVACY_DEFAULTS = { keepMessagesDays: null, keepRecordingsDays: null, keepAttendanceDays: null, keepAuditDays: null, privacyNotice: '', privacyContact: '' };
const days = (min) => (v) => v === null || (Number.isInteger(v) && v >= min && v <= 3650);
export const PRIVACY_SETTINGS = {
  keepMessagesDays: days(1), keepRecordingsDays: days(1), keepAttendanceDays: days(1), keepAuditDays: days(90),
  privacyNotice: (v) => typeof v === 'string' && v.length <= 4000,
  privacyContact: (v) => typeof v === 'string' && v.length <= 200,
};

// group: what a person would call it. keep: how long, in words; a setting's name in {} is the
// organisation's own limit. erase: what happens to it when the person is erased.
export const DATA_MAP = [
  { group: 'Account', holds: 'Name, organisation ID, email address, mobile number, role, class or team, preferences', tables: ['users'], keep: 'While the account exists', erase: 'Name, email, mobile number, ID and preferences are removed. A nameless row stays so that totals still add up' },
  { group: 'Sign-in', holds: 'Ways of signing in, password and two-step secrets (stored so they cannot be read back or are sealed), invitations', tables: ['identities', 'invitations', 'recovery_codes'], keep: 'While the account exists', erase: 'Deleted' },
  { group: 'Sign-in', holds: 'Signed-in devices: a random device number, first and last use', tables: ['sessions', 'devices'], keep: '30 days after signing out', erase: 'Deleted' },
  { group: 'Sign-in', holds: 'One-time codes and half-finished sign-ins', tables: ['email_codes', 'oidc_flows', 'cloud_flows'], keep: '1 day', erase: 'Deleted' },
  { group: 'Account', holds: 'Requests to join: name, email address and note', tables: ['access_requests'], keep: '90 days after the answer', erase: 'Deleted' },
  { group: 'Account', holds: 'Screen size and layout for each display', tables: ['display_profiles'], keep: 'While the account exists', erase: 'Deleted' },
  { group: 'Boards', holds: 'Boards saved on this server, their saved versions (all of the last ones, then fewer the older they are), who saved it, who may open it', tables: ['boards', 'board_versions', 'board_media', 'board_lines', 'board_grants'], keep: 'Until the owner deletes the board; its files go within the hour', erase: 'The person’s boards are deleted, or first moved to someone else' },
  { group: 'Boards', holds: 'Text of boards approved for Astra’s library', tables: ['astra_library', 'astra_passages', 'astra_passages_fts'], keep: 'While the board is in the library', erase: 'Deleted with the board' },
  { group: 'Live sessions', holds: 'Sessions: title, times, host, co-hosts, chosen people, links', tables: ['live_sessions', 'live_cohosts', 'live_invited', 'live_links', 'live_removals'], keep: 'Kept for the organisation', erase: 'Kept without the name; sessions still to come are closed' },
  { group: 'Live sessions', holds: 'Who was told about a session, when, and whether they saw it', tables: ['live_notices'], keep: '30 days after the session', erase: 'Deleted' },
  { group: 'Live sessions', holds: 'Where a teacher streams to, with a sealed stream key', tables: ['stream_places'], keep: 'Until the teacher removes it', erase: 'Deleted' },
  { group: 'Live sessions', holds: 'Names guests typed', tables: ['live_guests'], keep: '{keepAttendanceDays}', erase: 'Not linked to an account' },
  { group: 'Live sessions', holds: 'Chat, questions, polls, votes and reports', tables: ['live_messages', 'live_reports', 'live_polls', 'live_poll_votes'], keep: '{keepMessagesDays}', erase: 'The words are removed; votes are counted without the name' },
  { group: 'Attendance', holds: 'When people joined and left, and corrections with their reasons', tables: ['attendance_intervals', 'attendance_corrections'], keep: '{keepAttendanceDays}', erase: 'Kept without the name; reasons are removed' },
  { group: 'Recordings', holds: 'Recordings of sessions, links to them and who was emailed', tables: ['live_recordings', 'live_shares', 'live_deliveries'], keep: '{keepRecordingsDays}', erase: 'Not changed: a recording may show or name the person, so the session’s host decides' },
  { group: 'Lesson and meeting notes', holds: 'Reviews, decisions, actions, outlines and prepared drafts', tables: ['live_reviews', 'meeting_items', 'course_outlines', 'prep_drafts'], keep: 'Kept for the organisation', erase: 'Kept without the name; words typed by others are not searched' },
  { group: 'Lesson and meeting notes', holds: 'Lesson plans and agendas: their parts, pictures, private notes and quiz answers', tables: ['lesson_plans'], keep: 'Until the owner deletes them', erase: 'Deleted, or first moved to someone else' },
  { group: 'Assignments', holds: 'Work given to a class, with its private marking notes', tables: ['assignments'], keep: 'Until the teacher deletes it', erase: 'Deleted with everything handed in for it, or first moved to someone else' },
  { group: 'Assignments', holds: 'What each person handed in, when, their score and feedback', tables: ['assignment_work', 'assignment_submissions'], keep: 'Until the teacher deletes the assignment', erase: 'Deleted' },
  { group: 'Lesson and meeting notes', holds: 'Drafting jobs', tables: ['astra_jobs'], keep: '30 days; the text sent to a job goes when it ends', erase: 'Deleted' },
  { group: 'Google Drive and OneDrive', holds: 'The connected drive’s name and a sealed key to it, and which file belongs to which board', tables: ['cloud_connections', 'cloud_files', 'cloud_uploads'], keep: 'Until the person disconnects', erase: 'Deleted here; files in the person’s own drive are theirs' },
  { group: 'Connections', holds: 'Links between people here and in the school’s or company’s own system', tables: ['connector_people'], keep: 'While the connection exists', erase: 'Deleted' },
  { group: 'Connections', holds: 'News sent to the organisation’s own systems, which may list who attended', tables: ['webhook_deliveries'], keep: '30 days', erase: 'Deleted if it names the person' },
  { group: 'Connections', holds: 'Connections and keys (no personal data beyond who made them)', tables: ['connectors', 'data_keys'], keep: 'Until removed', erase: 'Kept without the name; the person’s keys stop' },
  { group: 'Account', holds: 'A private calendar address', tables: ['calendar_feeds'], keep: 'Until the person turns it off', erase: 'Deleted' },
  { group: 'Audit log', holds: 'Who did what and when: sign-ins, changes to people and settings. Never the content of boards or messages', tables: ['audit_events'], keep: '{keepAuditDays}', erase: 'Kept without the name' },
  { group: 'Account', holds: 'Ownership handovers', tables: ['owner_handovers'], keep: 'Kept for the organisation', erase: 'Kept without the name' },
  { group: 'Mail', holds: 'Messages caught instead of sent, on a development server only', tables: ['mail_outbox'], keep: '30 days', erase: 'Deleted' },
  { group: 'About the organisation', holds: 'Name, settings, licence, how many web searches were made', tables: ['tenants', 'tenant_settings', 'tenant_licences', 'astra_web_usage', 'server_state', 'server_lines', 'schema_migrations'], keep: 'While the organisation is here', erase: 'No personal data' },
];

// ---------- files behind deleted boards ----------
function dropBoardRows(db, tenantId, id) {
  const shas = db.prepare('SELECT sha256 FROM board_versions WHERE tenant_id = ?1 AND board_id = ?2 UNION SELECT sha256 FROM board_media WHERE tenant_id = ?1 AND board_id = ?2').all(tenantId, id).map((r) => r.sha256);
  for (const t of ['astra_passages', 'astra_library', 'board_grants', 'board_lines', 'board_media', 'board_versions']) db.prepare(`DELETE FROM ${t} WHERE tenant_id = ? AND board_id = ?`).run(tenantId, id);
  db.prepare('DELETE FROM boards WHERE tenant_id = ? AND id = ?').run(tenantId, id);
  return shas;
}

const ERASED = 'Removed person';
// Erases one person: everything that names them goes, and what the organisation must still be able
// to count stays without a name. Runs on any copy of the database, so a restored backup can have
// the same people erased again. Returns how much of each kind went.
export function eraseUser(db, dataDir, userId) {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!u) return null;
  const t = u.tenant_id, subject = `u:${u.id}`, newId = `removed-${u.id.slice(0, 8)}`;
  const run = (sql, ...a) => Number(db.prepare(sql).run(...a).changes);
  const done = {}, shas = [];
  tx(db, () => {
    const boards = db.prepare('SELECT id FROM boards WHERE tenant_id = ? AND owner_id = ?').all(t, u.id);
    for (const b of boards) shas.push(...dropBoardRows(db, t, b.id));
    done.boards = boards.length;
    run('DELETE FROM board_grants WHERE user_id = ?', u.id);
    done.messages = run("UPDATE live_messages SET author_name = ?, text = '[removed]' WHERE author = ?", ERASED, subject);
    run('DELETE FROM live_reports WHERE reporter = ?', subject);
    run("UPDATE live_poll_votes SET voter = 'x:' || lower(hex(randomblob(12))) WHERE voter = ?", subject);
    run("UPDATE live_sessions SET status = 'ended', ended_at = ?, updated_at = ? WHERE host_id = ? AND status = 'scheduled'", now(), now(), u.id);
    done.attendance = run('UPDATE attendance_intervals SET device_id = NULL WHERE user_id = ?', u.id);
    run("UPDATE attendance_corrections SET reason = '' WHERE user_id = ?", u.id);
    for (const s of ['identities', 'invitations', 'recovery_codes', 'display_profiles', 'cloud_connections', 'cloud_flows', 'cloud_files', 'cloud_uploads', 'connector_people', 'calendar_feeds', 'live_invited', 'live_notices', 'stream_places']) done.signIn = (done.signIn || 0) + run(`DELETE FROM ${s} WHERE user_id = ?`, u.id);
    run('DELETE FROM astra_jobs WHERE owner_id = ?', u.id);
    run('DELETE FROM lesson_plans WHERE owner_id = ?', u.id);
    shas.push(...dropAssignments(db, t, db.prepare('SELECT id FROM assignments WHERE tenant_id = ? AND owner_id = ?').all(t, u.id).map((a) => a.id)), ...dropWork(db, t, 'user_id', u.id));
    run('UPDATE data_keys SET revoked_at = COALESCE(revoked_at, ?) WHERE created_by = ?', now(), u.id);
    const devices = db.prepare('SELECT DISTINCT device_id d FROM sessions WHERE user_id = ? AND device_id IS NOT NULL').all(u.id);
    done.devices = devices.length;
    run('DELETE FROM sessions WHERE user_id = ?', u.id);
    for (const { d } of devices) if (!db.prepare('SELECT 1 FROM sessions WHERE device_id = ?').get(d)) run('DELETE FROM devices WHERE id = ?', d);
    if (u.email) {
      run('DELETE FROM access_requests WHERE tenant_id = ? AND email = ?', t, u.email);
      // The same address may belong to an account in another organisation, whose sign-in is its own.
      if (!db.prepare('SELECT 1 FROM users WHERE email = ? AND id <> ?').get(u.email, u.id)) {
        run('DELETE FROM email_codes WHERE email = ?', u.email);
        run('DELETE FROM sessions WHERE user_id IS NULL AND verified_email = ?', u.email);
      }
      run('DELETE FROM mail_outbox WHERE to_address = ?', u.email);
    }
    // Copies of what was sent to other systems name people inside their text.
    const words = [u.email, u.member_id, u.display_name].filter(Boolean).map((w) => JSON.stringify(w));
    for (const d of db.prepare('SELECT d.id, d.body FROM webhook_deliveries d JOIN connectors c ON c.id = d.connector_id WHERE c.tenant_id = ?').all(t)) {
      if (d.body.includes(u.id) || words.some((w) => d.body.includes(w))) run('DELETE FROM webhook_deliveries WHERE id = ?', d.id);
    }
    // The audit log names some people by their organisation ID.
    for (const e of db.prepare("SELECT id, detail FROM audit_events WHERE tenant_id = ? AND detail <> '{}'").all(t)) {
      const d = json(e.detail, null);
      if (!d || !Object.values(d).some((v) => v === u.member_id)) continue;
      run('UPDATE audit_events SET detail = ? WHERE id = ?', JSON.stringify(Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v === u.member_id ? newId : v]))), e.id);
    }
    run(`UPDATE users SET member_id = ?, display_name = ?, email = NULL, phone = NULL, group_name = NULL, status = 'cancelled', features = '{}', profile = '{}', password_hash = NULL,
         mfa_secret = NULL, mfa_enabled_at = NULL, mfa_last_step = NULL, locked_until = NULL, expires_at = NULL, erased_at = COALESCE(erased_at, ?), updated_at = ? WHERE id = ?`, newId, ERASED, now(), now(), u.id);
  });
  done.files = dropBlobs(db, dataDir, t, shas);
  return done;
}

export function createPrivacy({ db, config, accounts, storage, admin }) {
  const { audit, getMember, userRow, tenantOf } = accounts;
  const settingsOf = (tenantId) => { const s = storage.settings(tenantId); return Object.fromEntries(Object.entries(PRIVACY_DEFAULTS).map(([k, d]) => [k, s[k] ?? d])); };

  // The map in words for one organisation: its own limits filled in.
  function mapFor(tenantId) {
    const s = settingsOf(tenantId);
    const groups = [...new Set(DATA_MAP.map((m) => m.group))];
    return DATA_MAP.filter((m) => m.group !== 'About the organisation').sort((a, b) => groups.indexOf(a.group) - groups.indexOf(b.group)).map(({ group, holds, keep, erase }) => ({
      group, holds, erase, keep: keep.replace(/^\{(\w+)\}$/, (_, k) => (s[k] ? `${s[k]} days` : 'Until someone deletes it')),
    }));
  }

  // ---------- a person's own copy ----------
  function dataOf(u) {
    const all = (sql, ...a) => db.prepare(sql).all(...a).map((r) => ({ ...r }));
    const subject = `u:${u.id}`;
    const p = accounts.publicUser(u);
    return {
      about: 'Everything this Bright Board server keeps that is linked to your account. Boards kept only on a device are not on the server, so they are not here.',
      madeAt: now(), organisation: p.tenant?.name,
      account: { name: p.displayName, organisationId: p.memberId, email: p.email, mobile: u.phone || null, role: p.role, group: p.group, workspace: p.workspace, preferences: p.profile, createdAt: u.created_at, accessEnds: u.expires_at, twoStepVerification: p.mfaEnabled },
      waysOfSigningIn: all('SELECT provider, email, created_at createdAt, last_used_at lastUsedAt FROM identities WHERE user_id = ?', u.id),
      signIns: all('SELECT provider, created_at createdAt, last_seen_at lastSeenAt, revoked_at endedAt FROM sessions WHERE user_id = ? ORDER BY created_at', u.id),
      displays: all('SELECT data, updated_at updatedAt FROM display_profiles WHERE user_id = ?', u.id).map((d) => ({ ...d, data: json(d.data) })),
      boards: all('SELECT id, title, head_version version, created_at createdAt, updated_at updatedAt FROM boards WHERE tenant_id = ? AND owner_id = ? AND deleted_at IS NULL ORDER BY created_at', u.tenant_id, u.id),
      boardsSharedWithMe: all('SELECT b.title, g.access, g.created_at since FROM board_grants g JOIN boards b ON b.tenant_id = g.tenant_id AND b.id = g.board_id WHERE g.user_id = ? AND b.deleted_at IS NULL', u.id),
      sessionsHosted: all('SELECT title, kind, status, scheduled_for scheduledFor, started_at startedAt, ended_at endedAt FROM live_sessions WHERE host_id = ? AND solo = 0 ORDER BY created_at', u.id),
      toldAbout: all('SELECT s.title session, n.kind, n.email, n.created_at at, n.seen_at seenAt FROM live_notices n JOIN live_sessions s ON s.id = n.session_id WHERE n.user_id = ? ORDER BY n.created_at', u.id),
      streamPlaces: all('SELECT kind, name, url, created_at createdAt FROM stream_places WHERE user_id = ?', u.id),
      attendance: all('SELECT s.title session, i.source, i.joined_at joinedAt, i.left_at leftAt FROM attendance_intervals i JOIN live_sessions s ON s.id = i.session_id WHERE i.user_id = ? ORDER BY i.joined_at', u.id),
      attendanceCorrections: all('SELECT s.title session, c.status, c.reason, c.created_at at FROM attendance_corrections c JOIN live_sessions s ON s.id = c.session_id WHERE c.user_id = ? ORDER BY c.created_at', u.id),
      messages: all("SELECT s.title session, m.kind, m.text, m.created_at at FROM live_messages m JOIN live_sessions s ON s.id = m.session_id WHERE m.author = ? ORDER BY m.created_at", subject),
      votes: all('SELECT p.question, p.options, v.choice, v.created_at at FROM live_poll_votes v JOIN live_polls p ON p.id = v.poll_id WHERE v.voter = ? ORDER BY v.created_at', subject).map(({ options, choice, ...v }) => ({ ...v, answer: json(options, [])[choice] ?? null })),
      recordingsMade: all('SELECT title, duration_ms durationMs, created_at createdAt FROM live_recordings WHERE created_by = ? AND deleted_at IS NULL', u.id),
      actions: all('SELECT text, due_date dueDate, status, created_at createdAt FROM meeting_items WHERE owner_id = ?', u.id),
      preparedDrafts: all('SELECT kind, focus, sections, status, created_at createdAt FROM prep_drafts WHERE owner_id = ?', u.id).map((d) => ({ ...d, sections: json(d.sections) })),
      lessonPlans: all('SELECT data FROM lesson_plans WHERE owner_id = ? ORDER BY updated_at', u.id).map((d) => json(d.data)),
      assignmentsGiven: all('SELECT data, status, given_at givenAt FROM assignments WHERE tenant_id = ? AND owner_id = ? ORDER BY created_at', u.tenant_id, u.id).map((a) => ({ ...a, data: json(a.data) })),
      // A mark that has not been returned is still its teacher's draft.
      workHandedIn: all('SELECT a.data, s.number attempt, s.answer, s.late, s.handed_in_at handedInAt, w.result, w.result_number, w.returned_at FROM assignment_submissions s JOIN assignment_work w ON w.tenant_id = s.tenant_id AND w.assignment_id = s.assignment_id AND w.user_id = s.user_id JOIN assignments a ON a.tenant_id = s.tenant_id AND a.id = s.assignment_id WHERE s.tenant_id = ? AND s.user_id = ? ORDER BY s.handed_in_at', u.tenant_id, u.id)
        .map(({ data, result, result_number: n, returned_at: at, late, ...s }) => ({ title: json(data).title, ...s, late: !!late, ...(result && n === s.attempt ? { returned: { ...json(result), at } } : {}) })),
      marksWithoutHandingIn: all('SELECT a.data, w.result, w.returned_at at FROM assignment_work w JOIN assignments a ON a.tenant_id = w.tenant_id AND a.id = w.assignment_id WHERE w.tenant_id = ? AND w.user_id = ? AND w.result_number = 0', u.tenant_id, u.id).map((w) => ({ title: json(w.data).title, ...json(w.result), at: w.at })),
      drives: all('SELECT provider, account_name accountName, created_at connectedAt FROM cloud_connections WHERE user_id = ?', u.id),
      calendarAddress: all('SELECT created_at createdAt, last_used_at lastUsedAt FROM calendar_feeds WHERE user_id = ?', u.id)[0] || null,
      activity: all('SELECT action, at FROM audit_events WHERE actor_id = ? ORDER BY id', u.id),
    };
  }

  // A zip sent as it is made: records.json, and with boards the newest version of each as a
  // .brightboard file. Works in a paused organisation too: people can always take their work.
  async function sendExport(u, res, { boards = true } = {}) {
    const data = dataOf(u);
    const files = !boards ? [] : db.prepare(`SELECT b.id, b.title, v.sha256, v.version FROM boards b JOIN board_versions v ON v.tenant_id = b.tenant_id AND v.board_id = b.id AND v.version = b.head_version
      WHERE b.tenant_id = ? AND b.owner_id = ? AND b.deleted_at IS NULL ORDER BY b.created_at`).all(u.tenant_id, u.id).map((b) => ({ ...b, dir: 'boards' }));
    if (boards) {
      for (const h of db.prepare('SELECT a.data, s.number, s.sha256 FROM assignment_submissions s JOIN assignments a ON a.tenant_id = s.tenant_id AND a.id = s.assignment_id WHERE s.tenant_id = ? AND s.user_id = ? AND s.sha256 IS NOT NULL ORDER BY s.handed_in_at').all(u.tenant_id, u.id)) files.push({ title: `${json(h.data).title} ${h.number}`, sha256: h.sha256, dir: 'handed in' });
    }
    res.set({ 'content-type': 'application/zip', 'content-disposition': `attachment; filename="bright-board-data-${now().slice(0, 10)}.zip"` });
    let gone = false, broken = null, wake = null;
    res.on('close', () => { gone = true; wake?.(); });
    res.on('drain', () => wake?.());
    const zip = new Zip((err, chunk) => { if (err) broken = err; else if (!gone) res.write(chunk); });
    const room = async () => { if (!gone && res.writableNeedDrain) { await new Promise((r) => { wake = r; }); wake = null; } };
    const rec = new ZipDeflate('records.json'); zip.add(rec); rec.push(strToU8(JSON.stringify(data, null, 2)), true);
    const used = new Set(), missing = [];
    for (const b of files) {
      if (gone || broken) break;
      const base = b.title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim().slice(0, 80) || 'Board';
      let name = `${b.dir}/${base}`; for (let i = 2; used.has(name.toLowerCase()); i += 1) name = `${b.dir}/${base} (${i})`;
      used.add(name.toLowerCase());
      const kept = versionFile(db, config.dataDir, { tenantId: u.tenant_id, boardId: b.id || '', version: b.version || 0, sha: b.sha256 });
      if (!kept) { missing.push(b.title); continue; }
      const entry = new ZipPassThrough(`${name}.brightboard`); zip.add(entry);
      if (kept.bytes) { entry.push(kept.bytes()); await room(); }
      else for await (const chunk of fs.createReadStream(kept.file, { highWaterMark: 1 << 20 })) { if (gone) break; entry.push(new Uint8Array(chunk)); await room(); }
      entry.push(new Uint8Array(0), true);
    }
    if (missing.length) { const m = new ZipDeflate('not included.txt'); zip.add(m); m.push(strToU8(`These boards could not be read on the server:\r\n${missing.join('\r\n')}\r\n`), true); }
    zip.end();
    if (broken) res.destroy(); else res.end();
  }
  async function exportMine(u, res) {
    audit({ tenantId: u.tenant_id, actorId: u.id, action: 'privacy.own_data_downloaded', targetType: 'user', targetId: u.id });
    await sendExport(u, res);
  }
  // For someone who asks their organisation. Being an administrator does not open boards, so a list
  // of them is included and not what is on them.
  async function exportFor(adminUser, session, id, res) {
    admin.requireFresh(session);
    const u = getMember(adminUser, id);
    if (u.erased_at) fail(410, 'erased', 'This person was erased.');
    audit({ tenantId: u.tenant_id, actorId: adminUser.id, action: 'privacy.records_downloaded', targetType: 'user', targetId: u.id });
    await sendExport(u, res, { boards: false });
  }

  // ---------- erasing ----------
  function erase(adminUser, session, id, { confirm } = {}) {
    admin.requireFresh(session);
    const u = getMember(adminUser, id);
    if (u.is_owner) fail(403, 'owner_protected', 'The primary owner cannot be erased. Hand over ownership first.');
    if (u.id === adminUser.id) fail(403, 'self', 'You cannot erase yourself. Ask another administrator.');
    if (u.erased_at) fail(409, 'erased', 'This person was already erased.');
    if (String(confirm || '').trim().toLowerCase() !== u.member_id.toLowerCase()) fail(400, 'confirm', 'Type the person’s organisation ID to confirm.');
    if (db.prepare("SELECT 1 FROM live_sessions WHERE host_id = ? AND status = 'live'").get(u.id)) fail(409, 'live_now', 'This person is hosting a session right now. End it first.');
    const recordings = Number(db.prepare(`SELECT COUNT(DISTINCT r.id) n FROM live_recordings r WHERE r.deleted_at IS NULL AND (r.created_by = ? OR EXISTS (SELECT 1 FROM attendance_intervals i WHERE i.session_id = r.session_id AND i.user_id = ?))`).get(u.id, u.id).n);
    const removed = eraseUser(db, config.dataDir, u.id);
    audit({ tenantId: u.tenant_id, actorId: adminUser.id, action: 'privacy.person_erased', targetType: 'user', targetId: u.id, detail: { boards: removed.boards, messages: removed.messages } });
    // What this did not reach, so nobody takes it for more than it is.
    const left = [
      ...(recordings ? [`${recordings} recording${recordings === 1 ? '' : 's'} of sessions they were in may show or name them.`] : []),
      'Boards and notes made by other people may mention them.',
      'Boards kept on their own devices stay there.',
      'Backups made before today still hold them until those backups are deleted. Restoring one here erases them again.',
    ];
    return { removed, left };
  }

  // ---------- limits ----------
  const old = (n) => later(-n * DAY);
  function sweep() {
    const run = (sql, ...a) => Number(db.prepare(sql).run(...a).changes);
    const out = { boards: 0, files: 0, messages: 0, recordings: 0, attendance: 0, audit: 0 };
    for (const b of db.prepare('SELECT tenant_id t, id FROM boards WHERE deleted_at IS NOT NULL').all()) {
      const shas = tx(db, () => dropBoardRows(db, b.t, b.id));
      out.boards += 1; out.files += dropBlobs(db, config.dataDir, b.t, shas);
    }
    for (const b of db.prepare('SELECT tenant_id t, board_id id FROM board_versions GROUP BY 1, 2 HAVING COUNT(*) > 20').all()) thinVersions(db, config.dataDir, b.t, b.id);
    tx(db, () => {
      run('DELETE FROM email_codes WHERE expires_at < ?', old(1));
      run('DELETE FROM oidc_flows WHERE expires_at < ?', old(1));
      run('DELETE FROM cloud_flows WHERE expires_at < ?', old(1));
      run('DELETE FROM sessions WHERE expires_at < ? OR revoked_at < ?', old(30), old(30));
      run('DELETE FROM devices WHERE last_seen_at < ? AND id NOT IN (SELECT device_id FROM sessions WHERE device_id IS NOT NULL)', old(30));
      run("DELETE FROM access_requests WHERE status <> 'pending' AND decided_at < ?", old(90));
      run('DELETE FROM mail_outbox WHERE created_at < ?', old(30));
      run('DELETE FROM live_notices WHERE created_at < ?1 AND session_id IN (SELECT id FROM live_sessions WHERE ended_at < ?1)', old(30));
      run("DELETE FROM astra_jobs WHERE status IN ('done', 'failed') AND created_at < ?", old(30));
    });
    // Copies of the database made before an update (db.js) are for undoing it soon after.
    const kept = path.join(config.dataDir, 'before-update');
    for (const f of fs.existsSync(kept) ? fs.readdirSync(kept) : []) if (f.endsWith('.db') && fs.statSync(path.join(kept, f)).mtimeMs < Date.now() - 30 * DAY) fs.rmSync(path.join(kept, f), { force: true });
    for (const { id } of db.prepare('SELECT id FROM tenants').all()) {
      const s = settingsOf(id);
      const ended = 'SELECT id FROM live_sessions WHERE tenant_id = ? AND ended_at < ?';
      if (s.keepRecordingsDays) {
        for (const r of db.prepare('SELECT * FROM live_recordings WHERE tenant_id = ? AND deleted_at IS NULL AND created_at < ?').all(id, old(s.keepRecordingsDays))) { recordingGone(r); out.recordings += 1; }
      }
      tx(db, () => {
        if (s.keepMessagesDays) {
          const at = old(s.keepMessagesDays);
          run(`DELETE FROM live_reports WHERE message_id IN (SELECT id FROM live_messages WHERE session_id IN (${ended}))`, id, at);
          run(`DELETE FROM live_poll_votes WHERE poll_id IN (SELECT id FROM live_polls WHERE session_id IN (${ended}))`, id, at);
          run(`DELETE FROM live_polls WHERE session_id IN (${ended})`, id, at);
          out.messages += run(`DELETE FROM live_messages WHERE session_id IN (${ended})`, id, at);
        }
        if (s.keepAttendanceDays) {
          const at = old(s.keepAttendanceDays);
          run(`DELETE FROM attendance_corrections WHERE session_id IN (${ended})`, id, at);
          out.attendance += run(`DELETE FROM attendance_intervals WHERE session_id IN (${ended})`, id, at);
          run(`DELETE FROM live_guests WHERE session_id IN (${ended})`, id, at);
        }
        if (s.keepAuditDays) out.audit += run('DELETE FROM audit_events WHERE tenant_id = ? AND at < ?', id, old(s.keepAuditDays));
      });
    }
    return out;
  }
  let recordingGone = () => {};

  // ---------- pages ----------
  function mine(u) {
    const s = settingsOf(u.tenant_id);
    return { organisation: tenantOf(u.tenant_id).name, notice: s.privacyNotice, contact: s.privacyContact, map: mapFor(u.tenant_id) };
  }
  function overview(adminUser) {
    return {
      ...settingsOf(adminUser.tenant_id), map: mapFor(adminUser.tenant_id),
      left: db.prepare("SELECT id, display_name name, member_id memberId, updated_at at, (SELECT COUNT(*) FROM boards b WHERE b.tenant_id = users.tenant_id AND b.owner_id = users.id AND b.deleted_at IS NULL) boards FROM users WHERE tenant_id = ? AND status = 'cancelled' AND erased_at IS NULL ORDER BY updated_at DESC").all(adminUser.tenant_id).map((r) => ({ ...r })),
      erased: Number(db.prepare('SELECT COUNT(*) n FROM users WHERE tenant_id = ? AND erased_at IS NOT NULL').get(adminUser.tenant_id).n),
    };
  }

  const timer = setInterval(() => { try { sweep(); } catch (e) { console.error(`[bright-board] clean-up: ${e.name}`); } }, config.privacy?.sweepMs || 3_600_000);
  timer.unref();
  return { mine, overview, exportMine, exportFor, erase, sweep, onRecordingGone: (f) => { recordingGone = f; }, close: () => clearInterval(timer) };
}

// After a restore: people erased since the backup was made are erased from it again.
export function eraseAgain(oldDb, newDb, dataDir) {
  let ids = [];
  try { ids = oldDb.prepare('SELECT id FROM users WHERE erased_at IS NOT NULL').all().map((r) => r.id); } catch { return 0; } // made before people could be erased
  let n = 0;
  for (const id of ids) { const u = newDb.prepare('SELECT erased_at FROM users WHERE id = ?').get(id); if (u && !u.erased_at) { eraseUser(newDb, dataDir, id); n += 1; } }
  return n;
}
