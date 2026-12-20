-- Bright Board schema v1: tenants, people, identities, invitations, sign-in, devices,
-- display profiles, access requests, MFA and audit. Every customer row carries tenant_id.

CREATE TABLE tenants (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE COLLATE NOCASE,      -- organisation code people type at sign-in
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'both' CHECK (kind IN ('education', 'corporate', 'both')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TEXT NOT NULL
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  member_id TEXT NOT NULL COLLATE NOCASE,          -- unique organisation ID, e.g. EDU-0042
  display_name TEXT NOT NULL,
  email TEXT COLLATE NOCASE,
  role TEXT NOT NULL CHECK (role IN ('admin','teacher','host','cohost','editor','student','participant','viewer','guest')),
  is_owner INTEGER NOT NULL DEFAULT 0 CHECK (is_owner IN (0, 1)),
  group_name TEXT,                                 -- class or team
  workspace TEXT NOT NULL DEFAULT 'both' CHECK (workspace IN ('education', 'corporate', 'both')),
  status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'suspended', 'cancelled')),
  expires_at TEXT,
  storage_limit_mb INTEGER,
  features TEXT NOT NULL DEFAULT '{}',             -- per-person feature permissions (JSON)
  profile TEXT NOT NULL DEFAULT '{}',              -- preferred name, language, hand, save destination
  password_hash TEXT,                              -- only for organisation-ID members without email
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  mfa_secret TEXT,                                 -- encrypted TOTP secret
  mfa_enabled_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, member_id)
);
CREATE UNIQUE INDEX users_email_per_tenant ON users (tenant_id, email) WHERE email IS NOT NULL AND status <> 'cancelled';
-- One active primary owner per tenant, enforced by the database.
CREATE UNIQUE INDEX one_owner_per_tenant ON users (tenant_id) WHERE is_owner = 1 AND status <> 'cancelled';

CREATE TABLE identities (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  provider TEXT NOT NULL,                          -- email, google, microsoft, org
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,                           -- stable provider subject (never just an email for OIDC)
  email TEXT,
  created_at TEXT NOT NULL,
  last_used_at TEXT,
  UNIQUE (issuer, subject, user_id)
);

CREATE TABLE invitations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('owner', 'member', 'activation')),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  cancelled_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE email_codes (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE,
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX email_codes_email ON email_codes (email, created_at);

CREATE TABLE oidc_flows (
  state_hash TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  nonce TEXT NOT NULL,
  code_verifier TEXT NOT NULL,
  return_to TEXT,
  invitation_token TEXT,
  device_id TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE devices (
  id TEXT PRIMARY KEY,                             -- random id the client generates and keeps
  label TEXT,
  shared INTEGER NOT NULL DEFAULT 0,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT REFERENCES users(id),               -- null until a membership is bound
  verified_email TEXT COLLATE NOCASE,              -- proven mailbox, used for invitations and requests
  provider TEXT NOT NULL,
  identity_issuer TEXT,
  identity_subject TEXT,
  device_id TEXT,
  mfa_at TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE recovery_codes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  code_hash TEXT NOT NULL,
  used_at TEXT
);

CREATE TABLE access_requests (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  email TEXT NOT NULL COLLATE NOCASE,
  name TEXT NOT NULL,
  note TEXT,
  identity_provider TEXT NOT NULL,
  identity_issuer TEXT NOT NULL,
  identity_subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  decided_by TEXT,
  decided_at TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX one_open_request ON access_requests (tenant_id, email) WHERE status = 'pending';

CREATE TABLE display_profiles (
  user_id TEXT NOT NULL REFERENCES users(id),
  display_key TEXT NOT NULL,                       -- device + display fingerprint chosen by the client
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, display_key)
);

CREATE TABLE audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id TEXT,
  actor_id TEXT,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  detail TEXT NOT NULL DEFAULT '{}',               -- metadata only, never board or message content
  at TEXT NOT NULL
);
CREATE INDEX audit_tenant ON audit_events (tenant_id, at);

CREATE TABLE mail_outbox (
  id TEXT PRIMARY KEY,
  to_address TEXT NOT NULL,
  subject TEXT NOT NULL,
  text_body TEXT NOT NULL,
  html_body TEXT,
  status TEXT NOT NULL DEFAULT 'captured',
  created_at TEXT NOT NULL
);
