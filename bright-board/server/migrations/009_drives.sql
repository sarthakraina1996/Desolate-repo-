-- A person's own Google Drive or OneDrive, connected separately from sign-in. Only the refresh
-- token is kept, encrypted. Files stay in the person's drive; here are only their ids.
CREATE TABLE cloud_connections (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  account_key TEXT NOT NULL,
  account_name TEXT,
  token_sealed TEXT NOT NULL,
  folder_id TEXT,
  state TEXT NOT NULL DEFAULT 'ok' CHECK (state IN ('ok', 'reconnect')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, provider)
);
CREATE TABLE cloud_flows (
  state_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  verifier_sealed TEXT NOT NULL,
  return_to TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
-- Which file in which account holds a board, and the revision this app last wrote or opened, so
-- a newer copy made elsewhere is noticed before it would be replaced.
CREATE TABLE cloud_files (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  account_key TEXT NOT NULL,
  board_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  revision TEXT,
  name TEXT NOT NULL,
  web_url TEXT,
  saved_at TEXT NOT NULL,
  PRIMARY KEY (user_id, provider, account_key, board_id)
);
CREATE TABLE cloud_uploads (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  account_key TEXT NOT NULL,
  board_id TEXT NOT NULL,
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0,
  url_sealed TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
