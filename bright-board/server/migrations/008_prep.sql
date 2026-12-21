-- Preparing the next session. After a session ends its host reviews it (what was covered,
-- homework, gaps; for a meeting: minutes, decisions and actions). An approved review feeds a
-- private draft for the next scheduled session, written section by section. Everything here is
-- visible to the session's hosts only; students and participants never see drafts or answer keys.

CREATE TABLE live_reviews (
  session_id TEXT PRIMARY KEY REFERENCES live_sessions(id),
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  data TEXT NOT NULL DEFAULT '{}',                 -- the host's review (JSON), see services/prep.js
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved')),
  drafted_by_astra INTEGER NOT NULL DEFAULT 0,
  approved_by TEXT REFERENCES users(id),
  approved_at TEXT,
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL
);

-- Decisions and actions from approved meeting minutes. An owner is always a person chosen or
-- confirmed by a host; a due date is always one a person entered or confirmed.
CREATE TABLE meeting_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  series TEXT NOT NULL,                            -- the host and team the meeting belongs to
  session_id TEXT NOT NULL REFERENCES live_sessions(id),
  kind TEXT NOT NULL CHECK (kind IN ('decision', 'action')),
  text TEXT NOT NULL,
  owner_id TEXT REFERENCES users(id),
  due_date TEXT,                                   -- YYYY-MM-DD
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'dropped')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT REFERENCES users(id)
);
CREATE INDEX meeting_items_series ON meeting_items (tenant_id, series, status);

-- A course outline per host and class: the modules, and which session completed each.
CREATE TABLE course_outlines (
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  series TEXT NOT NULL,
  items TEXT NOT NULL DEFAULT '[]',                -- [{id, title, doneIn: session id | null}]
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, series)
);

-- One preparation draft per reviewed session. It points at the next scheduled session in the
-- same series (or none yet). Sections hold content, citations by label and their status.
CREATE TABLE prep_drafts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  owner_id TEXT NOT NULL REFERENCES users(id),
  source_session_id TEXT NOT NULL UNIQUE REFERENCES live_sessions(id),
  target_session_id TEXT REFERENCES live_sessions(id),
  kind TEXT NOT NULL CHECK (kind IN ('lesson', 'agenda')),
  focus TEXT NOT NULL DEFAULT '',
  minutes INTEGER NOT NULL DEFAULT 40,
  sections TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved')),
  approved_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX prep_drafts_target ON prep_drafts (target_session_id);

-- Astra writing jobs. Only one job per draft part can be waiting or running, so a reconnecting
-- browser that asks again gets the same job. Input (board text sent by the host's device) is
-- removed when the job finishes.
CREATE TABLE astra_jobs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  owner_id TEXT NOT NULL REFERENCES users(id),
  target TEXT NOT NULL,                            -- 'review:<session id>' or 'prep:<draft id>'
  part TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'done', 'failed')),
  input TEXT,
  message TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE UNIQUE INDEX astra_jobs_active ON astra_jobs (target, part) WHERE status IN ('queued', 'running');
CREATE INDEX astra_jobs_target ON astra_jobs (target, created_at);
