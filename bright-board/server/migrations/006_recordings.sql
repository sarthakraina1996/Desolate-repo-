-- Session recordings saved by a host, links that share them, and deliveries of those links.
-- Recording bytes live in files under the data directory; rows hold metadata only.
CREATE TABLE live_recordings (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  session_id TEXT NOT NULL REFERENCES live_sessions(id),
  title TEXT NOT NULL,
  mime TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT NOT NULL,
  client_key TEXT NOT NULL,                 -- the recorder's own ID: a retried upload is not saved twice
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  deleted_at TEXT,
  UNIQUE (session_id, client_key)
);
CREATE INDEX live_recordings_session ON live_recordings (tenant_id, session_id);

-- A secure link to one recording. Only the keyed hash of the token is stored.
-- access 'members': people invited to the session, signed in. 'link': anyone with the link
-- (only when the organisation allows it).
CREATE TABLE live_shares (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  session_id TEXT NOT NULL REFERENCES live_sessions(id),
  recording_id TEXT NOT NULL REFERENCES live_recordings(id),
  token_hash TEXT NOT NULL UNIQUE,
  access TEXT NOT NULL CHECK (access IN ('members', 'link')),
  allow_download INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  views INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX live_shares_recording ON live_shares (recording_id);

-- One delivery per share, channel and recipient: a second send never mails anyone twice.
CREATE TABLE live_deliveries (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  share_id TEXT NOT NULL REFERENCES live_shares(id),
  channel TEXT NOT NULL CHECK (channel IN ('email')),
  user_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('queued', 'sent', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sent_at TEXT,
  UNIQUE (share_id, channel, user_id)
);
