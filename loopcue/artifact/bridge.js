// Runs inside each device frame (computer, phone, screen). The frame has no server of its
// own: /api requests, file links and downloads are passed to the host page, which runs
// LoopCue's server, and storage the sandbox may refuse falls back to memory.
const params = new URLSearchParams(location.search);
export const FRAME = params.get('f') || 'desk';
const host = window.parent !== window ? window.parent : null;

let seq = 0;
const waits = new Map();
function call(type, data = {}) {
  if (!host) return Promise.reject(new Error('No host page'));
  return new Promise((resolve, reject) => {
    const id = ++seq;
    waits.set(id, { resolve, reject });
    host.postMessage({ lc: 'req', id, type, ...data }, '*');
  });
}
const tell = (type, data = {}) => host?.postMessage({ lc: 'req', type, ...data }, '*');
window.addEventListener('message', (e) => {
  if (e.source !== host || !e.data) return;
  const d = e.data;
  if (d.lc === 'res') {
    const w = waits.get(d.id);
    if (!w) return;
    waits.delete(d.id);
    if (d.error) w.reject(new TypeError(d.error));
    else w.resolve(d.value);
  } else if (d.lc === 'cmd') {
    if (d.cmd === 'navigate') go(d.path);
    else if (d.cmd === 'reload') location.reload();
  }
});

// ---------- /api requests ----------
const isApi = (u) => u.origin === location.origin && u.pathname.startsWith('/api/');
const nullBody = (status, method) => method === 'HEAD' || [101, 204, 205, 304].includes(status);
async function apiRequest({ method, url, headers, body, signal }) {
  let formEntries;
  let payload = body;
  if (payload instanceof FormData) {
    formEntries = [...payload.entries()];
    payload = undefined;
  } else if (payload instanceof URLSearchParams) {
    payload = payload.toString();
    headers['content-type'] ||= 'application/x-www-form-urlencoded';
  } else if (payload instanceof Blob) payload = new Uint8Array(await payload.arrayBuffer());
  else if (payload instanceof ArrayBuffer) payload = new Uint8Array(payload);
  else if (ArrayBuffer.isView(payload)) payload = new Uint8Array(payload.buffer.slice(0));
  if (signal?.aborted) throw new DOMException('The request was aborted', 'AbortError');
  const p = call('fetch', { method, url, headers, body: payload, formEntries });
  if (!signal) return p;
  return Promise.race([
    p,
    new Promise((_, rej) =>
      signal.addEventListener('abort', () => rej(new DOMException('The request was aborted', 'AbortError'))),
    ),
  ]);
}
const realFetch = window.fetch.bind(window);
window.fetch = async (input, init = {}) => {
  const req = input instanceof Request ? input : null;
  const u = new URL(req ? req.url : String(input), location.href);
  if (!isApi(u)) return realFetch(input, init);
  const method = String(init.method || req?.method || 'GET').toUpperCase();
  const headers = {};
  new Headers(init.headers || req?.headers || {}).forEach((v, k) => (headers[k] = v));
  let body = init.body;
  if (body === undefined && req && !['GET', 'HEAD'].includes(method)) body = await req.blob();
  const r = await apiRequest({ method, url: u.pathname + u.search, headers, body, signal: init.signal || req?.signal });
  return new Response(nullBody(r.status, method) ? null : r.body, { status: r.status, headers: r.headers });
};

