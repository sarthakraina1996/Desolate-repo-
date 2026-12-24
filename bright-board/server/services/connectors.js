// Connections to other systems, set up by an administrator:
//   OneRoster and Moodle  read class lists; people are created or moved only after a preview
//   webhook               signed notices when a session is scheduled or ends
//   data keys             read-only attendance and session lists for another system to fetch
//   calendar feed         each person's own sessions, at a private address they can replace
// Nothing here writes marks, passwords or roles into another system, and a class list can never
// make someone an administrator or remove anyone.
import crypto from 'node:crypto';
import { now, later } from '../db.js';
import { randomId, randomToken, keyedHash, seal, unseal } from '../security.js';
import { can } from '../../shared/roles.js';
import { calendar } from '../../shared/ics.js';
import { checkUrl, createSafeFetch } from '../net-guard.js';
import { AppError } from './accounts.js';

const fail = (status, code, msg) => { throw new AppError(status, code, msg); };
const json = (s, d) => { try { return JSON.parse(s ?? ''); } catch { return d; } };
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export const EVENTS = { 'session.scheduled': 'A session is scheduled', 'session.ended': 'A session ends' };
const RETRY_MIN = [1, 5, 30, 120, 720];
const MAX_PEOPLE = 500, MAX_CLASSES = 20;
const KINDS = { oneroster: 'OneRoster', moodle: 'Moodle', webhook: 'Webhook' };

// ---------- class-list sources, each reduced to: classes(), people(classId) ----------
class SourceError extends Error {}
async function readJson(r, what) {
  if (r.status === 401 || r.status === 403) throw new SourceError(`${what} did not accept the sign-in details.`);
  if (r.status === 404) throw new SourceError(`${what} was not found at that address.`);
  if (!r.ok) throw new SourceError(`${what} answered with an error (${r.status}).`);
  const d = await r.json().catch(() => null);
  if (!d || typeof d !== 'object') throw new SourceError(`${what} did not answer in the expected form. Check the address.`);
  return d;
}
function oneroster(cfg, secret, go) {
  const base = cfg.url.replace(/\/+$/, '');
  const v = /v1p2$/.test(base) ? 'v1p2' : 'v1p1';
  let token;
  const signIn = async () => {
    const r = await go(cfg.tokenUrl, { method: 'POST', headers: { authorization: `Basic ${Buffer.from(`${encodeURIComponent(cfg.clientId)}:${encodeURIComponent(secret)}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({ grant_type: 'client_credentials', scope: `https://purl.imsglobal.org/spec/or/${v}/scope/roster-core.readonly` }) });
    token = (await readJson(r, 'The sign-in service')).access_token;
    if (!token) throw new SourceError('The sign-in service gave no access.');
  };
  async function all(path, key, max) {
    if (!token) await signIn();
    const out = [];
    for (let offset = 0; offset < max; offset += 100) {
      const d = await readJson(await go(`${base}${path}${path.includes('?') ? '&' : '?'}limit=100&offset=${offset}`, { headers: { authorization: `Bearer ${token}`, accept: 'application/json' } }), 'The class-list service');
      const page = Array.isArray(d[key]) ? d[key] : [];
      out.push(...page);
      if (page.length < 100) break;
    }
    return out.filter((x) => x && x.status !== 'tobedeleted');
  }
  const person = (role) => (u) => ({ externalId: String(u.sourcedId), name: [u.preferredFirstName || u.givenName, u.preferredLastName || u.familyName].filter(Boolean).join(' '), email: u.email || null, idHint: u.identifier || u.username, role, off: u.enabledUser === false || u.enabledUser === 'false' });
  return {
    classes: async () => (await all('/classes', 'classes', 2000)).map((c) => ({ id: String(c.sourcedId), name: c.title || c.classCode, code: c.classCode || '' })),
    async people(id) {
      const p = `/classes/${encodeURIComponent(id)}`;
      return [...(await all(`${p}/teachers`, 'users', 200)).map(person('teacher')), ...(await all(`${p}/students`, 'users', 1000)).map(person('student'))];
    },
  };
}
function moodle(cfg, secret, go) {
  const call = async (fn, params = {}) => {
    const d = await readJson(await go(`${cfg.url.replace(/\/+$/, '')}/webservice/rest/server.php`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ wstoken: secret, wsfunction: fn, moodlewsrestformat: 'json', ...params }) }), 'Moodle');
    if (d.exception) throw new SourceError(/token/i.test(d.errorcode || '') ? 'Moodle did not accept the token.' : `Moodle refused: ${clean(d.message, 160)}`);
    return Array.isArray(d) ? d : [];
  };
  return {
    classes: async () => (await call('core_course_get_courses')).filter((c) => c.id !== 1).map((c) => ({ id: String(c.id), name: c.fullname, code: c.shortname || '' })), // course 1 is the site itself
    async people(id) {
      return (await call('core_enrol_get_enrolled_users', { courseid: id })).map((u) => {
        const roles = (u.roles || []).map((r) => r.shortname);
        return { externalId: String(u.id), name: u.fullname, email: u.email || null, idHint: u.idnumber || u.username || `moodle-${u.id}`, role: roles.some((r) => /teacher/.test(r)) ? 'teacher' : 'student', off: !!u.suspended };
      });
    },
  };
}
const SOURCES = { oneroster, moodle };

