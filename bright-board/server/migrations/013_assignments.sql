-- Work given to a class, what each person handed in, and the marks. A mark is in draft (its teacher's
-- alone) until it is copied to result, which is what the person sees.
CREATE TABLE assignments (
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  id TEXT NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id),
  data TEXT NOT NULL,                               -- shared/assignments.js: title, words, classes, marks, private notes
  status TEXT NOT NULL CHECK (status IN ('draft', 'open', 'closed')),
  sheet_sha TEXT, sheet_size INTEGER,               -- the board that goes with it, a copy of its own
  given_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX assignments_owner ON assignments(tenant_id, owner_id);

CREATE TABLE assignment_work (
  tenant_id TEXT NOT NULL,
  assignment_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  board_id TEXT NOT NULL,                           -- the board they work on, on their own account
  pending_sha TEXT, pending_size INTEGER,           -- sent, not handed in yet
  draft TEXT, draft_sha TEXT, draft_size INTEGER, draft_number INTEGER,
  result TEXT, result_sha TEXT, result_size INTEGER, result_number INTEGER, returned_at TEXT,
  PRIMARY KEY (tenant_id, assignment_id, user_id),
  FOREIGN KEY (tenant_id, assignment_id) REFERENCES assignments(tenant_id, id)
);
CREATE INDEX assignment_work_user ON assignment_work(user_id);

CREATE TABLE assignment_submissions (
  tenant_id TEXT NOT NULL,
  assignment_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  number INTEGER NOT NULL,                          -- 1 for the first time it was handed in
  op_id TEXT NOT NULL,
  answer TEXT NOT NULL DEFAULT '',
  sha256 TEXT, size_bytes INTEGER,                  -- their board as it was then; never written again
  late INTEGER NOT NULL DEFAULT 0,
  handed_in_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, assignment_id, user_id, number),
  FOREIGN KEY (tenant_id, assignment_id, user_id) REFERENCES assignment_work(tenant_id, assignment_id, user_id)
);

-- Every file kept on this server and whose space it takes. Storage limits and the clean-up of files
-- nobody uses both read this, so a new kind of file is added in one place.
CREATE VIEW stored_files AS
  SELECT b.tenant_id, b.owner_id, v.sha256, v.size_bytes FROM board_versions v JOIN boards b ON b.tenant_id = v.tenant_id AND b.id = v.board_id WHERE b.deleted_at IS NULL
  UNION ALL SELECT tenant_id, owner_id, sheet_sha, sheet_size FROM assignments WHERE sheet_sha IS NOT NULL
  UNION ALL SELECT tenant_id, user_id, sha256, size_bytes FROM assignment_submissions WHERE sha256 IS NOT NULL
  UNION ALL SELECT tenant_id, user_id, pending_sha, pending_size FROM assignment_work WHERE pending_sha IS NOT NULL
  UNION ALL SELECT w.tenant_id, a.owner_id, w.draft_sha, w.draft_size FROM assignment_work w JOIN assignments a ON a.tenant_id = w.tenant_id AND a.id = w.assignment_id WHERE w.draft_sha IS NOT NULL
  UNION ALL SELECT w.tenant_id, a.owner_id, w.result_sha, w.result_size FROM assignment_work w JOIN assignments a ON a.tenant_id = w.tenant_id AND a.id = w.assignment_id WHERE w.result_sha IS NOT NULL;
