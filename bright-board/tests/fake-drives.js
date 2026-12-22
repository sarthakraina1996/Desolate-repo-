// A small stand-in for Google Drive and Microsoft Graph: OAuth token calls, resumable uploads,
// listing and download, with switches for the failures that matter. No real account is used.
export function fakeDrives() {
  const S = { files: new Map(), uploads: new Map(), codes: new Map(), log: [], n: 0, access: 'a1', refresh: 'r1', account: { id: 'g-1', email: 'asha@gmail.test' }, fail: null, revoked: [], scope: null };
  const json = (d, status = 200, headers) => new Response(status === 204 ? null : JSON.stringify(d), { status, headers: { 'content-type': 'application/json', ...headers } });
  const body = async (b) => (b === undefined || b === null ? Buffer.alloc(0) : Buffer.isBuffer(b) ? b : b instanceof Uint8Array ? Buffer.from(b) : Buffer.from(String(b)));
  const g = (f) => ({ id: f.id, name: f.name, size: String(f.data.length), modifiedTime: f.at, headRevisionId: `rev${f.rev}`, webViewLink: `https://drive.google.test/${f.id}`, trashed: !!f.trashed, appProperties: f.props });
  const m = (f) => ({ id: f.id, name: f.name, size: f.data.length, lastModifiedDateTime: f.at, cTag: `c${f.rev}`, webUrl: `https://onedrive.test/${f.id}`, file: {} });
  const put = (u, svc) => {
    const old = u.fileId && S.files.get(u.fileId);
    const f = old || { id: `${svc}-${++S.n}`, svc, rev: 0, folder: u.folder };
    Object.assign(f, { name: u.name, data: Buffer.concat(u.parts), rev: f.rev + 1, at: new Date(Date.now() + S.n).toISOString(), props: u.props || f.props });
    S.files.set(f.id, f); return f;
  };
  S.fetch = async (input, o = {}) => {
    const url = new URL(String(input)), h = new Headers(o.headers), method = o.method || 'GET', data = o.body instanceof URLSearchParams ? null : await body(o.body);
    S.log.push({ method, url: url.toString(), auth: h.get('authorization'), range: h.get('content-range') });
    if (S.fail?.(method, url)) { const r = S.fail(method, url); if (r === 'network') throw new TypeError('fetch failed'); return json(r.body || {}, r.status); }
    if (url.host === 'oauth2.googleapis.com' && url.pathname === '/revoke') { S.revoked.push(o.body.get('token')); return json({}); }
    if (/oauth2.*token$/.test(url.pathname) || url.host === 'oauth2.googleapis.com') {
      const p = o.body; S.token = Object.fromEntries(p);
      if (p.get('grant_type') === 'refresh_token' && p.get('refresh_token') !== S.refresh) return json({ error: 'invalid_grant' }, 400);
      if (p.get('grant_type') === 'refresh_token') { S.access = `a${++S.n}`; if (url.host.includes('microsoft')) S.refresh = `r${S.n}`; }
      const id = `x.${Buffer.from(JSON.stringify({ sub: S.account.id, tid: 't', email: S.account.email })).toString('base64url')}.x`;
      return json({ access_token: S.access, refresh_token: p.get('grant_type') === 'authorization_code' || url.host.includes('microsoft') ? S.refresh : undefined, expires_in: 3600, scope: S.scope || (url.host.includes('microsoft') ? 'openid Files.ReadWrite.AppFolder' : 'https://www.googleapis.com/auth/drive.file'), id_token: id });
    }
    // Upload addresses carry their own permission.
    const up = /^\/up\/(\w+)$/.exec(url.pathname);
    if (up) {
      const u = S.uploads.get(up[1]); if (!u) return json({}, 404);
      const google = u.svc === 'google', have = u.parts.reduce((n, b) => n + b.length, 0);
      const r = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(h.get('content-range') || '');
      const more = () => (google ? new Response(null, { status: 308, headers: u.parts.length ? { range: `bytes=0-${u.parts.reduce((n, b) => n + b.length, 0) - 1}` } : {} }) : json({ nextExpectedRanges: [`${u.parts.reduce((n, b) => n + b.length, 0)}-`] }, r ? 202 : 200));
      if (!r) return u.done ? json(google ? g(u.done) : m(u.done)) : more();
      if (Number(r[1]) !== have) return json({}, 416);
      u.parts.push(data);
      if (have + data.length === Number(r[3])) { u.done = put(u, u.svc); return json(google ? g(u.done) : m(u.done), google ? 200 : 201); }
      return more();
    }
    if (h.get('authorization') !== `Bearer ${S.access}`) return json({ error: { code: 'unauthenticated' } }, 401);
    const session = (svc, fileId, name, extra) => { const id = `u${++S.n}`; S.uploads.set(id, { svc, fileId, name, parts: [], ...extra }); return `https://${svc === 'google' ? 'www.googleapis.com' : 'api.onedrive.test'}/up/${id}`; };
    if (url.host === 'www.googleapis.com') {
      if (url.pathname === '/drive/v3/about') return json({ user: { permissionId: S.account.id, emailAddress: S.account.email } });
      if (url.pathname.startsWith('/upload/')) { const id = url.pathname.split('/')[5], b = JSON.parse(data); return new Response(null, { status: 200, headers: { location: session('google', id, b.name, { props: b.appProperties, folder: b.parents?.[0] }) } }); }
      const id = /^\/drive\/v3\/files\/([\w-]+)$/.exec(url.pathname)?.[1];
      if (id) { const f = S.files.get(id); if (!f) return json({ error: { errors: [{ reason: 'notFound' }] } }, 404); return url.searchParams.get('alt') === 'media' ? new Response(f.data) : json(g(f)); }
      if (method === 'POST') { S.folder = 'folder1'; return json({ id: 'folder1' }); }
      return url.searchParams.get('q').includes('vnd.google-apps.folder') ? json({ files: S.folder ? [{ id: S.folder }] : [] }) : json({ files: [...S.files.values()].filter((f) => f.svc === 'google' && !f.trashed).sort((x, y) => (url.searchParams.get('orderBy') === 'modifiedTime desc' && x.at < y.at ? 1 : -1)).map(g) });
    }
    const p = decodeURIComponent(url.pathname);
    if (p.endsWith('/createUploadSession')) { const id = /items\/([\w-]+)\//.exec(p)?.[1], b = JSON.parse(data); return json({ uploadUrl: session('microsoft', id, b.item.name) }); }
    if (p.endsWith('/approot/children')) return json({ value: [...S.files.values()].filter((f) => f.svc === 'microsoft').map(m) });
    const f = S.files.get(/items\/([\w-]+)/.exec(p)?.[1]);
    if (!f) return json({ error: { code: 'itemNotFound' } }, 404);
    return p.endsWith('/content') ? new Response(f.data) : json(m(f));
  };
  return S;
}
