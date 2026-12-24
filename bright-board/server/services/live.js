// Live studio: private classrooms and meetings. Sessions, roles, signed join links, guests, the
// waiting room, side chat, moderated questions, polls, raised hands, moderation, and the
// server-timed attendance intervals that verified attendance is built from.
//
// The room itself runs over a WebSocket at /api/live/ws. A socket opens only with a ticket: a
// short-lived (60 s), single-use, HMAC-signed grant for one person in one session, issued by an
// authorised REST call. The server is the authority for every action; clients only render.
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { tx, now, later } from '../db.js';
import { randomId, randomToken, keyedHash, safeEqual } from '../security.js';
import { can } from '../../shared/roles.js';
import { AppError } from './accounts.js';
import { createBreakouts, isGroupChat } from './breakouts.js';
import { createCaptions } from './captions.js';

const fail = (status, code, message, extra) => { throw new AppError(status, code, message, extra); };
const TICKET_MS = 60_000;
const MAX_TEXT = 1000;
const HISTORY = 200;
const CHAT_BURST = { n: 8, ms: 10_000 };
// The audience stage. Hosts publish the board page they present as data (never a capture of
// their screen); everyone admitted renders it in their own read-only view.
const STAGE = {
  small: 32 * 1024,              // largest message anyone but a host may send
  scene: 1_500_000,              // one page of board content, as JSON
  media: 5_600_000,              // one image as a data URL (about 4 MB of image)
  mediaTotal: 24 * 1024 * 1024,  // images kept per room
  burst: 90,                     // ink and pointer messages per second per connection
};
const MEDIA_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
// Camera, mic and screen signalling (WebRTC offers, answers and ICE candidates) per connection.
const RTC_BURST = 120;
// A recording indicator stays on this long after the recording host's connection drops, so a
// brief reconnect does not hide a recording that is still running on their device.
const REC_GRACE_MS = 30_000;
const NO_MEDIA = Object.freeze({ mic: false, cam: false, screen: false });

export const LIVE_DEFAULTS = {
  waitingRoom: true,
  chat: 'everyone',        // who may post public messages: everyone | hosts | off
  questions: true,         // moderated Q&A: questions reach hosts and appear once approved
  privateChat: 'hosts',    // off | hosts (participant ↔ hosts) | everyone (needs the organisation's consent)
  allowGuests: false,      // guest links work only if the organisation also allows guests
  lateMinutes: null,       // null: organisation default
  partialPercent: null,
  media: 'hosts',          // who may turn on a camera or mic: hosts | everyone (guests never)
};
const SETTING_RULES = {
  waitingRoom: (v) => typeof v === 'boolean',
  chat: (v) => ['everyone', 'hosts', 'off'].includes(v),
  questions: (v) => typeof v === 'boolean',
  privateChat: (v) => ['off', 'hosts', 'everyone'].includes(v),
  allowGuests: (v) => typeof v === 'boolean',
  lateMinutes: (v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 240),
  partialPercent: (v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 100),
  media: (v) => ['hosts', 'everyone'].includes(v),
  zone: (v) => typeof v === 'string' && /^[A-Za-z0-9_+/-]{1,40}$/.test(v), // the host's time zone, for the time in an email
};
// Organisation-wide live policy, kept in tenant_settings beside storage settings.
// recording: hosts may record sessions on their own device. shareLinks: recordings may be shared
// with anyone who has the link (off: only people invited to the session can open them).
// groupTalk: hosts may let people use a camera and mic inside breakout groups.
// streaming: hosts may send the board to YouTube or another place on the internet.
export const ORG_LIVE_DEFAULTS = { streaming: false, liveGuests: false, peerPrivateChat: false, lateMinutes: 10, partialPercent: 75, recording: true, shareLinks: false, groupTalk: true };

const json = (s, d) => { try { return JSON.parse(s ?? ''); } catch { return d; } };
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);

