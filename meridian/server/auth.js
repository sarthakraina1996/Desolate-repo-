// Passwords (scrypt), cookie sessions, roles and CSRF protection.
import crypto from 'node:crypto';
import { get, run } from './db.js';

const SESSION_DAYS = 14;
export const COOKIE = 'meridian_session';

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(pw, stored) {
  const [, saltHex, hashHex] = String(stored).split('$');
  if (!saltHex || !hashHex) return false;
  const hash = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), 64);
  return crypto.timingSafeEqual(hash, Buffer.from(hashHex, 'hex'));
}

// At least 10 characters with a letter and a digit.
export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 10) return 'Use at least 10 characters.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Use letters and at least one number.';
  return null;
}

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = new Date();
  const exp = new Date(now.getTime() + SESSION_DAYS * 86400000);
  run('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', sha(token), userId, now.toISOString(), exp.toISOString());
  run("UPDATE users SET last_login = datetime('now') WHERE id = ?", userId);
  return { token, expires: exp };
}

export function destroySession(token) {
  if (token) run('DELETE FROM sessions WHERE token_hash = ?', sha(token));
}

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

export const sessionToken = (req) => readCookie(req, COOKIE);

export function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    maxAge: SESSION_DAYS * 86400000,
    path: '/',
  };
}

// Attaches req.user when the session cookie is valid.
export function loadUser(req, _res, next) {
  const token = sessionToken(req);
  if (token) {
    const row = get(
      `SELECT u.id, u.name, u.email, u.title, u.role, u.must_change FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ?`,
      sha(token), new Date().toISOString(),
    );
    if (row) req.user = row;
  }
  next();
}

export function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please sign in.' });
  next();
}

const RANK = { viewer: 1, executive: 2, owner: 3 };
export const canWrite = (user) => RANK[user?.role] >= RANK.executive;

// Allows the request only for the given role or a more senior one.
export const requireRole = (role) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Please sign in.' });
  if (RANK[req.user.role] < RANK[role]) return res.status(403).json({ error: 'Your role cannot do this.' });
  next();
};

// State-changing requests must carry a header a cross-site form cannot send.
export function csrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-requested-with') !== 'meridian') return res.status(403).json({ error: 'Missing request header.' });
  next();
}

// Throttles repeated failed sign-ins per email + IP.
const failures = new Map();
export function tooManyFailures(key) {
  const f = failures.get(key);
  return f && f.count >= 5 && Date.now() - f.at < 10 * 60000;
}
export function noteFailure(key) {
  const f = failures.get(key);
  failures.set(key, { count: f && Date.now() - f.at < 10 * 60000 ? f.count + 1 : 1, at: Date.now() });
}
export const clearFailures = (key) => failures.delete(key);
