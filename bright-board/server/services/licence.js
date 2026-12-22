// Licences. BrainADZ signs a small file with a key that never leaves BrainADZ; a server set up with
// the matching public key checks it here, without calling anyone. A licence says which organisation
// it is for, until when, how many people and how much storage.
//
// When one runs out there are 30 days to renew. After that an administrator cannot add people and
// hosts cannot plan new sessions. Nothing else stops: people sign in, open, change, save, export and
// delete their work, sessions already planned take place, and backups run.
import crypto from 'node:crypto';
import { AppError } from './accounts.js';
import { templates } from '../mail.js';
import { now } from '../db.js';

const DAY = 864e5, GRACE = 30, SOON = 30;
const fail = (status, code, message, extra) => { throw new AppError(status, code, message, extra); };
const b64 = (v) => Buffer.from(v).toString('base64url');

export const readKey = (text) => {
  const s = String(text).replaceAll('\\n', '\n').trim();
  return crypto.createPublicKey(s.includes('BEGIN') ? s : { key: Buffer.from(s, 'base64'), format: 'der', type: 'spki' });
};
export function signLicence(fields, privateKey) {
  const body = b64(JSON.stringify(fields));
  return `BBL1.${body}.${b64(crypto.sign(null, Buffer.from(`BBL1.${body}`), privateKey))}`;
}
// The licence, or null if this key did not sign exactly these words.
export function openLicence(token, publicKey) {
  const m = /^BBL1\.([A-Za-z0-9_-]{1,4000})\.([A-Za-z0-9_-]{80,100})$/.exec(String(token || '').replace(/\s+/g, ''));
  if (!m) return null;
  try {
    if (!crypto.verify(null, Buffer.from(`BBL1.${m[1]}`), publicKey, Buffer.from(m[2], 'base64url'))) return null;
    const l = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
    return l && typeof l.org === 'string' && !Number.isNaN(Date.parse(l.until)) && !Number.isNaN(Date.parse(l.issued)) ? l : null;
  } catch { return null; }
}

