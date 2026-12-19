// node:sqlite's DatabaseSync on top of sql.js (SQLite compiled to WebAssembly), with the
// prepare().get/all/run surface the server code uses.
let SQL = null;
let nextBytes = null;

export function setSqlJs(sqlJs) {
  SQL = sqlJs;
}

// The next database opened starts from these bytes (a saved copy) instead of empty.
export function openNextFrom(bytes) {
  nextBytes = bytes;
}

const norm = (v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : typeof v === 'bigint' ? Number(v) : v);

class Statement {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql;
  }
  _use(params, fn) {
    const st = this.db.prepare(this.sql);
    try {
      if (params.length) st.bind(params.map(norm));
      return fn(st);
    } finally {
      st.free();
    }
  }
  get(...p) {
    return this._use(p, (st) => (st.step() ? st.getAsObject() : undefined));
  }
  all(...p) {
    return this._use(p, (st) => {
      const rows = [];
      while (st.step()) rows.push(st.getAsObject());
      return rows;
    });
  }
  run(...p) {
    this._use(p, (st) => st.step());
    const id = this.db.exec('SELECT last_insert_rowid()')[0].values[0][0];
    return { changes: this.db.getRowsModified(), lastInsertRowid: id };
  }
}

export class DatabaseSync {
  constructor() {
    if (!SQL) throw new Error('SQLite is not loaded yet.');
    this.db = nextBytes ? new SQL.Database(nextBytes) : new SQL.Database();
    nextBytes = null;
  }
  exec(sql) {
    this.db.exec(sql);
  }
  prepare(sql) {
    return new Statement(this.db, sql);
  }
  close() {
    this.db.close();
  }
  // Count of rows changed since this connection opened (sql.js resets it on export).
  totalChanges() {
    return this.db.exec('SELECT total_changes()')[0].values[0][0];
  }
  // The database file's bytes. sql.js reopens the connection to export, so per-connection
  // settings are applied again.
  exportBytes() {
    const bytes = this.db.export();
    this.db.exec('PRAGMA foreign_keys = ON;');
    return bytes;
  }
}
