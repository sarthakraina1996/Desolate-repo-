-- Live studio: private classrooms and meetings, signed join links, guests, chat, polls and
-- verified attendance. Every row carries tenant_id. Message text is kept for the session's
-- review; audit rows hold metadata only.
CREATE TABLE live_sessions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  host_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('classroom', 'meeting')),
  board_id TEXT,                                   -- the host's board shown to the audience
  audience TEXT NOT NULL DEFAULT 'groups' CHECK (audience IN ('groups', 'org', 'links')),
  groups TEXT NOT NULL DEFAULT '[]',               -- class or team names expected to attend (JSON)
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'live', 'ended')),
  settings TEXT NOT NULL DEFAULT '{}',
  scheduled_for TEXT,
  started_at TEXT,
  ended_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX live_sessions_tenant ON live_sessions (tenant_id, status, scheduled_for);

CREATE TABLE live_cohosts (
  session_id TEXT NOT NULL REFERENCES live_sessions(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  added_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (session_id, user_id)
);

-- Signed join links grant entry to one session only, expire, and can be revoked. Only a keyed
-- hash of the token is stored.
CREATE TABLE live_links (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  session_id TEXT NOT NULL REFERENCES live_sessions(id),
  token_hash TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('member', 'guest')),
  label TEXT,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  uses INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- People without an account who joined through a guest link. They never count as verified attendance.
CREATE TABLE live_guests (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  session_id TEXT NOT NULL REFERENCES live_sessions(id),
  link_id TEXT NOT NULL REFERENCES live_links(id),
  name TEXT NOT NULL,
  resume_hash TEXT NOT NULL,                       -- lets the same browser rejoin as the same guest
  created_at TEXT NOT NULL
);

-- Someone the host removed cannot rejoin this session. subject is "u:<user id>" or "g:<guest id>".
CREATE TABLE live_removals (
  session_id TEXT NOT NULL REFERENCES live_sessions(id),
  subject TEXT NOT NULL,
  removed_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (session_id, subject)
);

CREATE TABLE live_messages (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  session_id TEXT NOT NULL REFERENCES live_sessions(id),
  author TEXT NOT NULL,                            -- subject
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('public', 'question', 'announcement', 'private')),
  recipient TEXT,                                  -- subject, private messages only
  text TEXT NOT NULL,
  approved_at TEXT,                                -- questions: published by a host
  answered_at TEXT,
  pinned INTEGER NOT NULL DEFAULT 0,
  hidden_at TEXT,
  hidden_by TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX live_messages_session ON live_messages (session_id, created_at);

CREATE TABLE live_reports (
  message_id TEXT NOT NULL REFERENCES live_messages(id),
  reporter TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (message_id, reporter)
);

CREATE TABLE live_polls (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  session_id TEXT NOT NULL REFERENCES live_sessions(id),
  question TEXT NOT NULL,
  options TEXT NOT NULL,                           -- JSON array of labels
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  closed_at TEXT
);
CREATE TABLE live_poll_votes (
  poll_id TEXT NOT NULL REFERENCES live_polls(id),
  voter TEXT NOT NULL,
  choice INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (poll_id, voter)
);

-- Verified attendance: one row per admitted connection, timed by the server. Reconnects and
-- second devices add rows; reports merge overlapping intervals per person.
CREATE TABLE attendance_intervals (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  session_id TEXT NOT NULL REFERENCES live_sessions(id),
  user_id TEXT REFERENCES users(id),
  guest_id TEXT REFERENCES live_guests(id),
  device_id TEXT,
  source TEXT NOT NULL CHECK (source IN ('live', 'qr')),
  joined_at TEXT NOT NULL,
  left_at TEXT,
  last_seen_at TEXT NOT NULL
);
CREATE INDEX attendance_session ON attendance_intervals (session_id, user_id);

-- Manual corrections by a host or admin. The newest correction for a person wins; all are kept.
CREATE TABLE attendance_corrections (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  session_id TEXT NOT NULL REFERENCES live_sessions(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('present', 'late', 'partial', 'absent', 'excused')),
  reason TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
