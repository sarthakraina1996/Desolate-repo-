// A small Express work-alike, enough for server/app.js and the route modules to run unchanged
// in the browser. Requests come from the host page (see ../server.js), not from HTTP.
import { Buffer } from 'buffer';
import fs, { readBlob } from './fs.js';
import path from './path.js';

const MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.pdf': 'application/pdf',
  '.csv': 'text/csv; charset=utf-8',
  '.json': 'application/json',
};
export const mimeOf = (f) => MIME[path.extname(f).toLowerCase()] || 'application/octet-stream';

// '/studio/files/media/:id' -> regex with named params; prefix matching for use().
function compile(pattern, end) {
  const keys = [];
  if (pattern === '/' && !end) return { re: /^/, keys };
  const src = pattern
    .replace(/\/$/, '')
    .replace(/[.+?^${}()|[\]\\]/g, (c) => (c === ':' ? c : `\\${c}`))
    .replace(/:([A-Za-z_]\w*)/g, (_, k) => {
      keys.push(k);
      return '([^/]+?)';
    });
  return { re: new RegExp(`^${src}${end ? '\\/?$' : '(?=\\/|$)'}`, 'i'), keys };
}

class Router {
  constructor() {
    this.stack = [];
    const fn = (req, res, next) => this.handle(req, res, next);
    Object.setPrototypeOf(fn, Router.prototype);
    fn.stack = this.stack;
    return fn;
  }
  use(...args) {
    const p = typeof args[0] === 'string' ? args.shift() : '/';
    for (const h of args.flat()) this.stack.push({ ...compile(p, false), method: null, fn: h });
    return this;
  }
  route(method, p, fns) {
    const c = compile(p, true);
    for (const fn of fns.flat()) this.stack.push({ ...c, method, fn });
    return this;
  }
  get(p, ...f) {
    return this.route('GET', p, f);
  }
  post(p, ...f) {
    return this.route('POST', p, f);
  }
  put(p, ...f) {
    return this.route('PUT', p, f);
  }
  patch(p, ...f) {
    return this.route('PATCH', p, f);
  }
  delete(p, ...f) {
    return this.route('DELETE', p, f);
  }
  all(p, ...f) {
    return this.route('ALL', p, f);
  }
  // Walks the stack like Express: path/method match, params, mount prefixes, error handlers.
  handle(req, res, out) {
    let i = 0;
    const basePath = req.path;
    const baseUrl = req.baseUrl || '';
    const next = (err) => {
      req.path = basePath;
      req.baseUrl = baseUrl;
      if (res.finished) return;
      if (err === 'route' || err === 'router') err = undefined;
      while (i < this.stack.length) {
        const l = this.stack[i++];
        if (l.method && l.method !== 'ALL' && l.method !== req.method) continue;
        if (l.method === 'GET' && req.method === 'HEAD') continue;
        const m = l.re.exec(basePath);
        if (!m) continue;
        const isErr = l.fn.length === 4;
        if (err ? !isErr : isErr) continue;
        if (l.keys.length)
          req.params = {
            ...(req.params || {}),
            ...Object.fromEntries(l.keys.map((k, j) => [k, decodeURIComponent(m[j + 1])])),
          };
        if (!l.method) {
          req.baseUrl = baseUrl + m[0];
          req.path = basePath.slice(m[0].length) || '/';
        }
        try {
          const r = err ? l.fn(err, req, res, next) : l.fn(req, res, next);
          if (r && typeof r.then === 'function') r.catch(next);
        } catch (e) {
          next(e);
        }
        return;
      }
      out?.(err);
    };
    next();
  }
}

function json() {
  return (req, _res, next) => {
    if (typeof req.rawBody === 'string' && /json/.test(req.get('content-type') || '')) {
      try {
        req.body = req.rawBody ? JSON.parse(req.rawBody) : {};
      } catch {
        return next(Object.assign(new Error('Invalid JSON'), { status: 400, type: 'entity.parse.failed' }));
      }
    }
    if (req.body === undefined) req.body = {};
    next();
  };
}
function raw() {
  return (req, _res, next) => {
    if (typeof req.rawBody === 'string') req.body = Buffer.from(req.rawBody, 'utf8');
    else if (req.rawBody instanceof Uint8Array) req.body = Buffer.from(req.rawBody);
    next();
  };
}
const passthrough = () => (_req, _res, next) => next();

