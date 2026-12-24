// Accounts and access: tenants, the primary owner, members, invitations, sign-in sessions,
// email codes, organisation-ID activation, admin MFA and access requests.
// Every query that touches customer data is scoped by tenant_id.
import crypto from 'node:crypto';
import { tx, now, later } from '../db.js';
import {
  randomToken, randomId, randomDigits, keyedHash, safeEqual, hashPassword, verifyPassword,
  passwordProblem, seal, unseal, newTotpSecret, totpStep, base32Encode,
} from '../security.js';
import { ROLES, permissionsFor, ASSIGNABLE_BY } from '../../shared/roles.js';
import { templates } from '../mail.js';
import { fullPhone, COUNTRY } from '../../shared/phone.js';

export class AppError extends Error {
  constructor(status, code, message, extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
const fail = (status, code, message) => { throw new AppError(status, code, message); };

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[a-z0-9.-]{1,253}\.[a-z]{2,63}$/i;
export const normEmail = (e) => String(e || '').trim().toLowerCase();
export const validEmail = (e) => EMAIL_RE.test(normEmail(e)) && normEmail(e).length <= 254;
const MEMBER_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{1,39}$/;
const ORG_CODE_RE = /^[a-z0-9][a-z0-9-]{2,39}$/i;

export function createAccounts({ db, config, mailer }) {
  // What the organisation's licence allows, set once licences are ready (services/licence.js).
  const gates = { add: () => {} };
  const H = (v) => keyedHash(config.secret, v);
  const json = (s, d = {}) => { try { return JSON.parse(s || ''); } catch { return d; } };

  // ---------- audit ----------
  function audit({ tenantId = null, actorId = null, action, targetType = null, targetId = null, detail = {} }) {
    db.prepare('INSERT INTO audit_events (tenant_id, actor_id, action, target_type, target_id, detail, at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(tenantId, actorId, action, targetType, targetId, JSON.stringify(detail), now());
  }

  // ---------- shapes returned to clients ----------
  function tenantOf(id) { return db.prepare('SELECT * FROM tenants WHERE id = ?').get(id); }
  function userRow(id) { return db.prepare('SELECT * FROM users WHERE id = ?').get(id); }

  function publicUser(u) {
    if (!u) return null;
    const t = tenantOf(u.tenant_id);
    const features = json(u.features);
    return {
      id: u.id,
      memberId: u.member_id,
      displayName: u.display_name,
      email: u.email,
      role: u.role,
      isOwner: !!u.is_owner,
      group: u.group_name,
      workspace: u.workspace,
      workspaces: workspacesFor(u, t),
      status: u.status,
      expiresAt: u.expires_at,
      features,
      permissions: permissionsFor(u.role, features),
      profile: json(u.profile),
      mfaEnabled: !!u.mfa_enabled_at,
      tenant: t && { id: t.id, code: t.code, name: t.name, kind: t.kind, paused: t.status !== 'active' },
    };
  }

  // Education, Corporate or both, limited by both the organisation's licence and the grant.
  function workspacesFor(u, t) {
    const allowed = t?.kind === 'both' ? ['education', 'corporate'] : [t?.kind];
    const mine = u.workspace === 'both' ? ['education', 'corporate'] : [u.workspace];
    return allowed.filter((w) => mine.includes(w));
  }

  function memberSummary(u) {
    const invite = db.prepare('SELECT kind, expires_at, used_at, cancelled_at FROM invitations WHERE user_id = ? ORDER BY created_at DESC LIMIT 1').get(u.id);
    return {
      id: u.id, memberId: u.member_id, displayName: u.display_name, email: u.email, role: u.role,
      isOwner: !!u.is_owner, group: u.group_name, workspace: u.workspace, status: u.status,
      expiresAt: u.expires_at, mfaEnabled: !!u.mfa_enabled_at, createdAt: u.created_at, phone: u.phone || null,
      invitation: invite && {
        kind: invite.kind, expiresAt: invite.expires_at,
        state: invite.used_at ? 'accepted' : invite.cancelled_at ? 'cancelled' : invite.expires_at < now() ? 'expired' : 'pending',
      },
    };
  }

  // ---------- tenant and owner bootstrap ----------
  // Called only from the protected server-side CLI. Creates the organisation if needed and an
  // expiring one-time owner invitation. Refuses if the tenant already has a primary owner.
  async function bootstrapOwner({ orgName, orgCode, kind = 'both', ownerName, ownerEmail, memberId = 'ADMIN-0001', via = 'cli' }) {
    if (!ORG_CODE_RE.test(orgCode || '')) fail(400, 'bad_org_code', 'Organisation code: 3–40 letters, digits or hyphens.');
    if (!['education', 'corporate', 'both'].includes(kind)) fail(400, 'bad_kind', 'Kind must be education, corporate or both.');
    if (!validEmail(ownerEmail)) fail(400, 'bad_email', 'Enter a valid owner email address.');
    if (!ownerName?.trim()) fail(400, 'bad_name', 'Enter the owner’s name.');
    const email = normEmail(ownerEmail);
    const token = randomToken();
    const result = tx(db, () => {
      let t = db.prepare('SELECT * FROM tenants WHERE code = ?').get(orgCode);
      if (!t) {
        if (!orgName?.trim()) fail(400, 'bad_org_name', 'Enter the organisation name.');
        t = { id: randomId(), code: orgCode.toLowerCase(), name: orgName.trim(), kind };
        db.prepare('INSERT INTO tenants (id, code, name, kind, created_at) VALUES (?, ?, ?, ?, ?)').run(t.id, t.code, t.name, t.kind, now());
      }
      const owner = db.prepare("SELECT id, status FROM users WHERE tenant_id = ? AND is_owner = 1 AND status <> 'cancelled'").get(t.id);
      if (owner) fail(409, 'owner_exists', 'This organisation already has a primary owner. Use an audited handover instead.');
      const userId = randomId();
      db.prepare(`INSERT INTO users (id, tenant_id, member_id, display_name, email, role, is_owner, workspace, status, created_at, updated_at)
                  VALUES (?, ?, ?, ?, ?, 'admin', 1, 'both', 'invited', ?, ?)`)
        .run(userId, t.id, memberId, ownerName.trim(), email, now(), now());
      db.prepare('INSERT INTO invitations (id, tenant_id, user_id, token_hash, kind, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(randomId(), t.id, userId, H(token), 'owner', later(config.auth.inviteDays * 864e5), now());
      audit({ tenantId: t.id, action: 'owner.bootstrap_invited', targetType: 'user', targetId: userId, detail: { via } });
      return { tenant: t, userId };
    });
    const link = `${config.publicUrl}/invite/${token}`;
    await mailer.send({
      to: email,
      ...templates.invitation({ name: ownerName.trim(), org: result.tenant.name, role: 'Admin', link, days: config.auth.inviteDays, owner: true }),
    });
    return { tenantId: result.tenant.id, orgCode: result.tenant.code, userId: result.userId, link };
  }

  // The first organisation on a computer of its own. The person at that computer proves it with
  // the key its launcher made, and chooses a password; there is no mail to send a link with.
  const needsSetup = () => !!config.setupKey && !db.prepare('SELECT 1 FROM tenants LIMIT 1').get();
  async function setUp({ token, orgName, orgCode, kind = 'education', name, memberId, password, deviceId }) {
    if (!config.setupKey || !safeEqual(H(`setup:${token}`), H(`setup:${config.setupKey}`))) fail(403, 'bad_setup_key', config.desktop ? 'Open Bright Board from its icon on this computer, then try again.' : 'Open the link that the server showed at the end of its setup, then try again.');
    const code = String(orgCode || '').trim().toLowerCase(), id = String(memberId || '').trim();
    if (!orgName?.trim()) fail(400, 'bad_org_name', 'Enter the organisation name.');
    if (!ORG_CODE_RE.test(code)) fail(400, 'bad_org_code', 'Organisation code: 3–40 letters, digits or hyphens.');
    if (!['education', 'corporate', 'both'].includes(kind)) fail(400, 'bad_kind', 'Kind must be education, corporate or both.');
    if (!name?.trim()) fail(400, 'bad_name', 'Enter your name.');
    if (!MEMBER_ID_RE.test(id)) fail(400, 'bad_member_id', 'Member ID: 2–40 letters, digits, dots, dashes or underscores.');
    const problem = passwordProblem(password);
    if (problem) fail(400, 'weak_password', problem);
    const hash = await hashPassword(password);
    return tx(db, () => {
      if (!needsSetup()) fail(409, 'already_set_up', 'An organisation is already set up here. Sign in to it instead.');
      const t = { id: randomId() }, userId = randomId();
      db.prepare('INSERT INTO tenants (id, code, name, kind, created_at) VALUES (?, ?, ?, ?, ?)').run(t.id, code, orgName.trim().slice(0, 80), kind, now());
      db.prepare(`INSERT INTO users (id, tenant_id, member_id, display_name, role, is_owner, workspace, status, password_hash, created_at, updated_at)
                  VALUES (?, ?, ?, ?, 'admin', 1, 'both', 'active', ?, ?, ?)`).run(userId, t.id, id, name.trim().slice(0, 80), hash, now(), now());
      linkIdentity(userId, { provider: 'org', issuer: `org:${t.id}`, subject: userId });
      audit({ tenantId: t.id, actorId: userId, action: 'owner.activated', targetType: 'user', targetId: userId, detail: { via: 'setup' } });
      return createSession({ userId, provider: 'org', issuer: `org:${t.id}`, subject: userId, deviceId });
    });
  }

  // ---------- sessions ----------
  function touchDevice(deviceId, shared) {
    if (!deviceId || !/^[A-Za-z0-9_-]{16,64}$/.test(deviceId)) return null;
    db.prepare(`INSERT INTO devices (id, shared, first_seen_at, last_seen_at) VALUES (?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET last_seen_at = excluded.last_seen_at`).run(deviceId, shared ? 1 : 0, now(), now());
    return deviceId;
  }

  function createSession({ userId = null, verifiedEmail = null, provider, issuer = null, subject = null, deviceId = null, mfa = false }) {
    const token = randomToken();
    const id = randomId();
    db.prepare(`INSERT INTO sessions (id, token_hash, user_id, verified_email, provider, identity_issuer, identity_subject, device_id, mfa_at, created_at, last_seen_at, expires_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, H(token), userId, verifiedEmail, provider, issuer, subject, touchDevice(deviceId), mfa ? now() : null, now(), now(),
        later(config.auth.sessionHours * 36e5));
    if (userId) audit({ tenantId: userRow(userId)?.tenant_id, actorId: userId, action: 'session.created', detail: { provider } });
    return { token, id };
  }

  function getSession(token) {
    if (!token) return null;
    const s = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(H(token));
    if (!s || s.revoked_at || s.expires_at < now()) return null;
    let user = null;
    if (s.user_id) {
      user = userRow(s.user_id);
      const t = user && tenantOf(user.tenant_id);
      // Suspended, cancelled or expired grants end the session immediately. A paused organisation
      // does not: its people can still read and take their work (see app.js).
      if (!user || !t || user.status !== 'active' || (user.expires_at && user.expires_at < now())) {
        revokeSession(s.id);
        return null;
      }
      // Shared displays sign out after an idle period.
      const shared = json(user.profile).sharedDevice;
      if (shared && Date.parse(s.last_seen_at) < Date.now() - config.auth.sharedDeviceIdleMinutes * 6e4) {
        revokeSession(s.id);
        return null;
      }
    }
    // Kept to the minute: every request writing to disk would slow a busy school.
    if (Date.parse(s.last_seen_at) < Date.now() - 60_000) db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(now(), s.id);
    return { ...s, user };
  }

  function revokeSession(id) {
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(now(), id);
  }
  function revokeUserSessions(userId) {
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now(), userId);
  }
  function bindSession(sessionId, userId) {
    db.prepare('UPDATE sessions SET user_id = ? WHERE id = ?').run(userId, sessionId);
  }

  // ---------- email codes ----------
  // Always answers the same way so the response never reveals whether an address is known.
  // `strangers` says whether this caller may still have codes sent to addresses nobody here has.
  async function startEmail(emailRaw, { strangers = () => true } = {}) {
    const email = normEmail(emailRaw);
    if (!validEmail(email)) fail(400, 'bad_email', 'Enter a valid email address.');
    if (!mailer.on) fail(409, 'no_mail', 'This server has no mail, so it cannot send codes. Sign in with your organisation ID.');
    const last = db.prepare('SELECT created_at FROM email_codes WHERE email = ? ORDER BY created_at DESC LIMIT 1').get(email);
    const hourCount = db.prepare('SELECT COUNT(*) n FROM email_codes WHERE email = ? AND created_at > ?').get(email, later(-36e5)).n;
    const coolingDown = last && Date.parse(last.created_at) > Date.now() - config.auth.resendSeconds * 1000;
    const known = () => !!db.prepare("SELECT 1 FROM users WHERE email = ? AND status <> 'cancelled' LIMIT 1").get(email);
    if (!coolingDown && hourCount < 6 && (known() || strangers())) {
      const code = randomDigits(6);
      // A new code supersedes earlier ones.
      db.prepare('UPDATE email_codes SET used_at = ? WHERE email = ? AND used_at IS NULL').run(now(), email);
      db.prepare('INSERT INTO email_codes (id, email, code_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(randomId(), email, H(`${email}:${code}`), later(config.auth.codeMinutes * 6e4), now());
      await mailer.send({ to: email, ...templates.code(code, config.auth.codeMinutes) });
    }
    return { sent: true, resendAfterSeconds: config.auth.resendSeconds };
  }

  function verifyEmailCode(emailRaw, codeRaw) {
    const email = normEmail(emailRaw);
    const code = String(codeRaw || '').replace(/\D/g, '');
    const row = db.prepare('SELECT * FROM email_codes WHERE email = ? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1').get(email);
    const generic = () => fail(400, 'bad_code', 'That code is not valid. Check the latest email or request a new code.');
    if (!row || row.expires_at < now()) generic();
    if (row.attempts >= config.auth.codeAttempts) {
      db.prepare('UPDATE email_codes SET used_at = ? WHERE id = ?').run(now(), row.id);
      generic();
    }
    if (!safeEqual(row.code_hash, H(`${email}:${code}`))) {
      db.prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE id = ?').run(row.id);
      generic();
    }
    // Single use: a replayed code finds nothing.
    const used = db.prepare('UPDATE email_codes SET used_at = ? WHERE id = ? AND used_at IS NULL').run(now(), row.id);
    if (used.changes !== 1) generic();
    return email;
  }

  // Active memberships for a proven mailbox address.
  function membershipsForEmail(email) {
    return db.prepare(`SELECT u.* FROM users u JOIN tenants t ON t.id = u.tenant_id
                       WHERE u.email = ? AND u.status = 'active'
                       AND (u.expires_at IS NULL OR u.expires_at > ?)`).all(email, now());
  }
  function membershipsForIdentity(issuer, subject) {
    return db.prepare(`SELECT u.* FROM identities i JOIN users u ON u.id = i.user_id JOIN tenants t ON t.id = u.tenant_id
                       WHERE i.issuer = ? AND i.subject = ? AND u.status = 'active'
                       AND (u.expires_at IS NULL OR u.expires_at > ?)`).all(issuer, subject, now());
  }

  // After a verified email code: one membership binds directly, several ask the person to choose,
  // none leaves a verified-but-ungranted session that can only request access or accept an invite.
  function signInWithEmail(email, deviceId) {
    const members = membershipsForEmail(email);
    for (const u of members) linkIdentity(u.id, { provider: 'email', issuer: 'email', subject: email, email });
    const userId = members.length === 1 ? members[0].id : null;
    const s = createSession({ userId, verifiedEmail: email, provider: 'email', issuer: 'email', subject: email, deviceId });
    return { ...s, memberships: members.map((u) => ({ id: u.id, org: tenantOf(u.tenant_id).name, role: u.role })) };
  }

  function linkIdentity(userId, { provider, issuer, subject, email }) {
    db.prepare(`INSERT INTO identities (id, user_id, provider, issuer, subject, email, created_at, last_used_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(issuer, subject, user_id) DO UPDATE SET last_used_at = excluded.last_used_at`)
      .run(randomId(), userId, provider, issuer, subject, email || null, now(), now());
  }

  // Chooses among memberships the session has already proven.
  function selectMembership(session, userId) {
    const u = userRow(userId);
    const ok = u && u.status === 'active' && (
      (session.verified_email && u.email === session.verified_email) ||
      membershipsForIdentity(session.identity_issuer, session.identity_subject).some((m) => m.id === u.id)
    );
    if (!ok) fail(403, 'not_member', 'You do not have access to that organisation.');
    bindSession(session.id, u.id);
    audit({ tenantId: u.tenant_id, actorId: u.id, action: 'session.membership_selected' });
    return publicUser(u);
  }

  // ---------- invitations ----------
  function findInvitation(token) {
    const inv = db.prepare('SELECT * FROM invitations WHERE token_hash = ?').get(H(token || ''));
    if (!inv || inv.used_at || inv.cancelled_at || inv.expires_at < now()) return null;
    const u = userRow(inv.user_id);
    if (!u || u.status !== 'invited') return null;
    return { inv, user: u, tenant: tenantOf(inv.tenant_id) };
  }

  function invitationInfo(token) {
    const f = findInvitation(token);
    if (!f) fail(404, 'invite_invalid', 'This invitation has expired, was already used or was cancelled. Ask your administrator for a new one.');
    const [name, domain] = (f.user.email || '').split('@');
    return {
      org: f.tenant.name,
      displayName: f.user.display_name,
      role: f.user.role,
      owner: !!f.user.is_owner,
      maskedEmail: f.user.email ? `${name.slice(0, 2)}${'•'.repeat(Math.max(1, name.length - 2))}@${domain}` : null,
      kind: f.inv.kind,
      expiresAt: f.inv.expires_at,
    };
  }

  // The session must prove control of the invited address: a verified email code for that
  // address, or a provider whose verified-email claim we trust for that exact address.
  function acceptInvitation(token, session) {
    const f = findInvitation(token);
    if (!f) fail(404, 'invite_invalid', 'This invitation is no longer valid.');
    if (f.inv.kind === 'activation') fail(400, 'use_org_id', 'Activate this ID with your organisation code and activation secret.');
    const proven = session?.verified_email && session.verified_email === f.user.email;
    if (!proven) fail(403, 'prove_email', `Confirm ${invitationInfo(token).maskedEmail} with a one-time code first.`);
    tx(db, () => {
      const r = db.prepare('UPDATE invitations SET used_at = ? WHERE id = ? AND used_at IS NULL').run(now(), f.inv.id);
      if (r.changes !== 1) fail(409, 'invite_used', 'This invitation was already used.');
      db.prepare("UPDATE users SET status = 'active', updated_at = ? WHERE id = ? AND status = 'invited'").run(now(), f.user.id);
      linkIdentity(f.user.id, { provider: session.provider, issuer: session.identity_issuer, subject: session.identity_subject, email: f.user.email });
      if (session.identity_issuer !== 'email') {
        linkIdentity(f.user.id, { provider: 'email', issuer: 'email', subject: f.user.email, email: f.user.email });
      }
      bindSession(session.id, f.user.id);
      audit({ tenantId: f.tenant.id, actorId: f.user.id, action: f.user.is_owner ? 'owner.activated' : 'member.activated', targetType: 'user', targetId: f.user.id, detail: { provider: session.provider } });
    });
    return publicUser(userRow(f.user.id));
  }

  // ---------- organisation ID (members without email) ----------
  async function activateOrgId({ orgCode, memberId, secret, password, deviceId }) {
    const problem = passwordProblem(password);
    if (problem) fail(400, 'weak_password', problem);
    const generic = () => fail(400, 'bad_activation', 'Those details do not match an active invitation.');
    const t = db.prepare("SELECT * FROM tenants WHERE code = ? AND status = 'active'").get(String(orgCode || '').trim());
    if (!t) generic();
    const u = db.prepare("SELECT * FROM users WHERE tenant_id = ? AND member_id = ? AND status = 'invited'").get(t.id, String(memberId || '').trim());
    if (!u) generic();
    const inv = db.prepare("SELECT * FROM invitations WHERE user_id = ? AND kind = 'activation' AND used_at IS NULL AND cancelled_at IS NULL AND expires_at > ?").get(u.id, now());
    if (!inv || !safeEqual(inv.token_hash, H(String(secret || '').trim().toUpperCase()))) generic();
    const hash = await hashPassword(password);
    const s = tx(db, () => {
      // Two people racing with one secret: only the first has it.
      if (db.prepare('UPDATE invitations SET used_at = ? WHERE id = ? AND used_at IS NULL AND cancelled_at IS NULL').run(now(), inv.id).changes !== 1) generic();
      db.prepare("UPDATE users SET status = 'active', password_hash = ?, updated_at = ? WHERE id = ?").run(hash, now(), u.id);
      linkIdentity(u.id, { provider: 'org', issuer: `org:${t.id}`, subject: u.id });
      audit({ tenantId: t.id, actorId: u.id, action: 'member.activated', targetType: 'user', targetId: u.id, detail: { provider: 'org' } });
      return createSession({ userId: u.id, provider: 'org', issuer: `org:${t.id}`, subject: u.id, deviceId });
    });
    return { ...s, user: publicUser(userRow(u.id)) };
  }

  async function loginOrgId({ orgCode, memberId, password, deviceId }) {
    const generic = () => fail(401, 'bad_login', 'Organisation code, member ID or password is incorrect.');
    const t = db.prepare("SELECT * FROM tenants WHERE code = ?").get(String(orgCode || '').trim());
    const u = t && db.prepare('SELECT * FROM users WHERE tenant_id = ? AND member_id = ?').get(t.id, String(memberId || '').trim());
    if (!u || !u.password_hash) { await verifyPassword('x'.repeat(12), await hashPasswordDummy); generic(); }
    if (u.locked_until && u.locked_until > now()) fail(429, 'locked', 'Too many attempts. Try again in 15 minutes or ask your administrator.');
    // The attempt is counted before the password is checked, so guesses sent all at once are
    // counted one by one and cannot slip past the lock together.
    const max = config.auth.passwordAttempts, n = u.failed_logins + 1;
    const lock = () => {
      db.prepare('UPDATE users SET failed_logins = 0, locked_until = ? WHERE id = ?').run(later(15 * 6e4), u.id);
      audit({ tenantId: t.id, targetType: 'user', targetId: u.id, action: 'member.locked_out' });
    };
    if (n > max) { lock(); fail(429, 'locked', 'Too many attempts. Try again in 15 minutes or ask your administrator.'); }
    db.prepare('UPDATE users SET failed_logins = ? WHERE id = ?').run(n, u.id);
    if (!await verifyPassword(String(password || ''), u.password_hash)) { if (n === max) lock(); generic(); }
    const after = userRow(u.id);
    if (after.status !== 'active' || after.password_hash !== u.password_hash || (after.locked_until && after.locked_until > now())) generic();
    db.prepare('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?').run(u.id);
    const s = createSession({ userId: u.id, provider: 'org', issuer: `org:${t.id}`, subject: u.id, deviceId });
    return { ...s, user: publicUser(userRow(u.id)) };
  }
  const hashPasswordDummy = hashPassword('timing-equaliser-only');

  // ---------- admin MFA ----------
  // A code counts once: the step is recorded atomically, so the same code (or an older one)
  // can't be replayed, even by two requests racing each other.
  function useTotp(u, code) {
    const step = totpStep(unseal(config.secret, u.mfa_secret), code);
    if (step === null) return false;
    return db.prepare('UPDATE users SET mfa_last_step = ? WHERE id = ? AND (mfa_last_step IS NULL OR mfa_last_step < ?)').run(step, u.id, step).changes === 1;
  }

  function mfaSetup(user) {
    const u = userRow(user.id);
    if (u.mfa_enabled_at) fail(409, 'mfa_enabled', 'Two-step verification is already on.');
    const secret = newTotpSecret();
    db.prepare('UPDATE users SET mfa_secret = ?, mfa_last_step = NULL, updated_at = ? WHERE id = ?').run(seal(config.secret, secret), now(), u.id);
    const t = tenantOf(u.tenant_id);
    const label = encodeURIComponent(`Bright Board (${t.name}):${u.email || u.member_id}`);
    return { secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent('Bright Board')}&algorithm=SHA1&digits=6&period=30` };
  }

  function mfaEnable(session, code) {
    const u = userRow(session.user_id);
    if (u.mfa_enabled_at) fail(409, 'mfa_enabled', 'Two-step verification is already on.');
    if (!u.mfa_secret || !useTotp(u, code)) fail(400, 'bad_code', 'That code did not match, or it was already used. Wait for the next code and try again.');
    const codes = Array.from({ length: 10 }, () => `${randomDigits(5)}-${randomDigits(5)}`);
    tx(db, () => {
      db.prepare('UPDATE users SET mfa_enabled_at = ?, updated_at = ? WHERE id = ?').run(now(), now(), u.id);
      db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(u.id);
      for (const c of codes) db.prepare('INSERT INTO recovery_codes (id, user_id, code_hash) VALUES (?, ?, ?)').run(randomId(), u.id, H(c));
      db.prepare('UPDATE sessions SET mfa_at = ? WHERE id = ?').run(now(), session.id);
      audit({ tenantId: u.tenant_id, actorId: u.id, action: 'mfa.enabled' });
    });
    return { recoveryCodes: codes };
  }

  function mfaVerify(session, { code, recoveryCode }) {
    const u = userRow(session.user_id);
    if (!u.mfa_enabled_at) fail(400, 'mfa_off', 'Two-step verification is not set up.');
    let ok = false;
    if (code) ok = useTotp(u, code);
    else if (recoveryCode) {
      const r = db.prepare('SELECT id FROM recovery_codes WHERE user_id = ? AND code_hash = ? AND used_at IS NULL').get(u.id, H(String(recoveryCode).trim()));
      if (r) {
        db.prepare('UPDATE recovery_codes SET used_at = ? WHERE id = ?').run(now(), r.id);
        audit({ tenantId: u.tenant_id, actorId: u.id, action: 'mfa.recovery_code_used' });
        ok = true;
      }
    }
    if (!ok) fail(400, 'bad_code', 'That code did not match, or it was already used. Wait for the next code and try again.');
    db.prepare('UPDATE sessions SET mfa_at = ? WHERE id = ?').run(now(), session.id);
    return { ok: true };
  }

  // ---------- members (admin) ----------
  function listMembers(admin, q = '') {
    const like = `%${String(q).trim()}%`;
    return db.prepare(`SELECT * FROM users WHERE tenant_id = ? AND status <> 'cancelled'
                       AND (display_name LIKE ? OR member_id LIKE ? OR IFNULL(email, '') LIKE ?)
                       ORDER BY is_owner DESC, created_at ASC`).all(admin.tenant_id, like, like, like).map(memberSummary);
  }

  function getMember(admin, id) {
    const u = db.prepare('SELECT * FROM users WHERE id = ? AND tenant_id = ?').get(String(id), admin.tenant_id);
    if (!u) fail(404, 'not_found', 'No such member in your organisation.');
    return u;
  }

  // A mobile number in full; the organisation's own country is put in front of one without it.
  function phoneOf(admin, value) {
    const cc = json(db.prepare('SELECT data FROM tenant_settings WHERE tenant_id = ?').get(admin.tenant_id)?.data).phoneCountry;
    try { return fullPhone(value, cc || COUNTRY); } catch (e) { return fail(400, 'bad_phone', e.message); }
  }
  function validateMemberInput(admin, input) {
    const displayName = String(input.displayName || '').trim();
    const memberId = String(input.memberId || '').trim();
    const email = input.email ? normEmail(input.email) : null;
    const role = String(input.role || '');
    const workspace = input.workspace || 'both';
    if (!displayName || displayName.length > 80) fail(400, 'bad_name', 'Enter a display name (up to 80 characters).');
    if (!MEMBER_ID_RE.test(memberId)) fail(400, 'bad_member_id', 'Member ID: 2–40 letters, digits, dots, dashes or underscores.');
    if (email && !validEmail(email)) fail(400, 'bad_email', 'Enter a valid email address or leave it blank.');
    const phone = phoneOf(admin, input.phone);
    if (!ROLES.includes(role)) fail(400, 'bad_role', 'Choose a role.');
    if (!(ASSIGNABLE_BY[admin.role] || []).includes(role)) fail(403, 'role_not_allowed', 'You cannot assign that role.');
    if (!['education', 'corporate', 'both'].includes(workspace)) fail(400, 'bad_workspace', 'Choose a workspace.');
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
    if (expiresAt && (Number.isNaN(+expiresAt) || +expiresAt < Date.now())) fail(400, 'bad_expiry', 'Expiry must be a future date.');
    if (db.prepare("SELECT 1 FROM users WHERE tenant_id = ? AND member_id = ? AND status <> 'cancelled'").get(admin.tenant_id, memberId)) {
      fail(409, 'member_id_taken', `Member ID ${memberId} is already in use.`);
    }
    if (email && db.prepare("SELECT 1 FROM users WHERE tenant_id = ? AND email = ? AND status <> 'cancelled'").get(admin.tenant_id, email)) {
      fail(409, 'email_taken', 'Someone in your organisation already uses that email address.');
    }
    return {
      displayName, memberId, email, phone, role, workspace, group: String(input.group || '').trim().slice(0, 60) || null,
      expiresAt: expiresAt?.toISOString() || null,
      storageLimitMb: input.storageLimitMb ? Math.max(0, Math.min(1e6, Number(input.storageLimitMb) | 0)) : null,
    };
  }

  // Creates an ID and its one-time invitation. With an email the link goes out through the mail
  // transport; without one the admin receives an activation secret to hand over in person.
  async function createMember(admin, input) {
    const v = validateMemberInput(admin, input);
    gates.add(admin.tenant_id);
    const userId = randomId();
    const t = tenantOf(admin.tenant_id);
    // 60 bits of base32 in three groups, e.g. K7QD-2MXA-PL4E; shown to the admin exactly once.
    const byMail = v.email && mailer.on; // without mail, an address is kept but the ID is activated by hand
    const activationSecret = byMail ? null : base32Encode(crypto.randomBytes(8)).slice(0, 12).match(/.{4}/g).join('-');
    const token = byMail ? randomToken() : activationSecret;
    tx(db, () => {
      db.prepare(`INSERT INTO users (id, tenant_id, member_id, display_name, email, phone, role, group_name, workspace, status, expires_at, storage_limit_mb, created_by, created_at, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'invited', ?, ?, ?, ?, ?)`)
        .run(userId, admin.tenant_id, v.memberId, v.displayName, v.email, v.phone, v.role, v.group, v.workspace, v.expiresAt, v.storageLimitMb, admin.id, now(), now());
      db.prepare('INSERT INTO invitations (id, tenant_id, user_id, token_hash, kind, expires_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(randomId(), admin.tenant_id, userId, H(token), byMail ? 'member' : 'activation', later(config.auth.inviteDays * 864e5), admin.id, now());
      audit({ tenantId: admin.tenant_id, actorId: admin.id, action: 'member.created', targetType: 'user', targetId: userId, detail: { role: v.role, hasEmail: !!v.email } });
    });
    if (byMail) {
      await mailer.send({
        to: v.email,
        ...templates.invitation({ name: v.displayName, org: t.name, role: v.role, link: `${config.publicUrl}/invite/${token}`, days: config.auth.inviteDays }),
      });
    }
    return { member: memberSummary(userRow(userId)), activationSecret, orgCode: activationSecret ? t.code : undefined };
  }

  async function resendInvitation(admin, id) {
    const u = getMember(admin, id);
    if (u.status !== 'invited') fail(409, 'not_invited', 'Only pending invitations can be resent.');
    if (!mailer.on) fail(409, 'no_mail', 'This server has no mail. Reset their access to get a new activation secret.');
    if (!u.email) fail(400, 'no_email', 'This ID has no email. Issue a new activation secret instead.');
    const token = randomToken();
    tx(db, () => {
      db.prepare('UPDATE invitations SET cancelled_at = ? WHERE user_id = ? AND used_at IS NULL AND cancelled_at IS NULL').run(now(), u.id);
      db.prepare('INSERT INTO invitations (id, tenant_id, user_id, token_hash, kind, expires_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(randomId(), u.tenant_id, u.id, H(token), u.is_owner ? 'owner' : 'member', later(config.auth.inviteDays * 864e5), admin.id, now());
      audit({ tenantId: u.tenant_id, actorId: admin.id, action: 'member.invitation_resent', targetType: 'user', targetId: u.id });
    });
    await mailer.send({
      to: u.email,
      ...templates.invitation({ name: u.display_name, org: tenantOf(u.tenant_id).name, role: u.role, link: `${config.publicUrl}/invite/${token}`, days: config.auth.inviteDays }),
    });
    return memberSummary(userRow(u.id));
  }

  function setMemberStatus(admin, id, action) {
    const u = getMember(admin, id);
    if (u.is_owner) fail(403, 'owner_protected', 'The primary owner cannot be changed here. Use an audited handover.');
    if (u.id === admin.id) fail(403, 'self', 'You cannot change your own access.');
    const transitions = {
      suspend: { from: ['active'], to: 'suspended' },
      reactivate: { from: ['suspended'], to: 'active' },
      cancel: { from: ['invited', 'active', 'suspended'], to: 'cancelled' },
    };
    const tr = transitions[action];
    if (!tr) fail(400, 'bad_action', 'Unknown action.');
    if (!tr.from.includes(u.status)) fail(409, 'bad_state', `Cannot ${action} a member who is ${u.status}.`);
    if (action === 'reactivate') gates.add(u.tenant_id);
    tx(db, () => {
      db.prepare('UPDATE users SET status = ?, updated_at = ? WHERE id = ?').run(tr.to, now(), u.id);
      if (action === 'cancel') db.prepare('UPDATE invitations SET cancelled_at = ? WHERE user_id = ? AND used_at IS NULL').run(now(), u.id);
      // Revocation is immediate: existing sessions stop working on their next request.
      revokeUserSessions(u.id);
      audit({ tenantId: u.tenant_id, actorId: admin.id, action: `member.${action}`, targetType: 'user', targetId: u.id });
    });
    return memberSummary(userRow(u.id));
  }

  // ---------- access requests ----------
  function requestAccess(session, { orgCode, name, note }) {
    if (session.user_id) fail(409, 'already_member', 'You already have access.');
    const email = session.verified_email;
    if (!email) fail(403, 'verify_first', 'Verify your email address first.');
    const cleanName = String(name || '').trim().slice(0, 80);
    if (!cleanName) fail(400, 'bad_name', 'Enter your name.');
    const t = db.prepare("SELECT * FROM tenants WHERE code = ? AND status = 'active'").get(String(orgCode || '').trim());
    // Same answer whether or not the organisation exists.
    if (t && !db.prepare("SELECT 1 FROM access_requests WHERE tenant_id = ? AND email = ? AND status = 'pending'").get(t.id, email)) {
      db.prepare(`INSERT INTO access_requests (id, tenant_id, email, name, note, identity_provider, identity_issuer, identity_subject, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(randomId(), t.id, email, cleanName, String(note || '').slice(0, 300) || null, session.provider, session.identity_issuer, session.identity_subject, now());
      audit({ tenantId: t.id, action: 'access.requested', detail: { provider: session.provider } });
    }
    return { status: 'pending' };
  }

  function myRequests(session) {
    if (!session.verified_email) return [];
    return db.prepare(`SELECT r.status, r.created_at, t.name org FROM access_requests r JOIN tenants t ON t.id = r.tenant_id
                       WHERE r.email = ? ORDER BY r.created_at DESC LIMIT 5`).all(session.verified_email);
  }

  function listRequests(admin) {
    return db.prepare("SELECT id, email, name, note, identity_provider provider, created_at createdAt FROM access_requests WHERE tenant_id = ? AND status = 'pending' ORDER BY created_at").all(admin.tenant_id);
  }

  async function decideRequest(admin, id, { approve, role = 'participant', memberId, workspace = 'both' }) {
    const r = db.prepare("SELECT * FROM access_requests WHERE id = ? AND tenant_id = ? AND status = 'pending'").get(String(id), admin.tenant_id);
    if (!r) fail(404, 'not_found', 'No pending request with that ID.');
    const t = tenantOf(admin.tenant_id);
    let member = null;
    if (approve) {
      gates.add(admin.tenant_id);
      const v = validateMemberInput(admin, { displayName: r.name, memberId: memberId || `REQ-${randomDigits(5)}`, email: r.email, role, workspace });
      const userId = randomId();
      tx(db, () => {
        db.prepare(`INSERT INTO users (id, tenant_id, member_id, display_name, email, role, workspace, status, created_by, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`)
          .run(userId, t.id, v.memberId, v.displayName, v.email, v.role, v.workspace, admin.id, now(), now());
        linkIdentity(userId, { provider: r.identity_provider, issuer: r.identity_issuer, subject: r.identity_subject, email: r.email });
        db.prepare("UPDATE access_requests SET status = 'approved', decided_by = ?, decided_at = ? WHERE id = ?").run(admin.id, now(), r.id);
        audit({ tenantId: t.id, actorId: admin.id, action: 'access.approved', targetType: 'user', targetId: userId, detail: { role: v.role } });
      });
      member = memberSummary(userRow(userId));
    } else {
      db.prepare("UPDATE access_requests SET status = 'declined', decided_by = ?, decided_at = ? WHERE id = ?").run(admin.id, now(), r.id);
      audit({ tenantId: t.id, actorId: admin.id, action: 'access.declined', targetType: 'request', targetId: r.id });
    }
    await mailer.tell({ to: r.email, ...templates.requestDecision({ org: t.name, approved: !!approve }) });
    return { status: approve ? 'approved' : 'declined', member };
  }

  // ---------- profile and display ----------
  const PROFILE_FIELDS = {
    preferredName: (v) => String(v || '').trim().slice(0, 60),
    workspace: (v) => (['education', 'corporate'].includes(v) ? v : undefined),
    language: (v) => (/^[a-z]{2}(-[A-Z]{2})?$/.test(v || '') ? v : undefined),
    subject: (v) => String(v || '').trim().slice(0, 60),
    writingHand: (v) => (['left', 'right'].includes(v) ? v : undefined),
    sharedDevice: (v) => !!v,
    saveDestination: (v) => (['device', 'google-drive', 'onedrive', 'organisation'].includes(v) ? v : undefined),
    onboardedAt: (v) => (v ? String(v).slice(0, 40) : undefined),
  };
  function updateProfile(user, input) {
    const current = json(user.profile);
    for (const [k, clean] of Object.entries(PROFILE_FIELDS)) {
      if (k in input) {
        const v = clean(input[k]);
        if (v !== undefined) current[k] = v;
      }
    }
    if (current.workspace && !workspacesFor(user, tenantOf(user.tenant_id)).includes(current.workspace)) {
      fail(403, 'workspace_not_granted', 'That workspace is not part of your access.');
    }
    db.prepare('UPDATE users SET profile = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(current), now(), user.id);
    return publicUser(userRow(user.id));
  }

  function saveDisplayProfile(user, key, data) {
    if (!/^[A-Za-z0-9:_.-]{4,120}$/.test(key || '')) fail(400, 'bad_key', 'Invalid display key.');
    const body = JSON.stringify(data || {});
    if (body.length > 8000) fail(413, 'too_large', 'Display profile too large.');
    db.prepare(`INSERT INTO display_profiles (user_id, display_key, data, updated_at) VALUES (?, ?, ?, ?)
                ON CONFLICT(user_id, display_key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`)
      .run(user.id, key, body, now());
    return { ok: true };
  }
  function getDisplayProfile(user, key) {
    const r = db.prepare('SELECT data FROM display_profiles WHERE user_id = ? AND display_key = ?').get(user.id, String(key));
    return r ? json(r.data, null) : null;
  }

  function auditLog(admin, limit = 100) {
    return db.prepare(`SELECT a.action, a.target_type targetType, a.target_id targetId, a.detail, a.at, u.display_name actor
                       FROM audit_events a LEFT JOIN users u ON u.id = a.actor_id
                       WHERE a.tenant_id = ? ORDER BY a.id DESC LIMIT ?`).all(admin.tenant_id, Math.min(500, limit))
      .map((r) => ({ ...r, detail: json(r.detail) }));
  }

  return {
    gates, audit, publicUser, userRow, tenantOf, bootstrapOwner, needsSetup, setUp,
    createSession, getSession, revokeSession, revokeUserSessions, bindSession,
    startEmail, verifyEmailCode, signInWithEmail, membershipsForEmail, selectMembership, membershipsForIdentity, linkIdentity,
    invitationInfo, acceptInvitation, activateOrgId, loginOrgId,
    mfaSetup, mfaEnable, mfaVerify,
    listMembers, createMember, resendInvitation, setMemberStatus, getMember, memberSummary, phoneOf, revokeSession,
    requestAccess, myRequests, listRequests, decideRequest,
    updateProfile, saveDisplayProfile, getDisplayProfile, auditLog,
  };
}
