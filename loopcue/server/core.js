// Shared helpers for every route: errors, validation, settings, the clock, roles and audit.
import { json } from './db.js';
import { zonedParts } from '../shared/time.js';

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    if (code) this.code = code;
  }
}
export const fail = (status, message, code) => {
  throw new HttpError(status, message, code);
};
export const notFound = (what = 'Record') => fail(404, `${what} not found`);

// ---------- validation ----------
export function str(v, { max = 500, required = false, name = 'Field' } = {}) {
  if (v == null || String(v).trim() === '') {
    if (required) fail(400, `${name} is required`);
    return null;
  }
  const s = String(v).trim();
  if (s.length > max) fail(400, `${name} is too long (max ${max} characters)`);
  return s;
}
export function num(
  v,
  { min = -Infinity, max = Infinity, required = false, name = 'Value', int = false } = {},
) {
  if (v == null || v === '') {
    if (required) fail(400, `${name} is required`);
    return null;
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n)))
    fail(400, `${name} is invalid`);
  return n;
}
export function oneOf(v, options, { required = false, name = 'Value' } = {}) {
  if (v == null || v === '') {
    if (required) fail(400, `${name} is required`);
    return null;
  }
  if (!options.includes(v)) fail(400, `${name} must be one of: ${options.join(', ')}`);
  return v;
}
export function date(v, { required = false, name = 'Date' } = {}) {
  if (v == null || v === '') {
    if (required) fail(400, `${name} is required`);
    return null;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`)))
    fail(400, `${name} must be a valid date (YYYY-MM-DD)`);
  return v;
}
export function isoTime(v, { required = false, name = 'Time' } = {}) {
  if (v == null || v === '') {
    if (required) fail(400, `${name} is required`);
    return null;
  }
  const t = Date.parse(v);
  if (Number.isNaN(t)) fail(400, `${name} is invalid`);
  return new Date(t).toISOString();
}
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function email(v, { required = false } = {}) {
  const s = str(v, { max: 200, required, name: 'Email' });
  if (s && !EMAIL_RE.test(s)) fail(400, 'Email is invalid');
  return s ? s.toLowerCase() : s;
}
export const id = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) fail(400, 'Invalid id');
  return n;
};
export const ids = (v) =>
  (Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);

// ---------- settings ----------
export const DEFAULT_SETTINGS = {
  companyName: 'BrainADZ Live',
  timezone: 'Asia/Kolkata',
  // Reminder cadence. 0 in beforeDays means "on the due date".
  reminders: {
    invoiceLeadDays: 10,
    beforeDays: [7, 0],
    sendTime: '10:00',
    overdueEveryDays: 1,
    channels: ['email', 'inapp', 'whatsapp'],
  },
  // Sellers' details printed on invoices.
  seller: {
    name: 'BrainADZ Live',
    address: 'Apex Square 3, Sector-17, Dwarka, New Delhi 110075',
    gstin: '07AAAAA0000A1Z5',
    bank: 'HDFC Bank · A/c 50200012345678 · IFSC HDFC0001234',
    upi: 'brainadzlive@hdfcbank',
  },
  // Minutes without contact before a screen counts as offline.
  offlineAfterMinutes: 5,
  lowStorageMb: 300,
};

export function getSettings(db) {
  const out = structuredClone(DEFAULT_SETTINGS);
  for (const row of db.all('SELECT key, value FROM settings')) {
    const v = json(row.value, row.value);
    out[row.key] =
      v && typeof v === 'object' && !Array.isArray(v) && out[row.key]
        ? { ...out[row.key], ...v }
        : v;
  }
  return out;
}
export function setSetting(db, key, value) {
  db.run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    JSON.stringify(value),
  );
}

// ---------- clock ----------
// The whole server reads time through now(db). In sandbox mode BrainADZ can move a test clock
// forward (Settings -> Test clock) to demonstrate renewals and overdue reminders.
export function now(db) {
  const offset = Number(db.value("SELECT value FROM settings WHERE key = 'clock_offset_ms'") || 0);
  return Date.now() + offset;
}
export const nowIso = (db) => new Date(now(db)).toISOString();
export const todayIn = (db, tz = 'Asia/Kolkata') => zonedParts(now(db), tz).ymd;
export const isSandbox = () => process.env.LOOPCUE_SANDBOX !== 'false';

// ---------- roles ----------
// BrainADZ staff: admin, operations (players, failed publishes), finance (invoices, receipts).
// Client users: client_admin (head office), hq_editor, branch_manager, billing_contact,
// event_guest (time-limited organiser access to specific screens).
export const STAFF_ROLES = ['admin', 'operations', 'finance'];
export const CLIENT_ROLES = [
  'client_admin',
  'hq_editor',
  'branch_manager',
  'billing_contact',
  'event_guest',
];
export const ROLE_LABELS = {
  admin: 'BrainADZ administrator',
  operations: 'BrainADZ operations',
  finance: 'BrainADZ finance',
  client_admin: 'Head office admin',
  hq_editor: 'Head office editor',
  branch_manager: 'Branch manager',
  billing_contact: 'Billing contact',
  event_guest: 'Event organiser',
};
const PERMS = {
  admin: ['*'],
  operations: ['hub', 'clients.read', 'clients.write', 'screens.all', 'publish.all'],
  finance: ['hub', 'clients.read', 'clients.write', 'billing.all', 'plans'],
  client_admin: [
    'studio',
    'screens.manage',
    'content',
    'publish',
    'publish.any',
    'approve',
    'billing.own',
    'users.manage',
    'modules',
  ],
  hq_editor: ['studio', 'content', 'publish', 'publish.any', 'modules'],
  branch_manager: ['studio', 'content', 'publish'],
  billing_contact: ['studio', 'billing.own'],
  event_guest: ['studio', 'content', 'publish'],
};
export const isStaff = (u) => Boolean(u && STAFF_ROLES.includes(u.role));
export function can(user, perm) {
  if (!user) return false;
  const p = PERMS[user.role] || [];
  return p.includes('*') ? !perm.endsWith('.own') || false : p.includes(perm);
}
// Throws 403 unless the user has at least one of the permissions.
export function requirePerm(req, ...perms) {
  if (!perms.some((p) => can(req.user, p))) fail(403, "You don't have access to this");
}

// Org a request may act on. Client users are pinned to their own organisation whatever they
// send; staff pass the org explicitly and need the matching staff permission.
export function orgFor(req, requested, staffPerm) {
  const u = req.user;
  if (isStaff(u)) {
    if (!can(u, staffPerm)) fail(403, "You don't have access to this");
    if (!requested) fail(400, 'Choose a client');
    return Number(requested);
  }
  if (requested && Number(requested) !== u.orgId) fail(404, 'Not found');
  return u.orgId;
}
// Checks a row's org against the caller; client users get 404 (no hint the row exists).
export function assertOrg(req, orgId, staffPerm) {
  const u = req.user;
  if (isStaff(u)) {
    if (!can(u, staffPerm)) fail(403, "You don't have access to this");
    return;
  }
  if (!orgId || orgId !== u.orgId) fail(404, 'Not found');
}

// Screens a user may see or publish to.
export function allowedScreenIds(db, user) {
  if (isStaff(user)) {
    return can(user, 'screens.all') ? null : [];
  }
  if (['client_admin', 'hq_editor'].includes(user.role))
    return db.all('SELECT id FROM screens WHERE org_id = ?', user.orgId).map((r) => r.id);
  if (user.role === 'branch_manager')
    return db
      .all(
        'SELECT s.id FROM screens s JOIN user_branches ub ON ub.branch_id = s.branch_id WHERE ub.user_id = ? AND s.org_id = ?',
        user.id,
        user.orgId,
      )
      .map((r) => r.id);
  if (user.role === 'event_guest')
    return db
      .all(
        'SELECT us.screen_id AS id FROM user_screens us JOIN screens s ON s.id = us.screen_id WHERE us.user_id = ? AND s.org_id = ?',
        user.id,
        user.orgId,
      )
      .map((r) => r.id);
  return [];
}

// ---------- audit ----------
export function audit(db, user, action, entity, entityId, detail, orgId) {
  db.insert('audit_log', {
    at: nowIso(db),
    user_id: user?.id || null,
    user_name: user?.name || 'System',
    org_id: orgId ?? user?.orgId ?? null,
    action,
    entity: entity || null,
    entity_id: entityId || null,
    detail: detail ? JSON.stringify(detail) : null,
  });
}

export function toCsv(rows, columns) {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [
    columns.map((c) => esc(c.label)).join(','),
    ...rows.map((r) =>
      columns.map((c) => esc(typeof c.value === 'function' ? c.value(r) : r[c.key])).join(','),
    ),
  ].join('\n');
}
export function sendCsv(res, filename, rows, columns) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send('﻿' + toCsv(rows, columns));
}