export function makeRes(req, done) {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    finished: false,
    locals: {},
    get headersSent() {
      return res.finished;
    },
    status(c) {
      res.statusCode = c;
      return res;
    },
    sendStatus(c) {
      return res.status(c).send(String(c));
    },
    setHeader(k, v) {
      res.headers[k.toLowerCase()] = Array.isArray(v) ? v : String(v);
      return res;
    },
    set(k, v) {
      if (typeof k === 'object') for (const [a, b] of Object.entries(k)) res.setHeader(a, b);
      else res.setHeader(k, v);
      return res;
    },
    header(k, v) {
      return res.set(k, v);
    },
    getHeader(k) {
      return res.headers[k.toLowerCase()];
    },
    removeHeader(k) {
      delete res.headers[k.toLowerCase()];
    },
    type(t) {
      return res.setHeader('Content-Type', t.includes('/') ? t : mimeOf('.' + t));
    },
    attachment(name) {
      if (name) res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
      return res;
    },
    finish() {
      if (res.finished) return;
      res.finished = true;
      done(res);
    },
    json(obj) {
      if (!res.headers['content-type']) res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.body = JSON.stringify(obj);
      res.finish();
      return res;
    },
    send(b) {
      if (b !== null && typeof b === 'object' && !(b instanceof Uint8Array) && !(b instanceof Blob))
        return res.json(b);
      if (!res.headers['content-type'])
        res.setHeader('Content-Type', typeof b === 'string' ? 'text/html; charset=utf-8' : 'application/octet-stream');
      res.body = b;
      res.finish();
      return res;
    },
    end(b) {
      if (b != null) res.body = b;
      res.finish();
      return res;
    },
    redirect(a, b) {
      const [code, url] = typeof a === 'number' ? [a, b] : [302, a];
      res.status(code).setHeader('Location', url);
      return res.end();
    },
    cookie(name, value, o = {}) {
      const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${o.path || '/'}`];
      if (o.maxAge != null) parts.push(`Max-Age=${Math.round(o.maxAge / 1000)}`);
      const prev = [].concat(res.headers['set-cookie'] || []);
      res.headers['set-cookie'] = [...prev, parts.join('; ')];
      return res;
    },
    clearCookie(name) {
      return res.cookie(name, '', { maxAge: 0 });
    },
    // Files come from the in-memory store; byte ranges are honoured for the players.
    sendFile(file, opts = {}, cb) {
      if (typeof opts === 'function') [cb, opts] = [opts, {}];
      try {
        if (!fs.existsSync(file)) {
          const e = Object.assign(new Error('Not found'), { status: 404, code: 'ENOENT' });
          if (cb) return cb(e);
          return res.status(404).json({ error: 'File not found' });
        }
        for (const [k, v] of Object.entries(opts.headers || {})) res.setHeader(k, v);
        const type = res.headers['content-type'] || mimeOf(file);
        res.setHeader('Content-Type', type);
        let blob = readBlob(file);
        const size = blob.size;
        res.setHeader('Accept-Ranges', 'bytes');
        const m = /bytes=(\d*)-(\d*)/.exec(req.get('range') || '');
        if (m && (m[1] || m[2])) {
          let start = m[1] ? Number(m[1]) : size - Number(m[2]);
          let end = m[1] && m[2] ? Number(m[2]) : size - 1;
          end = Math.min(end, size - 1);
          if (start >= size || start > end) {
            res.status(416).setHeader('Content-Range', `bytes */${size}`);
            return res.end();
          }
          blob = blob.slice(start, end + 1, type);
          res.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
        } else blob = blob.slice(0, size, type);
        res.setHeader('Content-Length', String(blob.size));
        res.body = blob;
        res.finish();
        cb?.();
      } catch (e) {
        if (cb) cb(e);
        else throw e;
      }
    },
    download(file, name) {
      res.attachment(name || path.basename(file));
      res.sendFile(file);
    },
    on() {
      return res;
    },
    once() {
      return res;
    },
  };
  return res;
}

function express() {
  const router = new Router();
  const settings = {};
  const app = (req, res, next) => router.handle(req, res, next);
  Object.assign(app, {
    use: (...a) => (router.use(...a), app),
    get: (p, ...f) => (f.length ? (router.get(p, ...f), app) : settings[p]),
    post: (...a) => (router.post(...a), app),
    put: (...a) => (router.put(...a), app),
    patch: (...a) => (router.patch(...a), app),
    delete: (...a) => (router.delete(...a), app),
    all: (...a) => (router.all(...a), app),
    set: (k, v) => ((settings[k] = v), app),
    disable: (k) => ((settings[k] = false), app),
    enable: (k) => ((settings[k] = true), app),
    listen() {
      throw new Error('No sockets in the browser');
    },
    handle: (req, res, next) => router.handle(req, res, next),
  });
  return app;
}
express.Router = () => new Router();
express.json = json;
express.raw = raw;
express.urlencoded = passthrough;
express.text = passthrough;
express.static = passthrough;
export { Router };
export default express;
