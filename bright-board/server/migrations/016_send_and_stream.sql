-- Sessions for some people only, telling people about a session, recordings made without a class,
-- mobile numbers for messages a teacher sends, and places a teacher streams to.
ALTER TABLE users ADD COLUMN phone TEXT;                              -- in full, starting with + and the country
ALTER TABLE live_sessions ADD COLUMN only_invited INTEGER NOT NULL DEFAULT 0; -- 1: only the people in live_invited
ALTER TABLE live_sessions ADD COLUMN solo INTEGER NOT NULL DEFAULT 0; -- 1: a recording made without a class; never listed as a session
ALTER TABLE live_sessions ADD COLUMN cancelled_at TEXT;

CREATE TABLE live_invited (
  session_id TEXT NOT NULL REFERENCES live_sessions(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  PRIMARY KEY (session_id, user_id)
);

-- What someone was told about a session: one row for each person, holding the latest.
CREATE TABLE live_notices (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  session_id TEXT NOT NULL REFERENCES live_sessions(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('new', 'changed', 'reminder', 'cancelled')),
  email TEXT NOT NULL DEFAULT 'none' CHECK (email IN ('none', 'queued', 'sent', 'failed')),
  created_at TEXT NOT NULL,
  sent_at TEXT,
  seen_at TEXT,
  UNIQUE (session_id, user_id)
);
CREATE INDEX live_notices_user ON live_notices (user_id, seen_at);
CREATE INDEX live_notices_queue ON live_notices (email) WHERE email = 'queued';

-- Where a teacher streams to. The key is sealed and never sent back to a browser.
CREATE TABLE stream_places (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('youtube', 'other')),
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  key_sealed TEXT NOT NULL,
  created_at TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX stream_places_user ON stream_places (user_id);
