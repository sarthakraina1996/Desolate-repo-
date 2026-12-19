// One definition of every editable record type (tasks, initiatives, risks, ...): its
// fields, their types and allowed values. The REST API and the AI assistant both create
// and update records through here, so validation is the same everywhere.
import { all, get, run, tx } from '../db.js';
import { defaultProbability } from './business.js';

const T = 'text';
const DATE = 'date';
const NUM = 'num';
const INT = 'int';

export const ENTITIES = {
  tasks: {
    label: 'task', table: 'tasks', order: "CASE status WHEN 'Done' THEN 1 ELSE 0 END, due_date IS NULL, due_date, id",
    fields: { title: T, notes: T, due_date: DATE, priority: ['High', 'Medium', 'Low'], status: ['To do', 'In progress', 'Done'], owner: T, source: T, meeting_id: INT },
    required: ['title'], search: ['title', 'notes', 'owner'],
  },
  initiatives: {
    label: 'initiative', table: 'initiatives', order: "CASE status WHEN 'Off track' THEN 0 WHEN 'At risk' THEN 1 WHEN 'Done' THEN 4 ELSE 2 END, due_date",
    fields: { title: T, description: T, owner: T, pillar: T, status: ['Not started', 'On track', 'At risk', 'Off track', 'Done'], priority: ['High', 'Medium', 'Low'], start_date: DATE, due_date: DATE, budget: NUM, spent: NUM, progress: INT, objective_id: INT },
    required: ['title'], search: ['title', 'description', 'owner', 'pillar'], touch: true,
  },
  objectives: {
    label: 'objective', table: 'objectives', order: 'id',
    fields: { title: T, description: T, owner: T, period: T, status: ['On track', 'At risk', 'Off track', 'Done'] },
    required: ['title'], search: ['title', 'description', 'owner'],
  },
  key_results: {
    label: 'key result', table: 'key_results', order: 'objective_id, id',
    fields: { objective_id: INT, title: T, start_value: NUM, target: NUM, current: NUM, unit: T },
    required: ['objective_id', 'title', 'target'], search: ['title'], touch: true,
  },
  risks: {
    label: 'risk', table: 'risks', order: "CASE status WHEN 'Closed' THEN 1 ELSE 0 END, likelihood * impact DESC",
    fields: { title: T, category: T, description: T, likelihood: [1, 2, 3, 4, 5], impact: [1, 2, 3, 4, 5], owner: T, mitigation: T, status: ['Open', 'Mitigating', 'Accepted', 'Closed'], review_date: DATE },
    required: ['title'], search: ['title', 'description', 'category', 'owner', 'mitigation'], touch: true,
  },
  decisions: {
    label: 'decision', table: 'decisions', order: 'date DESC, id DESC',
    fields: { date: DATE, title: T, context: T, decision: T, rationale: T, alternatives: T, owner: T, review_date: DATE, outcome: T, status: ['Proposed', 'Decided', 'Reviewed', 'Reversed'] },
    required: ['title'], search: ['title', 'context', 'decision', 'rationale', 'owner'],
  },
  swot: {
    label: 'SWOT item', table: 'swot', order: "CASE kind WHEN 'S' THEN 0 WHEN 'W' THEN 1 WHEN 'O' THEN 2 ELSE 3 END, id",
    fields: { kind: ['S', 'W', 'O', 'T'], text: T }, required: ['kind', 'text'], search: ['text'],
  },
  competitors: {
    label: 'competitor', table: 'competitors', order: 'threat DESC, name',
    fields: { name: T, website: T, segment: T, positioning: T, pricing: T, strengths: T, weaknesses: T, recent_moves: T, threat: [1, 2, 3, 4, 5] },
    required: ['name'], search: ['name', 'segment', 'positioning', 'strengths', 'weaknesses', 'recent_moves'], touch: true,
  },
  deals: {
    label: 'deal', table: 'deals', order: "CASE stage WHEN 'Negotiation' THEN 0 WHEN 'Proposal' THEN 1 WHEN 'Qualified' THEN 2 WHEN 'Lead' THEN 3 WHEN 'Won' THEN 4 ELSE 5 END, close_date",
    fields: { name: T, account: T, value: NUM, stage: ['Lead', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'], probability: INT, owner: T, close_date: DATE, source: T, notes: T },
    required: ['name'], search: ['name', 'account', 'owner', 'notes'], touch: true,
  },
  meetings: {
    label: 'meeting', table: 'meetings', order: 'date DESC, time DESC',
    fields: { title: T, date: DATE, time: T, attendees: T, agenda: T, notes: T }, required: ['title', 'date'], search: ['title', 'agenda', 'notes', 'attendees'],
  },
  knowledge: {
    label: 'knowledge note', table: 'knowledge', order: 'title',
    fields: { title: T, body: T, tags: T }, required: ['title', 'body'], search: ['title', 'body', 'tags'], touch: true,
  },
  documents: {
    label: 'document', table: 'documents', order: 'COALESCE(updated_at, created_at) DESC',
    fields: { title: T, kind: T, body: T, source: T }, required: ['title', 'body'], search: ['title', 'body', 'kind'], touch: true,
  },
  kpis: {
    label: 'KPI', table: 'kpis', order: 'category, name',
    fields: { name: T, unit: ['number', 'percent', 'currency', 'score'], direction: ['up', 'down'], target: NUM, category: T, description: T },
    required: ['name'], search: ['name', 'category', 'description'],
  },
  scenarios: {
    label: 'scenario', table: 'scenarios', order: 'created_at DESC',
    fields: { name: T, params: 'json', notes: T }, required: ['name', 'params'], search: ['name', 'notes'],
  },
};

export class ValidationError extends Error {}

// Cleans incoming values against the entity's field types; throws ValidationError.
function clean(def, data, { partial }) {
  const out = {};
  for (const [k, type] of Object.entries(def.fields)) {
    if (!(k in data)) continue;
    let v = data[k];
    if (v === '' || v === undefined) v = null;
    if (v != null) {
      if (Array.isArray(type)) {
        const match = type.find((t) => String(t).toLowerCase() === String(v).toLowerCase());
        if (match === undefined) throw new ValidationError(`${k} must be one of: ${type.join(', ')}`);
        v = match;
      } else if (type === NUM || type === INT) {
        const n = Number(String(v).replace(/[,₹$€£\s]/g, ''));
        if (!Number.isFinite(n)) throw new ValidationError(`${k} must be a number`);
        v = type === INT ? Math.round(n) : n;
      } else if (type === DATE) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) throw new ValidationError(`${k} must be a date (YYYY-MM-DD)`);
      } else if (type === 'json') {
        v = typeof v === 'string' ? v : JSON.stringify(v);
      } else {
        v = String(v).slice(0, 20000);
      }
    }
    out[k] = v;
  }
  if (!partial) for (const r of def.required) if (out[r] == null) throw new ValidationError(`${r} is required`);
  if (partial) for (const r of def.required) if (r in out && out[r] == null) throw new ValidationError(`${r} cannot be empty`);
  return out;
}

