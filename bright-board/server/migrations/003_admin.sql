-- Audited ownership handover: the owner proposes, the receiving admin accepts with fresh
-- verification, and the swap happens in one transaction so the organisation is never ownerless.
CREATE TABLE owner_handovers (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  from_user TEXT NOT NULL REFERENCES users(id),
  to_user TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  cancelled_at TEXT
);
CREATE UNIQUE INDEX one_pending_handover ON owner_handovers (tenant_id) WHERE accepted_at IS NULL AND cancelled_at IS NULL;