export function createConnectors({ db, config, accounts, admin, live, attendance, fetchImpl }) {
  const { audit, userRow, publicUser, tenantOf } = accounts;
  const allowPrivate = !!config.connectors?.allowPrivate;
  const send = fetchImpl || createSafeFetch({ allowPrivate });
  const H = (v) => keyedHash(config.secret, v);
  const url = (v, field = 'address') => { try { return checkUrl(v, { allowPrivate }).toString(); } catch (e) { return fail(400, 'bad_url', `${field === 'address' ? '' : `${field}: `}${e.message}`); } };
  const go = (u, o) => { checkUrl(u, { allowPrivate }); return send(u, { signal: AbortSignal.timeout(20_000), redirect: 'manual', ...o }); };

  const row = (u, id) => db.prepare('SELECT * FROM connectors WHERE id = ? AND tenant_id = ?').get(String(id), u.tenant_id) || fail(404, 'not_found', 'No such connection.');
  function out(c) {
    const cfg = json(c.config, {});
    return { id: c.id, kind: c.kind, name: c.name, url: cfg.url, tokenUrl: cfg.tokenUrl, clientId: cfg.clientId, events: cfg.events, attendance: cfg.attendance, paused: !!c.paused, lastAt: c.last_at, lastOk: c.last_ok === null ? null : !!c.last_ok, lastNote: c.last_note,
      deliveries: c.kind === 'webhook' ? db.prepare('SELECT id, event, state, attempts, note, created_at createdAt FROM webhook_deliveries WHERE connector_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 8').all(c.id) : undefined };
  }
  const note = (id, ok, text) => db.prepare('UPDATE connectors SET last_at = ?, last_ok = ?, last_note = ? WHERE id = ?').run(now(), ok ? 1 : 0, clean(text, 200), id);

  function list(u) {
    return {
      connectors: db.prepare('SELECT * FROM connectors WHERE tenant_id = ? ORDER BY created_at').all(u.tenant_id).map(out),
      keys: db.prepare('SELECT id, name, created_at createdAt, expires_at expiresAt, last_used_at lastUsedAt FROM data_keys WHERE tenant_id = ? AND revoked_at IS NULL ORDER BY created_at').all(u.tenant_id),
      events: EVENTS, dataUrl: `${config.publicUrl}/api/data/v1`,
    };
  }

  function add(u, { kind, name, url: address, tokenUrl, clientId, secret, events, attendance: withAttendance } = {}) {
    if (!KINDS[kind]) fail(400, 'bad_kind', 'Choose what to connect.');
    if (db.prepare('SELECT COUNT(*) n FROM connectors WHERE tenant_id = ?').get(u.tenant_id).n >= 20) fail(409, 'too_many', 'Remove a connection before adding another.');
    const cfg = { url: url(address) };
    let shown;
    if (kind === 'oneroster') {
      cfg.url = cfg.url.replace(/\/+$/, '');
      if (!/\/v1p[12]$/.test(cfg.url)) fail(400, 'bad_url', 'The OneRoster address ends in /v1p1 or /v1p2. Your learning system’s OneRoster settings show it.');
      cfg.tokenUrl = url(tokenUrl, 'Sign-in address'); cfg.clientId = clean(clientId, 200);
      if (!cfg.clientId) fail(400, 'bad_client', 'Enter the client ID.');
    }
    if (kind === 'webhook') {
      cfg.events = Object.keys(EVENTS).filter((e) => (events || []).includes(e));
      if (!cfg.events.length) fail(400, 'bad_events', 'Choose at least one event.');
      cfg.attendance = !!withAttendance;
      secret = shown = `whsec_${crypto.randomBytes(24).toString('base64')}`;
    }
    secret = String(secret || '').trim();
    if (!secret || secret.length > 2000) fail(400, 'bad_secret', kind === 'moodle' ? 'Enter the web service token.' : 'Enter the client secret.');
    const id = randomId();
    db.prepare('INSERT INTO connectors (id, tenant_id, kind, name, config, secret_sealed, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, u.tenant_id, kind, clean(name, 60) || KINDS[kind], JSON.stringify(cfg), seal(config.secret, secret), u.id, now());
    audit({ tenantId: u.tenant_id, actorId: u.id, action: 'connector.added', targetType: 'connector', targetId: id, detail: { kind, host: new URL(cfg.url).host } });
    // The signing secret is shown once, to be pasted into the other system.
    return { connector: out(row(u, id)), signingSecret: shown };
  }
  function pause(u, id, on) { const c = row(u, id); db.prepare('UPDATE connectors SET paused = ? WHERE id = ?').run(on ? 1 : 0, c.id); audit({ tenantId: u.tenant_id, actorId: u.id, action: on ? 'connector.paused' : 'connector.resumed', targetType: 'connector', targetId: c.id }); return { connector: out(row(u, id)) }; }
  function remove(u, id) { const c = row(u, id); db.prepare('DELETE FROM connectors WHERE id = ?').run(c.id); audit({ tenantId: u.tenant_id, actorId: u.id, action: 'connector.removed', targetType: 'connector', targetId: c.id, detail: { kind: c.kind } }); return { ok: true }; }

  // ---------- class lists ----------
  async function withSource(u, id, fn) {
    const c = row(u, id), make = SOURCES[c.kind];
    if (!make) fail(400, 'bad_kind', 'This connection has no class lists.');
    if (c.paused) fail(409, 'paused', 'This connection is paused.');
    try { return await fn(make(json(c.config, {}), unseal(config.secret, c.secret_sealed), go), c); }
    catch (e) {
      if (e instanceof AppError) throw e;
      const text = e instanceof SourceError ? e.message : `${c.name} is not answering.`;
      note(c.id, false, text);
      return fail(502, 'source_failed', text);
    }
  }
  const classes = (u, id) => withSource(u, id, async (src, c) => {
    const l = (await src.classes()).filter((x) => x.id && x.name).map((x) => ({ id: x.id, name: clean(x.name, 120), code: clean(x.code, 60) })).sort((a, b) => a.name.localeCompare(b.name));
    note(c.id, true, `${l.length} classes found`);
    return { classes: l };
  });
  const memberId = (hint, ext) => { const s = String(hint || '').split('@')[0].replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[^A-Za-z0-9]+/, '').slice(0, 40); return s.length >= 2 ? s : `id-${String(ext).replace(/[^A-Za-z0-9]/g, '').slice(-30)}`; };

  // Works out what a class list would change. Nothing is changed here.
  async function compare(u, src, c, picked) {
    if (!Array.isArray(picked) || !picked.length || picked.length > MAX_CLASSES) fail(400, 'bad_classes', `Choose 1 to ${MAX_CLASSES} classes.`);
    const people = new Map();
    for (const p of picked) {
      const group = clean(p?.group, 60);
      if (!group) fail(400, 'bad_group', 'Each class needs a name in Bright Board.');
      for (const x of await src.people(String(p.id))) {
        const had = people.get(x.externalId);
        // One class per person here: the first chosen wins, and the preview says so.
        if (had) { if (had.group !== group) had.also = true; if (x.role === 'teacher') had.role = 'teacher'; } else people.set(x.externalId, { ...x, name: clean(x.name, 80), group });
      }
    }
    if (people.size > MAX_PEOPLE) fail(400, 'too_many', `That is ${people.size} people. Choose classes with up to ${MAX_PEOPLE} in all.`);
    const taken = new Set();
    return [...people.values()].map((x) => {
      const link = db.prepare('SELECT user_id FROM connector_people WHERE connector_id = ? AND external_id = ?').get(c.id, x.externalId);
      const mid = memberId(x.idHint, x.externalId), email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email || '') ? x.email.toLowerCase() : null;
      const live1 = (r) => (r && r.status !== 'cancelled' ? r : null);
      const by = (sql, v) => db.prepare(`SELECT * FROM users WHERE tenant_id = ? AND ${sql} = ? AND status <> 'cancelled'`).get(u.tenant_id, v);
      const user = live1(link && userRow(link.user_id)) || (email && by('email', email)) || null;
      const base = { externalId: x.externalId, name: x.name, email, role: x.role, group: x.group, also: !!x.also, memberId: user?.member_id || mid };
      if (user?.role === 'admin') return { ...base, action: 'skip', why: 'An administrator is never changed by a class list' };
      if (user) return (user.group_name || '') === x.group ? { ...base, action: 'same', userId: user.id } : x.role === 'teacher' && user.group_name ? { ...base, action: 'same', userId: user.id } : { ...base, action: 'move', userId: user.id, from: user.group_name || null };
      if (x.off) return { ...base, action: 'skip', why: 'Turned off in the other system' };
      if (!x.name) return { ...base, action: 'skip', why: 'No name in the other system' };
      // The same ID without a shared email could be somebody else, so a person decides.
      if (by('member_id', mid)) return { ...base, action: 'skip', why: `ID ${mid} already belongs to someone here` };
      if (taken.has(mid.toLowerCase()) || (email && taken.has(email))) return { ...base, action: 'skip', why: 'Listed twice with the same ID or email' };
      taken.add(mid.toLowerCase()); if (email) taken.add(email);
      return { ...base, action: 'create' };
    }).sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
  }
  const preview = (u, id, { classes: picked } = {}) => withSource(u, id, async (src, c) => {
    const people = await compare(u, src, c, picked);
    const seen = new Set(people.map((p) => p.userId).filter(Boolean)), groups = new Set(picked.map((p) => clean(p.group, 60).toLowerCase()));
    // People this connection brought in before who are no longer on the chosen lists: only told.
    const gone = db.prepare('SELECT u.* FROM connector_people p JOIN users u ON u.id = p.user_id WHERE p.connector_id = ?').all(c.id).filter((x) => x.status !== 'cancelled' && !seen.has(x.id) && groups.has((x.group_name || '').toLowerCase())).map((x) => ({ name: x.display_name, memberId: x.member_id, group: x.group_name }));
    return { people, gone };
  });
  // The list is read and compared again, so only what is true now, and was ticked, is applied.
  const apply = (u, id, { classes: picked, people: ticked } = {}) => withSource(u, id, async (src, c) => {
    if (!Array.isArray(ticked) || !ticked.length) fail(400, 'nothing', 'Tick the people to bring in.');
    const want = new Set(ticked.map(String)), results = [];
    const kind = tenantOf(u.tenant_id).kind;
    for (const p of (await compare(u, src, c, picked)).filter((x) => want.has(x.externalId))) {
      const r = { externalId: p.externalId, name: p.name, group: p.group, action: p.action };
      try {
        let uid = p.userId;
        if (p.action === 'create') { const m = await admin.createMember(u, { displayName: p.name, memberId: p.memberId, email: p.email, role: p.role, group: p.group, workspace: kind === 'corporate' ? 'corporate' : 'education' }); uid = m.member.id; r.activationSecret = m.activationSecret || undefined; r.orgCode = m.orgCode; r.memberId = p.memberId; }
        else if (p.action === 'move') admin.updateMember(u, uid, { group: p.group });
        if (uid) db.prepare('INSERT INTO connector_people (connector_id, external_id, user_id) VALUES (?, ?, ?) ON CONFLICT (connector_id, external_id) DO UPDATE SET user_id = excluded.user_id').run(c.id, p.externalId, uid);
        r.ok = p.action !== 'skip'; if (!r.ok) r.why = p.why;
      } catch (e) { r.ok = false; r.why = e instanceof AppError ? e.message : 'Could not be added.'; }
      results.push(r);
    }
    const n = (a) => results.filter((r) => r.ok && r.action === a).length;
    note(c.id, true, `${n('create')} added, ${n('move')} moved`);
    audit({ tenantId: u.tenant_id, actorId: u.id, action: 'connector.applied', targetType: 'connector', targetId: c.id, detail: { created: n('create'), moved: n('move') } });
    return { results };
  });

  // ---------- signed notices ----------
  function payload(event, s, withAttendance) {
    const host = userRow(s.host_id);
    const data = { sessionId: s.id, title: s.title, kind: s.kind, scheduledFor: s.scheduled_for, startedAt: s.started_at, endedAt: s.ended_at, groups: json(s.groups, []), hostMemberId: host?.member_id };
    if (event === 'session.ended' && withAttendance) data.attendance = attendance.sessionReport(s).rows.map((r) => ({ memberId: r.memberId, status: r.status, minutes: r.minutes }));
    return { type: event, timestamp: now(), data };
  }
  function queue(c, event, body) {
    db.prepare('INSERT INTO webhook_deliveries (id, connector_id, event, body, next_at, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(`msg_${randomId()}`, c.id, event, JSON.stringify(body), now(), now());
    setImmediate(() => { work().catch(() => {}); });
  }
  function onSession(event, s) {
    for (const c of db.prepare("SELECT * FROM connectors WHERE tenant_id = ? AND kind = 'webhook' AND paused = 0").all(s.tenant_id)) {
      const cfg = json(c.config, {});
      if (cfg.events?.includes(event)) queue(c, event, payload(event, s, cfg.attendance));
    }
  }
  function test(u, id) {
    const c = row(u, id);
    if (c.kind !== 'webhook') fail(400, 'bad_kind', 'Only a webhook can be tested this way.');
    queue(c, 'test', { type: 'test', timestamp: now(), data: { message: 'A test from Bright Board' } });
    return { ok: true };
  }
  // Signed the way Standard Webhooks describes: HMAC-SHA256 over id.timestamp.body.
  const sign = (secret, id, at, body) => `v1,${crypto.createHmac('sha256', Buffer.from(secret.replace(/^whsec_/, ''), 'base64')).update(`${id}.${at}.${body}`).digest('base64')}`;
  let working = null, again = false;
  function work() {
    if (working) { again = true; return working; }
    working = (async () => {
      do {
        again = false;
        const due = db.prepare("SELECT d.*, c.config, c.secret_sealed FROM webhook_deliveries d JOIN connectors c ON c.id = d.connector_id WHERE d.state = 'waiting' AND d.next_at <= ? AND c.paused = 0 ORDER BY d.created_at LIMIT 20").all(now());
        for (const d of due) {
          const at = String(Math.floor(Date.now() / 1000));
          let ok = false, text;
          try {
            const r = await go(json(d.config, {}).url, { method: 'POST', body: d.body, headers: { 'content-type': 'application/json', 'webhook-id': d.id, 'webhook-timestamp': at, 'webhook-signature': sign(unseal(config.secret, d.secret_sealed), d.id, at, d.body) } });
            ok = r.status >= 200 && r.status < 300; text = `Answered ${r.status}`;
          } catch { text = 'No answer'; }
          const n = d.attempts + 1, wait = RETRY_MIN[n - 1];
          db.prepare('UPDATE webhook_deliveries SET attempts = ?, state = ?, note = ?, next_at = ? WHERE id = ?').run(n, ok ? 'sent' : wait ? 'waiting' : 'failed', text, wait ? later(wait * 6e4) : now(), d.id);
          note(d.connector_id, ok, ok ? 'Delivered' : `${text}${wait ? `, trying again in ${wait} min` : ', gave up'}`);
        }
      } while (again);
      db.prepare("DELETE FROM webhook_deliveries WHERE state <> 'waiting' AND created_at < ?").run(later(-30 * 864e5));
    })().finally(() => { working = null; });
    return working;
  }
  const timer = setInterval(() => { work().catch(() => {}); }, 15_000);
  timer.unref();
  live.watch(onSession);

  // ---------- read-only keys for reports ----------
  function addKey(u, { name, days = 365 } = {}) {
    const key = `bbk_${randomToken()}`, id = randomId(), n = Math.min(730, Math.max(1, Number(days) || 365));
    db.prepare('INSERT INTO data_keys (id, tenant_id, name, key_hash, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, u.tenant_id, clean(name, 60) || 'Reports', H(key), u.id, now(), later(n * 864e5));
    audit({ tenantId: u.tenant_id, actorId: u.id, action: 'data_key.created', targetType: 'data_key', targetId: id });
    return { key };
  }
  function removeKey(u, id) {
    if (!db.prepare('UPDATE data_keys SET revoked_at = ? WHERE id = ? AND tenant_id = ? AND revoked_at IS NULL').run(now(), String(id), u.tenant_id).changes) fail(404, 'not_found', 'No such key.');
    audit({ tenantId: u.tenant_id, actorId: u.id, action: 'data_key.revoked', targetType: 'data_key', targetId: id });
    return { ok: true };
  }
  // A key reads what the administrator who made it may read, and stops when they stop being one.
  function keyUser(header) {
    const k = db.prepare('SELECT * FROM data_keys WHERE key_hash = ? AND revoked_at IS NULL AND expires_at > ?').get(H(/^Bearer (bbk_\S+)$/.exec(header || '')?.[1] || ''), now());
    const u = k && userRow(k.created_by);
    if (!u || u.status !== 'active' || (u.expires_at && u.expires_at < now()) || !can(publicUser(u), 'audit.view')) fail(401, 'bad_key', 'That key is not valid.');
    db.prepare('UPDATE data_keys SET last_used_at = ? WHERE id = ?').run(now(), k.id);
    return u;
  }
  function dataAttendance(header, q) {
    const u = keyUser(header), r = attendance.range(u, q);
    audit({ tenantId: u.tenant_id, actorId: u.id, action: 'attendance.exported', detail: { rows: r.rows.length, format: 'data-key', from: r.from, to: r.to } });
    return { from: r.from, to: r.to, rows: r.rows.map((x) => ({ sessionId: x.sessionId, date: x.date, session: x.session, memberId: x.memberId, name: x.name, group: x.group, status: x.status, minutes: x.minutes, sessionMinutes: x.sessionMinutes, corrected: !!x.correction })) };
  }
  function dataSessions(header, { from, to } = {}) {
    const u = keyUser(header), f = from ? new Date(from) : new Date(Date.now() - 30 * 864e5), t = to ? new Date(new Date(to).getTime() + 864e5) : new Date(Date.now() + 365 * 864e5);
    if (Number.isNaN(+f) || Number.isNaN(+t)) fail(400, 'bad_range', 'Choose valid dates.');
    return { sessions: db.prepare('SELECT * FROM live_sessions WHERE tenant_id = ? AND solo = 0 AND cancelled_at IS NULL AND COALESCE(scheduled_for, started_at, created_at) >= ? AND COALESCE(scheduled_for, started_at, created_at) < ? ORDER BY COALESCE(scheduled_for, started_at, created_at) LIMIT 1000').all(u.tenant_id, f.toISOString(), t.toISOString()).map((s) => ({ ...payload('', s).data, status: s.status })) };
  }

  // ---------- calendar ----------
  const feedState = (u) => { const f = db.prepare('SELECT created_at createdAt, last_used_at lastUsedAt FROM calendar_feeds WHERE user_id = ?').get(u.id); return { feed: f || null }; };
  function makeFeed(u) {
    const token = randomToken();
    db.prepare('INSERT INTO calendar_feeds (user_id, token_hash, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET token_hash = excluded.token_hash, created_at = excluded.created_at, last_used_at = NULL').run(u.id, H(token), now());
    return { url: `${config.publicUrl}/api/calendar/${token}.ics` };
  }
  const removeFeed = (u) => { db.prepare('DELETE FROM calendar_feeds WHERE user_id = ?').run(u.id); return { feed: null }; };
  function feed(token) {
    const f = db.prepare('SELECT * FROM calendar_feeds WHERE token_hash = ?').get(H(String(token)));
    const u = f && userRow(f.user_id);
    if (!u || u.status !== 'active' || (u.expires_at && u.expires_at < now())) fail(404, 'not_found', 'This calendar address is no longer in use.');
    db.prepare('UPDATE calendar_feeds SET last_used_at = ? WHERE user_id = ?').run(now(), u.id);
    const events = live.list(u).filter((s) => s.scheduledFor || s.startedAt).map((s) => ({ id: s.id, title: s.title, start: s.scheduledFor || s.startedAt, end: s.endedAt, changedAt: live.sessionRow(s.id).updated_at, text: `${s.kind === 'meeting' ? 'Meeting' : 'Class'} with ${s.host.name}. Open in Bright Board to join.`, url: `${config.publicUrl}/live/${s.id}` }));
    return calendar({ name: `Bright Board · ${tenantOf(u.tenant_id).name}`, events, host: new URL(config.publicUrl).hostname });
  }

  return { list, add, pause, remove, classes, preview, apply, test, work, addKey, removeKey, dataAttendance, dataSessions, feedState, makeFeed, removeFeed, feed, close: () => clearInterval(timer) };
}