export function entityDef(type) {
  const def = ENTITIES[type];
  if (!def) throw new ValidationError(`Unknown record type: ${type}`);
  return def;
}

export function listRecords(type, { status, q, limit } = {}) {
  const def = entityDef(type);
  const where = [];
  const params = [];
  if (status && def.fields.status) {
    where.push('status = ?');
    params.push(status);
  }
  if (status && type === 'deals') {
    where.push(status === 'open' ? "stage NOT IN ('Won','Lost')" : 'stage = ?');
    if (status !== 'open') params.push(status);
  }
  if (q) {
    where.push(`(${def.search.map((f) => `${f} LIKE ?`).join(' OR ')})`);
    params.push(...def.search.map(() => `%${q}%`));
  }
  const sql = `SELECT * FROM ${def.table} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${def.order} ${limit ? `LIMIT ${Math.min(500, Number(limit) || 50)}` : ''}`;
  return all(sql, ...params);
}

export const getRecord = (type, id) => get(`SELECT * FROM ${entityDef(type).table} WHERE id = ?`, Number(id)) || null;

export function createRecord(type, data) {
  const def = entityDef(type);
  const row = clean(def, data, { partial: false });
  if (type === 'deals' && row.probability == null) row.probability = defaultProbability(row.stage || 'Lead');
  if (type === 'decisions' && !row.date) row.date = new Date().toISOString().slice(0, 10);
  if (type === 'tasks' && row.status === 'Done') row.completed_at = new Date().toISOString().slice(0, 10);
  const cols = Object.keys(row);
  if (def.touch) cols.push('updated_at');
  const vals = Object.values(row);
  if (def.touch) vals.push(new Date().toISOString());
  const id = run(`INSERT INTO ${def.table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...vals).lastInsertRowid;
  return getRecord(type, id);
}

export function updateRecord(type, id, data) {
  const def = entityDef(type);
  const existing = getRecord(type, id);
  if (!existing) throw new ValidationError(`No ${def.label} with id ${id}`);
  const row = clean(def, data, { partial: true });
  if (type === 'tasks' && 'status' in row) row.completed_at = row.status === 'Done' ? existing.completed_at || new Date().toISOString().slice(0, 10) : null;
  if (type === 'deals' && 'stage' in row && row.probability == null) row.probability = defaultProbability(row.stage);
  if (def.touch) row.updated_at = new Date().toISOString();
  const cols = Object.keys(row);
  if (cols.length) run(`UPDATE ${def.table} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, ...Object.values(row), Number(id));
  return getRecord(type, id);
}

export function deleteRecord(type, id) {
  const def = entityDef(type);
  return run(`DELETE FROM ${def.table} WHERE id = ?`, Number(id)).changes > 0;
}

// Creates an objective with its key results in one go.
export function createObjective(data) {
  return tx(() => {
    const o = createRecord('objectives', data);
    for (const kr of data.key_results || []) createRecord('key_results', { ...kr, objective_id: o.id });
    return o;
  });
}