// XMLHttpRequest for /api (uploads with progress); other URLs use the real one.
const RealXHR = window.XMLHttpRequest;
class FrameXHR extends EventTarget {
  constructor() {
    super();
    this.readyState = 0;
    this.status = 0;
    this.statusText = '';
    this.responseText = '';
    this.response = null;
    this.responseType = '';
    this.withCredentials = false;
    this.timeout = 0;
    this.upload = new EventTarget();
    this._headers = {};
    this._resHeaders = {};
    this._real = null;
  }
  open(method, url, async = true, user, pw) {
    const u = new URL(url, location.href);
    if (!isApi(u)) {
      this._real = new RealXHR();
      for (const ev of ['load', 'error', 'abort', 'progress', 'readystatechange', 'timeout', 'loadend'])
        this._real.addEventListener(ev, () => {
          for (const k of ['readyState', 'status', 'statusText', 'responseText', 'response'])
            try {
              this[k] = this._real[k];
            } catch {
              /* responseText throws for binary types */
            }
          this._fire(ev);
        });
      this._real.upload.onprogress = (e) => this.upload.onprogress?.(e);
      return this._real.open(method, url, async, user, pw);
    }
    this._method = String(method).toUpperCase();
    this._url = u.pathname + u.search;
    this._set(1);
  }
  setRequestHeader(k, v) {
    if (this._real) return this._real.setRequestHeader(k, v);
    this._headers[k.toLowerCase()] = v;
  }
  getResponseHeader(k) {
    if (this._real) return this._real.getResponseHeader(k);
    const v = this._resHeaders[k.toLowerCase()];
    return v == null ? null : String(v);
  }
  getAllResponseHeaders() {
    if (this._real) return this._real.getAllResponseHeaders();
    return Object.entries(this._resHeaders)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\r\n');
  }
  overrideMimeType() {}
  abort() {
    if (this._real) return this._real.abort();
    this._aborted = true;
    this._fire('abort');
  }
  _set(s) {
    this.readyState = s;
    this._fire('readystatechange');
  }
  _fire(type, init = {}) {
    const ev = Object.assign(new Event(type), init);
    this.dispatchEvent(ev);
    this['on' + type]?.(ev);
  }
  async send(body) {
    if (this._real) return this._real.send(body);
    const total = body instanceof FormData
      ? [...body.values()].reduce((s, v) => s + (typeof v === 'string' ? v.length : v.size), 0)
      : body?.length || 0;
    const prog = (loaded) => {
      const ev = Object.assign(new Event('progress'), { lengthComputable: true, loaded, total });
      this.upload.dispatchEvent(ev);
      this.upload.onprogress?.(ev);
    };
    prog(0);
    try {
      const r = await apiRequest({ method: this._method, url: this._url, headers: { ...this._headers }, body });
      if (this._aborted) return;
      prog(total);
      this.status = r.status;
      this._resHeaders = r.headers || {};
      const text = r.body instanceof Blob ? await r.body.text() : r.body == null ? '' : String(r.body);
      this.responseText = text;
      this.response =
        this.responseType === 'json'
          ? (() => {
              try {
                return JSON.parse(text);
              } catch {
                return null;
              }
            })()
          : this.responseType === 'blob'
            ? r.body instanceof Blob
              ? r.body
              : new Blob([text])
            : text;
      this._set(4);
      this._fire('load');
    } catch {
      this._set(4);
      this._fire('error');
    }
    this._fire('loadend');
  }
}
window.XMLHttpRequest = FrameXHR;

