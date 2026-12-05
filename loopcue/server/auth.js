// Passwords (scrypt), cookie sessions for people, bearer tokens for display players.
import crypto from 'node:crypto';
import { fail, ROLE_LABELS, isStaff } from './core.js';

const COOKIE = 'loopcue_session';
const SESSION_DAYS = 14;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
export function verifyPassword(password, stored) {
  const [alg, saltHex, hashHex] = String(stored).split('$');
  if (alg !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(String(password), Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}
export function checkPasswordStrength(pw) {
  if (typeof pw !== 'string' || pw.length < 8) fail(400, 'Password must be at least 8 characters');
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw))
    fail(400, 'Password must contain letters and numbers');
}
export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 24) => crypto.randomBytes(bytes).toString('base64url');

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function cookieOptions(req) {
  const secure = process.env.COOKIE_SECURE === 'true' || req.secure;
  return `Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

export function createSession(db, req, res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const until = Date.now() + SESSION_DAYS * 86400000;
  db.run(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
    sha256(token),
    userId,
    new Date(until).toISOString(),
  );
  db.run('DELETE FROM sessions WHERE expires_at < ?', new Date().toISOString());
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${token}; ${cookieOptions(req)}; Max-Age=${SESSION_DAYS * 86400}`,
  );
}
export function destroySession(db, req, res) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) db.run('DELETE FROM sessions WHERE token_hash = ?', sha256(token));
  res.setHeader('Set-Cookie', `${COOKIE}=; ${cookieOptions(req)}; Max-Age=0`);
}

// req.user for a signed-in person. Event organisers lose access when their window closes.
export function loadUser(db, userId) {
  const u = db.get(
    `SELECT u.*, o.name AS org_name, o.timezone AS org_timezone FROM users u LEFT JOIN orgs o ON o.id = u.org_id WHERE u.id = ?`,
    userId,
  );
  if (!u || !u.active) return null;
  if (u.access_expires_at && u.access_expires_at < new Date().toISOString()) return null;
  const contact = u.org_id
    ? db.get('SELECT id FROM billing_contacts WHERE user_id = ?', u.id)
    : null;
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    roleLabel: ROLE_LABELS[u.role],
    orgId: u.org_id,
    orgName: u.org_name || 'BrainADZ Live',
    timezone: u.org_timezone || 'Asia/Kolkata',
    staff: isStaff(u),
    contactId: contact?.id || null,
    branchIds: db
      .all('SELECT branch_id FROM user_branches WHERE user_id = ?', u.id)
      .map((r) => r.branch_id),
    accessExpiresAt: u.access_expires_at,
  };
}

export function sessionMiddleware(db) {
  return (req, _res, next) => {
    const token = parseCookies(req.headers.cookie)[COOKIE];
    if (token) {
      const s = db.get(
        'SELECT user_id, expires_at FROM sessions WHERE token_hash = ?',
        sha256(token),
      );
      if (s && s.expires_at > new Date().toISOString()) req.user = loadUser(db, s.user_id);
    }
    next();
  };
}

// Simple brute-force guard for sign-in: 8 failures per key in 15 minutes.
const attempts = new Map();
export function loginThrottle(key) {
  const t = Date.now();
  const rec = attempts.get(key) || { count: 0, first: t };
  if (t - rec.first > 15 * 60000) Object.assign(rec, { count: 0, first: t });
  if (rec.count >= 8) fail(429, 'Too many sign-in attempts. Try again in 15 minutes.');
  return {
    failed: () => attempts.set(key, { ...rec, count: rec.count + 1 }),
    succeeded: () => attempts.delete(key),
  };
}
