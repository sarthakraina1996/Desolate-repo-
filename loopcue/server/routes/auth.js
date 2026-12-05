import {
  createSession,
  destroySession,
  verifyPassword,
  loginThrottle,
  hashPassword,
  checkPasswordStrength,
} from '../auth.js';
import { fail, str, getSettings, can, isSandbox, now } from '../core.js';
import { providerConfig } from '../services/messaging.js';

const PERM_LIST = [
  'hub',
  'clients.read',
  'clients.write',
  'screens.all',
  'publish.all',
  'billing.all',
  'plans',
  'studio',
  'screens.manage',
  'content',
  'publish',
  'publish.any',
  'approve',
  'billing.own',
  'users.manage',
  'modules',
];

export default function authRoutes(r, { db }) {
  r.post('/auth/login', (req, res) => {
    const email = str(req.body.email, { required: true, name: 'Email', max: 200 }).toLowerCase();
    const guard = loginThrottle(`${req.ip}:${email}`);
    const u = db.get('SELECT * FROM users WHERE email = ?', email);
    if (!u || !u.active || !verifyPassword(req.body.password || '', u.password_hash)) {
      guard.failed();
      fail(401, 'Email or password is incorrect');
    }
    if (u.access_expires_at && u.access_expires_at < new Date().toISOString())
      fail(403, 'Your event access has ended');
    guard.succeeded();
    db.run('UPDATE users SET last_login = ? WHERE id = ?', new Date().toISOString(), u.id);
    createSession(db, req, res, u.id);
    res.json({ ok: true });
  });

  r.post('/auth/logout', (req, res) => {
    destroySession(db, req, res);
    res.json({ ok: true });
  });

  // Signed-in user, what they may do, and app-wide facts the UI needs.
  r.get('/auth/me', (req, res) => {
    if (!req.user) return res.json({ user: null, sandbox: isSandbox() });
    const s = getSettings(db);
    res.json({
      user: req.user,
      perms: PERM_LIST.filter((p) => can(req.user, p)),
      sandbox: isSandbox(),
      serverTime: new Date(now(db)).toISOString(),
      clockOffsetMs: Number(
        db.value("SELECT value FROM settings WHERE key = 'clock_offset_ms'") || 0,
      ),
      company: s.companyName,
      payments: providerConfig().payments.provider,
    });
  });

  r.post('/auth/password', (req, res) => {
    if (!req.user) fail(401, 'Please sign in');
    const u = db.get('SELECT * FROM users WHERE id = ?', req.user.id);
    if (!verifyPassword(req.body.current || '', u.password_hash))
      fail(400, 'Current password is incorrect');
    checkPasswordStrength(req.body.password);
    db.run(
      'UPDATE users SET password_hash = ? WHERE id = ?',
      hashPassword(req.body.password),
      u.id,
    );
    res.json({ ok: true });
  });
}
