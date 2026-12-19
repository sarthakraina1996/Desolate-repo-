// Starts the browser build of Meridian inside a Claude artifact: loads SQLite (sql.js,
// from a CDN), restores the company's saved database (or loads the demo company the
// first time), connects Claude, and returns the transport the client uses in place of
// network calls to the API.
import './polyfills.js';
import { setSqlJs, openNextFrom } from './shims/node-sqlite.js';
import { setSample } from './ai.js';
import { loadSaved, scheduleSave, startSync, storageMode } from './storage.js';
import { ApiError } from '../lib/api.js';
import { notifyDataChanged } from '../lib/hooks.js';

// SQLite for the browser (sql.js, its pure-JavaScript build), from a public CDN that
// artifacts may load scripts from. Pinned to one version.
const SQLJS = [
  'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.13.0/sql-asm.js',
  'https://cdn.jsdelivr.net/npm/sql.js@1.13.0/dist/sql-asm.js',
];

const loadScript = (src) =>
  new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.crossOrigin = 'anonymous';
    s.onload = resolve;
    s.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.appendChild(s);
  });

async function loadSqlite() {
  let error;
  for (const src of SQLJS) {
    try {
      if (!window.initSqlJs) await loadScript(src);
      return await window.initSqlJs();
    } catch (e) {
      error = e;
    }
  }
  throw new Error(`The database engine did not load (${error?.message}). Check the connection and reload.`);
}

const later = (p, ms, fallback = null) => Promise.race([p.catch(() => fallback), new Promise((r) => setTimeout(() => r(fallback), ms))]);

export async function boot(progress = () => {}) {
  const claude = window.claude;
  progress('Loading the database engine');
  const savedP = claude ? loadSaved(claude) : Promise.resolve(null);
  const sampleP = claude ? claude.use('sample') : Promise.resolve(null);
  sampleP.then((s) => s && setSample(s)).catch(() => {});
  setSqlJs(await loadSqlite());

  // Server modules load after the polyfills and SQLite are in place.
  const dbm = await import('../../../server/db.js');
  const { seedDemo } = await import('../../../server/seed.js');
  const { archiveLatest } = await import('../../../server/services/reports.js');
  const { dispatch } = await import('./server.js');

  progress('Opening your company');
  const saved = await savedP;
  if (saved) openNextFrom(saved);
  dbm.openDb(':memory:');
  if (!dbm.get('SELECT COUNT(*) AS n FROM users').n) seedDemo();
  try {
    archiveLatest();
  } catch (e) {
    console.warn('Report archive failed', e);
  }
  await later(sampleP, 4000);

  // Any request that changed the database is saved (a burst of changes becomes one save).
  let baseline = dbm.getDb().totalChanges();
  const changed = () => {
    const n = dbm.getDb().totalChanges();
    if (n !== baseline) {
      baseline = n;
      scheduleSave();
    }
  };
  startSync({
    exportBytes: () => {
      const bytes = dbm.getDb().exportBytes();
      baseline = dbm.getDb().totalChanges();
      return bytes;
    },
    onRemoteSave: (bytes) => {
      openNextFrom(bytes);
      dbm.openDb(':memory:');
      baseline = dbm.getDb().totalChanges();
      notifyDataChanged();
    },
  });

  let downloads;
  const getDownloads = () => (downloads ??= claude ? later(claude.use('downloads'), 10000) : Promise.resolve(null));

  return {
    artifact: true,
    storageMode,

    async request(method, url, body) {
      const r = await dispatch(method, url, body);
      changed();
      if (r.status >= 400) {
        if (r.status === 401 && !url.startsWith('/auth/')) window.dispatchEvent(new Event('meridian:signed-out'));
        throw new ApiError(r.body?.error || `Request failed (${r.status})`, r.status);
      }
      return r.body;
    },

    async chat({ message, conversationId, onEvent, signal }) {
      let buf = '';
      const r = await dispatch('POST', '/assistant/chat', { message, conversationId }, {
        signal,
        onWrite: (chunk) => {
          buf += chunk;
          let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const line = buf.slice(0, i).split('\n').find((l) => l.startsWith('data: '));
            buf = buf.slice(i + 2);
            if (line) onEvent(JSON.parse(line.slice(6)));
          }
        },
      });
      changed();
      if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
      if (r.status >= 400) throw new ApiError(r.body?.error || `Request failed (${r.status})`, r.status);
    },

    // Saves a file the API produces (a report PDF or CSV, a document) through the
    // artifact's downloads capability.
    async download(href) {
      const r = await dispatch('GET', href.replace(/^\/api/, ''), undefined);
      if (r.status >= 400) throw new ApiError(r.body?.error || `Download failed (${r.status})`, r.status);
      let filename = /filename="([^"]+)"/.exec(r.headers['content-disposition'] || '')?.[1] || 'meridian-download.txt';
      filename = filename.replace(/\.doc$/, '.html');
      const data = typeof r.body === 'string' ? r.body : new Uint8Array(r.body);
      const dl = await getDownloads();
      if (dl) {
        try {
          await dl.save({ filename, data });
          return 'saved';
        } catch (e) {
          if (e?.code === 'declined') return 'declined';
          if (e?.code === 'host_unavailable') throw new Error('This app cannot save files. Open the page in a browser to download.');
          throw new Error(e?.message || 'The download did not start.');
        }
      }
      // Outside an artifact (local testing): an ordinary browser download.
      const url = URL.createObjectURL(new Blob([data]));
      const a = Object.assign(document.createElement('a'), { href: url, download: filename });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      return 'saved';
    },
  };
}
