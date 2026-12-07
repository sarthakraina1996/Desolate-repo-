// LoopCue's real server (server/app.js, its routes, workers and seed) running inside the page.
// Requests arrive from the device frames as messages instead of HTTP; ./shims stand in for
// Node, Express, multer, SQLite, sharp, ffmpeg and poppler.
import './shims/env.js';
import { createApp } from '../server/app.js';
import { makeRes } from './shims/express.js';

export const DATA_DIR = '/data';
export const DB_FILE = '/data/loopcue.db';

export function startServer() {
  const { app, db, ctx } = createApp({
    dbFile: DB_FILE,
    dataDir: DATA_DIR,
    seed: 'demo',
    serveClient: false,
    workers: true,
  });
  let inflight = 0;

  // One request: { method, url, headers, body (string | Uint8Array), formEntries }.
  function handle({ method = 'GET', url, headers = {}, body, formEntries }) {
    const u = new URL(url, 'https://loopcue.local');
    const h = {};
    for (const [k, v] of Object.entries(headers)) h[k.toLowerCase()] = String(v);
    const query = {};
    for (const [k, v] of u.searchParams) query[k] = k in query ? [].concat(query[k], v) : v;
    const req = {
      method: method.toUpperCase(),
      url: u.pathname + u.search,
      originalUrl: u.pathname + u.search,
      path: u.pathname,
      baseUrl: '',
      query,
      headers: h,
      rawBody: body,
      formEntries,
      params: {},
      ip: '127.0.0.1',
      ips: [],
      secure: true,
      protocol: 'https',
      hostname: 'loopcue.local',
      socket: { localPort: 3100, remoteAddress: '127.0.0.1' },
      connection: { remoteAddress: '127.0.0.1' },
      get(name) {
        return h[String(name).toLowerCase()];
      },
      header(name) {
        return h[String(name).toLowerCase()];
      },
    };
    if (formEntries) req.body = {};
    inflight++;
    return new Promise((resolve) => {
      const res = makeRes(req, (r) => resolve(r));
      try {
        app.handle(req, res, (err) => {
          if (res.finished) return;
          if (err) res.status(err.status || 500).json({ error: err.message || 'Server error' });
          else res.status(404).json({ error: 'Not found' });
        });
      } catch (e) {
        if (!res.finished) res.status(500).json({ error: e.message });
      }
    }).finally(() => {
      inflight--;
    });
  }

  return {
    app,
    db,
    ctx,
    handle,
    busy: () => inflight > 0,
    ready: Promise.resolve(ctx.seeding),
  };
}