export function createLicences({ db, config, accounts, mailer }) {
  const { audit, tenantOf } = accounts;
  const key = config.licence?.publicKey ? readKey(config.licence.publicKey) : null;
  // The first start with a key begins the time to install licences on a server already in use.
  if (key) db.prepare("INSERT OR IGNORE INTO server_state (key, value, at) VALUES ('licences_since', '1', ?)").run(now());
  const since = () => db.prepare("SELECT at FROM server_state WHERE key = 'licences_since'").get()?.at || now();

  const used = (tenantId) => ({
    people: Number(db.prepare("SELECT COUNT(*) n FROM users WHERE tenant_id = ? AND status IN ('active', 'invited')").get(tenantId).n),
    storageBytes: Number(db.prepare(`SELECT COALESCE(SUM(size_bytes), 0) n FROM (SELECT DISTINCT v.sha256, v.size_bytes FROM board_versions v
      JOIN boards b ON b.tenant_id = v.tenant_id AND b.id = v.board_id WHERE b.tenant_id = ? AND b.deleted_at IS NULL)`).get(tenantId).n)
      + Number(db.prepare('SELECT COALESCE(SUM(size_bytes), 0) n FROM live_recordings WHERE tenant_id = ? AND deleted_at IS NULL').get(tenantId).n),
  });
  const current = (tenantId) => { const r = key && db.prepare('SELECT * FROM tenant_licences WHERE tenant_id = ?').get(tenantId); return r ? openLicence(r.token, key) : null; };

  // off (this server does not check), active, ending, grace or lapsed.
  function state(tenantId, at = Date.now()) {
    const t = tenantOf(tenantId), u = used(tenantId);
    if (!key) return { state: 'off', used: u };
    const l = current(tenantId), end = l ? Date.parse(l.until) : Math.max(Date.parse(since()), Date.parse(t.created_at));
    const stops = end + GRACE * DAY;
    return {
      state: l && at < end ? (end - at < SOON * DAY ? 'ending' : 'active') : at < stops ? 'grace' : 'lapsed',
      installed: !!l, id: l?.id || null, plan: l?.plan || null, until: l ? l.until : null, stopsAt: new Date(stops).toISOString(),
      people: l?.people ?? null, storageGb: l?.storageGb ?? null, used: u,
    };
  }

  function install(tenantId, token, actorId = null) {
    if (!key) fail(409, 'licences_off', 'This server is not set up to check licences.');
    const t = tenantOf(tenantId), l = openLicence(token, key);
    if (!l) fail(400, 'bad_licence', 'That is not a valid Bright Board licence. Paste the whole of it, starting with BBL1.');
    if (l.org.toLowerCase() !== t.code.toLowerCase()) fail(400, 'other_org', `That licence is for the organisation code ${l.org}, not ${t.code}.`);
    if (Date.parse(l.until) < Date.now()) fail(400, 'ended', `That licence ended on ${l.until.slice(0, 10)}.`);
    const was = current(tenantId);
    if (was && Date.parse(l.issued) < Date.parse(was.issued)) fail(409, 'older', 'A newer licence is already installed.');
    db.prepare(`INSERT INTO tenant_licences (tenant_id, token, installed_at, installed_by) VALUES (?, ?, ?, ?)
      ON CONFLICT (tenant_id) DO UPDATE SET token = excluded.token, installed_at = excluded.installed_at, installed_by = excluded.installed_by, reminded = NULL`).run(tenantId, String(token).replace(/\s+/g, ''), now(), actorId);
    audit({ tenantId, actorId, action: 'licence.installed', detail: { licence: l.id || null, until: l.until, ...(actorId ? {} : { by: 'operator' }) } });
    return state(tenantId);
  }

  // ---------- what a licence limits ----------
  const lapsed = (s) => { if (s.state === 'lapsed') fail(402, 'licence_lapsed', 'Your organisation’s Bright Board licence has ended. Everyone keeps their work; adding people and planning sessions start again when it is renewed.'); };
  function mayAdd(tenantId) {
    const s = state(tenantId);
    if (s.state === 'off') return;
    lapsed(s);
    if (s.people != null && s.used.people >= s.people) fail(402, 'people_full', `Your licence covers ${s.people} people and all are in use. Remove someone who has left, or ask BrainADZ for more.`);
  }
  function mayPlan(tenantId) { if (key) lapsed(state(tenantId)); }
  function mayStore(tenantId, bytes) {
    if (!key) return;
    const s = state(tenantId);
    if (s.storageGb != null && s.used.storageBytes + bytes > s.storageGb * 1024 ** 3) fail(507, 'org_storage_full', 'Your organisation’s storage is full. The board is safe on this device; ask your administrator to make room.');
  }

  // ---------- reminders, only for a licence that asks for them ----------
  async function remind(at = Date.now()) {
    if (!key || !mailer.on) return 0;
    let sent = 0;
    for (const r of db.prepare('SELECT * FROM tenant_licences').all()) {
      const l = openLicence(r.token, key), left = l ? Math.ceil((Date.parse(l.until) - at) / DAY) : 0;
      const step = l?.remind && left > 0 ? [1, 7, 30].find((n) => left <= n) : null;
      if (!step || r.reminded === `${l.until}:${step}`) continue;
      const owner = db.prepare("SELECT * FROM users WHERE tenant_id = ? AND is_owner = 1 AND status = 'active' AND email IS NOT NULL").get(r.tenant_id);
      if (!owner) continue;
      db.prepare('UPDATE tenant_licences SET reminded = ? WHERE tenant_id = ?').run(`${l.until}:${step}`, r.tenant_id);
      await mailer.send({ to: owner.email, ...templates.renewal({ name: owner.display_name, org: tenantOf(r.tenant_id).name, days: left, until: l.until.slice(0, 10) }) });
      sent += 1;
    }
    return sent;
  }
  const timer = setInterval(() => { remind().catch(() => {}); }, 6 * 3_600_000);
  timer.unref();
  return { state, install, mayAdd, mayPlan, mayStore, remind, on: !!key, close: () => clearInterval(timer) };
}
