import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createApp } from '../server/app.js';
import { processMedia } from '../server/services/library.js';

export const PW = 'LoopCue@2026';
process.env.SANDBOX_WEBHOOK_DELAY_MS = '50';
process.env.LOOPCUE_VIRTUAL_PLAYERS = 'false';

// Boots LoopCue on a random port with a fresh demo database. Background timers are off so
// tests drive the worker explicitly with ctx.tick().
export async function boot({ dir } = {}) {
  dir = dir || fs.mkdtempSync(path.join(os.tmpdir(), 'loopcue-test-'));
  const { app, db, ctx } = createApp({
    dbFile: path.join(dir, 'test.db'),
    dataDir: dir,
    serveClient: false,
    workers: false,
  });
  await ctx.seeding;
  for (const m of db.all("SELECT id FROM media WHERE status = 'processing'"))
    await processMedia(ctx, m.id);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const close = ({ keep = false } = {}) =>
    new Promise((resolve) =>
      server.close(() => {
        db.close();
        if (!keep) fs.rmSync(dir, { recursive: true, force: true });
        resolve();
      }),
    );
  return { origin, base: `${origin}/api`, db, ctx, dir, close };
}

// Cookie-keeping API client that sends the CSRF header.
export function client(base) {
  const jar = {};
  const call = async (method, p, body, { headers = {}, raw = false } = {}) => {
    const h = { 'X-Requested-With': 'loopcue', ...headers };
    const cookie = Object.entries(jar)
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
    if (cookie) h.Cookie = cookie;
    let payload;
    if (body !== undefined) {
      if (raw) payload = body;
      else {
        h['Content-Type'] = 'application/json';
        payload = JSON.stringify(body);
      }
    }
    const res = await fetch(base + p, { method, headers: h, body: payload });
    for (const set of res.headers.getSetCookie()) {
      const [pair] = set.split(';');
      const i = pair.indexOf('=');
      if (/max-age=0/i.test(set)) delete jar[pair.slice(0, i)];
      else jar[pair.slice(0, i)] = pair.slice(i + 1);
    }
    const type = res.headers.get('content-type') || '';
    return {
      status: res.status,
      body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()),
    };
  };
  return {
    get: (p) => call('GET', p),
    post: (p, b = {}, o) => call('POST', p, b, o),
    put: (p, b = {}) => call('PUT', p, b),
    del: (p) => call('DELETE', p),
    async login(email) {
      const r = await call('POST', '/auth/login', { email, password: PW });
      if (r.status !== 200) throw new Error(`login failed for ${email}: ${JSON.stringify(r.body)}`);
      return this;
    },
  };
}
export const as = (base, email) => client(base).login(email);

// A display player speaking the player protocol: register, pair, sync, report.
export function player(base, info = {}) {
  let token;
  const cache = new Map();
  const req = async (method, p, body) => {
    const res = await fetch(base + '/player' + p, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const type = res.headers.get('content-type') || '';
    return {
      status: res.status,
      headers: res.headers,
      body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()),
    };
  };
  return {
    cache,
    async register() {
      const r = await fetch(base + '/player/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hardwareId: crypto.randomUUID(),
          model: 'Test Lite',
          os: 'Android 9 Go',
          playerKind: 'android-lite',
          ramMb: 512,
          storageTotalMb: 2048,
          storageFreeMb: 900,
          appStorageMb: 60,
          resolution: { w: 1920, h: 1080 },
          capabilities: { video720: true, capture: true, remoteRestart: true },
          ...info,
        }),
      }).then((x) => x.json());
      token = r.token;
      return r;
    },
    manifest: () => req('GET', '/manifest'),
    // Downloads what's missing, verifies checksums, and reports saved.
    async sync() {
      const m = (await req('GET', '/manifest')).body;
      for (const a of m.assets) {
        if (cache.has(a.id)) continue;
        const r = await req('GET', `/assets/${a.id}`);
        const sum = crypto.createHash('sha256').update(r.body).digest('hex');
        if (sum !== a.sha256) throw new Error('checksum mismatch');
        cache.set(a.id, r.body);
      }
      await req('POST', '/report', {
        cacheReady: true,
        activeVersion: m.version,
        cachedAssets: [...cache.keys()],
        storageFreeMb: 880,
        cues: m.entries.map((e) => ({ cueId: e.cueId, state: 'saved' })),
      });
      return m;
    },
    report: (body) => req('POST', '/report', body),
    req,
  };
}
