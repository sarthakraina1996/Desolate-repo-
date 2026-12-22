// A stand-in for what claude.ai gives a page: the document store (one shared by several
// "devices"), Claude's answers, saving files and voice. It keeps the real limits that matter
// here: document size, path shape, frozen data and a lease per document.
export function createStore() {
  const docs = new Map(), leases = new Map(), log = [];
  const bad = (m) => { throw Object.assign(new Error(m), { code: 'invalid_argument' }); };
  const store = {
    docs, log, fail: null,
    op(kind, path, data) {
      log.push([kind, path]);
      if (store.fail) { const f = store.fail(kind, path); if (f) throw Object.assign(new Error(f), { code: f }); }
      const parts = path.split('/');
      if (parts.some((p) => !p || p.length > 200)) bad(`path ${path}`);
      if (kind === 'list') {
        if (parts.length % 2 === 0) bad('a collection has an odd number of parts');
        return [...docs].filter(([k]) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes('/')).map(([k, v]) => ({ id: k.slice(path.length + 1), data: JSON.parse(v) }));
      }
      if (parts.length % 2) bad('a document has an even number of parts');
      if (kind === 'get') return docs.has(path) ? JSON.parse(docs.get(path)) : null;
      if (kind === 'set') { const t = JSON.stringify(data); if (Buffer.byteLength(t) > 262_144) bad('document too large'); docs.set(path, t); return null; }
      if (kind === 'delete') { docs.delete(path); return null; }
      if (kind === 'acquire') {
        const l = leases.get(path);
        if (l && l.holder !== data.holder && l.until > Date.now()) return { acquired: false };
        leases.set(path, { holder: data.holder, until: Date.now() + data.ttlMs });
        return { acquired: true };
      }
      return bad(kind);
    },
  };
  return store;
}

const freeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
// The page-side shape of the store over any op(kind, path, data), sync or async.
export function dbOver(op) {
  const snap = (id, data) => ({ id, exists: data !== null, data: () => (data === null ? undefined : freeze(data)) });
  return {
    collection: (c) => ({
      get: async () => ({ docs: (await op('list', c)).map((d) => snap(d.id, d.data)) }),
      doc: (id) => ({
        id,
        get: async () => snap(id, await op('get', `${c}/${id}`)),
        set: async (data) => { await op('set', `${c}/${id}`, data); },
        delete: async () => { await op('delete', `${c}/${id}`); },
        acquire: async (o) => op('acquire', `${c}/${id}`, o),
      }),
    }),
  };
}
