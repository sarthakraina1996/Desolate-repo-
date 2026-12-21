-- Astra library: boards their owners chose to let Astra search, and the text read from them.
-- Passages are rebuilt whenever a board gets a new version and removed when it leaves the
-- library or is deleted. Who may read a passage is decided at search time from boards and
-- board_grants, so a revoked grant takes effect on the next search.
CREATE TABLE astra_library (
  tenant_id TEXT NOT NULL,
  board_id TEXT NOT NULL,
  added_by TEXT NOT NULL REFERENCES users(id),
  added_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'ready', 'failed')),
  indexed_version INTEGER NOT NULL DEFAULT 0,
  passages INTEGER NOT NULL DEFAULT 0,
  message TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, board_id),
  FOREIGN KEY (tenant_id, board_id) REFERENCES boards(tenant_id, id)
);

CREATE TABLE astra_passages (
  id INTEGER PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  board_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  pane_id TEXT NOT NULL,
  pane_title TEXT NOT NULL,
  kind TEXT NOT NULL,
  page INTEGER NOT NULL,
  range TEXT,
  label TEXT NOT NULL,
  text TEXT NOT NULL
);
CREATE INDEX astra_passages_board ON astra_passages (tenant_id, board_id);

-- Full-text index over passages; letters, digits and combining marks are kept together so
-- Devanagari words are not split at vowel signs.
CREATE VIRTUAL TABLE astra_passages_fts USING fts5(
  text, content='astra_passages', content_rowid='id',
  tokenize="unicode61 remove_diacritics 0 categories 'L* N* Co M*'"
);
CREATE TRIGGER astra_passages_ai AFTER INSERT ON astra_passages BEGIN
  INSERT INTO astra_passages_fts (rowid, text) VALUES (new.id, new.text);
END;
CREATE TRIGGER astra_passages_ad AFTER DELETE ON astra_passages BEGIN
  INSERT INTO astra_passages_fts (astra_passages_fts, rowid, text) VALUES ('delete', old.id, old.text);
END;

-- Web research requests per organisation per day, for the daily cap. Counts only.
CREATE TABLE astra_web_usage (
  tenant_id TEXT NOT NULL,
  day TEXT NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, day)
);
