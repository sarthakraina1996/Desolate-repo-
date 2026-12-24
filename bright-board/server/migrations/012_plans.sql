-- Lesson plans and agendas, for their owner only. They hold private notes and quiz answers, so no
-- other table points at them and nothing here is shared with a session.
CREATE TABLE lesson_plans (
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  owner_id TEXT NOT NULL REFERENCES users(id),
  id TEXT NOT NULL,                                 -- made on the device
  version INTEGER NOT NULL,
  data TEXT NOT NULL,                               -- shared/plans.js, checked on the way in
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, owner_id, id)
);
