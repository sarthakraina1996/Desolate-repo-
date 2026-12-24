// Administration beyond creating IDs: editing a member's grant, seeing and ending their signed-in
// devices, resetting access, resetting another admin's two-step verification, organisation
// settings and the audited ownership handover. Every action is scoped to the admin's tenant and
// audited with metadata only. Sensitive actions need two-step verification from the last few
// minutes ("fresh"), not just from when the session started.
import crypto from 'node:crypto';
import { tx, now, later } from '../db.js';
import { randomId, keyedHash, base32Encode } from '../security.js';
import { ROLES, ASSIGNABLE_BY, PERMISSIONS } from '../../shared/roles.js';
import { templates } from '../mail.js';
import { AppError } from './accounts.js';
import { ORG_LIVE_DEFAULTS } from './live.js';
import { ORG_ASTRA_DEFAULTS } from './astra.js';
import { ORG_VOICE_DEFAULTS } from './speech.js';
import { PRIVACY_DEFAULTS, PRIVACY_SETTINGS } from './privacy.js';
import { ORG_DRIVE_DEFAULTS } from './drives.js';
import { csvCell } from '../csv.js';
import { COUNTRY } from '../../shared/phone.js';

const fail = (status, code, message) => { throw new AppError(status, code, message); };
const FRESH_MS = 10 * 60 * 1000;
const HANDOVER_MS = 72 * 3600 * 1000;

