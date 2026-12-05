// LoopCue database: Node's built-in node:sqlite driver, same helper API as the HRMS.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

// Full schema. IF NOT EXISTS makes it safe to apply on every start.
// Money is stored as integer paise; times as ISO-8601 UTC strings; dates as YYYY-MM-DD.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- ---------- accounts ----------
CREATE TABLE IF NOT EXISTS orgs (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  legal_name TEXT, gstin TEXT, industry TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'en',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  state TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  branch_publish_needs_approval INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS branches (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name TEXT NOT NULL, city TEXT, address TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata'
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','operations','finance','client_admin','hq_editor','branch_manager','billing_contact','event_guest')),
  org_id INTEGER REFERENCES orgs(id) ON DELETE CASCADE,
  active INTEGER NOT NULL DEFAULT 1,
  access_expires_at TEXT,
  last_login TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS user_branches (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, branch_id)
);
CREATE TABLE IF NOT EXISTS user_screens (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  screen_id INTEGER NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, screen_id)
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  user_id INTEGER, user_name TEXT, org_id INTEGER,
  action TEXT NOT NULL, entity TEXT, entity_id INTEGER, detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_org ON audit_log(org_id, at);
CREATE TABLE IF NOT EXISTS client_notes (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  channel TEXT NOT NULL DEFAULT 'note',
  body TEXT NOT NULL, user_id INTEGER, at TEXT NOT NULL
);

-- ---------- billing ----------
CREATE TABLE IF NOT EXISTS billing_contacts (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name TEXT NOT NULL, email TEXT, phone TEXT,
  whatsapp_opt_in INTEGER NOT NULL DEFAULT 0,
  language TEXT NOT NULL DEFAULT 'en',
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  billing_period TEXT NOT NULL CHECK (billing_period IN ('monthly','annual')),
  pricing_basis TEXT NOT NULL CHECK (pricing_basis IN ('per_screen','per_account')),
  list_price_paise INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  taxes TEXT NOT NULL DEFAULT '[]',
  description TEXT,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  plan_id INTEGER REFERENCES plans(id),
  name TEXT NOT NULL,
  billing_period TEXT NOT NULL CHECK (billing_period IN ('monthly','annual')),
  pricing_basis TEXT NOT NULL CHECK (pricing_basis IN ('per_screen','per_account')),
  unit_price_paise INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  screen_quantity INTEGER NOT NULL DEFAULT 1,
  taxes TEXT NOT NULL DEFAULT '[]',
  start_date TEXT NOT NULL,
  next_period_start TEXT NOT NULL,
  payment_terms_days INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS subscription_contacts (
  subscription_id INTEGER NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  contact_id INTEGER NOT NULL REFERENCES billing_contacts(id) ON DELETE CASCADE,
  PRIMARY KEY (subscription_id, contact_id)
);
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  subscription_id INTEGER NOT NULL REFERENCES subscriptions(id),
  subscription_name TEXT NOT NULL,
  period_start TEXT NOT NULL, period_end TEXT NOT NULL,
  billing_period TEXT NOT NULL, pricing_basis TEXT NOT NULL,
  screen_quantity INTEGER NOT NULL, unit_price_paise INTEGER NOT NULL,
  currency TEXT NOT NULL,
  subtotal_paise INTEGER NOT NULL, taxes TEXT NOT NULL, total_paise INTEGER NOT NULL,
  amount_paid_paise INTEGER NOT NULL DEFAULT 0,
  balance_paise INTEGER NOT NULL,
  issue_date TEXT NOT NULL, due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','partially_paid','paid','void')),
  paid_at TEXT,
  pay_token TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  UNIQUE (subscription_id, period_start)
);
CREATE INDEX IF NOT EXISTS idx_inv_org ON invoices(org_id, status);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id),
  org_id INTEGER NOT NULL,
  amount_paise INTEGER NOT NULL,
  method TEXT NOT NULL,
  reference TEXT,
  provider TEXT,
  provider_payment_id TEXT UNIQUE,
  recorded_by INTEGER, recorded_by_name TEXT,
  received_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS payment_submissions (
  id INTEGER PRIMARY KEY,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id),
  org_id INTEGER NOT NULL,
  amount_paise INTEGER NOT NULL,
  method TEXT NOT NULL,
  reference TEXT NOT NULL,
  note TEXT,
  submitted_by_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by_name TEXT, reviewed_at TEXT, payment_id INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS payment_orders (
  id INTEGER PRIMARY KEY,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id),
  provider TEXT NOT NULL,
  provider_order_id TEXT NOT NULL UNIQUE,
  amount_paise INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'created',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS provider_events (
  id INTEGER PRIMARY KEY,
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  type TEXT,
  payload TEXT,
  result TEXT,
  received_at TEXT NOT NULL,
  UNIQUE (provider, event_id)
);
CREATE TABLE IF NOT EXISTS reminders (
  id INTEGER PRIMARY KEY,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id),
  occurrence TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('upcoming','due_today','overdue','receipt')),
  scheduled_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','processing','sent','partial','failed','skipped','cancelled')),
  locked_at TEXT,
  balance_quoted_paise INTEGER,
  note TEXT,
  processed_at TEXT,
  UNIQUE (invoice_id, occurrence)
);
CREATE INDEX IF NOT EXISTS idx_rem_due ON reminders(status, scheduled_at);
CREATE TABLE IF NOT EXISTS message_deliveries (
  id INTEGER PRIMARY KEY,
  dedupe_key TEXT NOT NULL UNIQUE,
  reminder_id INTEGER REFERENCES reminders(id),
  invoice_id INTEGER REFERENCES invoices(id),
  org_id INTEGER NOT NULL,
  contact_id INTEGER,
  recipient TEXT,
  channel TEXT NOT NULL CHECK (channel IN ('email','whatsapp','inapp')),
  kind TEXT NOT NULL,
  subject TEXT, body TEXT NOT NULL,
  balance_quoted_paise INTEGER,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','sent','delivered','failed','cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  last_error TEXT,
  provider TEXT, provider_message_id TEXT,
  created_at TEXT NOT NULL, sent_at TEXT, delivered_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_msg_status ON message_deliveries(status, next_attempt_at);
CREATE INDEX IF NOT EXISTS idx_msg_inv ON message_deliveries(invoice_id);
CREATE TABLE IF NOT EXISTS inbox_messages (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL,
  contact_id INTEGER NOT NULL REFERENCES billing_contacts(id) ON DELETE CASCADE,
  invoice_id INTEGER,
  subject TEXT NOT NULL, body TEXT NOT NULL,
  read_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sandbox_outbox (
  id INTEGER PRIMARY KEY,
  channel TEXT NOT NULL, recipient TEXT NOT NULL,
  subject TEXT, body TEXT NOT NULL, provider_message_id TEXT, at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS message_templates (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL, channel TEXT NOT NULL, language TEXT NOT NULL,
  subject TEXT, body TEXT NOT NULL,
  updated_by_name TEXT, updated_at TEXT,
  UNIQUE (kind, channel, language)
);

-- ---------- signage ----------
CREATE TABLE IF NOT EXISTS screen_groups (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS screens (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  orientation TEXT NOT NULL DEFAULT 'landscape' CHECK (orientation IN ('landscape','portrait','custom')),
  width INTEGER NOT NULL DEFAULT 1920, height INTEGER NOT NULL DEFAULT 1080,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  fallback_media_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS screen_group_members (
  group_id INTEGER NOT NULL REFERENCES screen_groups(id) ON DELETE CASCADE,
  screen_id INTEGER NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, screen_id)
);
CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  screen_id INTEGER UNIQUE REFERENCES screens(id) ON DELETE SET NULL,
  hardware_id TEXT,
  model TEXT, os TEXT, app_version TEXT, player_kind TEXT,
  resolution_w INTEGER, resolution_h INTEGER,
  ram_mb INTEGER, storage_total_mb INTEGER, storage_free_mb INTEGER, app_storage_mb INTEGER,
  capabilities TEXT NOT NULL DEFAULT '{}',
  tier TEXT NOT NULL DEFAULT 'lite',
  last_seen_at TEXT,
  active_version TEXT, pending_version TEXT,
  cache_ready INTEGER NOT NULL DEFAULT 0,
  cache_note TEXT,
  cached_assets TEXT NOT NULL DEFAULT '[]',
  last_playback TEXT,
  pending_command TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pairing_codes (
  code TEXT PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  claimed_at TEXT
);
CREATE TABLE IF NOT EXISTS captures (
  id INTEGER PRIMARY KEY,
  screen_id INTEGER NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
  file TEXT NOT NULL, captured_at TEXT NOT NULL, requested_by_name TEXT
);
CREATE TABLE IF NOT EXISTS media (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('image','video','pdf')),
  name TEXT NOT NULL,
  file TEXT, mime TEXT, bytes INTEGER,
  width INTEGER, height INTEGER, duration_ms INTEGER,
  parent_id INTEGER REFERENCES media(id) ON DELETE CASCADE,
  page INTEGER,
  focal_x REAL NOT NULL DEFAULT 0.5, focal_y REAL NOT NULL DEFAULT 0.5,
  status TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','ready','failed')),
  error TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  branch_id INTEGER,
  created_by_name TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS renditions (
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  org_id INTEGER NOT NULL,
  source TEXT NOT NULL,
  file TEXT NOT NULL,
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  width INTEGER, height INTEGER, duration_ms INTEGER,
  warnings TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS designs (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id) ON DELETE CASCADE,
  parent_id INTEGER REFERENCES designs(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  template_key TEXT,
  doc TEXT NOT NULL,
  locked TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active',
  updated_by_name TEXT, updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS playlists (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  repeat INTEGER NOT NULL DEFAULT 1,
  items TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cues (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  items TEXT NOT NULL,
  repeat INTEGER NOT NULL DEFAULT 1,
  mode TEXT NOT NULL CHECK (mode IN ('now','schedule','override')),
  starts_at TEXT, expires_at TEXT,
  recurrence TEXT,
  priority INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'content',
  sponsor_id INTEGER, event_id INTEGER, menu_set_id INTEGER,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending_approval','active','rejected','cancelled','superseded')),
  needs_approval INTEGER NOT NULL DEFAULT 0,
  approved_by_name TEXT, approved_at TEXT,
  restored_from INTEGER,
  target_summary TEXT,
  created_by INTEGER, created_by_name TEXT, created_via TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cues_org ON cues(org_id, created_at);
CREATE TABLE IF NOT EXISTS cue_targets (
  cue_id INTEGER NOT NULL REFERENCES cues(id) ON DELETE CASCADE,
  screen_id INTEGER NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
  state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('awaiting_approval','queued','downloading','saved','playing','failed','expired','cancelled','replaced')),
  detail TEXT,
  bytes_total INTEGER, bytes_done INTEGER,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (cue_id, screen_id)
);
CREATE INDEX IF NOT EXISTS idx_targets_screen ON cue_targets(screen_id, state);
CREATE TABLE IF NOT EXISTS playback_events (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL,
  screen_id INTEGER NOT NULL,
  cue_id INTEGER, sponsor_id INTEGER,
  creative TEXT NOT NULL,
  started_at TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  event_key TEXT NOT NULL UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_pop ON playback_events(org_id, screen_id, started_at);
CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY,
  org_id INTEGER, screen_id INTEGER, cue_id INTEGER,
  kind TEXT NOT NULL, text TEXT NOT NULL,
  dedupe_key TEXT UNIQUE,
  at TEXT NOT NULL, resolved_at TEXT
);
CREATE TABLE IF NOT EXISTS drafts (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
  title TEXT, data TEXT NOT NULL, updated_at TEXT NOT NULL
);

-- ---------- modules ----------
CREATE TABLE IF NOT EXISTS data_feeds (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('scran_pos','spreadsheet_url','manual')),
  url TEXT,
  token TEXT NOT NULL UNIQUE,
  last_refreshed_at TEXT, last_error TEXT
);
CREATE TABLE IF NOT EXISTS feed_items (
  feed_id INTEGER NOT NULL REFERENCES data_feeds(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  price_paise INTEGER,
  in_stock INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (feed_id, sku)
);
CREATE TABLE IF NOT EXISTS menu_sets (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  panels TEXT NOT NULL DEFAULT '[]',
  synced_motion INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sponsors (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  advertiser TEXT NOT NULL,
  share_percent INTEGER NOT NULL,
  branch_ids TEXT NOT NULL DEFAULT '[]',
  media_id INTEGER, design_id INTEGER,
  duration_ms INTEGER NOT NULL DEFAULT 10000,
  start_date TEXT NOT NULL, end_date TEXT NOT NULL,
  booked_plays INTEGER,
  cue_id INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  organiser_name TEXT, organiser_email TEXT,
  screen_ids TEXT NOT NULL DEFAULT '[]',
  starts_at TEXT NOT NULL, ends_at TEXT NOT NULL,
  cue_id INTEGER, guest_user_id INTEGER,
  status TEXT NOT NULL DEFAULT 'scheduled',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS venue_feeds (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('banquet_calendar','school_schedule','directory')),
  name TEXT NOT NULL,
  ics_url TEXT,
  entries TEXT NOT NULL DEFAULT '[]',
  design_id INTEGER,
  last_refreshed_at TEXT
);
`;

// Converts a JS value into something node:sqlite can bind (booleans to 0/1, objects to JSON).
function bindable(v) {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v !== null && typeof v === 'object' && !(v instanceof Uint8Array)) return JSON.stringify(v);
  return v;
}

// Accepts either one named-params object or positional args.
function normalize(params) {
  if (
    params.length === 1 &&
    params[0] !== null &&
    typeof params[0] === 'object' &&
    !Array.isArray(params[0]) &&
    !(params[0] instanceof Uint8Array)
  ) {
    const out = {};
    for (const [k, v] of Object.entries(params[0])) out[k] = bindable(v);
    return [out];
  }
  const flat = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
  return flat.map(bindable);
}

// Opens (or creates) the database, applies the schema and returns a small query helper API.
export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  raw.exec(SCHEMA);
  const cache = new Map();
  const stmt = (sql) => {
    let s = cache.get(sql);
    if (!s) {
      s = raw.prepare(sql);
      cache.set(sql, s);
    }
    return s;
  };
  let depth = 0;
  const db = {
    raw,
    all: (sql, ...p) => stmt(sql).all(...normalize(p)),
    get: (sql, ...p) => stmt(sql).get(...normalize(p)),
    run: (sql, ...p) => stmt(sql).run(...normalize(p)),
    exec: (sql) => raw.exec(sql),
    value: (sql, ...p) => {
      const row = stmt(sql).get(...normalize(p));
      return row ? Object.values(row)[0] : undefined;
    },
    // Nested calls join the outer transaction.
    tx(fn) {
      if (depth > 0) return fn();
      depth++;
      raw.exec('BEGIN IMMEDIATE');
      try {
        const out = fn();
        raw.exec('COMMIT');
        return out;
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      } finally {
        depth--;
      }
    },
    insert(table, row) {
      const keys = Object.keys(row);
      const sql = `INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map((k) => `:${k}`).join(',')})`;
      return Number(stmt(sql).run(normalize([row])[0]).lastInsertRowid);
    },
    update(table, id, row) {
      const keys = Object.keys(row);
      if (!keys.length) return;
      const sql = `UPDATE ${table} SET ${keys.map((k) => `${k} = :${k}`).join(', ')} WHERE id = :__id`;
      stmt(sql).run(normalize([{ ...row, __id: id }])[0]);
    },
    close: () => raw.close(),
  };
  return db;
}

// Parses a JSON column, returning `fallback` when empty or malformed.
export function json(v, fallback) {
  if (v == null || v === '') return fallback;
  try {
    return JSON.parse(v);
  } catch {
    return fallback;
  }
}
