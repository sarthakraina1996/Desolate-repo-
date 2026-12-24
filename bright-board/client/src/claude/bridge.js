// Answers the app's own requests inside the page, where the full app would ask its server.
// Anything that needs a real server says so instead of pretending.
import { cap, soon, rememberOwner } from './host.js';
import { createCloud } from './cloud.js';
import { astra } from './astra.js';
import { DEVICE } from '../edition.js';
import { deviceId } from '../lib/device.js';
import { kvGet, kvSet } from '../lib/idb.js';
import { readPackage } from '@shared/package.js';

const PERMISSIONS = ['board.create', 'board.edit', 'board.present', 'board.export', 'board.download', 'ai.use', 'web.research'];
const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

let cloud = null;
let started = null;
async function begin() {
  if (DEVICE) return { owner: rememberOwner(null) };
  const link = async () => {
    const [user, db] = await Promise.all([cap('user'), cap('db')]);
    const uid = await user?.id?.();
    // null means the platform has not said; a refused save then decides.
    if (db && uid && (await user.can?.('data.write')) !== false) cloud = createCloud({ db, uid, device: deviceId() });
    return uid;
  };
  const linked = link().catch(() => null);
  const uid = await Promise.race([linked, new Promise((r) => { setTimeout(r, 4000, undefined); })]);
  const state = { owner: rememberOwner(uid || null) };
  // Storage that arrives late is picked up as if the connection had come back.
  if (uid === undefined) linked.then((id) => { if (id) { state.owner = rememberOwner(id); window.dispatchEvent(new Event('online')); } });
  return state;
}

async function me() {
  const { owner } = await (started ||= begin());
  const profile = (await kvGet(`profile:${owner}`).catch(() => null)) || {};
  return {
    state: 'active', mfa: { required: false, enabled: false, verified: false },
    user: {
      id: owner, displayName: '', role: 'host', tenant: DEVICE ? { id: 'device', name: 'This device' } : { id: 'claude', name: 'Claude edition' }, workspaces: ['education', 'corporate'],
      permissions: cloud ? [...PERMISSIONS, 'storage.org'] : PERMISSIONS,
      profile: { onboardedAt: '2026-01-01T00:00:00.000Z', workspace: 'education', saveDestination: DEVICE ? 'device' : 'organisation', ...profile },
    },
  };
}

const needCloud = () => { if (!cloud) throw Object.assign(new Error('Claude’s storage is not available in this view. Boards stay on this device.'), { status: 503 }); return cloud; };

export async function answer(path, init = {}) {
  const url = new URL(path, 'http://page');
  const p = url.pathname, method = (init.method || 'GET').toUpperCase();
  const h = new Headers(init.headers);
  const body = async () => { const t = init.body; return typeof t === 'string' && t ? JSON.parse(t) : {}; };
  try {
    if (p === '/api/me') return json(200, await me());
    if (p === '/api/me/profile' && method === 'PUT') {
      const { owner } = await (started ||= begin());
      const was = (await kvGet(`profile:${owner}`).catch(() => null)) || {};
      await kvSet(`profile:${owner}`, { ...was, ...await body() });
      return json(200, await me());
    }
    if (p.startsWith('/api/me/displays/')) return json(200, {}); // kept on the device
    if (p === '/api/voice/status') return json(200, { voice: true, server: null, browserCloud: false });
    if (p === '/api/astra/status') return json(200, await astra.status());
    if (method === 'POST' && p === '/api/astra/ask') return json(200, await astra.ask(await body()));
    if (method === 'POST' && p === '/api/astra/web/prepare') return json(200, await astra.webPrepare(await body()));
    if (method === 'POST' && p === '/api/astra/web/search') return json(200, await astra.webSearch(await body()));
    if (p === '/api/plans') return json(200, await needCloud().plans());
    const plan = /^\/api\/plans\/([\w-]+)$/.exec(p)?.[1];
    if (plan) return json(200, method === 'DELETE' ? await needCloud().removePlan(plan) : await needCloud().putPlan(plan, await body()));
    if (p === '/api/boards') return json(200, await needCloud().list());
    const m = /^\/api\/boards\/([^/]+)(?:\/(package|restore|versions)(?:\/([^/]+)\/package)?)?$/.exec(p);
    if (m) {
      const id = decodeURIComponent(m[1]), store = needCloud();
      if (!m[2]) { if (method !== 'DELETE') return json(200, await store.versions(id)); await store.remove(id); return json(200, {}); }
      if (m[2] === 'restore') return json(200, await store.restore(id, await body()));
      if (m[2] === 'versions') {
        const v = await store.load(id, m[3]);
        return new Response(v.bytes, { status: 200, headers: { 'content-type': 'application/octet-stream', 'x-bb-version': String(v.version) } });
      }
      const bytes = new Uint8Array(await new Response(init.body).arrayBuffer());
      await readPackage(bytes); // the same check the server makes before it keeps a board
      return json(201, await store.save(id, { base: Number(h.get('x-bb-base-version')) || 0, op: h.get('x-bb-op'), bytes }));
    }
    return json(404, { error: 'not_here', message: 'This needs the full Bright Board server.' });
  } catch (e) {
    return json(e.status || 500, { error: e.code || 'error', message: e.message || 'That did not work.', ...e.extra });
  }
}

const real = window.fetch.bind(window);
window.fetch = (input, init) => (typeof input === 'string' && input.startsWith('/api/') ? answer(input, init) : real(input, init));
// Ask for everything early: some answers take a moment, and the microphone cannot wait for one.
if (!DEVICE) for (const n of ['user', 'db', 'sample', 'downloads', 'dictation', 'tts']) cap(n);
export { soon };
