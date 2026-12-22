// The BrainADZ platform operator: sets organisations up, installs licences, pauses and resumes them,
// and sees how the server is doing. An operator is not a member of any organisation. They hold a key
// of their own (BB_OPERATOR_KEY) and see counts and sizes, never names, boards or messages. What
// they do is in the organisation's own audit log.
import { AppError } from './accounts.js';
import { now } from '../db.js';
import { keyedHash, safeEqual } from '../security.js';

const fail = (status, code, message) => { throw new AppError(status, code, message); };

export function createOperator({ db, config, accounts, licences, diagnostics, mailer }) {
  const { audit, bootstrapOwner } = accounts;
  const H = (v) => keyedHash(config.secret, `operator:${v}`);
  const key = config.operatorKey ? H(config.operatorKey) : null;

  function check(header) {
    const given = /^Bearer (\S{32,200})$/.exec(header || '')?.[1];
    if (!key) fail(404, 'not_found', 'No such endpoint.');
    if (!given || !safeEqual(H(given), key)) fail(401, 'bad_operator_key', 'That operator key is not valid.');
  }
  const row = (id) => db.prepare('SELECT * FROM tenants WHERE id = ?').get(String(id)) || fail(404, 'not_found', 'No such organisation.');
  function out(t) {
    const n = (sql) => Number(db.prepare(sql).get(t.id).n);
    return {
      id: t.id, code: t.code, name: t.name, kind: t.kind, status: t.status, createdAt: t.created_at,
      people: { active: n("SELECT COUNT(*) n FROM users WHERE tenant_id = ? AND status = 'active'"), invited: n("SELECT COUNT(*) n FROM users WHERE tenant_id = ? AND status = 'invited'") },
      ownerReady: !!db.prepare("SELECT 1 FROM users WHERE tenant_id = ? AND is_owner = 1 AND status = 'active'").get(t.id),
      boards: n('SELECT COUNT(*) n FROM boards WHERE tenant_id = ? AND deleted_at IS NULL'),
      lastUsed: db.prepare('SELECT MAX(s.last_seen_at) at FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.tenant_id = ?').get(t.id).at?.slice(0, 10) || null,
      licence: licences.state(t.id),
    };
  }
  return {
    check,
    overview: () => ({ server: diagnostics.server(), licences: licences.on, mail: mailer.on, organisations: db.prepare('SELECT * FROM tenants ORDER BY name').all().map(out) }),
    async add({ name, code, kind, ownerName, ownerEmail } = {}) {
      if (!mailer.on) fail(409, 'no_mail', 'This server sends no mail, so an owner cannot be invited from here. Set the organisation up on the server itself.');
      if (db.prepare('SELECT 1 FROM tenants WHERE code = ?').get(String(code || '').trim())) fail(409, 'code_taken', 'That organisation code is in use.');
      const r = await bootstrapOwner({ orgName: name, orgCode: String(code || '').trim(), kind, ownerName, ownerEmail, via: 'operator' });
      return out(row(r.tenantId)); // the owner's link goes to the owner alone
    },
    licence(id, token) { const t = row(id); licences.install(t.id, token); return out(t); },
    status(id, status, reason) {
      const t = row(id);
      if (t.status === status) fail(409, 'bad_state', status === 'suspended' ? 'That organisation is already paused.' : 'That organisation is not paused.');
      db.prepare('UPDATE tenants SET status = ? WHERE id = ?').run(status, t.id);
      audit({ tenantId: t.id, action: status === 'suspended' ? 'org.paused' : 'org.resumed', detail: { by: 'operator', at: now(), ...(reason ? { reason: String(reason).slice(0, 200) } : {}) } });
      return out(row(id));
    },
  };
}
