// Test helpers: a server on a random port with an in-memory database and the capture mail
// transport, plus a small cookie-keeping client. Nothing leaves the machine.
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/db.js';

export async function startServer({ env, ...overrides } = {}, { fetchImpl } = {}) {
  const config = loadConfig({ BB_ENV: 'test', BB_SECRET: 'test-secret-test-secret-test-secret-123', BB_MAIL_TRANSPORT: 'capture', BB_RESEND_SECONDS: '0', BB_RATE_LIMIT_SCALE: '1000', ...env }, overrides);
  const db = openDatabase(':memory:');
  const app = createApp({ config, db, fetchImpl });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  config.publicUrl = base;
  return { app, db, config, base, accounts: app.locals.accounts, close: () => new Promise((r) => server.close(r)) };
}

export function client(base, { device = 'device-' + Math.random().toString(36).slice(2).padEnd(16, 'x') } = {}) {
  let cookie = '';
  async function req(method, path, body, { headers = {}, redirect = 'follow' } = {}) {
    const res = await fetch(base + path, {
      method,
      redirect,
      headers: {
        'content-type': 'application/json', 'x-bright-board': '1', 'x-bb-device': device,
        ...(cookie ? { cookie } : {}), ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.getSetCookie?.() || [];
    for (const c of set) {
      const [pair] = c.split(';');
      cookie = pair.endsWith('=') ? '' : pair;
    }
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, headers: res.headers };
  }
  return {
    get: (p, o) => req('GET', p, undefined, o),
    post: (p, b = {}, o) => req('POST', p, b, o),
    put: (p, b = {}, o) => req('PUT', p, b, o),
    get cookie() { return cookie; },
    set cookie(v) { cookie = v; },
    device,
  };
}

// Reads the newest captured message for an address.
export function lastMail(db, to) {
  return db.prepare('SELECT * FROM mail_outbox WHERE to_address = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(to);
}
export const codeFrom = (mail) => mail.text_body.match(/\b(\d{6})\b/)[1];
export const linkFrom = (mail) => mail.text_body.match(/https?:\/\/\S+\/invite\/(\S+)/)[1];

// Signs in by email code and returns the client.
export async function emailSignIn(srv, email, c = client(srv.base)) {
  await c.post('/api/auth/email/start', { email });
  const r = await c.post('/api/auth/email/verify', { email, code: codeFrom(lastMail(srv.db, email)) });
  if (r.status !== 200) throw new Error('sign-in failed: ' + JSON.stringify(r.data));
  return c;
}