// ---------- files: /api URLs in <img>, <video>, <source> become blob: URLs ----------
const blobUrls = new Map();
function blobFor(path) {
  if (!blobUrls.has(path)) {
    const p = call('fetch', { method: 'GET', url: path, headers: {} }).then((r) => {
      if (r.status >= 400 || r.body == null) {
        blobUrls.delete(path);
        return null;
      }
      const b = r.body instanceof Blob ? r.body : new Blob([r.body], { type: r.headers['content-type'] || '' });
      return URL.createObjectURL(b);
    });
    blobUrls.set(path, p);
  }
  return blobUrls.get(path);
}
const apiPath = (v) => {
  if (!v || v.startsWith('blob:') || v.startsWith('data:')) return null;
  try {
    const u = new URL(v, location.href);
    return isApi(u) ? u.pathname + u.search : null;
  } catch {
    return null;
  }
};
async function swap(el, attr) {
  const v = el.getAttribute(attr);
  const p = apiPath(v);
  if (!p) return;
  el.setAttribute(attr, 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==');
  const url = await blobFor(p);
  if (url) el.setAttribute(attr, url);
  if (el.tagName === 'SOURCE') el.parentElement?.load?.();
}
function scan(root) {
  if (root.nodeType !== 1) return;
  for (const el of [root, ...root.querySelectorAll('img[src],video[src],video[poster],source[src],audio[src]')]) {
    if (el.hasAttribute?.('src')) swap(el, 'src');
    if (el.tagName === 'VIDEO' && el.hasAttribute('poster')) swap(el, 'poster');
  }
}
new MutationObserver((list) => {
  for (const m of list) {
    if (m.type === 'attributes') {
      if (['IMG', 'VIDEO', 'SOURCE', 'AUDIO'].includes(m.target.tagName)) swap(m.target, m.attributeName);
    } else for (const n of m.addedNodes) scan(n);
  }
}).observe(document.documentElement, {
  subtree: true,
  childList: true,
  attributes: true,
  attributeFilter: ['src', 'poster'],
});

// ---------- links, navigation, downloads, new windows ----------
let navigate = null;
export function setNavigator(fn) {
  navigate = fn;
}
function go(target) {
  const u = new URL(target, location.href);
  const path = u.pathname + u.search + u.hash;
  if (navigate) navigate(path);
}
window.__lcGo = go;
export const reportRoute = (path) => tell('route', { path });
async function download(path, suggested) {
  const r = await call('fetch', { method: 'GET', url: path, headers: {} });
  if (r.status >= 400) {
    let msg = 'Download failed';
    try {
      msg = JSON.parse(await r.body.text()).error || msg;
    } catch {
      /* keep the default */
    }
    return tell('notice', { text: msg });
  }
  const cd = (r.headers['content-disposition'] || '').match(/filename="?([^";]+)/);
  const name = suggested || cd?.[1] || path.split('?')[0].split('/').pop() || 'download';
  const blob = r.body instanceof Blob ? r.body : new Blob([r.body]);
  tell('download', { filename: name, blob });
}
// A file the page made itself (a CSV export: blob: or data: link with a download name).
async function saveLink(a) {
  try {
    const blob = await (await realFetch(a.href)).blob();
    tell('download', { filename: a.getAttribute('download') || 'download', blob });
  } catch {
    tell('notice', { text: 'The file could not be saved.' });
  }
}
const isFileLink = (a) => /^(blob|data):/.test(a.getAttribute('href') || '');
// Links clicked from code without being in the page (a.click() on a new element).
const realClick = HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click = function click() {
  if (!this.isConnected && isFileLink(this)) return void saveLink(this);
  return realClick.call(this);
};
document.addEventListener(
  'click',
  (e) => {
    const a = e.target.closest?.('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey) return;
    if (isFileLink(a)) {
      e.preventDefault();
      return void saveLink(a);
    }
    const href = a.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return;
    let u;
    try {
      u = new URL(href, location.href);
    } catch {
      return;
    }
    if (u.origin !== location.origin) return;
    e.preventDefault();
    if (isApi(u)) download(u.pathname + u.search, a.getAttribute('download') || undefined);
    else go(href);
  },
  true,
);
const realOpen = window.open;
window.open = (url, ...rest) => {
  let u;
  try {
    u = new URL(url, location.href);
  } catch {
    return realOpen.call(window, url, ...rest);
  }
  if (u.origin !== location.origin) return realOpen.call(window, url, ...rest);
  if (u.pathname.endsWith('/player') || u.pathname.endsWith('/player.html'))
    tell('openPlayer', { token: u.searchParams.get('token') });
  else if (isApi(u)) download(u.pathname + u.search);
  else go(u.pathname + u.search);
  return null;
};

// ---------- storage the sandbox may refuse ----------
function memoryStorage(initial = {}, persist = true) {
  const m = new Map(Object.entries(initial));
  let t = 0;
  const save = () => {
    if (!persist) return;
    clearTimeout(t);
    t = setTimeout(() => tell('storage', { data: Object.fromEntries(m) }), 300);
  };
  const s = {
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null),
    setItem: (k, v) => {
      m.set(String(k), String(v));
      save();
    },
    removeItem: (k) => {
      m.delete(String(k));
      save();
    },
    clear: () => {
      m.clear();
      save();
    },
  };
  return s;
}
const define = (name, value) => {
  try {
    Object.defineProperty(window, name, { value, configurable: true, writable: true });
  } catch {
    /* leave the original */
  }
};
class MemCache {
  constructor() {
    this.m = new Map();
  }
  key(r) {
    return new URL(typeof r === 'string' ? r : r.url, location.href).pathname;
  }
  async put(r, res) {
    this.m.set(this.key(r), { blob: await res.blob(), headers: [...res.headers] });
  }
  async match(r) {
    const e = this.m.get(this.key(r));
    return e ? new Response(e.blob, { headers: e.headers }) : undefined;
  }
  async delete(r) {
    return this.m.delete(this.key(r));
  }
  async keys() {
    return [...this.m.keys()].map((k) => new Request(new URL(k, location.href)));
  }
}
function memCaches() {
  const all = new Map();
  return {
    open: async (n) => (all.has(n) || all.set(n, new MemCache()), all.get(n)),
    delete: async (n) => all.delete(n),
    has: async (n) => all.has(n),
    keys: async () => [...all.keys()],
    match: async (r) => {
      for (const c of all.values()) {
        const x = await c.match(r);
        if (x) return x;
      }
      return undefined;
    },
  };
}
// Enough of IndexedDB for the player's partial-download store.
function memIndexedDB() {
  const dbs = new Map();
  const req = (fn) => {
    const r = {};
    setTimeout(() => {
      try {
        r.result = fn();
        r.onsuccess?.({ target: r });
      } catch (e) {
        r.error = e;
        r.onerror?.({ target: r });
      }
    }, 0);
    return r;
  };
  return {
    open(name) {
      const r = {};
      setTimeout(() => {
        const fresh = !dbs.has(name);
        if (fresh) dbs.set(name, new Map());
        const stores = dbs.get(name);
        const db = {
          createObjectStore: (s) => (stores.set(s, new Map()), {}),
          objectStoreNames: { contains: (s) => stores.has(s) },
          transaction: (s) => ({
            objectStore: () => {
              const st = stores.get(s) || stores.set(s, new Map()).get(s);
              return {
                get: (k) => req(() => st.get(k)),
                put: (v, k) => req(() => (st.set(k, v), k)),
                delete: (k) => req(() => (st.delete(k), undefined)),
              };
            },
          }),
          close() {},
        };
        r.result = db;
        if (fresh) r.onupgradeneeded?.({ target: r });
        r.onsuccess?.({ target: r });
      }, 0);
      return r;
    },
  };
}

// Waits for the host, restores this frame's route and storage, then lets the app start.
export const boot = (async () => {
  const hello = host ? await call('hello').catch(() => ({})) : {};
  window.__lcBoot = hello;
  // Each device keeps its own storage (they share one origin), saved by the host page.
  define('localStorage', memoryStorage(hello.storage || {}));
  define('sessionStorage', memoryStorage({}, false));
  // No service workers in an artifact; the player and app treat a failed register as offline-less.
  try {
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { register: () => Promise.reject(new Error('Service workers are not available here')) },
    });
  } catch {
    /* keep the original */
  }
  try {
    await window.caches.open('__lc');
    await window.caches.delete('__lc');
  } catch {
    define('caches', memCaches());
  }
  try {
    await new Promise((res, rej) => {
      const r = indexedDB.open('__lc', 1);
      r.onsuccess = () => (r.result.close(), res());
      r.onerror = () => rej(r.error);
    });
  } catch {
    define('indexedDB', memIndexedDB());
  }
  return hello;
})();

window.__lcSetNavigator = setNavigator;
window.__lcRoute = reportRoute;
