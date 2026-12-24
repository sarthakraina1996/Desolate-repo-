// Telling people about a session: on their start page, and by email if the host asks for it.
// Also the numbers a host needs to send a WhatsApp message by hand. Nothing here sends to a phone.
import { randomId } from '../security.js';
import { AppError } from './accounts.js';
import { now, later, tx } from '../db.js';
import { can } from '../../shared/roles.js';
import { fullPhone, COUNTRY } from '../../shared/phone.js';

const fail = (status, code, message) => { throw new AppError(status, code, message); };
const json = (s, d) => { try { return JSON.parse(s ?? ''); } catch { return d; } };
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function createNotices({ db, config, accounts, live, mailer, storage }) {
  const { audit, userRow, tenantOf, publicUser } = accounts;
  const country = (tenantId) => storage.settings(tenantId).phoneCountry || COUNTRY;

  // ---------- who there is to choose from ----------
  // Everyone's name and class, whether they can be reached, and who the last session was for.
  function people(u) {
    if (!can(publicUser(u), 'session.run')) fail(403, 'not_allowed', 'Your account cannot run live sessions.');
    const list = db.prepare(`SELECT id, display_name name, group_name grp, role, email IS NOT NULL hasEmail, phone IS NOT NULL hasPhone FROM users
                             WHERE tenant_id = ? AND status IN ('active', 'invited') AND id <> ? ORDER BY display_name COLLATE NOCASE LIMIT 5000`).all(u.tenant_id, u.id)
      .map((p) => ({ id: p.id, name: p.name, group: p.grp || null, role: p.role, email: !!p.hasEmail, phone: !!p.hasPhone }));
    const known = new Map();
    for (const p of list) if (p.group) { const k = p.group.toLowerCase(); if (!known.has(k)) known.set(k, { name: p.group, count: 0 }); known.get(k).count += 1; }
    // The last whole class is what a new session most often wants again; the last few people picked are
    // offered beside it, never taken by themselves.
    const latest = (picked) => db.prepare(`SELECT * FROM live_sessions WHERE host_id = ? AND solo = 0 AND cancelled_at IS NULL AND audience = 'groups' AND only_invited = ? ${picked ? '' : "AND groups <> '[]'"} ORDER BY created_at DESC LIMIT 1`).get(u.id, picked);
    const c = latest(0), few = latest(1);
    return { people: list, groups: [...known.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), last: c ? { title: c.title, groups: json(c.groups, []) } : null, lastPicked: few ? { title: few.title, people: live.invitedIds(few.id) } : null, mail: mailer.transport };
  }

  // ---------- telling ----------
  const audienceFor = (s) => live.audienceOf(s, { pending: true }).filter((p) => p.id !== s.host_id);
  function tell(u, id, { kind = 'reminder', email = false } = {}) {
    const { s } = live.hosting(u, id);
    if (!can(publicUser(u), 'session.invite')) fail(403, 'not_allowed', 'Your account cannot invite people to sessions.');
    if (s.solo) fail(400, 'not_a_session', 'There is no session to tell people about.');
    if (s.status === 'ended' && kind !== 'cancelled') fail(409, 'ended', 'This session has ended.');
    const to = audienceFor(s);
    const byMail = !!email && mailer.on;
    // "New" goes only to people who have not been told; anything else goes to everyone, once.
    const put = db.prepare(`INSERT INTO live_notices (id, tenant_id, session_id, user_id, kind, email, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (session_id, user_id) DO UPDATE SET kind = excluded.kind, email = excluded.email, created_at = excluded.created_at, sent_at = NULL, seen_at = NULL WHERE excluded.kind <> 'new'`);
    let told = 0, mailed = 0;
    tx(db, () => {
      for (const p of to) {
        const known = db.prepare('SELECT 1 FROM live_notices WHERE session_id = ? AND user_id = ?').get(s.id, p.id);
        if (kind === 'cancelled' && !known) continue; // never heard of it, so nothing to take back
        const mail = byMail && p.email ? 'queued' : 'none';
        const n = put.run(randomId(), s.tenant_id, s.id, p.id, kind === 'changed' && !known ? 'new' : kind, mail, now()).changes;
        told += n; if (n && mail === 'queued') mailed += 1;
      }
      audit({ tenantId: s.tenant_id, actorId: u.id, action: 'live.people_told', targetType: 'live_session', targetId: s.id, detail: { kind, people: told, emails: mailed } });
    });
    if (mailed) drain();
    return state(u, id);
  }
  function state(u, id) {
    const { s } = live.hosting(u, id);
    const n = db.prepare(`SELECT COUNT(*) told, SUM(seen_at IS NOT NULL) seen, SUM(email = 'queued') queued, SUM(email = 'sent') sent, SUM(email = 'failed') failed FROM live_notices WHERE session_id = ?`).get(s.id);
    return { told: n.told, seen: n.seen || 0, email: { queued: n.queued || 0, sent: n.sent || 0, failed: n.failed || 0 }, people: audienceFor(s).length };
  }

  const at = (iso, zone) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: zone, timeZoneName: 'short' }).format(new Date(iso));
  function letter(n, s) {
    const org = tenantOf(s.tenant_id).name, host = userRow(s.host_id).display_name;
    const zone = json(s.settings, {}).zone || 'UTC';
    let when; try { when = s.scheduled_for ? at(s.scheduled_for, zone) : null; } catch { when = at(s.scheduled_for, 'UTC'); }
    const head = { new: 'New session', changed: 'Changed', reminder: 'Reminder', cancelled: 'Cancelled' }[n.kind];
    const say = { new: `${host} has invited you to “${s.title}”.`, changed: `${host} has changed “${s.title}”.`, reminder: `${host} reminds you of “${s.title}”.`, cancelled: `${host} has cancelled “${s.title}”. You do not need to join.` }[n.kind];
    return {
      subject: `${head}: ${s.title}${when && n.kind !== 'cancelled' ? `, ${when}` : ''}`.slice(0, 200),
      text: `${say}\n\n${n.kind === 'cancelled' ? '' : `${when ? `When: ${when}\n` : ''}Join here: ${config.publicUrl}/live/${s.id}\nSign in with your Bright Board account.\n\n`}${org}`,
    };
  }
  // Emails go one after the other, after the answer has gone back to the host.
  let busy = null;
  function drain() {
    busy ||= (async () => {
      await new Promise((r) => { setImmediate(r); });
      for (;;) {
        const n = db.prepare("SELECT * FROM live_notices WHERE email = 'queued' ORDER BY created_at LIMIT 1").get();
        if (!n) return;
        const to = userRow(n.user_id), s = live.sessionRow(n.session_id);
        const mark = (state, sent) => db.prepare("UPDATE live_notices SET email = ?, sent_at = ? WHERE id = ? AND email = 'queued' AND created_at = ?").run(state, sent, n.id, n.created_at);
        // A session that was cancelled, or a person who left, while the message waited.
        const stale = !to?.email || !['active', 'invited'].includes(to.status) || n.created_at < later(-864e5) || (s.cancelled_at ? n.kind !== 'cancelled' : s.status === 'ended');
        if (stale) { mark('none', null); continue; }
        try { await mailer.send({ to: to.email, ...letter(n, s) }); mark('sent', now()); }
        catch { mark('failed', null); }
      }
    })().catch((e) => console.error(`[bright-board] notices: ${e.message}`)).finally(() => { busy = null; });
    return busy;
  }

  // ---------- what someone sees on their own start page ----------
  function mine(u) {
    const rows = db.prepare(`SELECT n.id, n.kind, s.id sid, s.title, s.scheduled_for scheduledFor, s.status, s.host_id FROM live_notices n JOIN live_sessions s ON s.id = n.session_id
                             WHERE n.user_id = ? AND n.seen_at IS NULL AND (s.status <> 'ended' OR (n.kind = 'cancelled' AND s.cancelled_at > ?)) ORDER BY n.created_at DESC LIMIT 20`).all(u.id, later(-7 * 864e5));
    return { notices: rows.filter((r) => r.kind === 'cancelled' || live.roleIn(live.sessionRow(r.sid), u)).map((r) => ({ id: r.id, kind: r.kind, session: { id: r.sid, title: r.title, scheduledFor: r.scheduledFor, status: r.status, host: userRow(r.host_id).display_name } })) };
  }
  function seen(u, id) {
    const r = db.prepare('UPDATE live_notices SET seen_at = COALESCE(seen_at, ?) WHERE id = ? AND user_id = ?').run(now(), String(id), u.id);
    if (!r.changes) fail(404, 'not_found', 'No such message.');
    return { ok: true };
  }

  // ---------- numbers for a message the host sends ----------
  function contacts(u, id) {
    const { s } = live.hosting(u, id);
    if (!can(publicUser(u), 'session.invite')) fail(403, 'not_allowed', 'Your account cannot invite people to sessions.');
    const list = audienceFor(s).map((p) => ({ id: p.id, name: p.display_name, phone: p.phone || null, email: !!p.email })).sort((a, b) => a.name.localeCompare(b.name));
    if (list.some((p) => p.phone)) audit({ tenantId: s.tenant_id, actorId: u.id, action: 'live.numbers_shown', targetType: 'live_session', targetId: s.id, detail: { people: list.filter((p) => p.phone).length } });
    return { people: list, country: country(s.tenant_id), link: s.solo ? null : `${config.publicUrl}/live/${s.id}` };
  }
  // A host may fill in a missing number. Changing one is for administrators.
  function addPhone(u, id, userId, { phone } = {}) {
    const { s } = live.hosting(u, id);
    const p = audienceFor(s).find((x) => x.id === String(userId));
    if (!p) fail(404, 'not_found', 'That person is not in this session.');
    if (p.phone) fail(409, 'has_number', 'There is a number already. An administrator can change it.');
    let full; try { full = fullPhone(phone, country(s.tenant_id)); } catch (e) { fail(400, 'bad_phone', e.message); }
    if (!full) fail(400, 'bad_phone', 'Type the mobile number.');
    db.prepare('UPDATE users SET phone = ?, updated_at = ? WHERE id = ?').run(full, now(), p.id);
    audit({ tenantId: s.tenant_id, actorId: u.id, action: 'member.updated', targetType: 'user', targetId: p.id, detail: { fields: ['phone'] } });
    return { phone: full };
  }
  // Many at once, from a list an administrator pastes: organisation ID and number on each line.
  function setPhones(admin, { rows } = {}) {
    if (!Array.isArray(rows) || !rows.length || rows.length > 5000) fail(400, 'bad_rows', 'Paste one person on each line: their ID, then the mobile number.');
    const cc = country(admin.tenant_id), wrong = []; let saved = 0;
    tx(db, () => {
      for (const r of rows) {
        const id = String(r?.memberId ?? '').trim().slice(0, 60);
        const p = db.prepare("SELECT id FROM users WHERE tenant_id = ? AND member_id = ? AND status <> 'cancelled'").get(admin.tenant_id, id);
        try {
          if (!p) throw new Error('No one has this ID.');
          const full = fullPhone(r.phone, cc);
          if (!full) throw new Error('There is no number.');
          db.prepare('UPDATE users SET phone = ?, updated_at = ? WHERE id = ?').run(full, now(), p.id); saved += 1;
        } catch (e) { wrong.push({ memberId: id, why: e.message }); }
      }
      if (saved) audit({ tenantId: admin.tenant_id, actorId: admin.id, action: 'member.numbers_added', detail: { people: saved } });
    });
    return { saved, wrong: wrong.slice(0, 200), message: `${count(saved, 'number')} saved.` };
  }

  drain();
  return { people, tell, state, mine, seen, contacts, addPhone, setPhones, settled: () => busy || Promise.resolve() };
}
