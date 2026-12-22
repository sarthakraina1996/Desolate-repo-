// Test helpers: a server on a random port with an in-memory database and the capture mail
// transport, plus a small cookie-keeping client. Nothing leaves the machine.
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/db.js';
import { totp } from '../server/security.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export async function startServer({ env, ...overrides } = {}, { fetchImpl } = {}) {
  // Blobs for organisation storage go to a throwaway folder, removed on close.
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-test-'));
  const config = loadConfig({ BB_ENV: 'test', BB_SECRET: 'test-secret-test-secret-test-secret-123', BB_MAIL_TRANSPORT: 'capture', BB_RESEND_SECONDS: '0', BB_RATE_LIMIT_SCALE: '1000', ...env }, { dataDir, ...overrides });
  const db = openDatabase(':memory:');
  const app = createApp({ config, db, fetchImpl });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  config.publicUrl = base;
  return { app, db, config, base, accounts: app.locals.accounts, close: () => new Promise((r) => server.close(r)).then(() => fs.rmSync(dataDir, { recursive: true, force: true })) };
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
      body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body),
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
    patch: (p, b = {}, o) => req('PATCH', p, b, o),
    del: (p, o) => req('DELETE', p, undefined, o),
    // Raw bytes, e.g. a .brightboard package.
    putBytes: (p, bytes, headers = {}) => req('PUT', p, bytes, { headers: { 'content-type': 'application/vnd.brainadz.brightboard+zip', ...headers } }),
    getBytes: async (p) => {
      const res = await fetch(base + p, { headers: { 'x-bb-device': device, ...(cookie ? { cookie } : {}) } });
      return { status: res.status, headers: res.headers, bytes: new Uint8Array(await res.arrayBuffer()) };
    },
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

// Activates the owner of a fresh organisation and returns an MFA-verified admin client.
export async function makeOwner(srv, code, email, name = 'Owner') {
  await srv.accounts.bootstrapOwner({ orgCode: code, orgName: `${code} org`, kind: 'both', ownerName: name, ownerEmail: email });
  const token = linkFrom(lastMail(srv.db, email));
  const c = await emailSignIn(srv, email);
  const accepted = await c.post(`/api/invitations/${token}/accept`);
  if (accepted.status !== 200) throw new Error('accept failed: ' + JSON.stringify(accepted.data));
  const setup = await c.post('/api/mfa/setup');
  const en = await c.post('/api/mfa/enable', { code: totp(setup.data.secret) });
  if (en.status !== 200) throw new Error('mfa failed');
  return { c, secret: setup.data.secret, recovery: en.data.recoveryCodes };
}

// Creates and activates an invited member; returns their signed-in client.
export async function makeMember(srv, admin, { email, memberId, role = 'teacher', displayName = memberId, ...rest }) {
  const r = await admin.post('/api/admin/members', { displayName, memberId, email, role, ...rest });
  if (r.status !== 201) throw new Error('create failed: ' + JSON.stringify(r.data));
  const token = linkFrom(lastMail(srv.db, email));
  const c = await emailSignIn(srv, email);
  const acc = await c.post(`/api/invitations/${token}/accept`);
  if (acc.status !== 200) throw new Error('accept failed: ' + JSON.stringify(acc.data));
  return { c, id: r.data.member.id };
}

// Turns on two-step verification for a signed-in member; returns the TOTP secret.
export async function enableMfa(c) {
  const setup = await c.post('/api/mfa/setup');
  const en = await c.post('/api/mfa/enable', { code: totp(setup.data.secret) });
  if (en.status !== 200) throw new Error('mfa failed: ' + JSON.stringify(en.data));
  return setup.data.secret;
}

// Makes every session of this user look as if verification happened long ago.
export function staleMfa(srv, userId) {
  srv.db.prepare("UPDATE sessions SET mfa_at = '2000-01-01T00:00:00.000Z' WHERE user_id = ? AND mfa_at IS NOT NULL").run(userId);
}

// Codes are single-use per 30-second step. Tests that confirm several times inside one step
// clear the replay record first; the replay rule itself is tested in accounts.test.js.
export function totpAgain(srv, secret) {
  srv.db.prepare('UPDATE users SET mfa_last_step = NULL').run();
  return totp(secret);
}

// A live-room socket for tests: keeps every message and waits for the next one that matches.
export async function liveSocket(srv, ticket, { origin = srv.base, brief = false } = {}) {
  const { WebSocket } = await import('ws');
  const url = `${srv.base.replace('http', 'ws')}/api/live/ws?${brief ? 'brief=1&' : ''}ticket=${encodeURIComponent(ticket)}`;
  const ws = new WebSocket(url, origin ? { origin } : {});
  const seen = [], all = [];
  const waiters = [];
  ws.on('message', (d) => {
    const m = JSON.parse(String(d));
    seen.push(m); all.push(m);
    for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m); }
  });
  const closed = new Promise((resolve) => ws.on('close', (code) => resolve(code)));
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  return {
    ws, seen, all, closed,
    send: (m) => ws.send(JSON.stringify(m)),
    // Resolves with the first message (already received or arriving within ms) matching pred.
    next(pred, ms = 3000) {
      const p = typeof pred === 'string' ? (m) => m.t === pred : pred;
      const i = seen.findIndex(p);
      if (i >= 0) return Promise.resolve(seen.splice(i, 1)[0]);
      return new Promise((resolve, reject) => {
        const w = { pred: p, resolve: (m) => { clearTimeout(timer); seen.splice(seen.indexOf(m), 1); resolve(m); } };
        const timer = setTimeout(() => { waiters.splice(waiters.indexOf(w), 1); reject(new Error(`timed out waiting; saw ${JSON.stringify(seen.map((x) => x.t))}`)); }, ms);
        waiters.push(w);
      });
    },
    // True if nothing matching arrives within ms.
    async none(pred, ms = 300) {
      await new Promise((r) => setTimeout(r, ms));
      return !seen.some(typeof pred === 'string' ? (m) => m.t === pred : pred);
    },
    close: () => ws.close(),
  };
}

// Opens a socket and returns it with its first room message, which is the welcome or a waiting notice.
export async function joinLive(srv, c, sessionId, opts) {
  const t = await c.post(`/api/live/sessions/${sessionId}/ticket`);
  if (t.status !== 200) throw new Error('ticket failed: ' + JSON.stringify(t.data));
  const s = await liveSocket(srv, t.data.ticket, opts);
  const first = await s.next((m) => m.t === 'welcome' || m.t === 'waiting');
  return { s, first };
}
