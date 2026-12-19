// Runs Meridian's API in the page: the server's own route handlers (server/routes), matched
// and called the way Express would, with no network. The page acts as the company's owner.
import core from '../../../server/routes/core.js';
import work from '../../../server/routes/work.js';
import { get } from '../../../server/db.js';
import { ValidationError } from '../../../server/services/records.js';

const ROUTES = [...core.routes, ...work.routes].map((r) => {
  const keys = [];
  const pattern = r.path.replace(/[.]/g, '\\.').replace(/:([A-Za-z_]+)/g, (_, k) => {
    keys.push(k);
    return '([^/]+)';
  });
  return { ...r, keys, re: new RegExp(`^${pattern}/?$`) };
});

function owner() {
  const u = get("SELECT id, name, email, title, role FROM users WHERE role = 'owner' ORDER BY id LIMIT 1");
  return u ? { ...u, must_change: 0 } : null;
}

const clone = (v) => (v === undefined ? {} : JSON.parse(JSON.stringify(v)));

// Handles one API call. Resolves { status, headers, body } once the handler responds.
// onWrite receives streamed chunks (the assistant's server-sent events).
export function dispatch(method, url, body, { onWrite, signal } = {}) {
  const u = new URL(url, 'http://meridian.local');
  const path = u.pathname;
  return new Promise((resolve) => {
    const headers = {};
    const listeners = {};
    let status = 200;
    let done = false;
    const finish = (b) => {
      if (done) return;
      done = true;
      res.writableEnded = true;
      resolve({ status, headers, body: b });
    };
    const res = {
      writableEnded: false,
      status(c) {
        status = c;
        return res;
      },
      set(k, v) {
        if (typeof k === 'object') for (const [kk, vv] of Object.entries(k)) headers[kk.toLowerCase()] = vv;
        else headers[k.toLowerCase()] = v;
        return res;
      },
      type(t) {
        headers['content-type'] = t;
        return res;
      },
      json(o) {
        headers['content-type'] ??= 'application/json';
        finish(o === undefined ? null : JSON.parse(JSON.stringify(o)));
        return res;
      },
      send(b) {
        finish(b);
        return res;
      },
      end(b) {
        finish(b);
        return res;
      },
      write(chunk) {
        onWrite?.(String(chunk));
        return true;
      },
      cookie: () => res,
      clearCookie: () => res,
      flushHeaders() {},
      on(ev, fn) {
        (listeners[ev] ??= []).push(fn);
        return res;
      },
    };
    signal?.addEventListener('abort', () => (listeners.close || []).forEach((fn) => fn()));

    const req = {
      method,
      url,
      path,
      query: Object.fromEntries(u.searchParams),
      body: clone(body),
      params: {},
      user: owner(),
      ip: 'local',
      headers: { 'x-requested-with': 'meridian' },
      get: (h) => req.headers[String(h).toLowerCase()],
    };

    const fail = (err) => {
      if (done) return;
      if (err instanceof ValidationError || err?.status === 400 || /^Invalid .* period/.test(err?.message || '')) {
        status = 400;
        finish({ error: err.message });
      } else {
        console.error(err);
        status = 500;
        finish({ error: err?.message || 'Something went wrong.' });
      }
    };

    let ri = -1;
    const nextRoute = () => {
      while (++ri < ROUTES.length) {
        const r = ROUTES[ri];
        if (r.method !== method) continue;
        const m = r.re.exec(path);
        if (!m) continue;
        req.params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
        return runChain(r.handlers, 0);
      }
      status = 404;
      finish({ error: 'Not found.' });
    };
    const runChain = (handlers, i) => {
      if (i >= handlers.length) return nextRoute();
      try {
        const out = handlers[i](req, res, (err) => (err ? fail(err) : runChain(handlers, i + 1)));
        if (out && typeof out.catch === 'function') out.catch(fail);
      } catch (e) {
        fail(e);
      }
    };
    nextRoute();
  });
}
