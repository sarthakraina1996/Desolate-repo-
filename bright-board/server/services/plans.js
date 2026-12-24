// Lesson plans and agendas kept for the person who wrote them, so they are there on the next
// display. Only the owner can read them: they hold private notes and quiz answers. As with boards,
// a save names the version it was based on, and a save over a newer one is refused with that one.
import { AppError } from './accounts.js';
import { tx, now } from '../db.js';
import { can } from '../../shared/roles.js';
import { cleanPlan, isPlanId, LIMIT } from '../../shared/plans.js';

const fail = (status, code, message, extra) => { throw new AppError(status, code, message, extra); };

export function createPlans({ db, accounts, storage }) {
  function mayKeep(u) {
    if (!can(accounts.publicUser(u), 'session.run')) fail(403, 'not_allowed', 'Your account does not plan lessons or meetings.');
    storage.requireOrgStorage(u);
  }
  const row = (u, id) => db.prepare('SELECT * FROM lesson_plans WHERE tenant_id = ? AND owner_id = ? AND id = ?').get(u.tenant_id, u.id, id);
  const view = (r) => ({ version: r.version, plan: JSON.parse(r.data) });

  // light: a plan heavy with pictures is only named, with its version, so a display fetches those it has not got.
  function list(u, light) {
    mayKeep(u);
    if (light) return { plans: db.prepare('SELECT id, version, CASE WHEN LENGTH(data) > 30000 THEN NULL ELSE data END data FROM lesson_plans WHERE tenant_id = ? AND owner_id = ? ORDER BY updated_at DESC').all(u.tenant_id, u.id).map((r) => (r.data ? view(r) : { version: r.version, id: r.id })) };
    return { plans: db.prepare('SELECT * FROM lesson_plans WHERE tenant_id = ? AND owner_id = ? ORDER BY updated_at DESC').all(u.tenant_id, u.id).map(view) };
  }

  function get(u, id) {
    mayKeep(u);
    const r = isPlanId(id) && row(u, id);
    return r ? view(r) : fail(404, 'no_plan', 'That plan is not here.');
  }

  function put(u, id, { plan, base } = {}) {
    mayKeep(u);
    const clean = isPlanId(id) && cleanPlan({ ...plan, id });
    if (!clean) fail(400, 'bad_plan', 'That is not a lesson plan.');
    return tx(db, () => {
      const was = row(u, id);
      // Written while it was deleted elsewhere: what someone just wrote is kept.
      if (was && was.version !== Number(base || 0)) fail(409, 'conflict', 'This plan was changed on another device.', view(was));
      if (!was && Number(db.prepare('SELECT COUNT(*) n FROM lesson_plans WHERE tenant_id = ? AND owner_id = ?').get(u.tenant_id, u.id).n) >= LIMIT.plans) fail(409, 'too_many', `You can keep ${LIMIT.plans} plans. Delete some you no longer need.`);
      const data = JSON.stringify(clean), others = Number(db.prepare('SELECT COALESCE(SUM(LENGTH(data)), 0) n FROM lesson_plans WHERE tenant_id = ? AND owner_id = ? AND id <> ?').get(u.tenant_id, u.id, id).n);
      if (others + data.length > LIMIT.kept) fail(409, 'too_big', 'Your plans hold too many pictures. Take some out, or delete some plans, first.');
      const version = (was?.version || Math.max(0, Math.floor(Number(base)) || 0)) + 1;
      db.prepare(`INSERT INTO lesson_plans (tenant_id, owner_id, id, version, data, updated_at) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (tenant_id, owner_id, id) DO UPDATE SET version = excluded.version, data = excluded.data, updated_at = excluded.updated_at`).run(u.tenant_id, u.id, id, version, data, now());
      return { version };
    });
  }

  function remove(u, id) {
    db.prepare('DELETE FROM lesson_plans WHERE tenant_id = ? AND owner_id = ? AND id = ?').run(u.tenant_id, u.id, String(id));
    return { ok: true };
  }
  return { list, get, put, remove };
}