export function createLive({ db, config, accounts, storage }) {
  const gates = { plan: () => {} }; // the licence, see services/licence.js
  const H = (v) => keyedHash(config.secret, v);
  const { audit, userRow, tenantOf, publicUser } = accounts;
  const heartbeatMs = config.live?.heartbeatMs || 15_000;

  // ---------- policy ----------
  const orgPolicy = (tenantId) => ({ ...ORG_LIVE_DEFAULTS, ...pick(storage.settings(tenantId), Object.keys(ORG_LIVE_DEFAULTS)) });
  const settingsOf = (s) => ({ ...LIVE_DEFAULTS, ...json(s.settings, {}) });
  const sessionRow = (id) => db.prepare('SELECT * FROM live_sessions WHERE id = ?').get(String(id));
  const removed = (sessionId, subject) => !!db.prepare('SELECT 1 FROM live_removals WHERE session_id = ? AND subject = ?').get(sessionId, subject);
  const isCohost = (sessionId, userId) => !!db.prepare('SELECT 1 FROM live_cohosts WHERE session_id = ? AND user_id = ?').get(sessionId, userId);

  const invited = (sessionId, userId) => !!db.prepare('SELECT 1 FROM live_invited WHERE session_id = ? AND user_id = ?').get(sessionId, userId);
  const invitedIds = (sessionId) => db.prepare('SELECT user_id FROM live_invited WHERE session_id = ?').all(sessionId).map((r) => r.user_id);
  // The people a session is for. pending: also those who have not used their ID yet.
  function audienceOf(s, { pending = false } = {}) {
    const st = pending ? "u.status IN ('active', 'invited')" : "u.status = 'active'";
    if (s.only_invited) return db.prepare(`SELECT u.* FROM users u JOIN live_invited i ON i.user_id = u.id WHERE i.session_id = ? AND ${st}`).all(s.id);
    if (s.audience === 'org') return db.prepare(`SELECT u.* FROM users u WHERE u.tenant_id = ? AND ${st} LIMIT 5000`).all(s.tenant_id);
    const groups = s.audience === 'groups' ? json(s.groups, []).map((g) => g.toLowerCase()) : [];
    return groups.length ? db.prepare(`SELECT u.* FROM users u WHERE u.tenant_id = ? AND ${st} AND lower(u.group_name) IN (${groups.map(() => '?').join(',')})`).all(s.tenant_id, ...groups) : [];
  }
  function setInvited(s, people) {
    db.prepare('DELETE FROM live_invited WHERE session_id = ?').run(s.id);
    for (const id of people || []) db.prepare('INSERT INTO live_invited (session_id, user_id) VALUES (?, ?)').run(s.id, id);
    db.prepare('UPDATE live_sessions SET only_invited = ? WHERE id = ?').run(people ? 1 : 0, s.id);
  }

  // host | cohost | participant | null. Membership of the same organisation is checked first.
  function roleIn(s, u) {
    if (!s || !u || s.tenant_id !== u.tenant_id) return null;
    if (s.host_id === u.id) return 'host';
    if (isCohost(s.id, u.id)) return 'cohost';
    if (s.only_invited) return invited(s.id, u.id) ? 'participant' : null;
    if (s.audience === 'org') return 'participant';
    if (s.audience === 'groups' && u.group_name && json(s.groups, []).some((g) => g.toLowerCase() === u.group_name.toLowerCase())) return 'participant';
    return null;
  }
  // Loads a session the person may see; anything else, including other organisations, is "not found".
  function visible(u, id) {
    const s = sessionRow(id);
    const role = roleIn(s, u);
    if (!role) fail(404, 'not_found', 'No such session.');
    return { s, role };
  }
  function hosting(u, id) {
    const { s, role } = visible(u, id);
    if (role !== 'host' && role !== 'cohost') fail(403, 'not_host', 'Only the host can do this.');
    return { s, role };
  }

  function sessionOut(s, role) {
    const host = userRow(s.host_id);
    const settings = settingsOf(s);
    const base = {
      id: s.id, title: s.title, kind: s.kind, status: s.status, role,
      scheduledFor: s.scheduled_for, startedAt: s.started_at, endedAt: s.ended_at,
      host: { id: host.id, name: host.display_name }, org: tenantOf(s.tenant_id).name,
      chat: settings.chat, questions: settings.questions, privateChat: settings.privateChat, media: settings.media,
    };
    if (role !== 'host' && role !== 'cohost') return base;
    const links = db.prepare('SELECT id, kind, label, expires_at expiresAt, revoked_at revokedAt, uses, created_at createdAt FROM live_links WHERE session_id = ? ORDER BY created_at DESC').all(s.id)
      .map((l) => ({ ...l, state: l.revokedAt ? 'revoked' : l.expiresAt < now() ? 'expired' : 'active' }));
    const cohosts = db.prepare('SELECT u.id, u.display_name name FROM live_cohosts c JOIN users u ON u.id = c.user_id WHERE c.session_id = ?').all(s.id);
    return { ...base, boardId: s.board_id, audience: s.audience, groups: json(s.groups, []), people: s.only_invited ? invitedIds(s.id) : null, settings, links, cohosts, policy: orgPolicy(s.tenant_id) };
  }

  // Told when a session is scheduled, rescheduled or ends (used by connections to other systems).
  const watchers = [];
  const tell = (event, id) => { for (const f of watchers) { try { f(event, sessionRow(id)); } catch (e) { console.error(`[bright-board] ${event}: ${e.message}`); } } };

  // ---------- sessions ----------
  function list(u) {
    const rows = db.prepare(`SELECT * FROM live_sessions WHERE tenant_id = ? AND solo = 0 AND cancelled_at IS NULL AND (status <> 'ended' OR ended_at > ?)
                             ORDER BY CASE status WHEN 'live' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END, COALESCE(scheduled_for, created_at) DESC LIMIT 200`)
      .all(u.tenant_id, later(-30 * 864e5));
    return rows.map((s) => [s, roleIn(s, u)]).filter(([, r]) => r).map(([s, r]) => sessionOut(s, r));
  }

  function validateSession(u, input, current) {
    const out = {};
    if (!current || input.title !== undefined) {
      out.title = clean(input.title, 120);
      if (!out.title) fail(400, 'bad_title', 'Give the session a title.');
    }
    if (!current || input.kind !== undefined) {
      out.kind = input.kind ?? (u.workspace === 'corporate' ? 'meeting' : 'classroom');
      if (!['classroom', 'meeting'].includes(out.kind)) fail(400, 'bad_kind', 'Choose classroom or meeting.');
    }
    if (input.audience !== undefined) {
      if (!['groups', 'org', 'links'].includes(input.audience)) fail(400, 'bad_audience', 'Choose who can join.');
      out.audience = input.audience;
    }
    if (input.groups !== undefined) {
      if (!Array.isArray(input.groups) || input.groups.length > 20) fail(400, 'bad_groups', 'Choose up to 20 classes or teams.');
      out.groups = JSON.stringify([...new Set(input.groups.map((g) => clean(g, 60)).filter(Boolean))]);
    }
    const audience = out.audience ?? current?.audience ?? 'groups';
    // Some people only: their classes are kept beside them, for the lists and the reports.
    if (input.people !== undefined && input.people !== null) {
      if (!Array.isArray(input.people) || input.people.length > 1000 || audience !== 'groups') fail(400, 'bad_people', 'Choose people from the list.');
      const chosen = [...new Set(input.people.map(String))].map((id) => db.prepare("SELECT id, group_name FROM users WHERE id = ? AND tenant_id = ? AND status IN ('active', 'invited')").get(id, u.tenant_id)).filter(Boolean);
      if (!chosen.length) fail(400, 'bad_people', 'Choose at least one person.');
      out.people = chosen.map((p) => p.id);
      const theirs = new Map(chosen.filter((p) => p.group_name).map((p) => [p.group_name.toLowerCase(), p.group_name]));
      out.groups = JSON.stringify([...theirs.values()].slice(0, 20));
    } else if (input.people === null || (out.audience && out.audience !== 'groups')) out.people = null;
    const groups = json(out.groups ?? current?.groups ?? '[]', []);
    if (audience === 'groups' && !groups.length && !out.people && !(current?.only_invited && out.people === undefined)) fail(400, 'bad_groups', 'Name at least one class or team, or let the whole organisation join.');
    if (input.scheduledFor !== undefined) {
      const d = input.scheduledFor ? new Date(input.scheduledFor) : null;
      if (d && Number.isNaN(+d)) fail(400, 'bad_time', 'Enter a valid start time.');
      out.scheduled_for = d ? d.toISOString() : null;
    }
    if (input.boardId !== undefined) out.board_id = input.boardId ? clean(input.boardId, 100) : null;
    if (input.settings !== undefined) {
      if (typeof input.settings !== 'object' || input.settings === null) fail(400, 'bad_settings', 'Settings must be an object.');
      const next = { ...settingsOf(current || { settings: '{}' }) };
      for (const [k, ok] of Object.entries(SETTING_RULES)) {
        if (input.settings[k] === undefined) continue;
        if (!ok(input.settings[k])) fail(400, 'bad_setting', `Invalid value for ${k}.`);
        next[k] = input.settings[k];
      }
      const policy = orgPolicy(u.tenant_id);
      if (next.privateChat === 'everyone' && !policy.peerPrivateChat) fail(403, 'policy', 'Your organisation does not allow private chat between participants.');
      if (next.allowGuests && !policy.liveGuests) fail(403, 'policy', 'Your organisation does not allow guests in live sessions.');
      out.settings = JSON.stringify(next);
    }
    return out;
  }

  function create(u, input) {
    if (!can(publicUser(u), 'session.run')) fail(403, 'not_allowed', 'Your account cannot run live sessions.');
    gates.plan(u.tenant_id);
    const v = validateSession(u, { audience: 'groups', groups: u.group_name ? [u.group_name] : [], settings: {}, ...input });
    const id = randomId();
    tx(db, () => {
      db.prepare(`INSERT INTO live_sessions (id, tenant_id, host_id, title, kind, board_id, audience, groups, settings, scheduled_for, created_at, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, u.tenant_id, u.id, v.title, v.kind, v.board_id ?? null, v.audience, v.groups, v.settings, v.scheduled_for ?? null, now(), now());
      if (v.people) setInvited({ id }, v.people);
      audit({ tenantId: u.tenant_id, actorId: u.id, action: 'live.session_created', targetType: 'live_session', targetId: id, detail: { kind: v.kind, audience: v.people ? 'people' : v.audience } });
    });
    if (v.scheduled_for) tell('session.scheduled', id);
    return sessionOut(sessionRow(id), 'host');
  }

  function get(u, id) {
    const { s, role } = visible(u, id);
    return sessionOut(s, role);
  }

  function update(u, id, input) {
    const { s, role } = hosting(u, id);
    if (s.status === 'ended') fail(409, 'ended', 'This session has ended.');
    const { people, ...v } = validateSession(u, input, s);
    if (people !== undefined) setInvited(s, people);
    const cols = Object.keys(v);
    if (cols.length) {
      db.prepare(`UPDATE live_sessions SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...cols.map((c) => v[c]), now(), s.id);
      audit({ tenantId: s.tenant_id, actorId: u.id, action: 'live.session_updated', targetType: 'live_session', targetId: s.id, detail: { fields: cols } });
      const room = rooms.get(s.id);
      if (room) { room.session = sessionRow(s.id); enforceMedia(room); broadcastState(room); }
      if (v.scheduled_for && v.scheduled_for !== s.scheduled_for) tell('session.scheduled', s.id);
    }
    return sessionOut(sessionRow(s.id), role);
  }

  function start(u, id) {
    const { s, role } = hosting(u, id);
    if (s.status === 'ended') fail(409, 'ended', 'This session has ended. Schedule a new one.');
    if (s.status !== 'live') {
      db.prepare("UPDATE live_sessions SET status = 'live', started_at = ?, updated_at = ? WHERE id = ?").run(now(), now(), s.id);
      audit({ tenantId: s.tenant_id, actorId: u.id, action: 'live.started', targetType: 'live_session', targetId: s.id });
      const room = rooms.get(s.id);
      if (room) {
        room.session = sessionRow(s.id);
        const st = settingsOf(room.session);
        for (const c of room.conns) {
          if (c.state === 'waiting' && !st.waitingRoom && !c.guestId) admitConn(room, c);
          else if (c.state === 'waiting') send(c, { t: 'waiting', reason: 'admission', session: { title: s.title, host: userRow(s.host_id).display_name } });
          else if (c.state === 'in') openInterval(room, c);
        }
        broadcastState(room);
      }
    }
    return sessionOut(sessionRow(s.id), role);
  }

  function end(u, id) {
    const { s, role } = hosting(u, id);
    if (role !== 'host') fail(403, 'not_host', 'Only the host can end the session.');
    if (s.status !== 'ended') {
      tx(db, () => {
        db.prepare("UPDATE live_sessions SET status = 'ended', ended_at = ?, started_at = COALESCE(started_at, ?), updated_at = ? WHERE id = ?").run(now(), now(), now(), s.id);
        db.prepare('UPDATE attendance_intervals SET left_at = ? WHERE session_id = ? AND left_at IS NULL').run(now(), s.id);
        db.prepare("UPDATE live_links SET revoked_at = ? WHERE session_id = ? AND revoked_at IS NULL AND kind = 'guest'").run(now(), s.id);
        audit({ tenantId: s.tenant_id, actorId: u.id, action: 'live.ended', targetType: 'live_session', targetId: s.id });
      });
      const room = rooms.get(s.id);
      if (room) {
        for (const c of [...room.conns]) { c.intervalId = null; send(c, { t: 'ended' }); c.ws.close(4000, 'ended'); }
        clearTimeout(room.recTimer);
        breakouts.stop(room);
        if (room.rec) audit({ tenantId: s.tenant_id, actorId: u.id, action: 'live.recording_stopped', targetType: 'live_session', targetId: s.id, detail: { reason: 'ended' } });
        rooms.delete(s.id);
      }
      tell('session.ended', s.id);
    }
    return sessionOut(sessionRow(s.id), role);
  }

  // A session that has not started yet, called off. It leaves the lists; nobody was absent from it.
  function cancel(u, id) {
    const { s, role } = hosting(u, id);
    if (role !== 'host') fail(403, 'not_host', 'Only the host can cancel the session.');
    if (s.status !== 'scheduled') fail(409, 'started', 'This session has already started. End it instead.');
    db.prepare("UPDATE live_sessions SET status = 'ended', cancelled_at = ?, ended_at = ?, updated_at = ? WHERE id = ?").run(now(), now(), now(), s.id);
    db.prepare('UPDATE live_links SET revoked_at = ? WHERE session_id = ? AND revoked_at IS NULL').run(now(), s.id);
    audit({ tenantId: s.tenant_id, actorId: u.id, action: 'live.cancelled', targetType: 'live_session', targetId: s.id });
    const room = rooms.get(s.id);
    if (room) { for (const c of [...room.conns]) { send(c, { t: 'ended' }); c.ws.close(4000, 'ended'); } rooms.delete(s.id); }
    return sessionOut(sessionRow(s.id), role);
  }

  // The keeper of a recording made without a class: who made it, and later who it is sent to.
  function createSolo(u, title) {
    const id = randomId();
    db.prepare(`INSERT INTO live_sessions (id, tenant_id, host_id, title, kind, audience, groups, status, settings, ended_at, created_at, updated_at, solo) VALUES (?, ?, ?, ?, ?, 'groups', '[]', 'ended', '{}', ?, ?, ?, 1)`)
      .run(id, u.tenant_id, u.id, title, u.workspace === 'corporate' ? 'meeting' : 'classroom', now(), now(), now());
    return sessionRow(id);
  }
  function setSoloAudience(u, s, input) {
    const { people, ...v } = validateSession(u, { audience: input.audience, groups: input.groups, people: input.people ?? null }, { ...s, only_invited: 0 });
    tx(db, () => { db.prepare('UPDATE live_sessions SET audience = ?, groups = ?, updated_at = ? WHERE id = ?').run(v.audience ?? s.audience, v.groups ?? s.groups, now(), s.id); setInvited(s, people || null); });
    return sessionRow(s.id);
  }

  function setCohost(u, id, { userId, on }) {
    const { s } = hosting(u, id);
    if (s.host_id !== u.id) fail(403, 'not_host', 'Only the host can choose co-hosts.');
    const target = db.prepare("SELECT * FROM users WHERE id = ? AND tenant_id = ? AND status = 'active'").get(String(userId || ''), s.tenant_id);
    if (!target) fail(404, 'not_found', 'No such member in your organisation.');
    if (target.id === s.host_id) fail(400, 'self', 'You are already the host.');
    if (['guest', 'viewer'].includes(target.role)) fail(403, 'role_not_allowed', 'Viewers and guests cannot co-host.');
    if (on) db.prepare('INSERT OR IGNORE INTO live_cohosts (session_id, user_id, added_by, created_at) VALUES (?, ?, ?, ?)').run(s.id, target.id, u.id, now());
    else db.prepare('DELETE FROM live_cohosts WHERE session_id = ? AND user_id = ?').run(s.id, target.id);
    audit({ tenantId: s.tenant_id, actorId: u.id, action: 'live.cohost_changed', targetType: 'user', targetId: target.id, detail: { session: s.id, on: !!on } });
    const room = rooms.get(s.id);
    if (room) {
      for (const c of room.conns) if (c.userId === target.id) { c.role = on ? 'cohost' : 'participant'; if (on && c.state === 'waiting') admitConn(room, c); }
      enforceMedia(room);
      broadcastState(room);
    }
    return sessionOut(sessionRow(s.id), 'host');
  }

  // ---------- signed join links ----------
  function createLink(u, id, { kind = 'member', label, expiresInHours = 24 } = {}) {
    const { s } = hosting(u, id);
    if (!can(publicUser(u), 'session.invite')) fail(403, 'not_allowed', 'Your account cannot invite people to sessions.');
    if (s.status === 'ended') fail(409, 'ended', 'This session has ended.');
    if (!['member', 'guest'].includes(kind)) fail(400, 'bad_kind', 'Choose a member or guest link.');
    if (kind === 'guest') {
      if (!orgPolicy(s.tenant_id).liveGuests) fail(403, 'policy', 'Your organisation does not allow guests in live sessions.');
      if (!settingsOf(s).allowGuests) fail(403, 'guests_off', 'Turn on guests for this session first.');
    }
    const hours = Number(expiresInHours);
    if (!Number.isFinite(hours) || hours < 0.25 || hours > 720) fail(400, 'bad_expiry', 'Links last between 15 minutes and 30 days.');
    const token = randomToken();
    const linkId = randomId();
    db.prepare('INSERT INTO live_links (id, tenant_id, session_id, token_hash, kind, label, expires_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(linkId, s.tenant_id, s.id, H(`live-link:${token}`), kind, clean(label, 60) || null, later(hours * 36e5), u.id, now());
    audit({ tenantId: s.tenant_id, actorId: u.id, action: 'live.link_created', targetType: 'live_session', targetId: s.id, detail: { kind, hours } });
    // The token is shown once; only its keyed hash is stored.
    return { link: { id: linkId, kind, url: `${config.publicUrl}/join/${token}`, expiresAt: later(hours * 36e5) }, session: sessionOut(sessionRow(s.id), 'host') };
  }

  function revokeLink(u, id, linkId) {
    const { s } = hosting(u, id);
    const r = db.prepare('UPDATE live_links SET revoked_at = ? WHERE id = ? AND session_id = ? AND revoked_at IS NULL').run(now(), String(linkId), s.id);
    if (!r.changes) fail(404, 'not_found', 'That link is not active.');
    audit({ tenantId: s.tenant_id, actorId: u.id, action: 'live.link_revoked', targetType: 'live_session', targetId: s.id });
    // Guests who came through it leave now.
    const room = rooms.get(s.id);
    if (room) for (const c of [...room.conns]) if (c.linkId === linkId && c.guestId) { send(c, { t: 'removed', reason: 'link_revoked' }); c.ws.close(4003, 'link revoked'); }
    return sessionOut(sessionRow(s.id), 'host');
  }

  function findLink(token) {
    const l = db.prepare('SELECT * FROM live_links WHERE token_hash = ?').get(H(`live-link:${String(token || '')}`));
    if (!l) fail(404, 'link_invalid', 'This join link is not valid. Ask the host for a new one.');
    if (l.revoked_at) fail(410, 'link_revoked', 'The host turned this link off.');
    if (l.expires_at < now()) fail(410, 'link_expired', 'This join link has expired. Ask the host for a new one.');
    const s = sessionRow(l.session_id);
    if (s.status === 'ended') fail(410, 'ended', 'This session has ended.');
    if (tenantOf(s.tenant_id).status !== 'active') fail(403, 'org_paused', 'This organisation’s Bright Board is paused.');
    return { l, s };
  }

  // What a join page may show before anyone signs in: no participant names, no settings.
  function linkInfo(token) {
    const { l, s } = findLink(token);
    const guestsAllowed = l.kind === 'guest' && orgPolicy(s.tenant_id).liveGuests && settingsOf(s).allowGuests;
    const t = tenantOf(s.tenant_id);
    return { title: s.title, kind: s.kind, status: s.status, org: t.name, orgCode: t.code, host: userRow(s.host_id).display_name, scheduledFor: s.scheduled_for, link: l.kind, guestsAllowed, expiresAt: l.expires_at };
  }

  // ---------- tickets ----------
  const usedNonces = new Map();
  function issueTicket(p) {
    const body = Buffer.from(JSON.stringify({ ...p, exp: Date.now() + TICKET_MS, n: randomToken(12) })).toString('base64url');
    return `${body}.${H(`live-ticket:${body}`)}`;
  }
  function readTicket(t) {
    const [body, mac] = String(t || '').split('.');
    if (!body || !mac || !safeEqual(mac, H(`live-ticket:${body}`))) return null;
    const p = json(Buffer.from(body, 'base64url').toString('utf8'), null);
    if (!p || p.exp < Date.now() || usedNonces.has(p.n)) return null;
    for (const [n, exp] of usedNonces) if (exp < Date.now()) usedNonces.delete(n);
    usedNonces.set(p.n, p.exp);
    return p;
  }

  // mode 'share': a host's clean share window. It shows only the audience stage, is not a
  // person in the room and does not count toward attendance.
  function memberTicket(u, id, deviceId, { mode } = {}) {
    const s = sessionRow(id);
    const role = roleIn(s, u);
    if (!role) fail(404, 'not_found', 'No such session.');
    if (mode === 'share' && role !== 'host' && role !== 'cohost') fail(403, 'not_host', 'Only hosts open a share window.');
    return ticketFor(s, u, role, deviceId, null, mode === 'share' ? 'share' : null);
  }
  function linkTicket(u, token, deviceId) {
    const { l, s } = findLink(token);
    if (s.tenant_id !== u.tenant_id) fail(403, 'other_org', `This session belongs to ${tenantOf(s.tenant_id).name}. Sign in with that organisation, or join as a guest if the host allows it.`);
    db.prepare('UPDATE live_links SET uses = uses + 1 WHERE id = ?').run(l.id);
    return ticketFor(s, u, roleIn(s, u) || 'participant', deviceId, l.id);
  }
  function ticketFor(s, u, role, deviceId, linkId, mode = null) {
    if (s.status === 'ended') fail(410, 'ended', 'This session has ended.');
    if (removed(s.id, `u:${u.id}`)) fail(403, 'removed', 'The host removed you from this session.');
    return { ticket: issueTicket({ s: s.id, u: u.id, r: role, d: deviceId ? String(deviceId).slice(0, 80) : null, l: linkId, ...(mode ? { m: mode } : {}) }), sessionId: s.id };
  }

  function guestTicket(token, { name, resume } = {}, deviceId) {
    const { l, s } = findLink(token);
    if (l.kind !== 'guest' || !orgPolicy(s.tenant_id).liveGuests || !settingsOf(s).allowGuests) fail(403, 'guests_off', 'This session does not admit guests. Sign in with your organisation account.');
    let g = resume ? db.prepare('SELECT * FROM live_guests WHERE link_id = ? AND resume_hash = ?').get(l.id, H(`live-guest:${resume}`)) : null;
    let secret = null;
    if (!g) {
      const nm = clean(name, 60);
      if (nm.length < 2) fail(400, 'bad_name', 'Enter the name the host will see.');
      secret = randomToken();
      g = { id: randomId(), name: nm };
      db.prepare('INSERT INTO live_guests (id, tenant_id, session_id, link_id, name, resume_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(g.id, s.tenant_id, s.id, l.id, nm, H(`live-guest:${secret}`), now());
      db.prepare('UPDATE live_links SET uses = uses + 1 WHERE id = ?').run(l.id);
      audit({ tenantId: s.tenant_id, action: 'live.guest_joined', targetType: 'live_session', targetId: s.id, detail: { guest: g.id } });
    }
    if (removed(s.id, `g:${g.id}`)) fail(403, 'removed', 'The host removed you from this session.');
    return { ticket: issueTicket({ s: s.id, g: g.id, r: 'guest', d: deviceId ? String(deviceId).slice(0, 80) : null, l: l.id }), sessionId: s.id, resume: secret };
  }

  // ---------- rooms ----------
  const rooms = new Map();
  const isHost = (c) => c.role === 'host' || c.role === 'cohost';
  const send = (c, m) => { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(m)); };

  function roomFor(s) {
    let r = rooms.get(s.id);
    if (!r) { r = { id: s.id, tenantId: s.tenant_id, session: s, conns: new Set(), admitted: new Set(), hands: new Map(), muted: new Set(), stage: null, media: new Map(), mediaBytes: 0, rec: null, recTimer: 0 }; rooms.set(s.id, r); }
    return r;
  }

  function openInterval(room, c) {
    if (c.intervalId || room.session.status !== 'live' || c.state !== 'in') return;
    c.intervalId = randomId();
    db.prepare('INSERT INTO attendance_intervals (id, tenant_id, session_id, user_id, guest_id, device_id, source, joined_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(c.intervalId, room.tenantId, room.id, c.userId, c.guestId, c.device, 'live', now(), now());
  }
  function closeInterval(c) {
    if (!c.intervalId) return;
    db.prepare('UPDATE attendance_intervals SET left_at = ?, last_seen_at = ? WHERE id = ? AND left_at IS NULL').run(now(), now(), c.intervalId);
    c.intervalId = null;
  }

  function admitConn(room, c) {
    c.state = 'in';
    room.admitted.add(c.subject);
    openInterval(room, c);
    send(c, welcome(room, c));
    if (c.brief) { const v = views(room); c.told = { people: v.people(isHost(c)), peers: v.peers(breakouts.groupOf(room, c)), rest: '' }; }
    sendStage(room, c);
    breakouts.onAdmit(room, c);
  }

  // ---------- audience stage ----------
  // Who receives the stage: admitted people and share windows. Waiting people see nothing.
  const watching = (c) => c.state === 'in' || c.mode === 'share';
  function sendStage(room, c) {
    for (const [hash, m] of room.media) send(c, { t: 'media', hash, mime: m.mime, data: m.data });
    if (room.stage) send(c, { t: 'scene', scene: room.stage.scene, frame: room.stage.frame });
  }
  function relay(room, from, m) {
    // Encoded once for the whole room, not once for every screen.
    const out = Buffer.from(JSON.stringify(m));
    for (const x of room.conns) if (x !== from && watching(x) && x.ws.readyState === 1) x.ws.send(out, { binary: false });
  }
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  const isFrame = (f) => f && num(f.x) && num(f.y) && num(f.w) && num(f.h) && f.w > 0 && f.h > 0;
  function burst(c) {
    const t = Math.floor(Date.now() / 1000);
    if (c.burstAt !== t) { c.burstAt = t; c.burstN = 0; }
    c.burstN += 1;
    return c.burstN > STAGE.burst;
  }
  function stageMessage(room, c, msg, size) {
    if (!isHost(c)) return err(c, 'not_host', 'Only hosts present to the room.');
    // Ink arrives many times a second, so the switch is read again at most every few seconds.
    if (!(c.presentAt > Date.now() - 3000)) { const u = actorUser(c); c.presentAt = Date.now(); c.mayPresent = !!u && !switchedOff(u, 'board.present'); }
    if (!c.mayPresent) return err(c, 'not_allowed', 'Your account cannot present boards.');
    switch (msg.t) {
      case 'scene': {
        const sc = msg.scene;
        if (size > STAGE.scene || !sc || typeof sc !== 'object' || !Array.isArray(sc.objects) || !isFrame(msg.frame)) return err(c, 'bad_scene', 'That board page could not be shared.');
        room.stage = { scene: sc, frame: msg.frame, by: c.subject };
        return relay(room, c, { t: 'scene', scene: sc, frame: msg.frame });
      }
      case 'frame': {
        if (!room.stage || !isFrame(msg.frame)) return undefined;
        room.stage.frame = msg.frame;
        return relay(room, c, { t: 'frame', frame: msg.frame });
      }
      case 'ink': {
        if (burst(c)) return undefined;
        const k = msg.stroke;
        if (msg.cancel) return relay(room, c, { t: 'ink', cancel: String(msg.cancel).slice(0, 64) });
        if (!k || typeof k.id !== 'string' || !Array.isArray(k.points)) return undefined;
        return relay(room, c, { t: 'ink', stroke: k });
      }
      case 'pointer': {
        if (burst(c)) return undefined;
        if (msg.off) return relay(room, c, { t: 'pointer', off: true });
        if (!num(msg.x) || !num(msg.y)) return undefined;
        return relay(room, c, { t: 'pointer', x: msg.x, y: msg.y });
      }
      case 'media': {
        const hash = String(msg.hash || '');
        const mime = String(msg.mime || '');
        const data = String(msg.data || '');
        if (!/^[\w-]{8,128}$/.test(hash) || !MEDIA_TYPES.includes(mime) || !data.startsWith(`data:${mime};base64,`) || data.length > STAGE.media) return err(c, 'bad_media', 'That image could not be shared. Images up to 4 MB in PNG, JPEG, WebP or GIF are shown to the audience.');
        if (room.media.has(hash)) return undefined;
        if (room.mediaBytes + data.length > STAGE.mediaTotal) return err(c, 'media_full', 'This session has shared as many images as it can hold.');
        room.media.set(hash, { mime, data });
        room.mediaBytes += data.length;
        return relay(room, c, { t: 'media', hash, mime, data });
      }
      default: return undefined;
    }
  }

  function people(room, forHost) {
    const by = new Map();
    for (const c of room.conns) {
      if (c.mode === 'share') continue;
      if (!forHost && c.state !== 'in') continue;
      const p = by.get(c.subject) || { subject: c.subject, name: c.name, role: c.role, guest: !!c.guestId, state: c.state, devices: 0, media: { ...NO_MEDIA } };
      p.devices += 1;
      if (c.state === 'in') { p.state = 'in'; for (const k of Object.keys(NO_MEDIA)) p.media[k] = p.media[k] || c.media[k]; }
      by.set(c.subject, p);
    }
    return [...by.values()].map((p) => ({
      ...p,
      group: room.bo?.open ? groupNow(room, p) : null,
      hand: room.hands.has(p.subject) ? room.hands.get(p.subject) : null,
      muted: room.muted.has(p.subject),
      ...(forHost ? {} : { devices: undefined, state: undefined }),
    })).sort((a, b) => (a.hand && b.hand ? a.hand.localeCompare(b.hand) : a.hand ? -1 : b.hand ? 1 : a.name.localeCompare(b.name)));
  }

  const NOBODY = new Map();
  const groupNow = (room, p) => (p.role === 'host' || p.role === 'cohost' ? [...room.conns].find((c) => c.subject === p.subject && c.visit)?.visit : room.bo.assign.get(p.subject)) || null;
  // What a room update says to one person, without the two lists.
  function ownState(room, c) {
    const s = room.session;
    const rec = room.rec ? { state: room.rec.state, name: room.rec.name, since: room.rec.since, mine: room.rec.by === c.subject } : null;
    return { t: 'state', session: { id: s.id, title: s.title, kind: s.kind, status: s.status, startedAt: s.started_at, rec, captions: captions.on(room), ...pick(settingsOf(s), ['chat', 'questions', 'privateChat', 'waitingRoom', 'media']) },
      you: { subject: c.subject, name: c.name, role: c.role, state: c.state, muted: room.muted.has(c.subject), hand: room.hands.has(c.subject),
        cid: c.cid, media: c.media, may: mayMedia(room, c), mayRecord: mayRecord(room, c) },
      groups: c.state === 'in' ? breakouts.stateFor(room, c) : null };
  }
  function stateFor(room, c) {
    return { ...ownState(room, c),
      people: people(room, isHost(c)),
      // The other connections this one exchanges camera, mic and screen with. Waiting people get none.
      peers: c.state === 'in' ? [...room.conns].filter((x) => x !== c && x.state === 'in' && breakouts.groupOf(room, x) === breakouts.groupOf(room, c)).map(peerOut) : [] };
  }

  // ---------- camera, mic and screen ----------
  // Hosts and co-hosts may use a camera and mic; participants only when the session allows it;
  // guests and viewers never. Screen sharing is for hosts. An account whose admin switched a
  // permission off cannot use it in any session.
  const switchedOff = (u, perm) => publicUser(u).features?.[perm] === false;
  function mayMedia(room, c) {
    const u = actorUser(c);
    if (!u || c.guestId || u.role === 'viewer' || u.role === 'guest' || c.mode === 'share') return { ...NO_MEDIA };
    const allowed = isHost(c) || settingsOf(room.session).media === 'everyone' || breakouts.mayTalk(room, c);
    return { mic: allowed && !switchedOff(u, 'media.mic'), cam: allowed && !switchedOff(u, 'media.camera'), screen: isHost(c) && !switchedOff(u, 'media.camera') };
  }
  function mayRecord(room, c) {
    const u = actorUser(c);
    return !!u && isHost(c) && can(publicUser(u), 'media.record') && orgPolicy(room.tenantId).recording !== false;
  }
  // After a rule or role change, anyone now sending more than they may is told to stop.
  function enforceMedia(room) {
    for (const c of room.conns) {
      if (!c.media) continue;
      const may = mayMedia(room, c);
      const stop = Object.keys(NO_MEDIA).filter((k) => c.media[k] && !may[k]);
      if (!stop.length) continue;
      c.media = Object.fromEntries(Object.keys(NO_MEDIA).map((k) => [k, c.media[k] && may[k]]));
      send(c, { t: 'media.stopped', kinds: stop, reason: 'rules' });
    }
  }
  // Short-lived TURN credentials in the coturn "use-auth-secret" form. The secret never leaves the server.
  function iceServers(c) {
    const L = config.live || {};
    const out = [];
    if (L.stunUrls?.length) out.push({ urls: L.stunUrls });
    if (L.turnUrls?.length && L.turnSecret) {
      const username = `${Math.floor(Date.now() / 1000) + (L.turnTtlSeconds || 14400)}:${H(`turn:${c.subject}`).slice(0, 16)}`;
      out.push({ urls: L.turnUrls, username, credential: crypto.createHmac('sha1', L.turnSecret).update(username).digest('base64') });
    }
    return out;
  }
  function rtcBurst(c) {
    const t = Math.floor(Date.now() / 1000);
    if (c.rtcAt !== t) { c.rtcAt = t; c.rtcN = 0; }
    c.rtcN += 1;
    return c.rtcN > RTC_BURST;
  }
  // Relays one signalling message to another admitted connection, keeping only known fields.
  function relayRtc(room, c, msg) {
    if (rtcBurst(c)) return undefined;
    const to = [...room.conns].find((x) => x.cid === String(msg.to || '') && x.state === 'in');
    if (!to || to === c || breakouts.groupOf(room, to) !== breakouts.groupOf(room, c)) return undefined;
    const out = { t: 'rtc', from: c.cid };
    const d = msg.desc;
    if (d && typeof d === 'object' && ['offer', 'answer', 'rollback'].includes(d.type)) out.desc = { type: d.type, sdp: typeof d.sdp === 'string' ? d.sdp : '' };
    const k = msg.cand;
    if (k && typeof k === 'object') {
      out.cand = { candidate: String(k.candidate ?? '').slice(0, 1024), sdpMid: k.sdpMid == null ? null : String(k.sdpMid).slice(0, 64),
        sdpMLineIndex: Number.isInteger(k.sdpMLineIndex) ? k.sdpMLineIndex : null, usernameFragment: k.usernameFragment == null ? null : String(k.usernameFragment).slice(0, 256) };
    }
    if (msg.streams && typeof msg.streams === 'object') {
      out.streams = Object.fromEntries(Object.entries(msg.streams).slice(0, 4).filter(([id, kind]) => /^[\w{}-]{1,80}$/.test(id) && ['cam', 'screen'].includes(kind)));
    }
    if (msg.prefs && typeof msg.prefs === 'object') out.prefs = { low: !!msg.prefs.low, audioOnly: !!msg.prefs.audioOnly };
    if (!out.desc && !out.cand && !out.streams && !out.prefs) return undefined;
    return send(to, out);
  }
  function setRec(room, c, msg) {
    if (!mayRecord(room, c)) return err(c, 'record_not_allowed', orgPolicy(room.tenantId).recording === false ? 'Your organisation has turned off recording.' : 'Your account cannot record sessions.');
    const state = String(msg.state || '');
    if (!['recording', 'paused', 'off'].includes(state)) return err(c, 'bad_state', 'Unknown recording state.');
    const prev = room.rec;
    if (prev && prev.by !== c.subject) return err(c, 'rec_busy', `${prev.name} is already recording this session.`);
    clearTimeout(room.recTimer);
    if (state === 'off') {
      if (!prev) return undefined;
      room.rec = null;
      audit({ tenantId: room.tenantId, actorId: c.userId, action: 'live.recording_stopped', targetType: 'live_session', targetId: room.id });
      for (const x of room.conns) if (x !== c && x.state === 'in') send(x, { t: 'notice', text: `${c.name} stopped recording.` });
    } else {
      room.rec = { state, by: c.subject, name: c.name, since: prev?.since || now() };
      if (!prev) {
        audit({ tenantId: room.tenantId, actorId: c.userId, action: 'live.recording_started', targetType: 'live_session', targetId: room.id });
        for (const x of room.conns) if (x !== c && x.state === 'in') send(x, { t: 'notice', text: `${c.name} started recording. The board, shared screens, cameras that are on and voices can be recorded. Private chat is never recorded.` });
      }
    }
    return broadcastState(room);
  }
  // Everyone hears about a change at once in an ordinary class. In a hall, changes that come close
  // together (hundreds joining at the bell) are told together, at most about twice a second.
  const CROWD = 40;
  function broadcastState(room) {
    if (room.telling) return;
    const n = room.conns.size, wait = n <= CROWD ? 0 : Math.min(600, n * 3) - (Date.now() - (room.toldAt || 0));
    if (wait <= 0) return tellState(room);
    room.telling = setTimeout(() => { room.telling = 0; tellState(room); }, wait);
    room.telling.unref?.();
  }
  function tellState(room) {
    room.toldAt = Date.now();
    const seen = views(room);
    for (const c of room.conns) {
      if (c.mode === 'share') send(c, { t: 'share.state', captions: captions.on(room) });
      else if (!c.brief) send(c, stateFor(room, c));
      else sendChanges(room, c, seen);
    }
  }

  // A screen that asks for it gets only what changed among the people and connections, so a hall
  // of 300 does not send each of its members the other 299 every time someone raises a hand.
  // A view is one audience's list as { key: JSON }, shared by everyone who sees the same.
  const viewOf = (list, key) => new Map(list.map((x) => [x[key], JSON.stringify(x)]));
  function views(room) {
    const made = new Map(), once = (k, make) => { if (!made.has(k)) made.set(k, make()); return made.get(k); };
    const diffs = new Map();
    return {
      people: (host) => once(`p${host}`, () => viewOf(people(room, host), 'subject')),
      peers: (g) => once(`g${g}`, () => viewOf([...room.conns].filter((x) => x.state === 'in' && breakouts.groupOf(room, x) === g).map(peerOut), 'cid')),
      diff(from, to) {
        if (from === to) return null;
        const mine = diffs.get(from) || diffs.set(from, new Map()).get(from);
        if (!mine.has(to)) {
          const set = [...to].filter(([k, v]) => from.get(k) !== v).map(([, v]) => v), gone = [...from.keys()].filter((k) => !to.has(k));
          mine.set(to, set.length || gone.length ? `{"set":[${set.join(',')}],"gone":${JSON.stringify(gone)}}` : null);
        }
        return mine.get(to);
      },
    };
  }
  const peerOut = (x) => ({ cid: x.cid, subject: x.subject, name: x.name, role: x.role, media: x.media });
  function sendChanges(room, c, seen) {
    const now = { people: seen.people(isHost(c)), peers: c.state === 'in' ? seen.peers(breakouts.groupOf(room, c)) : NOBODY, rest: JSON.stringify(ownState(room, c)) };
    const was = c.told || { people: NOBODY, peers: NOBODY, rest: '' };
    const p = seen.diff(was.people, now.people), q = seen.diff(was.peers, now.peers);
    c.told = now;
    if (!p && !q && was.rest === now.rest) return;
    if (c.ws.readyState === 1) c.ws.send(`${now.rest.slice(0, -1)}${p ? `,"peopleChanged":${p}` : ''}${q ? `,"peersChanged":${q}` : ''}}`);
  }

  // ---------- messages ----------
  function canSee(m, c) {
    if (isGroupChat(m)) return isHost(c) || (!m.hidden_at && (m.author === c.subject || rooms.get(m.session_id)?.bo?.assign.get(c.subject) === m.recipient.slice(3)));
    if (isHost(c)) return m.kind !== 'private' || m.author === c.subject || m.recipient === c.subject || m.recipient === 'hosts';
    if (m.hidden_at) return false;
    if (m.kind === 'private') return m.author === c.subject || m.recipient === c.subject;
    if (m.kind === 'question') return !!m.approved_at || m.author === c.subject;
    return true;
  }
  function msgOut(m, c) {
    const host = isHost(c);
    return {
      id: m.id, kind: isGroupChat(m) ? 'group' : m.kind, text: m.text, author: m.author, authorName: m.author_name, authorRole: m.author_role,
      recipient: m.recipient, createdAt: m.created_at, pinned: !!m.pinned, approved: !!m.approved_at, answered: !!m.answered_at,
      ...(host ? { hidden: !!m.hidden_at, reports: db.prepare('SELECT COUNT(*) n FROM live_reports WHERE message_id = ?').get(m.id).n } : {}),
    };
  }
  const messageRow = (room, id) => db.prepare('SELECT * FROM live_messages WHERE id = ? AND session_id = ?').get(String(id || ''), room.id);
  function pushMessage(room, m, prev) {
    for (const c of room.conns) {
      if (c.state !== 'in') continue;
      if (canSee(m, c)) send(c, { t: 'message', message: msgOut(m, c) });
      else if (prev && canSee(prev, c)) send(c, { t: 'message.removed', id: m.id });
    }
  }

  // ---------- polls ----------
  function pollOut(p, c) {
    const votes = db.prepare('SELECT choice, COUNT(*) n FROM live_poll_votes WHERE poll_id = ? GROUP BY choice').all(p.id);
    const mine = db.prepare('SELECT choice FROM live_poll_votes WHERE poll_id = ? AND voter = ?').get(p.id, c.subject);
    const options = json(p.options, []);
    const showCounts = isHost(c) || p.status === 'closed' || !!mine;
    return { id: p.id, question: p.question, options, status: p.status, mine: mine ? mine.choice : null,
      counts: showCounts ? options.map((_, i) => votes.find((v) => v.choice === i)?.n || 0) : null, createdAt: p.created_at };
  }
  const pushPoll = (room, p) => { for (const c of room.conns) if (c.state === 'in') send(c, { t: 'poll', poll: pollOut(p, c) }); };

  function welcome(room, c) {
    const msgs = db.prepare('SELECT * FROM (SELECT * FROM live_messages WHERE session_id = ? ORDER BY created_at DESC LIMIT ?) ORDER BY created_at ASC').all(room.id, HISTORY * 2)
      .filter((m) => canSee(m, c)).slice(-HISTORY).map((m) => msgOut(m, c));
    const polls = db.prepare('SELECT * FROM live_polls WHERE session_id = ? ORDER BY created_at ASC').all(room.id).map((p) => pollOut(p, c));
    return { ...stateFor(room, c), captions: captions.linesFor(room, c), t: 'welcome', serverTime: now(), messages: msgs, polls, ice: iceServers(c) };
  }

  // ---------- breakout groups and captions ----------
  const breakouts = createBreakouts({ send, err: (...a) => err(...a), clean, isHost, broadcastState, enforceMedia, audit, talkAllowed: (room) => orgPolicy(room.tenantId).groupTalk !== false });
  const captions = createCaptions({ send, err: (...a) => err(...a), clean, isHost, broadcastState, audit, watching, groupOf: breakouts.groupOf,
    mayCaption: (room, c) => !c.guestId && (isHost(c) || mayMedia(room, c).mic) });

  // ---------- actions ----------
  const err = (c, code, message) => send(c, { t: 'error', code, message });
  function subjectConns(room, subject) { return [...room.conns].filter((c) => c.subject === subject && c.mode !== 'share'); }
  function actorUser(c) { return c.userId ? userRow(c.userId) : null; }

  function postMessage(room, c, { kind = 'public', text, to }) {
    const st = settingsOf(room.session);
    const body = clean(text, MAX_TEXT);
    if (!body) return err(c, 'empty', 'Write a message first.');
    const t = Date.now();
    c.sent = (c.sent || []).filter((x) => x > t - CHAT_BURST.ms);
    if (c.sent.length >= CHAT_BURST.n) return err(c, 'slow_down', 'You are sending messages quickly. Wait a few seconds.');
    if (room.muted.has(c.subject) && !isHost(c)) return err(c, 'muted', 'The host has paused your chat.');
    const u = actorUser(c);
    const canChat = isHost(c) || (u ? can(publicUser(u), 'chat.use') : false);
    let recipient = null;
    if (kind === 'announcement') { if (!isHost(c)) return err(c, 'not_host', 'Only hosts post announcements.'); }
    else if (kind === 'public') {
      if (!isHost(c) && (st.chat !== 'everyone' || !canChat)) return err(c, 'chat_off', st.chat === 'off' ? 'Chat is off for this session.' : 'Only hosts can post in chat right now.');
    } else if (kind === 'question') {
      if (!st.questions) return err(c, 'questions_off', 'Questions are off for this session.');
      if (!canChat && !c.guestId) return err(c, 'not_allowed', 'Your account cannot post.');
    } else if (kind === 'group') {
      const g = breakouts.groupOf(room, c);
      if (!g) return err(c, 'no_group', 'You are not in a group now.');
      if (!isHost(c) && (st.chat === 'off' || !canChat)) return err(c, 'chat_off', st.chat === 'off' ? 'Chat is off for this session.' : 'Your account cannot post.');
      kind = 'private'; // kept with private messages, so it never reaches the room, recordings or reviews
      recipient = `bo:${g}`;
    } else if (kind === 'private') {
      if (st.privateChat === 'off') return err(c, 'private_off', 'Private messages are off for this session.');
      const target = String(to || '');
      if (target === 'hosts') { if (isHost(c)) return err(c, 'bad_recipient', 'Choose a person.'); recipient = 'hosts'; }
      else {
        const tc = subjectConns(room, target).find((x) => x.state === 'in');
        if (!tc || target === c.subject) return err(c, 'bad_recipient', 'That person is not in the session.');
        const peer = !isHost(c) && !isHost(tc);
        if (peer && (st.privateChat !== 'everyone' || !orgPolicy(room.tenantId).peerPrivateChat)) return err(c, 'private_off', 'Private messages go to hosts only in this session.');
        if (!isHost(c) && !canChat) return err(c, 'not_allowed', 'Your account cannot post.');
        recipient = target;
      }
    } else return err(c, 'bad_kind', 'Unknown message kind.');
    c.sent.push(t);
    const m = { id: randomId(), tenant_id: room.tenantId, session_id: room.id, author: c.subject, author_name: c.name, author_role: c.role, kind, recipient, text: body,
      approved_at: kind === 'question' && isHost(c) ? now() : null, answered_at: null, pinned: 0, hidden_at: null, hidden_by: null, created_at: now() };
    db.prepare(`INSERT INTO live_messages (id, tenant_id, session_id, author, author_name, author_role, kind, recipient, text, approved_at, pinned, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(m.id, m.tenant_id, m.session_id, m.author, m.author_name, m.author_role, m.kind, m.recipient, m.text, m.approved_at, 0, m.created_at);
    pushMessage(room, m);
  }

  function moderateMessage(room, c, { id, action }) {
    const m = messageRow(room, id);
    if (!m) return err(c, 'not_found', 'That message is gone.');
    if (action === 'report') {
      if (m.author === c.subject) return err(c, 'self', 'You cannot report your own message.');
      if (!canSee(m, c)) return err(c, 'not_found', 'That message is gone.');
      db.prepare('INSERT OR IGNORE INTO live_reports (message_id, reporter, created_at) VALUES (?, ?, ?)').run(m.id, c.subject, now());
      audit({ tenantId: room.tenantId, actorId: c.userId, action: 'live.message_reported', targetType: 'live_message', targetId: m.id, detail: { session: room.id } });
      for (const h of room.conns) if (isHost(h) && h.state === 'in') { send(h, { t: 'message', message: msgOut(m, h) }); send(h, { t: 'notice', text: `A message from ${m.author_name} was reported.` }); }
      return send(c, { t: 'notice', text: 'Thanks. The hosts will review it.' });
    }
    if (!isHost(c)) return err(c, 'not_host', 'Only hosts can do this.');
    const prev = { ...m };
    if (action === 'hide') db.prepare('UPDATE live_messages SET hidden_at = ?, hidden_by = ? WHERE id = ?').run(now(), c.subject, m.id);
    else if (action === 'unhide') db.prepare('UPDATE live_messages SET hidden_at = NULL, hidden_by = NULL WHERE id = ?').run(m.id);
    else if (action === 'pin' || action === 'unpin') {
      if (m.kind === 'private') return err(c, 'bad_action', 'Private messages cannot be pinned.');
      db.prepare('UPDATE live_messages SET pinned = ? WHERE id = ?').run(action === 'pin' ? 1 : 0, m.id);
    } else if (action === 'approve') {
      if (m.kind !== 'question') return err(c, 'bad_action', 'Only questions are approved.');
      db.prepare('UPDATE live_messages SET approved_at = COALESCE(approved_at, ?) WHERE id = ?').run(now(), m.id);
    } else if (action === 'answered') db.prepare('UPDATE live_messages SET answered_at = COALESCE(answered_at, ?) WHERE id = ?').run(now(), m.id);
    else return err(c, 'bad_action', 'Unknown action.');
    if (action === 'hide') audit({ tenantId: room.tenantId, actorId: c.userId, action: 'live.message_hidden', targetType: 'live_message', targetId: m.id, detail: { session: room.id } });
    pushMessage(room, messageRow(room, m.id), prev);
  }

  function handle(room, c, msg, size) {
    const st = room.session;
    if (msg.t === 'ping') return send(c, { t: 'pong', serverTime: now() });
    if (c.mode === 'share') return undefined; // a share window only watches
    if (c.state !== 'in') return err(c, 'waiting', 'Wait for the host to let you in.');
    if (msg.t.startsWith('bo.')) return breakouts.handle(room, c, msg);
    if (msg.t === 'cap' || msg.t === 'cap.fix' || msg.t.startsWith('caps.')) return captions.handle(room, c, msg);
    switch (msg.t) {
      case 'scene': case 'frame': case 'ink': case 'pointer': case 'media': return stageMessage(room, c, msg, size);
      case 'rtc': return relayRtc(room, c, msg);
      case 'media.state': {
        const may = mayMedia(room, c);
        const want = { mic: !!msg.mic, cam: !!msg.cam, screen: !!msg.screen };
        const refused = Object.keys(want).filter((k) => want[k] && !may[k]);
        c.media = { mic: want.mic && may.mic, cam: want.cam && may.cam, screen: want.screen && may.screen };
        if (refused.length) { send(c, { t: 'media.stopped', kinds: refused, reason: 'rules' }); err(c, 'media_not_allowed', refused.includes('screen') ? 'Only hosts share their screen.' : 'The host has not turned on cameras and mics for participants.'); }
        return broadcastState(room);
      }
      case 'media.stop': {
        if (!isHost(c)) return err(c, 'not_host', 'Only hosts can turn off someone’s camera or mic.');
        const kinds = (Array.isArray(msg.kinds) ? msg.kinds : Object.keys(NO_MEDIA)).filter((k) => k in NO_MEDIA);
        const targets = subjectConns(room, String(msg.subject || ''));
        if (!targets.length || targets.some((x) => x.role === 'host')) return err(c, 'bad_target', 'You cannot turn this off for this person.');
        for (const x of targets) {
          const on = kinds.filter((k) => x.media[k]);
          if (!on.length) continue;
          x.media = { ...x.media, ...Object.fromEntries(on.map((k) => [k, false])) };
          send(x, { t: 'media.stopped', kinds: on, reason: 'host', by: c.name });
        }
        return broadcastState(room);
      }
      case 'rec': return setRec(room, c, msg);
      case 'chat': return postMessage(room, c, msg);
      case 'message': return moderateMessage(room, c, msg);
      case 'hand': {
        const subject = msg.subject && isHost(c) ? String(msg.subject) : c.subject;
        if (msg.up && subject === c.subject) room.hands.set(subject, room.hands.get(subject) || now());
        else room.hands.delete(subject);
        return broadcastState(room);
      }
      case 'poll.create': {
        if (!isHost(c)) return err(c, 'not_host', 'Only hosts run polls.');
        const q = clean(msg.question, 200);
        const options = (Array.isArray(msg.options) ? msg.options : []).map((o) => clean(o, 80)).filter(Boolean).slice(0, 8);
        if (!q || options.length < 2) return err(c, 'bad_poll', 'A poll needs a question and at least two options.');
        const p = { id: randomId(), question: q, options: JSON.stringify(options), status: 'open', created_at: now() };
        db.prepare('INSERT INTO live_polls (id, tenant_id, session_id, question, options, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(p.id, room.tenantId, room.id, q, p.options, c.subject, p.created_at);
        return pushPoll(room, p);
      }
      case 'poll.vote': {
        const p = db.prepare('SELECT * FROM live_polls WHERE id = ? AND session_id = ?').get(String(msg.id || ''), room.id);
        if (!p || p.status !== 'open') return err(c, 'poll_closed', 'This poll is closed.');
        const choice = Number(msg.choice);
        if (!Number.isInteger(choice) || choice < 0 || choice >= json(p.options, []).length) return err(c, 'bad_choice', 'Choose an option.');
        const r = db.prepare('INSERT OR IGNORE INTO live_poll_votes (poll_id, voter, choice, created_at) VALUES (?, ?, ?, ?)').run(p.id, c.subject, choice, now());
        if (!r.changes) return err(c, 'voted', 'You already voted.');
        return pushPoll(room, p);
      }
      case 'poll.close': {
        if (!isHost(c)) return err(c, 'not_host', 'Only hosts run polls.');
        db.prepare("UPDATE live_polls SET status = 'closed', closed_at = ? WHERE id = ? AND session_id = ?").run(now(), String(msg.id || ''), room.id);
        const p = db.prepare('SELECT * FROM live_polls WHERE id = ?').get(String(msg.id || ''));
        return p && pushPoll(room, p);
      }
      case 'admit': case 'deny': {
        if (!isHost(c)) return err(c, 'not_host', 'Only hosts admit people.');
        const targets = msg.all ? [...room.conns].filter((x) => x.state === 'waiting') : subjectConns(room, String(msg.subject || '')).filter((x) => x.state === 'waiting');
        if (msg.t === 'admit' && st.status !== 'live') return err(c, 'not_live', 'Start the session first.');
        for (const x of targets) {
          if (msg.t === 'admit') admitConn(room, x);
          else { send(x, { t: 'denied' }); x.ws.close(4001, 'denied'); }
        }
        return broadcastState(room);
      }
      case 'mute': {
        if (!isHost(c)) return err(c, 'not_host', 'Only hosts can pause chat.');
        const subject = String(msg.subject || '');
        if (msg.on) room.muted.add(subject); else room.muted.delete(subject);
        return broadcastState(room);
      }
      case 'remove': {
        if (!isHost(c)) return err(c, 'not_host', 'Only hosts remove people.');
        const subject = String(msg.subject || '');
        const targets = subjectConns(room, subject);
        if (!targets.length || targets.some(isHost)) return err(c, 'bad_target', 'You cannot remove this person.');
        db.prepare('INSERT OR IGNORE INTO live_removals (session_id, subject, removed_by, created_at) VALUES (?, ?, ?, ?)').run(room.id, subject, c.subject, now());
        audit({ tenantId: room.tenantId, actorId: c.userId, action: 'live.removed', targetType: subject.startsWith('u:') ? 'user' : 'live_guest', targetId: subject.slice(2), detail: { session: room.id } });
        for (const x of targets) { send(x, { t: 'removed', reason: 'host' }); x.ws.close(4002, 'removed'); }
        return undefined;
      }
      default: return err(c, 'bad_message', 'Unknown action.');
    }
  }

  function attach(ws, p, brief) {
    const s = sessionRow(p.s);
    const u = p.u ? userRow(p.u) : null;
    const g = p.g ? db.prepare('SELECT * FROM live_guests WHERE id = ? AND session_id = ?').get(p.g, p.s) : null;
    const subject = u ? `u:${u.id}` : g ? `g:${g.id}` : null;
    if (!s || s.status === 'ended' || !subject || (u && u.status !== 'active') || removed(s.id, subject)) { ws.close(4003, 'not allowed'); return; }
    // The role is re-read now: someone made co-host after their ticket was issued is a co-host.
    const role = u ? (roleIn(s, u) || (p.l ? 'participant' : null)) : 'guest';
    if (!role) { ws.close(4003, 'not allowed'); return; }
    const room = roomFor(s);
    room.session = s;
    const c = { ws, cid: randomId(), subject, userId: u?.id || null, guestId: g?.id || null, linkId: p.l || null, name: u ? u.display_name : `${g.name} (guest)`, role, device: p.d, state: 'waiting', brief, alive: true, intervalId: null, media: { ...NO_MEDIA } };
    if (p.m === 'share') {
      if (!isHost(c)) { ws.close(4003, 'not allowed'); return; }
      c.mode = 'share';
      c.state = 'share';
    }
    room.conns.add(c);
    if (c.mode === 'share') {
      send(c, { t: 'share.welcome', session: { id: s.id, title: s.title, status: s.status, captions: captions.on(room) }, captions: captions.linesFor(room, c).slice(-3) });
      sendStage(room, c);
    }
    const st = settingsOf(s);
    const skipWaiting = isHost(c) || (s.status === 'live' && (room.admitted.has(subject) || (!st.waitingRoom && !c.guestId)));
    if (c.mode === 'share') { /* watches only */ }
    else if (skipWaiting) admitConn(room, c);
    else send(c, { t: 'waiting', reason: s.status === 'live' ? 'admission' : 'not_started', session: { title: s.title, host: userRow(s.host_id).display_name, scheduledFor: s.scheduled_for } });
    if (c.mode !== 'share') broadcastState(room);
    ws.on('pong', () => {
      c.alive = true;
      if (c.intervalId) db.prepare('UPDATE attendance_intervals SET last_seen_at = ? WHERE id = ?').run(now(), c.intervalId);
    });
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      // Only hosts may send board pages and images; anything else that large closes the socket.
      if (data.length > STAGE.small && !(isHost(c) && c.state === 'in')) { ws.close(1009, 'message too big'); return; }
      const msg = json(String(data), null);
      if (!msg || typeof msg.t !== 'string') return err(c, 'bad_message', 'Malformed message.');
      try { room.session = sessionRow(room.id) || room.session; handle(room, c, msg, data.length); }
      catch (e) { console.error(`[bright-board] live ${msg.t}: ${e?.name}: ${e?.message}`); err(c, 'server_error', 'Something went wrong.'); }
    });
    ws.on('close', () => {
      closeInterval(c);
      room.conns.delete(c);
      if (!subjectConns(room, subject).length) {
        room.hands.delete(subject);
        // The recording runs on the host's device; if they do not come back, the indicator ends.
        if (room.rec?.by === subject) {
          clearTimeout(room.recTimer);
          room.recTimer = setTimeout(() => {
            if (!room.rec || room.rec.by !== subject || subjectConns(room, subject).length) return;
            room.rec = null;
            audit({ tenantId: room.tenantId, actorId: c.userId, action: 'live.recording_stopped', targetType: 'live_session', targetId: room.id, detail: { reason: 'left' } });
            broadcastState(room);
          }, REC_GRACE_MS);
          room.recTimer.unref?.();
        }
      }
      // An empty live room keeps who was admitted and whose chat is paused until the session ends.
      if (!room.conns.size && room.session.status !== 'live') rooms.delete(room.id);
      else broadcastState(room);
    });
  }

  // ---------- WebSocket plumbing ----------
  const wss = new WebSocketServer({ noServer: true, maxPayload: STAGE.media + 4096 });
  function originOk(req) {
    const origin = req.headers.origin;
    if (!origin) return false;
    try {
      const o = new URL(origin);
      return o.host === req.headers.host || o.origin === new URL(config.publicUrl).origin;
    } catch { return false; }
  }
  function handleUpgrade(req, socket, head) {
    const url = new URL(req.url, 'http://local');
    const refuse = (code, text) => { socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\n\r\n`); socket.destroy(); };
    if (url.pathname !== '/api/live/ws') return refuse(404, 'Not Found');
    if (!originOk(req)) return refuse(403, 'Forbidden');
    const p = readTicket(url.searchParams.get('ticket'));
    if (!p) return refuse(401, 'Unauthorized');
    wss.handleUpgrade(req, socket, head, (ws) => attach(ws, p, url.searchParams.get('brief') === '1'));
  }

  // Dead connections end their attendance interval at the last answered heartbeat. Members who
  // were suspended or whose access ended leave at the next beat.
  const beat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const c of room.conns) {
        if (!c.alive) { c.ws.terminate(); continue; }
        if (c.userId && userRow(c.userId)?.status !== 'active') { send(c, { t: 'removed', reason: 'access' }); c.ws.close(4003, 'access ended'); continue; }
        c.alive = false;
        try { c.ws.ping(); } catch { /* closing */ }
      }
    }
  }, heartbeatMs);
  beat.unref();

  // After a crash or restart, open intervals end at the last heartbeat the server saw.
  // In-person check-ins stay open until the session ends.
  db.prepare("UPDATE attendance_intervals SET left_at = last_seen_at WHERE left_at IS NULL AND source = 'live'").run();

  function closeAll() {
    clearInterval(beat);
    for (const room of rooms.values()) { clearTimeout(room.recTimer); clearTimeout(room.telling); breakouts.stop(room); for (const c of room.conns) { closeInterval(c); c.ws.terminate(); } }
    rooms.clear();
  }

  return {
    list, create, get, update, start, end, setCohost, createLink, revokeLink, linkInfo,
    memberTicket, linkTicket, guestTicket, handleUpgrade, closeAll, orgPolicy, roleIn, sessionRow, rooms, gates, hosting, audienceOf, invitedIds, cancel, createSolo, setSoloAudience, originOk,
    watch: (f) => watchers.push(f),
  };
}

function pick(o, keys) {
  const out = {};
  for (const k of keys) if (o?.[k] !== undefined) out[k] = o[k];
  return out;
}
