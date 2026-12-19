// SQLite database (Node's built-in node:sqlite): schema, connection and small query helpers.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.resolve(process.env.DATA_DIR || 'data');

const SCHEMA = `
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS company (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL, industry TEXT, stage TEXT, currency TEXT NOT NULL DEFAULT 'INR',
  locale TEXT NOT NULL DEFAULT 'en-IN', fy_start_month INTEGER NOT NULL DEFAULT 4,
  hq TEXT, founded TEXT, mission TEXT, vision TEXT, business_model TEXT, customers TEXT,
  priorities TEXT, demo INTEGER NOT NULL DEFAULT 0, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  title TEXT, role TEXT NOT NULL CHECK (role IN ('owner','executive','viewer')),
  password_hash TEXT NOT NULL, must_change INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), last_login TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL
);
-- One row per day. Flows (revenue, costs, leads, new/churned customers) are that day's
-- totals; financing is money raised (equity or debt) that day; customers, headcount
-- and cash are end-of-day balances.
CREATE TABLE IF NOT EXISTS daily (
  date TEXT PRIMARY KEY, revenue REAL NOT NULL DEFAULT 0, cogs REAL NOT NULL DEFAULT 0,
  payroll REAL NOT NULL DEFAULT 0, marketing REAL NOT NULL DEFAULT 0,
  technology REAL NOT NULL DEFAULT 0, operations REAL NOT NULL DEFAULT 0,
  leads INTEGER NOT NULL DEFAULT 0, new_customers INTEGER NOT NULL DEFAULT 0,
  churned_customers INTEGER NOT NULL DEFAULT 0, financing REAL NOT NULL DEFAULT 0,
  customers INTEGER, headcount INTEGER, cash REAL
);
CREATE TABLE IF NOT EXISTS budget (
  month TEXT PRIMARY KEY, revenue REAL, cogs REAL, payroll REAL, marketing REAL,
  technology REAL, operations REAL, new_customers INTEGER
);
CREATE TABLE IF NOT EXISTS kpis (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, unit TEXT NOT NULL DEFAULT 'number',
  direction TEXT NOT NULL DEFAULT 'up', target REAL, category TEXT, description TEXT
);
CREATE TABLE IF NOT EXISTS kpi_values (
  kpi_id INTEGER NOT NULL REFERENCES kpis(id) ON DELETE CASCADE, date TEXT NOT NULL,
  value REAL NOT NULL, PRIMARY KEY (kpi_id, date)
);
CREATE TABLE IF NOT EXISTS objectives (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT, owner TEXT, period TEXT,
  status TEXT NOT NULL DEFAULT 'On track', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS key_results (
  id INTEGER PRIMARY KEY, objective_id INTEGER NOT NULL REFERENCES objectives(id) ON DELETE CASCADE,
  title TEXT NOT NULL, start_value REAL NOT NULL DEFAULT 0, target REAL NOT NULL,
  current REAL NOT NULL DEFAULT 0, unit TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS initiatives (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT, owner TEXT, pillar TEXT,
  status TEXT NOT NULL DEFAULT 'Not started', priority TEXT NOT NULL DEFAULT 'Medium',
  start_date TEXT, due_date TEXT, budget REAL, spent REAL, progress INTEGER NOT NULL DEFAULT 0,
  objective_id INTEGER REFERENCES objectives(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT
);
CREATE TABLE IF NOT EXISTS risks (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, category TEXT, description TEXT,
  likelihood INTEGER NOT NULL DEFAULT 3, impact INTEGER NOT NULL DEFAULT 3, owner TEXT,
  mitigation TEXT, status TEXT NOT NULL DEFAULT 'Open', review_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT
);
CREATE TABLE IF NOT EXISTS decisions (
  id INTEGER PRIMARY KEY, date TEXT NOT NULL, title TEXT NOT NULL, context TEXT, decision TEXT,
  rationale TEXT, alternatives TEXT, owner TEXT, review_date TEXT, outcome TEXT,
  status TEXT NOT NULL DEFAULT 'Decided', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS swot (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('S','W','O','T')), text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS competitors (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, website TEXT, segment TEXT, positioning TEXT,
  pricing TEXT, strengths TEXT, weaknesses TEXT, recent_moves TEXT,
  threat INTEGER NOT NULL DEFAULT 3, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS deals (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, account TEXT, value REAL NOT NULL DEFAULT 0,
  stage TEXT NOT NULL DEFAULT 'Lead', probability INTEGER, owner TEXT, close_date TEXT,
  source TEXT, notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT
);
CREATE TABLE IF NOT EXISTS meetings (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, date TEXT NOT NULL, time TEXT, attendees TEXT,
  agenda TEXT, notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, notes TEXT, due_date TEXT,
  priority TEXT NOT NULL DEFAULT 'Medium', status TEXT NOT NULL DEFAULT 'To do', owner TEXT,
  source TEXT NOT NULL DEFAULT 'manual', meeting_id INTEGER REFERENCES meetings(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), completed_at TEXT
);
CREATE TABLE IF NOT EXISTS scenarios (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, params TEXT NOT NULL, notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS knowledge (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, tags TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT
);
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, kind TEXT, body TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT
);
CREATE TABLE IF NOT EXISTS report_archive (
  id INTEGER PRIMARY KEY, type TEXT NOT NULL, key TEXT NOT NULL, title TEXT NOT NULL,
  narrative TEXT, narrative_source TEXT, generated_at TEXT NOT NULL, UNIQUE (type, key)
);
CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT
);
-- content holds the exact API content blocks (so the next turn replays them unchanged);
-- display is the text shown in the chat; actions lists what the assistant did.
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY, conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL, content TEXT NOT NULL, display TEXT, actions TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL DEFAULT (datetime('now')), user_id INTEGER,
  action TEXT NOT NULL, detail TEXT
);
`;

let db = null;

// Opens (and creates if needed) the database. Pass ':memory:' in tests.
export function openDb(file) {
  if (db) db.close();
  if (!file) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    file = path.join(DATA_DIR, 'meridian.db');
  }
  db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  return db;
}

export function getDb() {
  if (!db) openDb();
  return db;
}

export const get = (sql, ...p) => getDb().prepare(sql).get(...p);
export const all = (sql, ...p) => getDb().prepare(sql).all(...p);
export const run = (sql, ...p) => getDb().prepare(sql).run(...p);

// Runs fn inside one transaction; rolls back if it throws.
export function tx(fn) {
  const d = getDb();
  d.exec('BEGIN');
  try {
    const out = fn();
    d.exec('COMMIT');
    return out;
  } catch (e) {
    d.exec('ROLLBACK');
    throw e;
  }
}

export function company() {
  return get('SELECT * FROM company WHERE id = 1');
}

export function logActivity(userId, action, detail = '') {
  run('INSERT INTO activity (user_id, action, detail) VALUES (?, ?, ?)', userId ?? null, action, detail);
}

// Tables the reset removes (everything except the schema).
export const BUSINESS_TABLES = [
  'daily', 'budget', 'kpi_values', 'kpis', 'key_results', 'initiatives', 'objectives', 'risks',
  'decisions', 'swot', 'competitors', 'deals', 'tasks', 'meetings', 'scenarios', 'knowledge',
  'documents', 'report_archive', 'messages', 'conversations', 'activity',
];
