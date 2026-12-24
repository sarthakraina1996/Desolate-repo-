// Verified attendance. Built only from authorised, server-timed events: admitted live
// connections and in-person QR check-ins. Overlapping intervals from reconnects and second
// devices are merged per person, so time is never counted twice. Status (present, late,
// partial, absent) comes from configurable thresholds; participation is reported separately and
// nothing is inferred from a camera. Manual corrections keep the computed value, need a reason
// and are audited. Guests appear apart and never as verified attendance.
import { now } from '../db.js';
import { randomId, keyedHash, safeEqual } from '../security.js';
import { can } from '../../shared/roles.js';
import { writeXlsx } from '../../shared/xlsx-writer.js';
import { AppError } from './accounts.js';
import { csvCell } from '../csv.js';

const fail = (status, code, message) => { throw new AppError(status, code, message); };
const QR_STEP_MS = 30_000;
const STATUSES = ['present', 'late', 'partial', 'absent', 'excused'];
const json = (s, d) => { try { return JSON.parse(s ?? ''); } catch { return d; } };

// Merges [start, end] intervals and returns the covered milliseconds and merged spans.
export function mergeIntervals(spans) {
  const sorted = spans.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const merged = [];
  for (const [a, b] of sorted) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  return { ms: merged.reduce((t, [a, b]) => t + (b - a), 0), merged };
}

