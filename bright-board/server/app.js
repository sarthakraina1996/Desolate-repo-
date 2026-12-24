// HTTP API and static client. Authorisation is enforced here for every route; the client only
// mirrors it. createApp() takes its dependencies so tests can run it against a temporary DB.
import express from 'express';
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import { createAccounts, AppError } from './services/accounts.js';
import { createOidc } from './services/oidc.js';
import { createStorage } from './services/storage.js';
import { createAdmin } from './services/admin.js';
import { createLive } from './services/live.js';
import { createRecordings } from './services/recordings.js';
import { createNotices } from './services/notices.js';
import { createStreams } from './services/streams.js';
import { createAttendance } from './services/attendance.js';
import { createAstra } from './services/astra.js';
import { createPrep } from './services/prep.js';
import { createPlans } from './services/plans.js';
import { createAssignments } from './services/assignments.js';
import { createSpeech, MAX_AUDIO } from './services/speech.js';
import { createConnectors } from './services/connectors.js';
import { createDrives, PIECE } from './services/drives.js';
import { createPrivacy } from './services/privacy.js';
import { createLicences } from './services/licence.js';
import { createDiagnostics } from './services/diagnostics.js';
import { createOperator } from './services/operator.js';
import { Readable } from 'node:stream';
import { can } from '../shared/roles.js';
import { MIME } from '../shared/package.js';
import { createMailer } from './mail.js';
import { safeEqual } from './security.js';
import { openDatabase, later } from './db.js';

const COOKIE = 'bb_session';

