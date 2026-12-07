// Stand-in for node:sqlite's DatabaseSync on sql.js (SQLite compiled to JavaScript).
// A database opens from the bytes the in-memory file store holds at its path, and
// exportBytes() serialises it for saving. sql.js frees every prepared statement and drops
// per-connection pragmas when it exports, so statements re-prepare themselves afterwards.
import fs from './fs.js';

let SQL = null;
export function setSqlJs(mod) {
  SQL = mod;
}
const open = new Set();

function bindArgs(params) {
  if (
    params.length === 1 &&
    params[0] &&
    typeof params[0] === 'object' &&
    !Array.isArray(params[0]) &&
    !(params[0] instanceof Uint8Array)
  ) {
    const out = {};
    for (const [k, v] of Object.entries(params[0])) out[/^[:@$]/.test(k) ? k : `:${k}`] = v;
    return out;
  }
  return params.map((v) => (typeof v === 'boolean' ? Number(v) : v));
}
const fixBools = (o) => {
  if (Array.isArray(o)) return o;
  for (const k of Object.keys(o)) if (typeof o[k] === 'boolean') o[k] = Number(o[k]);
  return o;
};

class Statement {
  constructor(owner, sql) {
    this.owner = owner;
    this.sql = sql;
    this.gen = -1;
    this.ready();
  }
  ready() {
    if (this.gen !== this.owner.gen) {
      this.stmt = this.owner.db.prepare(this.sql);
      this.gen = this.owner.gen;
    }
    return this.stmt;
  }
  bind(params) {
    const s = this.ready();
    s.reset();
    const args = fixBools(bindArgs(params));
    if (Array.isArray(args) ? args.length : Object.keys(args).length) s.bind(args);
    return s;
  }
  all(...params) {
    const s = this.bind(params);
    const rows = [];
    while (s.step()) rows.push(s.getAsObject());
    s.reset();
    return rows;
  }
  get(...params) {
    const s = this.bind(params);
    const row = s.step() ? s.getAsObject() : undefined;
    s.reset();
    return row;
  }
  run(...params) {
    const s = this.bind(params);
    s.step();
    s.reset();
    onWrite?.();
    return { changes: this.owner.db.getRowsModified(), lastInsertRowid: this.owner.lastId() };
  }
}

// The host is told about every write so it knows when to save.
let onWrite = null;
export const setOnWrite = (fn) => {
  onWrite = fn;
};

export class DatabaseSync {
  constructor(file) {
    if (!SQL) throw new Error('sql.js is not initialised');
    let bytes = null;
    try {
      if (file && file !== ':memory:' && fs.existsSync(file)) bytes = fs.readFileSync(file);
    } catch {
      bytes = null;
    }
    this.db = bytes ? new SQL.Database(new Uint8Array(bytes)) : new SQL.Database();
    this.gen = 0;
    this.pragmas = '';
    this.idStmt = new Statement(this, 'SELECT last_insert_rowid() AS id');
    open.add(this);
  }
  lastId() {
    const s = this.idStmt.ready();
    s.step();
    const r = s.getAsObject();
    s.reset();
    return r.id;
  }
  exec(sql) {
    // Remember connection pragmas so they can be applied again after an export.
    for (const m of String(sql).matchAll(/PRAGMA\s+(foreign_keys|busy_timeout)\s*=\s*[^;]+;?/gi))
      if (!this.pragmas.includes(m[0])) this.pragmas += m[0].endsWith(';') ? m[0] : `${m[0]};`;
    onWrite?.();
    this.db.exec(String(sql).replace(/PRAGMA\s+journal_mode\s*=\s*WAL\s*;?/gi, ''));
  }
  prepare(sql) {
    return new Statement(this, sql);
  }
  // The whole database as bytes. Statements re-prepare on next use.
  exportBytes() {
    const bytes = this.db.export();
    this.gen++;
    if (this.pragmas) this.db.exec(this.pragmas);
    return bytes;
  }
  close() {
    this.db.close();
    open.delete(this);
  }
}
export const openDatabases = () => [...open];
export default { DatabaseSync };