export function createAttendance({ db, config, accounts, live }) {
  const { audit, userRow, publicUser } = accounts;
  const H = (v) => keyedHash(config.secret, v);

  // Hosts and co-hosts see their session; admins with audit permission see any in their organisation.
  function canReport(u, s) {
    if (!s || s.tenant_id !== u.tenant_id) return false;
    const role = live.roleIn(s, u);
    return role === 'host' || role === 'cohost' || can(publicUser(u), 'audit.view');
  }
  function reportable(u, id) {
    const s = live.sessionRow(id);
    if (!canReport(u, s)) fail(404, 'not_found', 'No such session.');
    return s;
  }

  function thresholds(s) {
    const org = live.orgPolicy(s.tenant_id);
    const st = json(s.settings, {});
    return { lateMinutes: st.lateMinutes ?? org.lateMinutes, partialPercent: st.partialPercent ?? org.partialPercent };
  }

  // ---------- one session ----------
  function sessionReport(s) {
    const t0 = s.started_at ? Date.parse(s.started_at) : null;
    const t1 = s.ended_at ? Date.parse(s.ended_at) : Date.now();
    const duration = t0 ? Math.max(0, t1 - t0) : 0;
    const th = thresholds(s);
    const hostIds = new Set([s.host_id, ...db.prepare('SELECT user_id FROM live_cohosts WHERE session_id = ?').all(s.id).map((r) => r.user_id)]);
    const intervals = db.prepare('SELECT * FROM attendance_intervals WHERE session_id = ? ORDER BY joined_at').all(s.id);
    const corrections = db.prepare(`SELECT c.*, a.display_name actor_name FROM attendance_corrections c JOIN users a ON a.id = c.actor_id
                                    WHERE c.session_id = ? ORDER BY c.created_at`).all(s.id);
    // Expected people: everyone in the named classes or teams. Org-wide and link-only sessions
    // have no fixed roster, so only people who attended or were corrected appear.
    const groups = json(s.groups, []).map((g) => g.toLowerCase());
    const expected = s.only_invited ? live.audienceOf(s) : s.audience === 'groups' && groups.length
      ? db.prepare(`SELECT * FROM users WHERE tenant_id = ? AND status <> 'cancelled' AND group_name IS NOT NULL`).all(s.tenant_id).filter((u) => groups.includes(u.group_name.toLowerCase()))
      : [];
    const people = new Map();
    const add = (u) => { if (u && !hostIds.has(u.id) && !people.has(u.id)) people.set(u.id, u); };
    expected.forEach(add);
    for (const i of intervals) if (i.user_id) add(userRow(i.user_id));
    for (const c of corrections) add(userRow(c.user_id));

    const participation = new Map();
    for (const r of db.prepare(`SELECT author, kind, COUNT(*) n FROM live_messages WHERE session_id = ? GROUP BY author, kind`).all(s.id)) {
      const p = participation.get(r.author) || { messages: 0, questions: 0, votes: 0 };
      if (r.kind === 'question') p.questions += r.n; else p.messages += r.n;
      participation.set(r.author, p);
    }
    for (const r of db.prepare(`SELECT v.voter, COUNT(*) n FROM live_poll_votes v JOIN live_polls p ON p.id = v.poll_id WHERE p.session_id = ? GROUP BY v.voter`).all(s.id)) {
      const p = participation.get(r.voter) || { messages: 0, questions: 0, votes: 0 };
      p.votes += r.n;
      participation.set(r.voter, p);
    }

    const clip = (i) => {
      const a = Math.max(Date.parse(i.joined_at), t0 ?? Infinity);
      const b = Math.min(i.left_at ? Date.parse(i.left_at) : t1, t1);
      return [a, b];
    };
    const rows = [...people.values()].map((u) => {
      const mine = intervals.filter((i) => i.user_id === u.id);
      const liveSpans = mine.filter((i) => i.source === 'live').map(clip);
      const { ms } = mergeIntervals(mine.map(clip));
      const firstJoin = mine.length ? Math.min(...mine.map((i) => Math.max(Date.parse(i.joined_at), t0 ?? 0))) : null;
      const lastLeave = mine.length ? Math.max(...mine.map((i) => Math.min(i.left_at ? Date.parse(i.left_at) : t1, t1))) : null;
      const late = !!(firstJoin && t0 && firstJoin > t0 + th.lateMinutes * 60_000);
      // Partial is judged once the session has ended; until then the time is still running.
      const partial = s.status === 'ended' && !!(ms && duration && ms < (duration * th.partialPercent) / 100);
      const computed = !mine.length || !ms ? (mine.some((i) => i.source === 'qr') ? 'present' : 'absent') : partial ? 'partial' : late ? 'late' : 'present';
      const corr = corrections.filter((c) => c.user_id === u.id);
      const last = corr[corr.length - 1];
      return {
        userId: u.id, name: u.display_name, memberId: u.member_id, group: u.group_name,
        status: last ? last.status : computed, computed, late, partial,
        firstJoin: firstJoin ? new Date(firstJoin).toISOString() : null,
        lastLeave: lastLeave ? new Date(lastLeave).toISOString() : null,
        minutes: Math.round(ms / 60_000), joins: liveSpans.length, devices: new Set(mine.map((i) => i.device_id).filter(Boolean)).size,
        inPerson: mine.some((i) => i.source === 'qr'),
        participation: participation.get(`u:${u.id}`) || { messages: 0, questions: 0, votes: 0 },
        correction: last ? { status: last.status, reason: last.reason, by: last.actor_name, at: last.created_at } : null,
        corrections: corr.length,
      };
    }).sort((a, b) => a.name.localeCompare(b.name));

    const guests = db.prepare('SELECT g.id, g.name FROM live_guests g WHERE g.session_id = ?').all(s.id).map((g) => {
      const { ms } = mergeIntervals(intervals.filter((i) => i.guest_id === g.id).map(clip));
      return { name: g.name, minutes: Math.round(ms / 60_000), verified: false };
    });
    return {
      session: { id: s.id, title: s.title, kind: s.kind, status: s.status, startedAt: s.started_at, endedAt: s.ended_at, minutes: Math.round(duration / 60_000), groups: json(s.groups, []), host: userRow(s.host_id).display_name },
      thresholds: th, rows, guests,
      totals: STATUSES.reduce((o, k) => ({ ...o, [k]: rows.filter((r) => r.status === k).length }), {}),
    };
  }

  function report(u, id) { return sessionReport(reportable(u, id)); }

  function correct(u, id, { userId, status, reason } = {}) {
    const s = reportable(u, id);
    if (!STATUSES.includes(status)) fail(400, 'bad_status', 'Choose present, late, partial, absent or excused.');
    const why = String(reason || '').trim().slice(0, 300);
    if (why.length < 3) fail(400, 'reason_required', 'Give a reason for the correction.');
    const target = db.prepare("SELECT * FROM users WHERE id = ? AND tenant_id = ? AND status <> 'cancelled'").get(String(userId || ''), s.tenant_id);
    if (!target) fail(404, 'not_found', 'No such member in your organisation.');
    if (target.id === s.host_id) fail(400, 'host', 'The host is not part of the attendance list.');
    db.prepare('INSERT INTO attendance_corrections (id, tenant_id, session_id, user_id, status, reason, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(randomId(), s.tenant_id, s.id, target.id, status, why, u.id, now());
    // The reason is kept with the correction; the audit row holds metadata only.
    audit({ tenantId: s.tenant_id, actorId: u.id, action: 'attendance.corrected', targetType: 'user', targetId: target.id, detail: { session: s.id, status } });
    return sessionReport(s);
  }

  // ---------- in-person check-in with a rotating QR code ----------
  const qrCode = (s, step) => H(`live-qr:${s.id}:${step}`).slice(0, 10);
  function checkinCode(u, id) {
    const s = live.sessionRow(id);
    const role = live.roleIn(s, u);
    if (role !== 'host' && role !== 'cohost') fail(404, 'not_found', 'No such session.');
    if (s.status !== 'live') fail(409, 'not_live', 'Start the session to show the check-in code.');
    const step = Math.floor(Date.now() / QR_STEP_MS);
    const code = qrCode(s, step);
    return { code, url: `${config.publicUrl}/checkin/${s.id}?c=${code}`, refreshInMs: (step + 1) * QR_STEP_MS - Date.now() };
  }
  function checkin(u, id, { code } = {}, deviceId) {
    const s = live.sessionRow(id);
    const role = live.roleIn(s, u);
    if (!role) fail(404, 'not_found', 'No such session.');
    if (s.status !== 'live') fail(409, 'not_live', s.status === 'ended' ? 'This session has ended.' : 'The session has not started yet.');
    const step = Math.floor(Date.now() / QR_STEP_MS);
    // The code on screen and the one just before it (a scan can straddle a change).
    if (![step, step - 1].some((st) => safeEqual(String(code || ''), qrCode(s, st)))) fail(400, 'code_expired', 'This code has changed. Scan the code on the screen again.');
    if (db.prepare("SELECT 1 FROM live_removals WHERE session_id = ? AND subject = ?").get(s.id, `u:${u.id}`)) fail(403, 'removed', 'The host removed you from this session.');
    const open = db.prepare("SELECT joined_at FROM attendance_intervals WHERE session_id = ? AND user_id = ? AND source = 'qr' AND left_at IS NULL").get(s.id, u.id);
    if (!open) {
      db.prepare("INSERT INTO attendance_intervals (id, tenant_id, session_id, user_id, device_id, source, joined_at, last_seen_at) VALUES (?, ?, ?, ?, ?, 'qr', ?, ?)")
        .run(randomId(), s.tenant_id, s.id, u.id, deviceId ? String(deviceId).slice(0, 80) : null, now(), now());
    }
    return { ok: true, title: s.title, at: open ? open.joined_at : now(), already: !!open };
  }

  // ---------- reports across sessions: class, team, person, date range ----------
  function range(u, { from, to, group, member } = {}) {
    const admin = can(publicUser(u), 'audit.view');
    const f = from ? new Date(from) : new Date(Date.now() - 30 * 864e5);
    const t = to ? new Date(new Date(to).getTime() + 864e5) : new Date(Date.now() + 864e5);
    if (Number.isNaN(+f) || Number.isNaN(+t)) fail(400, 'bad_range', 'Choose valid dates.');
    const sessions = db.prepare(`SELECT * FROM live_sessions WHERE tenant_id = ? AND started_at IS NOT NULL AND started_at >= ? AND started_at < ? ORDER BY started_at`)
      .all(u.tenant_id, f.toISOString(), t.toISOString())
      .filter((s) => admin || ['host', 'cohost'].includes(live.roleIn(s, u)));
    const g = String(group || '').trim().toLowerCase();
    const m = String(member || '').trim().toLowerCase();
    const rows = [];
    for (const s of sessions) {
      const r = sessionReport(s);
      for (const p of r.rows) {
        if (g && (p.group || '').toLowerCase() !== g) continue;
        if (m && p.memberId.toLowerCase() !== m && !p.name.toLowerCase().includes(m)) continue;
        rows.push({ date: s.started_at, sessionId: s.id, session: s.title, host: r.session.host, sessionMinutes: r.session.minutes, ...p });
      }
    }
    return { from: f.toISOString().slice(0, 10), to: new Date(t.getTime() - 864e5).toISOString().slice(0, 10), sessions: sessions.length, rows };
  }

  const HEAD = ['Date', 'Session', 'Host', 'Name', 'Member ID', 'Class or team', 'Status', 'Computed status', 'First joined', 'Last left', 'Minutes attended', 'Session minutes', 'Joins', 'In person', 'Messages', 'Questions', 'Poll votes', 'Correction reason', 'Corrected by'];
  const line = (r) => [r.date, r.session, r.host, r.name, r.memberId, r.group || '', r.status, r.computed, r.firstJoin || '', r.lastLeave || '', r.minutes, r.sessionMinutes, r.joins, r.inPerson ? 'yes' : 'no',
    r.participation.messages, r.participation.questions, r.participation.votes, r.correction?.reason || '', r.correction?.by || ''];

  // Exports are scoped like the report, formula-safe, and audited (metadata only).
  function exportRows(u, rows, format, scope) {
    audit({ tenantId: u.tenant_id, actorId: u.id, action: 'attendance.exported', detail: { rows: rows.length, format, ...scope } });
    if (format === 'xlsx') {
      const body = rows.map((r) => line(r).map((v, i) => (i === 0 || i === 8 || i === 9) && v ? { v: new Date(v), fmt: 'dd-mmm-yyyy hh:mm' } : v));
      return { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body: Buffer.from(writeXlsx([{ name: 'Attendance', frozen: { rows: 1 }, widths: [18, 28, 18, 22, 12, 14, 10, 14, 18, 18, 10, 10, 8, 10, 10, 10, 10, 30, 18], rows: [HEAD.map((h) => ({ v: h, bold: true, fill: 'EDF3FF' })), ...body] }])) };
    }
    return { type: 'text/csv; charset=utf-8', body: '\uFEFF' + [HEAD, ...rows.map(line)].map((l) => l.map(csvCell).join(',')).join('\r\n') + '\r\n' };
  }
  function exportSession(u, id, format) {
    const s = reportable(u, id);
    const r = sessionReport(s);
    return exportRows(u, r.rows.map((p) => ({ date: s.started_at || '', session: s.title, host: r.session.host, sessionMinutes: r.session.minutes, ...p })), format, { session: s.id });
  }
  function exportRange(u, q, format) {
    const r = range(u, q);
    return exportRows(u, r.rows, format, { from: r.from, to: r.to, group: q.group || null });
  }

  return { report, correct, checkinCode, checkin, range, exportSession, exportRange, sessionReport };
}