export function createApp({ config, db = openDatabase(path.join(config.dataDir, 'bright-board.db')), fetchImpl, astraProvider } = {}) {
  const mailer = createMailer(config, db);
  const accounts = createAccounts({ db, config, mailer });
  const oidc = createOidc({ config, db, accounts, fetchImpl });
  const storage = createStorage({ db, config, accounts });
  const admin = createAdmin({ db, config, accounts, mailer, storage });
  const live = createLive({ db, config, accounts, storage });
  const attendance = createAttendance({ db, config, accounts, live });
  const recordings = createRecordings({ db, config, accounts, live, mailer, storage });
  const notices = createNotices({ db, config, accounts, live, mailer, storage });
  const streams = createStreams({ db, config, accounts, live });
  const astra = createAstra({ db, config, accounts, storage, fetchImpl, provider: astraProvider });
  const drives = createDrives({ config, db, storage, can, audit: accounts.audit, fetchImpl });
  const speech = createSpeech(config.speech, { storage, fetchImpl });
  const plans = createPlans({ db, accounts, storage });
  const assignments = createAssignments({ db, config, accounts, storage });
  const prep = createPrep({ db, config, accounts, storage, live, attendance, astra });
  const connectors = createConnectors({ db, config, accounts, admin, live, attendance, fetchImpl });
  const privacy = createPrivacy({ db, config, accounts, storage, admin });
  privacy.onRecordingGone(recordings.gone);
  const licences = createLicences({ db, config, accounts, mailer });
  accounts.gates.add = licences.mayAdd; live.gates.plan = licences.mayPlan; storage.gates.store = licences.mayStore;
  const diagnostics = createDiagnostics({ db, config, live, mailer, storage });
  const operator = createOperator({ db, config, accounts, licences, diagnostics, mailer });
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');

  // ---------- security headers ----------
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': [
        "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:", "font-src 'self' data:", "media-src 'self' blob:",
        "worker-src 'self' blob:", "connect-src 'self' blob:", "frame-ancestors 'none'",
        "base-uri 'none'", "form-action 'self'", "object-src 'none'",
      ].join('; '),
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(self), microphone=(self), display-capture=(self), geolocation=()',
    });
    if (config.secureCookies) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });

  // Astra requests carry the text of the scope a person chose (a page, a pane or the board).
  app.use('/api/astra', express.json({ limit: '600kb' }));
  app.use('/api/prep/sessions/:id/review/draft', express.json({ limit: '600kb' }));
  app.use('/api/plans', express.json({ limit: '600kb' })); // it may hold a few small pictures
  app.use('/api', express.json({ limit: '64kb' }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // CSRF: state-changing calls must carry a header a cross-site form cannot set.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('x-bright-board') !== '1') {
      return res.status(403).json({ error: 'csrf', message: 'Missing client header.' });
    }
    next();
  });

  // ---------- request limits ----------
  // A whole school often shares one internet address, so a limit counts the person: the signed-in
  // account, or for sign-in the address together with the name being signed in to. An address as a
  // whole has two wider limits: requests, and refused requests (guessing across many names).
  const CROWD = 60, WRONG = 120;
  const buckets = new Map();
  let swept = Date.now();
  const count = (key, windowMs, add = 1) => {
    const t = Date.now();
    if (t - swept > 60_000) { swept = t; for (const [k, b] of buckets) if (t > b.reset) buckets.delete(k); }
    let b = buckets.get(key);
    if (!b || t > b.reset) buckets.set(key, b = { n: 0, reset: t + windowMs });
    b.n += add;
    return b.n;
  };
  const limit = (max, windowMs) => (req, res, next) => {
    const scale = config.auth.rateLimitScale, at = `${req.method} ${req.route.path}`;
    const over = (key, n) => count(key, windowMs) > n * scale;
    const no = () => res.status(429).json({ error: 'rate_limited', message: 'Too many attempts. Wait a minute and try again.' });
    if (req.user) return over(`${at} u:${req.user.id}`, max) ? no() : next();
    const b = req.body || {}, name = [b.email, b.orgCode, b.memberId].filter((x) => typeof x === 'string').join('|').trim().toLowerCase().slice(0, 200);
    const wrong = `${at} wrong ${req.ip}`;
    if (count(wrong, windowMs, 0) >= WRONG * scale || over(`${at} ip:${req.ip}`, max * CROWD) || (name && over(`${at} ${req.ip} ${name}`, max))) return no();
    res.on('finish', () => { if (res.statusCode >= 400 && res.statusCode < 500) count(wrong, windowMs); });
    return next();
  };

  // ---------- session cookie ----------
  const readCookie = (req) => {
    const m = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
    return m ? decodeURIComponent(m.slice(COOKIE.length + 1)) : null;
  };
  const setCookie = (res, token) => {
    res.append('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax${config.secureCookies ? '; Secure' : ''}; Max-Age=${config.auth.sessionHours * 3600}`);
  };
  const clearCookie = (res) => res.append('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  const deviceOf = (req) => req.get('x-bb-device') || null;

  app.use('/api', (req, res, next) => {
    req.session = accounts.getSession(readCookie(req));
    req.user = req.session?.user || null;
    // In a paused organisation people can sign in, open, download and delete their work. Nothing new.
    if (req.user && !/^(GET|HEAD|OPTIONS)$/.test(req.method) && !/^\/(auth|mfa|me|operator)\//.test(req.path)
      && !(req.method === 'DELETE' && /^\/(boards|plans|assignments|live\/recordings)\//.test(req.path)) && accounts.tenantOf(req.user.tenant_id).status !== 'active') {
      return res.status(403).json({ error: 'org_paused', message: 'Your organisation’s Bright Board is paused. You can open and download your work; changes are kept on this device.' });
    }
    next();
  });

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  const requireSession = (req, res, next) =>
    req.session ? next() : next(new AppError(401, 'signed_out', 'Sign in to continue.'));
  const requireUser = (req, res, next) =>
    req.user ? next() : next(new AppError(req.session ? 403 : 401, req.session ? 'no_membership' : 'signed_out', 'You do not have access yet.'));
  const adminNeeds = (p) => (/^\/api\/admin\/audit/.test(p) ? 'audit.view' : /^\/api\/admin\/(members|requests)/.test(p) ? 'members.manage' : /^\/api\/admin\/handover/.test(p) ? null : 'policy.manage');
  // Admin routes need the admin role, two-step verification set up, and verified this session.
  const requireAdmin = (req, res, next) => {
    if (!req.user) return next(new AppError(401, 'signed_out', 'Sign in to continue.'));
    if (req.user.role !== 'admin') return next(new AppError(403, 'not_admin', 'Only administrators can do this.'));
    if (!req.user.mfa_enabled_at) return next(new AppError(403, 'mfa_setup_required', 'Set up two-step verification first.'));
    if (!req.session.mfa_at) return next(new AppError(403, 'mfa_required', 'Confirm your two-step verification code.'));
    // An administrator can have some of the role switched off, like anyone else.
    const need = adminNeeds(req.route.path);
    if (need && !can(accounts.publicUser(req.user), need)) return next(new AppError(403, 'not_allowed', 'This part of administration is switched off for your account.'));
    next();
  };

  const atThisComputer = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  // The edition with no account, beside the full app: offered on a computer of its own.
  const deviceDist = path.join(config.root, 'client', 'dist-device');
  const hasDevice = config.desktop && fs.existsSync(path.join(deviceDist, 'index.html'));

  function meState(req) {
    const s = req.session;
    if (!s) return { state: 'signed-out', providers: oidc.list(), mail: mailer.on, desktop: config.desktop, setup: accounts.needsSetup(), device: hasDevice };
    if (!s.user) {
      const members = s.verified_email ? accounts.membershipsForEmail(s.verified_email) : [];
      const viaIdentity = s.identity_issuer ? accounts.membershipsForIdentity(s.identity_issuer, s.identity_subject) : [];
      const all = [...new Map([...members, ...viaIdentity].map((u) => [u.id, u])).values()];
      if (all.length > 1) {
        return { state: 'choose', memberships: all.map((u) => ({ id: u.id, org: accounts.tenantOf(u.tenant_id).name, role: u.role })) };
      }
      return { state: 'no-membership', verifiedEmail: s.verified_email, provider: s.provider, requests: accounts.myRequests(s) };
    }
    const user = accounts.publicUser(s.user);
    const shared = !!user.profile.sharedDevice;
    return {
      state: 'active',
      desktop: config.desktop,
      mail: mailer.on,
      user,
      logo: storage.settings(s.user.tenant_id).logo || null,
      ...(user.role === 'admin' && licences.on ? { licence: licences.state(s.user.tenant_id) } : {}),
      mfa: { required: user.role === 'admin', enabled: user.mfaEnabled, verified: !!s.mfa_at },
      // Previously verified personal devices may keep working offline until this time.
      offlineLeaseUntil: shared ? null : later(config.auth.offlineLeaseDays * 864e5),
      sessionExpiresAt: s.expires_at,
    };
  }

  // ---------- public and sign-in ----------
  app.get('/api/health', (req, res) => res.json({ ok: true, service: 'bright-board', version: config.version, mode: config.mode }));

  app.get('/api/me', (req, res) => res.json(meState(req)));

  // For the launcher on this computer, which made the key: is it our own server, and stop it.
  const launcher = (req, res, next) => (config.desktop && config.setupKey && atThisComputer(req) && safeEqual(String(req.get('x-bb-launcher') || ''), config.setupKey) ? next() : next(new AppError(404, 'not_found', 'No such endpoint.')));
  app.get('/api/desktop', launcher, (req, res) => res.json({ version: config.version, pid: process.pid }));
  app.post('/api/desktop/stop', launcher, (req, res) => { res.json({ ok: true }); res.on('finish', () => process.emit('SIGTERM')); });

  app.post('/api/setup', limit(10, 60_000), wrap(async (req, res) => {
    if (!atThisComputer(req)) throw new AppError(404, 'not_found', 'No such endpoint.');
    const s = await accounts.setUp({ ...req.body, deviceId: deviceOf(req) });
    setCookie(res, s.token);
    res.status(201).json({ ok: true });
  }));

  app.post('/api/auth/email/start', limit(10, 60_000), wrap(async (req, res) => {
    res.json(await accounts.startEmail(req.body?.email, { strangers: () => count(`strangers ${req.ip}`, 60_000) <= 20 * config.auth.rateLimitScale }));
  }));

  app.post('/api/auth/email/verify', limit(20, 60_000), wrap(async (req, res) => {
    const email = accounts.verifyEmailCode(req.body?.email, req.body?.code);
    // A provider sign-in waiting for mailbox proof (e.g. Microsoft, whose email claim we do not
    // trust) gains the verified address here: proof of both identities, in one session.
    if (req.session && !req.session.user_id && req.session.identity_issuer !== 'email') {
      db.prepare('UPDATE sessions SET verified_email = ? WHERE id = ?').run(email, req.session.id);
      return res.json({ ok: true, linked: true });
    }
    if (req.session) accounts.revokeSession(req.session.id);
    const s = accounts.signInWithEmail(email, deviceOf(req));
    setCookie(res, s.token);
    res.json({ ok: true });
  }));

  app.post('/api/auth/select', requireSession, wrap(async (req, res) => {
    res.json({ user: accounts.selectMembership(req.session, String(req.body?.userId || '')) });
  }));

  app.post('/api/auth/org/activate', limit(10, 60_000), wrap(async (req, res) => {
    const r = await accounts.activateOrgId({ ...req.body, deviceId: deviceOf(req) });
    setCookie(res, r.token);
    res.json({ ok: true });
  }));

  app.post('/api/auth/org/login', limit(10, 60_000), wrap(async (req, res) => {
    const r = await accounts.loginOrgId({ ...req.body, deviceId: deviceOf(req) });
    setCookie(res, r.token);
    res.json({ ok: true });
  }));

  app.get('/api/auth/oidc/:provider/start', limit(20, 60_000), wrap(async (req, res) => {
    const url = await oidc.start(req.params.provider, {
      invitationToken: typeof req.query.invite === 'string' ? req.query.invite : null,
      returnTo: req.query.return,
      deviceId: typeof req.query.device === 'string' ? req.query.device : null,
    });
    res.redirect(302, url);
  }));

  app.get('/api/auth/oidc/:provider/callback', limit(20, 60_000), async (req, res) => {
    try {
      const r = await oidc.callback(req.params.provider, req.query);
      setCookie(res, r.token);
      res.redirect(302, r.next);
    } catch (e) {
      const code = e instanceof AppError ? e.code : 'sign_in_failed';
      res.redirect(302, `/?signin_error=${encodeURIComponent(code)}`);
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    if (req.session) accounts.revokeSession(req.session.id);
    clearCookie(res);
    res.json({ ok: true });
  });

  // ---------- invitations and access requests ----------
  app.get('/api/invitations/:token', limit(30, 60_000), wrap(async (req, res) => {
    res.json(accounts.invitationInfo(req.params.token));
  }));
  app.post('/api/invitations/:token/accept', requireSession, limit(10, 60_000), wrap(async (req, res) => {
    res.json({ user: accounts.acceptInvitation(req.params.token, req.session) });
  }));
  app.post('/api/access-requests', requireSession, limit(5, 60_000), wrap(async (req, res) => {
    res.json(accounts.requestAccess(req.session, req.body || {}));
  }));

  // ---------- profile, displays and MFA ----------
  app.put('/api/me/profile', requireUser, wrap(async (req, res) => {
    res.json({ user: accounts.updateProfile(req.user, req.body || {}) });
  }));
  app.get('/api/me/displays/:key', requireUser, (req, res) => res.json({ profile: accounts.getDisplayProfile(req.user, req.params.key) }));
  app.put('/api/me/displays/:key', requireUser, wrap(async (req, res) => {
    res.json(accounts.saveDisplayProfile(req.user, req.params.key, req.body));
  }));
  app.post('/api/mfa/setup', requireUser, wrap(async (req, res) => res.json(accounts.mfaSetup(req.user))));
  app.post('/api/mfa/enable', requireUser, limit(10, 60_000), wrap(async (req, res) => res.json(accounts.mfaEnable(req.session, req.body?.code))));
  app.post('/api/mfa/verify', requireUser, limit(10, 60_000), wrap(async (req, res) => res.json(accounts.mfaVerify(req.session, req.body || {}))));

  // ---------- administration ----------
  app.get('/api/admin/members', requireAdmin, (req, res) => res.json({ members: accounts.listMembers(req.user, req.query.q || '') }));
  app.post('/api/admin/members', requireAdmin, wrap(async (req, res) => res.status(201).json(await admin.createMember(req.user, req.body || {}))));
  app.post('/api/admin/members/:id/resend', requireAdmin, wrap(async (req, res) => res.json({ member: await accounts.resendInvitation(req.user, req.params.id) })));
  app.get('/api/admin/members/:id/detail', requireAdmin, (req, res) => res.json(admin.memberDetail(req.user, req.params.id)));
  app.patch('/api/admin/members/:id', requireAdmin, (req, res) => res.json(admin.updateMember(req.user, req.params.id, req.body || {})));
  app.post('/api/admin/members/:id/reassign', requireAdmin, (req, res) => res.json(admin.reassignWork(req.user, req.params.id, req.body || {})));
  app.post('/api/admin/members/:id/sessions/revoke', requireAdmin, (req, res) => res.json(admin.revokeSessions(req.user, req.params.id, req.body || {})));
  app.post('/api/admin/members/:id/reset-access', requireAdmin, (req, res) => res.json(admin.resetAccess(req.user, req.params.id)));
  app.post('/api/admin/members/:id/reset-mfa', requireAdmin, (req, res) => res.json(admin.resetMfa(req.user, req.session, req.params.id)));
  // ---------- privacy ----------
  app.get('/api/me/privacy', requireUser, (req, res) => res.json(privacy.mine(req.user)));
  app.get('/api/me/export', requireUser, limit(6, 3_600_000), wrap((req, res) => privacy.exportMine(req.user, res)));
  app.get('/api/admin/privacy', requireAdmin, (req, res) => res.json(privacy.overview(req.user)));
  app.get('/api/admin/members/:id/export', requireAdmin, limit(30, 3_600_000), wrap((req, res) => privacy.exportFor(req.user, req.session, req.params.id, res)));
  app.post('/api/admin/members/:id/erase', requireAdmin, (req, res) => res.json(privacy.erase(req.user, req.session, req.params.id, req.body || {})));

  app.post('/api/admin/members/:id/:action', requireAdmin, wrap(async (req, res) => {
    res.json({ member: accounts.setMemberStatus(req.user, req.params.id, req.params.action) });
  }));
  app.put('/api/admin/phones', requireAdmin, (req, res) => res.json(notices.setPhones(req.user, req.body || {})));
  app.get('/api/admin/settings', requireAdmin, (req, res) => res.json(admin.getSettings(req.user)));
  app.put('/api/admin/settings', requireAdmin, (req, res) => res.json(admin.updateSettings(req.user, req.body || {})));
  app.get('/api/admin/handover', requireAdmin, (req, res) => res.json({ handover: admin.getHandover(req.user) }));
  app.post('/api/admin/handover', requireAdmin, wrap(async (req, res) => res.json({ handover: await admin.startHandover(req.user, req.session, req.body || {}) })));
  app.post('/api/admin/handover/accept', requireAdmin, (req, res) => res.json(admin.acceptHandover(req.user, req.session)));
  app.post('/api/admin/handover/cancel', requireAdmin, (req, res) => res.json(admin.cancelHandover(req.user)));
  // ---------- licence and server check ----------
  app.get('/api/admin/licence', requireAdmin, (req, res) => res.json(licences.state(req.user.tenant_id)));
  app.put('/api/admin/licence', requireAdmin, limit(20, 60_000), (req, res) => res.json(licences.install(req.user.tenant_id, req.body?.licence, req.user.id)));
  app.get('/api/admin/diagnostics', requireAdmin, (req, res) => res.json(diagnostics.forAdmin(req.user)));

  // ---------- platform operator: a key, not a member (services/operator.js) ----------
  const requireOperator = (req, res, next) => { try { operator.check(req.get('authorization')); next(); } catch (e) { next(e); } };
  app.get('/api/operator/overview', limit(60, 60_000), requireOperator, (req, res) => res.json(operator.overview()));
  app.post('/api/operator/organisations', limit(20, 60_000), requireOperator, wrap(async (req, res) => res.status(201).json(await operator.add(req.body || {}))));
  app.put('/api/operator/organisations/:id/licence', limit(20, 60_000), requireOperator, (req, res) => res.json(operator.licence(req.params.id, req.body?.licence)));
  app.post('/api/operator/organisations/:id/pause', limit(20, 60_000), requireOperator, (req, res) => res.json(operator.status(req.params.id, 'suspended', req.body?.reason)));
  app.post('/api/operator/organisations/:id/resume', limit(20, 60_000), requireOperator, (req, res) => res.json(operator.status(req.params.id, 'active')));

  app.get('/api/admin/requests', requireAdmin, (req, res) => res.json({ requests: accounts.listRequests(req.user) }));
  app.post('/api/admin/requests/:id/:decision', requireAdmin, wrap(async (req, res) => {
    if (!['approve', 'decline'].includes(req.params.decision)) throw new AppError(404, 'not_found', 'No such endpoint.');
    res.json(await accounts.decideRequest(req.user, req.params.id, { ...(req.body || {}), approve: req.params.decision === 'approve' }));
  }));
  app.get('/api/admin/audit/export', requireAdmin, (req, res) => {
    const { csv, rows } = admin.exportAudit(req.user, { from: req.query.from, to: req.query.to });
    const stamp = new Date().toISOString().slice(0, 10);
    res.set({ 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="audit-${stamp}.csv"`, 'cache-control': 'no-store', 'x-bb-rows': String(rows) });
    res.send('\uFEFF' + csv);
  });
  app.get('/api/admin/audit', requireAdmin, (req, res) => res.json({ events: accounts.auditLog(req.user, Number(req.query.limit) || 100) }));


  // ---------- live studio ----------
  app.get('/api/live/policy', requireUser, (req, res) => res.json(live.orgPolicy(req.user.tenant_id)));
  app.get('/api/live/sessions', requireUser, (req, res) => res.json({ sessions: live.list(req.user) }));
  // tell: { email } also tells the people it is for, on their start page and by email if asked.
  app.post('/api/live/sessions', requireUser, (req, res) => {
    const session = live.create(req.user, req.body || {});
    res.status(201).json({ session, ...(req.body?.tell ? { told: notices.tell(req.user, session.id, { kind: 'new', email: !!req.body.tell.email }) } : {}) });
  });
  app.get('/api/live/people', requireUser, (req, res) => res.json(notices.people(req.user)));
  app.get('/api/live/notices', requireUser, (req, res) => res.json(notices.mine(req.user)));
  app.post('/api/live/notices/:nid/seen', requireUser, (req, res) => res.json(notices.seen(req.user, req.params.nid)));
  app.get('/api/live/sessions/:id', requireUser, (req, res) => res.json({ session: live.get(req.user, req.params.id) }));
  app.patch('/api/live/sessions/:id', requireUser, (req, res) => {
    const session = live.update(req.user, req.params.id, req.body || {});
    res.json({ session, ...(req.body?.tell ? { told: notices.tell(req.user, session.id, { kind: 'changed', email: !!req.body.tell.email }) } : {}) });
  });
  app.get('/api/live/sessions/:id/told', requireUser, (req, res) => res.json(notices.state(req.user, req.params.id)));
  app.post('/api/live/sessions/:id/remind', requireUser, limit(6, 60_000), (req, res) => res.json(notices.tell(req.user, req.params.id, { kind: 'reminder', email: !!req.body?.email })));
  app.post('/api/live/sessions/:id/cancel', requireUser, (req, res) => {
    const session = live.cancel(req.user, req.params.id);
    res.json({ session, ...(req.body?.tell ? { told: notices.tell(req.user, session.id, { kind: 'cancelled', email: !!req.body.tell.email }) } : {}) });
  });
  app.get('/api/live/sessions/:id/contacts', requireUser, (req, res) => res.json(notices.contacts(req.user, req.params.id)));
  app.put('/api/live/sessions/:id/contacts/:userId', requireUser, (req, res) => res.json(notices.addPhone(req.user, req.params.id, req.params.userId, req.body || {})));

  // ---------- streaming to another place ----------
  app.get('/api/streams', requireUser, (req, res) => res.json(streams.overview(req.user)));
  app.post('/api/streams/places', requireUser, limit(10, 60_000), (req, res) => res.status(201).json(streams.addPlace(req.user, req.body || {})));
  app.delete('/api/streams/places/:pid', requireUser, (req, res) => res.json(streams.removePlace(req.user, req.params.pid)));
  app.post('/api/streams/start', requireUser, limit(20, 60_000), (req, res) => res.json(streams.start(req.user, req.body || {})));
  app.post('/api/live/sessions/:id/start', requireUser, (req, res) => res.json({ session: live.start(req.user, req.params.id) }));
  app.post('/api/live/sessions/:id/end', requireUser, (req, res) => res.json({ session: live.end(req.user, req.params.id) }));
  app.post('/api/live/sessions/:id/cohosts', requireUser, (req, res) => res.json({ session: live.setCohost(req.user, req.params.id, req.body || {}) }));
  app.post('/api/live/sessions/:id/links', requireUser, (req, res) => res.status(201).json(live.createLink(req.user, req.params.id, req.body || {})));
  app.post('/api/live/sessions/:id/links/:linkId/revoke', requireUser, (req, res) => res.json({ session: live.revokeLink(req.user, req.params.id, req.params.linkId) }));
  app.post('/api/live/sessions/:id/ticket', requireUser, limit(30, 60_000), (req, res) => res.json(live.memberTicket(req.user, req.params.id, deviceOf(req), { mode: req.body?.mode })));
  const sendExport = (res, x, name) => {
    res.set({ 'content-type': x.type, 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' });
    res.send(x.body);
  };
  const fmt = (q) => (q.format === 'xlsx' ? 'xlsx' : 'csv');
  app.get('/api/live/sessions/:id/attendance', requireUser, (req, res) => res.json(attendance.report(req.user, req.params.id)));
  app.post('/api/live/sessions/:id/attendance/corrections', requireUser, (req, res) => res.json(attendance.correct(req.user, req.params.id, req.body || {})));
  app.get('/api/live/sessions/:id/attendance/export', requireUser, (req, res) => sendExport(res, attendance.exportSession(req.user, req.params.id, fmt(req.query)), `attendance-${new Date().toISOString().slice(0, 10)}.${fmt(req.query)}`));
  app.get('/api/live/sessions/:id/checkin-code', requireUser, (req, res) => res.json(attendance.checkinCode(req.user, req.params.id)));
  app.post('/api/live/sessions/:id/checkin', requireUser, limit(20, 60_000), (req, res) => res.json(attendance.checkin(req.user, req.params.id, req.body || {}, deviceOf(req))));
  app.get('/api/live/attendance', requireUser, (req, res) => res.json(attendance.range(req.user, req.query)));
  app.get('/api/live/attendance/export', requireUser, (req, res) => sendExport(res, attendance.exportRange(req.user, req.query, fmt(req.query)), `attendance-${new Date().toISOString().slice(0, 10)}.${fmt(req.query)}`));
  app.get('/api/live/links/:token', limit(30, 60_000), (req, res) => res.json(live.linkInfo(req.params.token)));
  app.post('/api/live/links/:token/ticket', requireUser, limit(30, 60_000), (req, res) => res.json(live.linkTicket(req.user, req.params.token, deviceOf(req))));
  app.post('/api/live/links/:token/guest', limit(20, 60_000), (req, res) => res.json(live.guestTicket(req.params.token, req.body || {}, deviceOf(req))));

  // ---------- recordings and their delivery ----------
  const sendVideo = (res, f, download) => {
    res.set({ 'Content-Type': f.mime, 'Cache-Control': 'private, no-store', 'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${f.name}"` });
    res.sendFile(f.path, { acceptRanges: true, cacheControl: false, lastModified: false });
  };
  app.post('/api/live/sessions/:id/recordings', requireUser, limit(20, 60_000), wrap(async (req, res) => {
    const r = await recordings.save(req.user, req.params.id, req);
    res.status(r.duplicate ? 200 : 201).json(r);
  }));
  app.post('/api/live/recordings', requireUser, limit(20, 60_000), wrap(async (req, res) => {
    const r = await recordings.saveAlone(req.user, req);
    res.status(r.duplicate ? 200 : 201).json(r);
  }));
  app.get('/api/live/recordings', requireUser, (req, res) => res.json(recordings.listMine(req.user)));
  app.put('/api/live/recordings/:rid/audience', requireUser, (req, res) => res.json(recordings.setAudience(req.user, req.params.rid, req.body || {})));
  app.get('/api/live/sessions/:id/recordings', requireUser, (req, res) => res.json(recordings.list(req.user, req.params.id)));
  app.get('/api/live/recordings/:rid/file', requireUser, (req, res) => sendVideo(res, recordings.file(req.user, req.params.rid), req.query.download === '1'));
  app.delete('/api/live/recordings/:rid', requireUser, (req, res) => res.json(recordings.remove(req.user, req.params.rid)));
  app.post('/api/live/recordings/:rid/shares', requireUser, (req, res) => res.status(201).json(recordings.createShare(req.user, req.params.rid, req.body || {})));
  app.post('/api/live/shares/:sid/revoke', requireUser, (req, res) => res.json(recordings.revokeShare(req.user, req.params.sid)));
  app.get('/api/live/shares/:sid/preview', requireUser, (req, res) => res.json(recordings.preview(req.user, req.params.sid)));
  app.post('/api/live/shares/:sid/email', requireUser, limit(10, 60_000), wrap(async (req, res) => res.json(await recordings.email(req.user, req.params.sid, req.body || {}))));
  // ---------- Astra ----------
  // ---------- connections to other systems ----------
  app.get('/api/admin/connectors', requireAdmin, (req, res) => res.json(connectors.list(req.user)));
  app.post('/api/admin/connectors', requireAdmin, (req, res) => res.status(201).json(connectors.add(req.user, req.body || {})));
  app.delete('/api/admin/connectors/:id', requireAdmin, (req, res) => res.json(connectors.remove(req.user, req.params.id)));
  app.post('/api/admin/connectors/:id/pause', requireAdmin, (req, res) => res.json(connectors.pause(req.user, req.params.id, !!req.body?.on)));
  app.post('/api/admin/connectors/:id/test', requireAdmin, limit(20, 60_000), (req, res) => res.json(connectors.test(req.user, req.params.id)));
  for (const k of ['classes', 'preview', 'apply']) app.post(`/api/admin/connectors/:id/${k}`, requireAdmin, limit(20, 60_000), wrap(async (req, res) => res.json(await connectors[k](req.user, req.params.id, req.body || {}))));
  app.post('/api/admin/data-keys', requireAdmin, (req, res) => res.status(201).json(connectors.addKey(req.user, req.body || {})));
  app.delete('/api/admin/data-keys/:id', requireAdmin, (req, res) => res.json(connectors.removeKey(req.user, req.params.id)));
  app.get('/api/data/v1/attendance', limit(60, 60_000), (req, res) => res.json(connectors.dataAttendance(req.get('authorization'), req.query)));
  app.get('/api/data/v1/sessions', limit(60, 60_000), (req, res) => res.json(connectors.dataSessions(req.get('authorization'), req.query)));
  app.get('/api/me/calendar', requireUser, (req, res) => res.json(connectors.feedState(req.user)));
  app.post('/api/me/calendar', requireUser, limit(20, 60_000), (req, res) => res.status(201).json(connectors.makeFeed(req.user)));
  app.delete('/api/me/calendar', requireUser, (req, res) => res.json(connectors.removeFeed(req.user)));
  app.get('/api/calendar/:token.ics', limit(60, 60_000), (req, res) => res.type('text/calendar; charset=utf-8').send(connectors.feed(req.params.token)));

  // ---------- a person's own drive ----------
  const drive = (path, method, n, fn, ...mw) => app[method](`/api/drives/:drive${path}`, requireUser, limit(n, 60_000), ...mw, wrap(async (req, res) => res.json(await fn(req))));
  app.get('/api/drives', requireUser, (req, res) => res.json(drives.list(req.user)));
  app.post('/api/drives/:drive/connect', requireUser, limit(20, 60_000), (req, res) => res.json({ url: drives.start(req.user, req.params.drive, req.body?.returnTo) }));
  app.get('/api/drives/:drive/callback', limit(20, 60_000), wrap(async (req, res) => {
    const r = await drives.callback(req.user, req.params.drive, req.query);
    const q = new URLSearchParams({ drive: req.params.drive, ...(r.error ? { drive_error: r.error } : r.changed ? { drive_changed: '1' } : {}) });
    res.redirect(302, `${r.next}?${q}`);
  }));
  drive('/disconnect', 'post', 20, (req) => drives.disconnect(req.user, req.params.drive));
  drive('/files', 'get', 60, (req) => drives.files(req.user, req.params.drive));
  drive('/boards/:board', 'get', 120, (req) => drives.boardFile(req.user, req.params.drive, req.params.board));
  drive('/boards/:board/link', 'post', 60, (req) => drives.link(req.user, req.params.drive, String(req.body?.fileId || ''), req.params.board));
  drive('/uploads', 'post', 60, (req) => drives.begin(req.user, req.params.drive, req.body || {}));
  drive('/uploads/:id', 'get', 120, (req) => drives.progress(req.user, req.params.drive, req.params.id));
  drive('/uploads/:id', 'put', 600, (req) => drives.piece(req.user, req.params.drive, req.params.id, Number(req.query.offset), req.body), express.raw({ type: 'application/octet-stream', limit: PIECE }));
  app.get('/api/drives/:drive/files/:id', requireUser, limit(60, 60_000), wrap(async (req, res) => {
    const { file, response } = await drives.open(req.user, req.params.drive, req.params.id);
    res.set('Content-Type', 'application/octet-stream');
    if (file.size) res.set('Content-Length', String(file.size));
    Readable.fromWeb(response.body).on('error', () => res.destroy()).pipe(res);
  }));

  app.get('/api/voice/status', requireUser, wrap(async (req, res) => res.json(await speech.status(req.user))));
  app.post('/api/voice/transcribe', requireUser, limit(60, 60_000), express.raw({ type: 'audio/wav', limit: MAX_AUDIO }), wrap(async (req, res) => res.json(await speech.transcribe(req.user, req.body, { lang: String(req.query.lang || ''), words: decodeURIComponent(String(req.get('x-words') || '')) }))));
  app.get('/api/astra/status', requireUser, wrap(async (req, res) => res.json(await astra.status(req.user))));
  app.post('/api/astra/ask', requireUser, limit(30, 60_000), wrap(async (req, res) => res.json(await astra.ask(req.user, req.body || {}))));
  app.post('/api/astra/web/prepare', requireUser, limit(60, 60_000), (req, res) => res.json(astra.webPrepare(req.user, req.body || {})));
  app.post('/api/astra/web/search', requireUser, limit(10, 60_000), wrap(async (req, res) => res.json(await astra.webSearch(req.user, req.body || {}))));
  app.get('/api/astra/library', requireUser, (req, res) => res.json(astra.library.list(req.user)));
  app.get('/api/astra/library/:id', requireUser, (req, res) => res.json(astra.library.boardState(req.user, req.params.id)));
  // Reviewing a session and preparing the next one (hosts only).
  app.get('/api/prep/summary', requireUser, (req, res) => res.json(prep.summary(req.user)));
  app.get('/api/prep/sessions/:id/review', requireUser, wrap(async (req, res) => res.json(await prep.getReview(req.user, req.params.id))));
  app.put('/api/prep/sessions/:id/review', requireUser, limit(60, 60_000), (req, res) => res.json(prep.saveReview(req.user, req.params.id, req.body?.data)));
  app.post('/api/prep/sessions/:id/review/approve', requireUser, limit(30, 60_000), (req, res) => res.json(prep.approveReview(req.user, req.params.id)));
  app.post('/api/prep/sessions/:id/review/draft', requireUser, limit(10, 60_000), wrap(async (req, res) => res.json(await prep.draftReview(req.user, req.params.id, req.body || {}))));
  app.put('/api/prep/sessions/:id/outline', requireUser, limit(60, 60_000), (req, res) => res.json(prep.saveOutline(req.user, req.params.id, req.body || {})));
  app.patch('/api/prep/items/:id', requireUser, limit(60, 60_000), (req, res) => res.json(prep.updateItem(req.user, req.params.id, req.body || {})));
  app.post('/api/prep/sessions/:id/prepare', requireUser, limit(30, 60_000), wrap(async (req, res) => res.json(await prep.startPrep(req.user, req.params.id, req.body || {}))));
  app.get('/api/prep/drafts/:id', requireUser, wrap(async (req, res) => res.json(await prep.getPrep(req.user, req.params.id))));
  app.patch('/api/prep/drafts/:id', requireUser, limit(60, 60_000), wrap(async (req, res) => res.json(await prep.updatePrep(req.user, req.params.id, req.body || {}))));
  app.post('/api/prep/drafts/:id/approve', requireUser, limit(30, 60_000), wrap(async (req, res) => res.json(await prep.approvePrep(req.user, req.params.id))));
  app.put('/api/prep/drafts/:id/sections/:key', requireUser, limit(60, 60_000), wrap(async (req, res) => res.json(await prep.editSection(req.user, req.params.id, req.params.key, req.body || {}))));
  app.post('/api/prep/drafts/:id/sections/:key/generate', requireUser, limit(20, 60_000), wrap(async (req, res) => res.json(await prep.generateSection(req.user, req.params.id, req.params.key, req.body || {}))));
  const SECTION_STATUS = { approve: 'approved', skip: 'skipped', reopen: 'draft' };
  app.post('/api/prep/drafts/:id/sections/:key/:status', requireUser, limit(60, 60_000), wrap(async (req, res) => {
    const status = Object.hasOwn(SECTION_STATUS, req.params.status) ? SECTION_STATUS[req.params.status] : null;
    if (!status) return res.status(404).json({ error: 'not_found', message: 'Not found.' });
    res.json(await prep.setSectionStatus(req.user, req.params.id, req.params.key, status));
  }));
  app.put('/api/astra/library/:id', requireUser, limit(30, 60_000), (req, res) => res.json(astra.library.setIncluded(req.user, req.params.id, req.body?.include === true)));

  // Opening a shared link: signed-in members of the session, or anyone if the link allows it.
  app.get('/api/replay/:token', limit(60, 60_000), (req, res) => res.json(recordings.open(req.params.token, req.user)));
  app.get('/api/replay/:token/file', limit(600, 60_000), (req, res) => {
    const download = req.query.download === '1';
    sendVideo(res, recordings.openFile(req.params.token, req.user, { download }), download);
  });

  // ---------- lesson plans and agendas, for their owner ----------
  app.get('/api/plans', requireUser, (req, res) => res.json(plans.list(req.user, !!req.query.light)));
  app.get('/api/plans/:id', requireUser, limit(480, 60_000), (req, res) => res.json(plans.get(req.user, req.params.id)));
  app.put('/api/plans/:id', requireUser, limit(240, 60_000), (req, res) => res.json(plans.put(req.user, req.params.id, req.body || {})));
  app.delete('/api/plans/:id', requireUser, limit(120, 60_000), (req, res) => res.json(plans.remove(req.user, req.params.id)));

  // ---------- organisation storage (versioned boards) ----------
  const rawPackage = express.raw({ type: () => true, limit: `${config.storage.maxPackageMb}mb` });

  // ---------- work given to a class: giving and marking it, then doing it ----------
  const sendPackage = (res, file) => { res.set('Content-Type', MIME); res.sendFile(file); };
  const sentBytes = (req) => (Buffer.isBuffer(req.body) ? req.body : null);
  app.get('/api/assignments', requireUser, (req, res) => res.json(assignments.list(req.user)));
  app.get('/api/assignments/classes', requireUser, (req, res) => res.json(assignments.classes(req.user)));
  app.post('/api/assignments', requireUser, limit(60, 60_000), (req, res) => res.status(201).json(assignments.create(req.user, req.body || {})));
  app.get('/api/assignments/:id', requireUser, (req, res) => res.json(assignments.get(req.user, req.params.id)));
  app.patch('/api/assignments/:id', requireUser, limit(120, 60_000), (req, res) => res.json(assignments.change(req.user, req.params.id, req.body || {})));
  app.delete('/api/assignments/:id', requireUser, limit(60, 60_000), (req, res) => res.json(assignments.remove(req.user, req.params.id)));
  app.get('/api/assignments/:id/sheet', requireUser, (req, res) => sendPackage(res, assignments.sheet(req.user, req.params.id)));
  app.put('/api/assignments/:id/sheet', requireUser, limit(30, 60_000), rawPackage, wrap(async (req, res) => res.json(await assignments.putSheet(req.user, req.params.id, sentBytes(req)))));
  app.delete('/api/assignments/:id/sheet', requireUser, limit(30, 60_000), (req, res) => res.json(assignments.dropSheet(req.user, req.params.id)));
  app.get('/api/assignments/:id/work/:user', requireUser, (req, res) => res.json(assignments.work(req.user, req.params.id, req.params.user)));
  app.get('/api/assignments/:id/work/:user/files/:number', requireUser, (req, res) => sendPackage(res, assignments.file(req.user, req.params.id, req.params.user, req.params.number)));
  app.get('/api/assignments/:id/work/:user/marked', requireUser, (req, res) => sendPackage(res, assignments.marked(req.user, req.params.id, req.params.user)));
  app.put('/api/assignments/:id/work/:user/marked', requireUser, limit(60, 60_000), rawPackage, wrap(async (req, res) => res.json(await assignments.putMarked(req.user, req.params.id, req.params.user, req.query.number, sentBytes(req)))));
  app.delete('/api/assignments/:id/work/:user/marked', requireUser, limit(60, 60_000), (req, res) => res.json(assignments.dropMarked(req.user, req.params.id, req.params.user)));
  app.put('/api/assignments/:id/work/:user/mark', requireUser, limit(240, 60_000), (req, res) => res.json(assignments.saveMark(req.user, req.params.id, req.params.user, req.body || {})));
  app.post('/api/assignments/:id/work/:user/return', requireUser, limit(120, 60_000), (req, res) => res.json(assignments.giveBack(req.user, req.params.id, req.params.user, req.body || {})));
  app.get('/api/work', requireUser, (req, res) => res.json(assignments.listWork(req.user)));
  app.get('/api/work/:id', requireUser, (req, res) => res.json(assignments.one(req.user, req.params.id)));
  app.post('/api/work/:id/start', requireUser, limit(60, 60_000), (req, res) => res.json(assignments.start(req.user, req.params.id)));
  app.get('/api/work/:id/sheet', requireUser, (req, res) => sendPackage(res, assignments.mySheet(req.user, req.params.id)));
  app.put('/api/work/:id/board', requireUser, limit(20, 60_000), rawPackage, wrap(async (req, res) => res.json(await assignments.putBoard(req.user, req.params.id, sentBytes(req)))));
  app.post('/api/work/:id/hand-in', requireUser, limit(20, 60_000), (req, res) => res.json(assignments.hand(req.user, req.params.id, req.body || {})));
  app.get('/api/work/:id/files/:number', requireUser, (req, res) => sendPackage(res, assignments.myFile(req.user, req.params.id, req.params.number)));
  app.get('/api/work/:id/marked', requireUser, (req, res) => sendPackage(res, assignments.myMarked(req.user, req.params.id)));

  app.get('/api/boards', requireUser, (req, res) => res.json(storage.list(req.user)));
  app.post('/api/boards/compare', requireUser, (req, res) => res.json(storage.compare(req.user, req.body?.boards)));
  app.get('/api/boards/:id', requireUser, (req, res) => res.json(storage.get(req.user, req.params.id)));
  app.get('/api/boards/:id/versions/:version/package', requireUser, (req, res) => {
    const v = storage.readVersion(req.user, req.params.id, req.params.version);
    res.set({ 'Content-Type': MIME, 'x-bb-version': String(v.version), 'x-bb-sha256': v.sha256, 'x-bb-line': v.line });
    if (v.file) return res.sendFile(v.file);
    // A device that has the files already asks for the writing alone.
    if (req.get('x-bb-slim') === '1') return res.sendFile(v.slim);
    res.end(v.bytes());
  });
  app.put('/api/boards/:id/package', requireUser, rawPackage, wrap(async (req, res) => {
    const r = await storage.putVersion(req.user, req.params.id, {
      bytes: Buffer.isBuffer(req.body) ? req.body : null,
      baseVersion: req.get('x-bb-base-version'), opId: req.get('x-bb-op'), deviceId: deviceOf(req),
      line: req.get('x-bb-line'), same: req.get('x-bb-same') === '1',
    });
    res.status(r.duplicate ? 200 : 201).json(r);
  }));
  app.post('/api/boards/:id/restore', requireUser, (req, res) => res.json(storage.restore(req.user, req.params.id, req.body || {})));
  app.delete('/api/boards/:id', requireUser, (req, res) => res.json(storage.remove(req.user, req.params.id)));
  app.get('/api/boards/:id/grants', requireUser, (req, res) => res.json({ grants: storage.grants(req.user, req.params.id) }));
  app.post('/api/boards/:id/grants', requireUser, (req, res) => res.json(storage.grant(req.user, req.params.id, req.body || {})));

  // ---------- development mail catcher (never in production, loopback only) ----------
  if (!config.production && config.mail.transport === 'capture') {
    const loopback = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
    app.get('/api/dev/mailbox', (req, res) => {
      if (!loopback(req)) return res.status(404).end();
      const rows = db.prepare('SELECT id, to_address "to", subject, text_body text, created_at createdAt FROM mail_outbox ORDER BY created_at DESC LIMIT 50').all();
      res.json({ transport: 'capture', messages: rows });
    });
  }

  app.use('/api', (req, res) => res.status(404).json({ error: 'not_found', message: 'No such endpoint.' }));

  // ---------- on-device text recognition files (tesseract.js) ----------
  // A fixed list of files from installed packages, so the browser never fetches them elsewhere.
  const nm = path.join(config.root, 'node_modules');
  const OCR_FILES = {
    'worker.min.js': path.join(nm, 'tesseract.js', 'dist', 'worker.min.js'),
    'lang/eng.traineddata.gz': path.join(nm, '@tesseract.js-data', 'eng', '4.0.0_best_int', 'eng.traineddata.gz'),
    'lang/hin.traineddata.gz': path.join(nm, '@tesseract.js-data', 'hin', '4.0.0_best_int', 'hin.traineddata.gz'),
  };
  for (const f of ['tesseract-core', 'tesseract-core-simd', 'tesseract-core-lstm', 'tesseract-core-simd-lstm', 'tesseract-core-relaxedsimd', 'tesseract-core-relaxedsimd-lstm']) {
    OCR_FILES[`core/${f}.wasm.js`] = path.join(nm, 'tesseract.js-core', `${f}.wasm.js`);
    OCR_FILES[`core/${f}.js`] = path.join(nm, 'tesseract.js-core', `${f}.js`);
    OCR_FILES[`core/${f}.wasm`] = path.join(nm, 'tesseract.js-core', `${f}.wasm`);
  }
  app.get(/^\/ocr\/(.+)$/, (req, res) => {
    const file = OCR_FILES[req.params[0]];
    if (!file || !fs.existsSync(file)) return res.status(404).end();
    res.set('Cache-Control', 'public, max-age=604800');
    res.type(file.endsWith('.wasm') ? 'application/wasm' : file.endsWith('.gz') ? 'application/octet-stream' : 'text/javascript');
    res.sendFile(file);
  });

  // ---------- client ----------
  if (hasDevice) app.use('/device', express.static(deviceDist, { setHeaders: (res) => res.set('Cache-Control', 'no-cache') }));
  const dist = path.join(config.root, 'client', 'dist');
  if (fs.existsSync(dist)) {
    // Scripts and styles go out compressed where the build left a smaller copy.
    const small = new Map();
    for (const f of fs.existsSync(path.join(dist, 'assets')) ? fs.readdirSync(path.join(dist, 'assets')) : []) {
      const m = /^(.+)\.(br|gz)$/.exec(f);
      if (m) small.set(m[1], { ...small.get(m[1]), [m[2]]: path.join(dist, 'assets', f) });
    }
    app.get('/assets/:file', (req, res, next) => {
      const s = small.get(req.params.file), how = s && (req.acceptsEncodings('br') && s.br ? 'br' : req.acceptsEncodings('gzip') && s.gz ? 'gz' : null);
      if (!how) return next();
      res.set({ 'Content-Encoding': how === 'br' ? 'br' : 'gzip', Vary: 'Accept-Encoding', 'Cache-Control': 'public, max-age=31536000, immutable' });
      return res.type(path.extname(req.params.file)).sendFile(s[how]);
    });
    app.use(express.static(dist, {
      index: false,
      setHeaders: (res, file) => {
        if (file.endsWith('sw.js') || file.endsWith('.webmanifest')) res.set('Cache-Control', 'no-cache');
        else if (file.includes(`${path.sep}assets${path.sep}`)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
      },
    }));
    app.get(/^\/(?!api\/).*/, (req, res) => {
      res.set('Cache-Control', 'no-cache');
      res.sendFile(path.join(dist, 'index.html'));
    });
  }

  // ---------- errors ----------
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof AppError) return res.status(err.status).json({ ...err.extra, error: err.code, message: err.message });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'too_large', message: 'Request too large.' });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'bad_json', message: 'Malformed request.' });
    diagnostics.failed(req, err);
    // Log the error kind only: no request bodies, tokens or content.
    console.error(`[bright-board] ${req.method} ${req.path}: ${err?.name || 'Error'}: ${err?.message}`);
    res.status(500).json({ error: 'server_error', message: 'Something went wrong. Try again.' });
  });

  // Live rooms use WebSockets on the same port. listen() is wrapped so every caller (the server,
  // tests, browser checks) gets the upgrade handler, and closing the server ends open rooms.
  app.listen = function listen(...args) {
    const { tls } = config, read = (f) => (f ? fs.readFileSync(f) : undefined);
    const server = tls ? https.createServer({ pfx: read(tls.pfx), cert: read(tls.cert), key: read(tls.key), passphrase: tls.passphrase, minVersion: 'TLSv1.2' }, this) : http.createServer(this);
    server.on('upgrade', (req, socket, head) => { if (!streams.handleUpgrade(req, socket, head)) live.handleUpgrade(req, socket, head); });
    const close = server.close.bind(server);
    server.close = (cb) => { streams.close(); live.closeAll(); privacy.close(); licences.close(); diagnostics.close(); return close(cb); };
    return server.listen(...args);
  };

  app.locals = { ...app.locals, db, accounts, oidc, storage, admin, live, attendance, recordings, notices, streams, astra, prep, drives, connectors, privacy, licences, diagnostics, operator, mailer, config };
  return app;
}
