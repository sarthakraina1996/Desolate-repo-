-- Organisation storage: versioned .brightboard packages kept on this server for a member.
-- Package bytes live in content-addressed files under <data>/blobs/<tenant>/; rows hold metadata only.
CREATE TABLE boards (
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  id TEXT NOT NULL,                                -- board id chosen by the client
  owner_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  workspace TEXT,
  head_version INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX boards_owner ON boards (tenant_id, owner_id);

CREATE TABLE board_versions (
  tenant_id TEXT NOT NULL,
  board_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  base_version INTEGER NOT NULL,
  op_id TEXT NOT NULL,                             -- client idempotency key for retried uploads
  device_id TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  note TEXT,                                       -- e.g. "Restored from version 3"
  created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, board_id, version),
  FOREIGN KEY (tenant_id, board_id) REFERENCES boards(tenant_id, id)
);
CREATE UNIQUE INDEX board_versions_op ON board_versions (tenant_id, board_id, op_id);

-- Object-level grants: an owner or admin shares one board with another member of the same tenant.
CREATE TABLE board_grants (
  tenant_id TEXT NOT NULL,
  board_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  access TEXT NOT NULL CHECK (access IN ('view', 'edit')),
  granted_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, board_id, user_id),
  FOREIGN KEY (tenant_id, board_id) REFERENCES boards(tenant_id, id)
);

CREATE TABLE tenant_settings (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants(id),
  data TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);
