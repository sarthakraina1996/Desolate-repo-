-- Going back to an older copy (a restored backup, an undone update) starts a new line of history. Devices keep
-- the line they last saved on, so they can tell that newer work of theirs is no longer here and send it again.
CREATE TABLE server_lines (
  n INTEGER PRIMARY KEY AUTOINCREMENT,             -- the newest is the one in use
  id TEXT NOT NULL UNIQUE,
  made_at TEXT NOT NULL
);
INSERT INTO server_lines (id, made_at) VALUES ('0', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

-- For a board and an earlier line: up to "common" both have the same versions. If a device brought newer work
-- back, it was that line's version "was" (with changes made since if "changed") and is now version "now_at".
CREATE TABLE board_lines (
  tenant_id TEXT NOT NULL,
  board_id TEXT NOT NULL,
  line TEXT NOT NULL,
  common INTEGER NOT NULL,
  was INTEGER,
  changed INTEGER NOT NULL DEFAULT 0,
  now_at INTEGER,
  PRIMARY KEY (tenant_id, board_id, line)
);