export function createAdmin({ db, config, accounts, mailer, storage }) {
  const H = (v) => keyedHash(config.secret, v);
  const { audit, getMember, memberSummary, userRow, tenantOf } = accounts;

  function requireFresh(session) {
    if (!session.mfa_at || Date.parse(session.mfa_at) < Date.now() - FRESH_MS) {
      fail(403, 'reauth_required', 'Confirm your two-step verification code again to continue.');
    }
  }

  // ---------- member detail and edits ----------
  function memberDetail(admin, id) {
    const u = getMember(admin, id);
    const sessions = db.prepare(`SELECT s.id, s.provider, s.created_at createdAt, s.last_seen_at lastSeenAt, s.device_id deviceId, d.shared
                                 FROM sessions s LEFT JOIN devices d ON d.id = s.device_id
                                 WHERE s.user_id = ? AND s.revoked_at IS NULL AND s.expires_at > ? ORDER BY s.last_seen_at DESC`).all(u.id, now())
      // Device IDs are shortened: enough to tell devices apart, not enough to impersonate one.
      .map((s) => ({ ...s, deviceId: s.deviceId ? `…${String(s.deviceId).slice(-6)}` : null, shared: !!s.shared }));
    let usage = null;
    try { usage = storage.usage(u); } catch { /* storage not configured */ }
    const boards = db.prepare('SELECT COUNT(*) n FROM boards WHERE tenant_id = ? AND owner_id = ? AND deleted_at IS NULL').get(u.tenant_id, u.id).n;
    let features = {};
    try { features = JSON.parse(u.features || '{}'); } catch { /* keep empty */ }
    return { member: { ...memberSummary(u), storageLimitMb: u.storage_limit_mb, features }, sessions, usage, boards };
  }

  // Changes role, class/team, workspace, expiry, storage limit and feature switches. Permissions
  // are recomputed from the database on every request, so changes apply at once.
  function updateMember(admin, id, input) {
    const u = getMember(admin, id);
    if (u.status === 'cancelled') fail(409, 'bad_state', 'This ID was cancelled.');
    const changes = {};
    if (input.role !== undefined && input.role !== u.role) {
      if (u.is_owner) fail(403, 'owner_protected', 'The primary owner stays an admin. Hand over ownership first.');
      if (u.id === admin.id) fail(403, 'self', 'You cannot change your own role.');
      if (!ROLES.includes(input.role)) fail(400, 'bad_role', 'Choose a role.');
      if (!(ASSIGNABLE_BY[admin.role] || []).includes(input.role)) fail(403, 'role_not_allowed', 'You cannot assign that role.');
      changes.role = input.role;
    }
    if (input.phone !== undefined) changes.phone = accounts.phoneOf(admin, input.phone);
    if (input.group !== undefined) changes.group_name = String(input.group || '').trim().slice(0, 60) || null;
    if (input.workspace !== undefined) {
      if (!['education', 'corporate', 'both'].includes(input.workspace)) fail(400, 'bad_workspace', 'Choose a workspace.');
      changes.workspace = input.workspace;
    }
    if (input.expiresAt !== undefined) {
      if (u.is_owner && input.expiresAt) fail(403, 'owner_protected', 'The primary owner cannot have an expiry date.');
      const d = input.expiresAt ? new Date(input.expiresAt) : null;
      if (d && (Number.isNaN(+d) || +d < Date.now())) fail(400, 'bad_expiry', 'Expiry must be a future date.');
      changes.expires_at = d ? d.toISOString() : null;
    }
    if (input.storageLimitMb !== undefined) {
      const n = input.storageLimitMb === null || input.storageLimitMb === '' ? null : Number(input.storageLimitMb);
      if (n !== null && (!Number.isFinite(n) || n < 0 || n > 1e6)) fail(400, 'bad_limit', 'Storage limit must be between 0 and 1,000,000 MB.');
      changes.storage_limit_mb = n === null ? null : Math.floor(n);
    }
    if (input.features !== undefined) {
      if (typeof input.features !== 'object' || input.features === null) fail(400, 'bad_features', 'Feature switches must be an object.');
      // Switches can only turn permissions off; anything else is ignored.
      const clean = {};
      for (const [k, v] of Object.entries(input.features)) if (PERMISSIONS.includes(k) && v === false) clean[k] = false;
      if (u.id === admin.id && (clean['members.manage'] === false || clean['policy.manage'] === false)) fail(403, 'self', 'You cannot remove your own admin permissions.');
      changes.features = JSON.stringify(clean);
    }
    if (!Object.keys(changes).length) return memberDetail(admin, id);
    const cols = Object.keys(changes);
    tx(db, () => {
      db.prepare(`UPDATE users SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ? AND tenant_id = ?`)
        .run(...cols.map((c) => changes[c]), now(), u.id, admin.tenant_id);
      audit({ tenantId: u.tenant_id, actorId: admin.id, action: 'member.updated', targetType: 'user', targetId: u.id, detail: { fields: cols, ...(changes.role ? { role: changes.role } : {}) } });
    });
    return memberDetail(admin, id);
  }

  // Ends one signed-in session, or all of them. Offline devices stop at their next connection
  // or when their offline lease runs out, whichever comes first.
  function revokeSessions(admin, id, { sessionId } = {}) {
    const u = getMember(admin, id);
    if (u.id === admin.id && !sessionId) fail(403, 'self', 'Sign out of your own devices from your profile, not here.');
    if (sessionId) {
      const s = db.prepare('SELECT id FROM sessions WHERE id = ? AND user_id = ?').get(String(sessionId), u.id);
      if (!s) fail(404, 'not_found', 'That session is not active.');
      accounts.revokeSession(s.id);
    } else {
      accounts.revokeUserSessions(u.id);
    }
    audit({ tenantId: u.tenant_id, actorId: admin.id, action: 'member.sessions_revoked', targetType: 'user', targetId: u.id, detail: { scope: sessionId ? 'one' : 'all' } });
    return memberDetail(admin, id);
  }

  // Organisation-ID members get a new one-time activation secret (their password stops working);
  // email members are signed out everywhere and prove their mailbox again on next sign-in.
  function resetAccess(admin, id) {
    const u = getMember(admin, id);
    if (u.is_owner) fail(403, 'owner_protected', 'The primary owner cannot be reset here.');
    if (u.id === admin.id) fail(403, 'self', 'You cannot reset your own access.');
    if (u.status !== 'active' && u.status !== 'invited') fail(409, 'bad_state', `Cannot reset a member who is ${u.status}.`);
    let activationSecret = null;
    tx(db, () => {
      accounts.revokeUserSessions(u.id);
      if (!u.email || !mailer.on) {
        activationSecret = base32Encode(crypto.randomBytes(8)).slice(0, 12).match(/.{4}/g).join('-');
        db.prepare('UPDATE invitations SET cancelled_at = ? WHERE user_id = ? AND used_at IS NULL AND cancelled_at IS NULL').run(now(), u.id);
        db.prepare('INSERT INTO invitations (id, tenant_id, user_id, token_hash, kind, expires_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(randomId(), u.tenant_id, u.id, H(activationSecret), 'activation', later(config.auth.inviteDays * 864e5), admin.id, now());
        db.prepare("UPDATE users SET status = 'invited', password_hash = NULL, failed_logins = 0, locked_until = NULL, updated_at = ? WHERE id = ?").run(now(), u.id);
      }
      audit({ tenantId: u.tenant_id, actorId: admin.id, action: 'member.access_reset', targetType: 'user', targetId: u.id, detail: { kind: activationSecret ? 'org-id' : 'email' } });
    });
    return { ...memberDetail(admin, id), activationSecret, orgCode: activationSecret ? tenantOf(u.tenant_id).code : undefined };
  }

  // Audited recovery for an admin who lost their authenticator and recovery codes. Another admin
  // with fresh verification clears it; the person must set it up again before using admin tools.
  function resetMfa(admin, session, id) {
    requireFresh(session);
    const u = getMember(admin, id);
    if (u.id === admin.id) fail(403, 'self', 'Use a recovery code to regain your own access.');
    if (u.is_owner) fail(403, 'owner_protected', "The owner's two-step verification is reset only with the server command (npm run reset-owner-mfa).");
    if (!u.mfa_enabled_at) fail(409, 'mfa_off', 'Two-step verification is not set up for this member.');
    tx(db, () => {
      db.prepare('UPDATE users SET mfa_secret = NULL, mfa_enabled_at = NULL, mfa_last_step = NULL, updated_at = ? WHERE id = ?').run(now(), u.id);
      db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(u.id);
      accounts.revokeUserSessions(u.id);
      audit({ tenantId: u.tenant_id, actorId: admin.id, action: 'member.mfa_reset', targetType: 'user', targetId: u.id });
    });
    return memberDetail(admin, id);
  }

  // The owner's own recovery when both the authenticator and recovery codes are lost. Only the
  // server command calls this: it needs shell access, names the organisation and the owner's
  // member ID, signs the owner out everywhere and is audited.
  function resetOwnerMfa({ orgCode, memberId }) {
    const t = db.prepare('SELECT * FROM tenants WHERE code = ?').get(String(orgCode || '').trim());
    if (!t) fail(404, 'not_found', 'No organisation has that code.');
    const u = db.prepare("SELECT * FROM users WHERE tenant_id = ? AND is_owner = 1 AND status <> 'cancelled'").get(t.id);
    if (!u || u.member_id.toLowerCase() !== String(memberId || '').trim().toLowerCase()) fail(404, 'not_owner', 'That member ID is not the primary owner of this organisation.');
    tx(db, () => {
      db.prepare('UPDATE users SET mfa_secret = NULL, mfa_enabled_at = NULL, mfa_last_step = NULL, updated_at = ? WHERE id = ?').run(now(), u.id);
      db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(u.id);
      accounts.revokeUserSessions(u.id);
      audit({ tenantId: t.id, actorId: null, action: 'owner.mfa_reset', targetType: 'user', targetId: u.id, detail: { via: 'server-command' } });
    });
    return { name: u.display_name, email: u.email };
  }

  // ---------- boards: assigning at creation and reassigning work ----------
  // An admin shares boards they own; being an admin does not open other people's boards.
  function checkAssignable(admin, boards) {
    if (boards === undefined || boards === null) return [];
    if (!Array.isArray(boards) || boards.length > 50) fail(400, 'bad_boards', 'Assign up to 50 boards.');
    const seen = new Set();
    return boards.map((b) => {
      const id = String(b?.id || '');
      const access = b?.access || 'view';
      if (!['view', 'edit'].includes(access)) fail(400, 'bad_access', 'Boards are shared to view or to edit.');
      const row = db.prepare('SELECT id, title FROM boards WHERE tenant_id = ? AND id = ? AND owner_id = ? AND deleted_at IS NULL').get(admin.tenant_id, id, admin.id);
      if (!row) fail(404, 'board_not_found', 'You can only assign boards you keep on the organisation server.');
      if (seen.has(id)) fail(400, 'bad_boards', 'Each board can be assigned once.');
      seen.add(id);
      return { id, access };
    });
  }

  async function createMember(admin, input) {
    const boards = checkAssignable(admin, input.boards);
    const r = await accounts.createMember(admin, input);
    if (boards.length) {
      tx(db, () => {
        for (const b of boards) {
          db.prepare(`INSERT INTO board_grants (tenant_id, board_id, user_id, access, granted_by, created_at) VALUES (?, ?, ?, ?, ?, ?)
                      ON CONFLICT (tenant_id, board_id, user_id) DO UPDATE SET access = excluded.access`).run(admin.tenant_id, b.id, r.member.id, b.access, admin.id, now());
          audit({ tenantId: admin.tenant_id, actorId: admin.id, action: 'board.grant', targetType: 'board', targetId: b.id, detail: { member: r.member.memberId, access: b.access } });
        }
      });
    }
    return { ...r, boards: boards.length };
  }

  // Moves every server board, lesson plan and assignment a member owns to another member, for example when someone leaves.
  // The receiving member must be able to use server storage and have room for the boards.
  function reassignWork(admin, id, { toMemberId, keepAccess = 'none' } = {}) {
    const from = getMember(admin, id);
    if (!['none', 'view', 'edit'].includes(keepAccess)) fail(400, 'bad_access', 'Choose none, view or edit.');
    const to = db.prepare("SELECT * FROM users WHERE tenant_id = ? AND member_id = ? AND status = 'active'").get(admin.tenant_id, String(toMemberId || '').trim());
    if (!to) fail(404, 'member_not_found', 'No active member has that ID.');
    if (to.id === from.id) fail(400, 'same_member', 'Choose a different member to receive the boards.');
    if (!accounts.publicUser(to).permissions.includes('storage.org')) fail(409, 'storage_not_allowed', `${to.display_name} cannot keep boards on the server. Change their role or features first.`);
    const boards = db.prepare('SELECT id FROM boards WHERE tenant_id = ? AND owner_id = ? AND deleted_at IS NULL').all(admin.tenant_id, from.id).map((b) => b.id);
    const plans = Number(db.prepare('SELECT COUNT(*) n FROM lesson_plans WHERE tenant_id = ? AND owner_id = ?').get(admin.tenant_id, from.id).n);
    const assignments = Number(db.prepare('SELECT COUNT(*) n FROM assignments WHERE tenant_id = ? AND owner_id = ?').get(admin.tenant_id, from.id).n);
    if (!boards.length && !plans && !assignments) return { moved: 0, ...memberDetail(admin, id) };
    // Space the receiving member would need: packages they don't already hold.
    const extra = Number(db.prepare(`SELECT COALESCE(SUM(size_bytes), 0) n FROM (SELECT DISTINCT sha256, size_bytes FROM stored_files WHERE tenant_id = ? AND owner_id = ?
          AND sha256 NOT IN (SELECT sha256 FROM stored_files WHERE tenant_id = ? AND owner_id = ?))`).get(admin.tenant_id, from.id, admin.tenant_id, to.id).n);
    const room = storage.usage(to);
    if (room.usedBytes + extra > room.limitBytes) {
      fail(507, 'quota_exceeded', `${to.display_name} does not have room for these boards (${Math.ceil(extra / 1048576)} MB needed). Raise their storage limit first.`);
    }
    tx(db, () => {
      for (const b of boards) {
        db.prepare('UPDATE boards SET owner_id = ?, updated_at = ? WHERE tenant_id = ? AND id = ?').run(to.id, now(), admin.tenant_id, b);
        db.prepare('DELETE FROM board_grants WHERE tenant_id = ? AND board_id = ? AND user_id = ?').run(admin.tenant_id, b, to.id);
        if (keepAccess !== 'none') {
          db.prepare(`INSERT INTO board_grants (tenant_id, board_id, user_id, access, granted_by, created_at) VALUES (?, ?, ?, ?, ?, ?)
                      ON CONFLICT (tenant_id, board_id, user_id) DO UPDATE SET access = excluded.access`).run(admin.tenant_id, b, from.id, keepAccess, admin.id, now());
        }
      }
      db.prepare('UPDATE lesson_plans SET owner_id = ? WHERE tenant_id = ? AND owner_id = ?').run(to.id, admin.tenant_id, from.id);
      db.prepare('UPDATE assignments SET owner_id = ? WHERE tenant_id = ? AND owner_id = ?').run(to.id, admin.tenant_id, from.id);
      audit({ tenantId: admin.tenant_id, actorId: admin.id, action: 'member.work_reassigned', targetType: 'user', targetId: from.id, detail: { to: to.member_id, boards: boards.length, plans, assignments, keepAccess } });
    });
    return { moved: boards.length, plans, assignments, to: { name: to.display_name, memberId: to.member_id }, ...memberDetail(admin, id) };
  }

  // ---------- audit export ----------
  // CSV of the organisation's audit events (metadata only). Cells that a spreadsheet would treat
  // as a formula are prefixed with an apostrophe. The export itself is audited.
  function exportAudit(admin, { from, to } = {}) {
    const day = (v, end) => {
      if (!v) return null;
      const d = new Date(String(v));
      if (Number.isNaN(+d)) fail(400, 'bad_date', 'Use dates like 2026-12-01.');
      if (end) d.setUTCHours(23, 59, 59, 999);
      return d.toISOString();
    };
    const lo = day(from) || '0000';
    const hi = day(to, true) || '9999';
    const rows = db.prepare(`SELECT a.at, a.action, a.target_type, a.target_id, a.detail, actor.display_name actor_name, actor.member_id actor_member,
                               target.member_id target_member
                             FROM audit_events a
                             LEFT JOIN users actor ON actor.id = a.actor_id
                             LEFT JOIN users target ON a.target_type = 'user' AND target.id = a.target_id
                             WHERE a.tenant_id = ? AND a.at >= ? AND a.at <= ? ORDER BY a.id ASC LIMIT 100000`).all(admin.tenant_id, lo, hi);
    const lines = [['time', 'actor', 'actor_member_id', 'action', 'target_type', 'target', 'detail'].join(',')];
    for (const r of rows) {
      lines.push([r.at, r.actor_name || 'System', r.actor_member, r.action, r.target_type, r.target_member || r.target_id, r.detail === '{}' ? '' : r.detail].map(csvCell).join(','));
    }
    audit({ tenantId: admin.tenant_id, actorId: admin.id, action: 'audit.exported', detail: { rows: rows.length, from: from || null, to: to || null } });
    return { csv: `${lines.join('\r\n')}\r\n`, rows: rows.length };
  }

  // ---------- organisation settings ----------
  const SETTINGS = {
    orgStorage: (v) => typeof v === 'boolean',
    defaultQuotaMb: (v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 1e6),
    liveGuests: (v) => typeof v === 'boolean',
    peerPrivateChat: (v) => typeof v === 'boolean',
    recording: (v) => typeof v === 'boolean',
    shareLinks: (v) => typeof v === 'boolean',
    streaming: (v) => typeof v === 'boolean',
    phoneCountry: (v) => typeof v === 'string' && /^[1-9]\d{0,2}$/.test(v),
    groupTalk: (v) => typeof v === 'boolean',
    voice: (v) => typeof v === 'boolean',
    cloudDrives: (v) => typeof v === 'boolean',
    browserCloudSpeech: (v) => typeof v === 'boolean',
    astra: (v) => typeof v === 'boolean',
    astraCloud: (v) => typeof v === 'boolean',
    astraLibrary: (v) => typeof v === 'boolean',
    astraWeb: (v) => typeof v === 'boolean',
    lateMinutes: (v) => Number.isInteger(v) && v >= 0 && v <= 240,
    partialPercent: (v) => Number.isInteger(v) && v >= 1 && v <= 100,
    ...PRIVACY_SETTINGS,
    // A small picture shown beside the name on this organisation's own pages.
    logo: (v) => v === null || (typeof v === 'string' && v.length <= 48_000 && /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/=]*$/.test(v)),
  };
  function getSettings(admin) {
    const s = storage.settings(admin.tenant_id);
    return {
      orgStorage: s.orgStorage !== false, defaultQuotaMb: s.defaultQuotaMb ?? null, phoneCountry: s.phoneCountry || COUNTRY, serverDefaultQuotaMb: config.storage.defaultQuotaMb,
      ...ORG_LIVE_DEFAULTS, ...Object.fromEntries(Object.keys(ORG_LIVE_DEFAULTS).filter((k) => s[k] !== undefined).map((k) => [k, s[k]])),
      ...ORG_DRIVE_DEFAULTS, ...(s.cloudDrives !== undefined ? { cloudDrives: s.cloudDrives } : {}),
      ...ORG_VOICE_DEFAULTS, ...Object.fromEntries(Object.keys(ORG_VOICE_DEFAULTS).filter((k) => s[k] !== undefined).map((k) => [k, s[k]])),
      ...PRIVACY_DEFAULTS, ...Object.fromEntries(Object.keys(PRIVACY_DEFAULTS).filter((k) => s[k] !== undefined).map((k) => [k, s[k]])), logo: s.logo || null,
      ...ORG_ASTRA_DEFAULTS, ...Object.fromEntries(Object.keys(ORG_ASTRA_DEFAULTS).filter((k) => s[k] !== undefined).map((k) => [k, s[k]])),
    };
  }
  function updateSettings(admin, input) {
    const cur = storage.settings(admin.tenant_id);
    const next = { ...cur };
    for (const [k, ok] of Object.entries(SETTINGS)) {
      if (input[k] === undefined) continue;
      if (!ok(input[k])) fail(400, 'bad_setting', `Invalid value for ${k}.`);
      next[k] = input[k];
    }
    db.prepare(`INSERT INTO tenant_settings (tenant_id, data, updated_at) VALUES (?, ?, ?)
                ON CONFLICT (tenant_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`).run(admin.tenant_id, JSON.stringify(next), now());
    audit({ tenantId: admin.tenant_id, actorId: admin.id, action: 'settings.updated', detail: { fields: Object.keys(input).filter((k) => SETTINGS[k]) } });
    return getSettings(admin);
  }

  // ---------- ownership handover ----------
  const pending = (tenantId) => db.prepare('SELECT * FROM owner_handovers WHERE tenant_id = ? AND accepted_at IS NULL AND cancelled_at IS NULL').get(tenantId);
  function handoverView(h) {
    if (!h) return null;
    const from = userRow(h.from_user);
    const to = userRow(h.to_user);
    return { id: h.id, from: { id: from.id, name: from.display_name }, to: { id: to.id, name: to.display_name, memberId: to.member_id }, createdAt: h.created_at, expiresAt: h.expires_at, expired: h.expires_at < now() };
  }
  function getHandover(admin) { return handoverView(pending(admin.tenant_id)); }

  async function startHandover(admin, session, { memberId }) {
    requireFresh(session);
    if (!admin.is_owner) fail(403, 'not_owner', 'Only the primary owner can hand over ownership.');
    const to = db.prepare("SELECT * FROM users WHERE tenant_id = ? AND member_id = ? AND status = 'active'").get(admin.tenant_id, String(memberId || '').trim());
    if (!to) fail(404, 'member_not_found', 'No active member has that ID.');
    if (to.id === admin.id) fail(400, 'self', 'You are already the owner.');
    if (to.role !== 'admin' || !to.mfa_enabled_at) fail(409, 'not_eligible', 'Ownership can only go to an active admin who has two-step verification turned on.');
    const h = tx(db, () => {
      db.prepare('UPDATE owner_handovers SET cancelled_at = ? WHERE tenant_id = ? AND accepted_at IS NULL AND cancelled_at IS NULL').run(now(), admin.tenant_id);
      const id = randomId();
      db.prepare('INSERT INTO owner_handovers (id, tenant_id, from_user, to_user, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, admin.tenant_id, admin.id, to.id, now(), later(HANDOVER_MS));
      audit({ tenantId: admin.tenant_id, actorId: admin.id, action: 'owner.handover_started', targetType: 'user', targetId: to.id });
      return pending(admin.tenant_id);
    });
    if (to.email) await mailer.tell({ to: to.email, ...templates.handover({ name: to.display_name, org: tenantOf(admin.tenant_id).name, from: admin.display_name }) });
    return handoverView(h);
  }

  function acceptHandover(admin, session) {
    requireFresh(session);
    return tx(db, () => {
      const h = pending(admin.tenant_id);
      if (!h || h.to_user !== admin.id) fail(404, 'not_found', 'There is no handover waiting for you.');
      if (h.expires_at < now()) fail(410, 'expired', 'This handover request has expired. Ask the owner to start it again.');
      const from = userRow(h.from_user);
      if (!from.is_owner || from.status !== 'active') fail(409, 'stale', 'The person who started this is no longer the owner.');
      if (admin.role !== 'admin' || !admin.mfa_enabled_at) fail(409, 'not_eligible', 'You need to be an admin with two-step verification turned on.');
      // Order matters for the one-owner index: clear the old owner first, inside one transaction.
      db.prepare('UPDATE users SET is_owner = 0, updated_at = ? WHERE id = ?').run(now(), from.id);
      db.prepare('UPDATE users SET is_owner = 1, expires_at = NULL, updated_at = ? WHERE id = ?').run(now(), admin.id);
      db.prepare('UPDATE owner_handovers SET accepted_at = ? WHERE id = ?').run(now(), h.id);
      audit({ tenantId: admin.tenant_id, actorId: admin.id, action: 'owner.handover_accepted', targetType: 'user', targetId: from.id });
      return { ok: true, owner: { id: admin.id, name: admin.display_name } };
    });
  }

  function cancelHandover(admin) {
    const h = pending(admin.tenant_id);
    if (!h || (h.from_user !== admin.id && h.to_user !== admin.id)) fail(404, 'not_found', 'There is no handover to cancel.');
    db.prepare('UPDATE owner_handovers SET cancelled_at = ? WHERE id = ?').run(now(), h.id);
    audit({ tenantId: admin.tenant_id, actorId: admin.id, action: h.to_user === admin.id ? 'owner.handover_declined' : 'owner.handover_cancelled', targetType: 'user', targetId: h.to_user });
    return { ok: true };
  }

  return { requireFresh, exportAudit, createMember, reassignWork, memberDetail, updateMember, revokeSessions, resetAccess, resetMfa, resetOwnerMfa, getSettings, updateSettings, getHandover, startHandover, acceptHandover, cancelHandover };
}
