-- Privacy (erasing people), licences and what the server remembers about itself.
ALTER TABLE users ADD COLUMN erased_at TEXT;         -- the row stays, nameless, so counts and history still add up

CREATE TABLE tenant_licences (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants(id),
  token TEXT NOT NULL,                              -- signed by BrainADZ, checked every time it is read
  installed_at TEXT NOT NULL,
  installed_by TEXT,                                -- a member, or null for the platform operator
  reminded TEXT                                     -- the last renewal reminder sent, as "<end date>:<days before>"
);

CREATE TABLE server_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  at TEXT NOT NULL
);
