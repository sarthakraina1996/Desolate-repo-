// API client and formatting helpers shared by the hub, studio, mobile controller and pay page.
import { formatMoney, formatAmount } from '@shared/money.js';

export { formatMoney, formatAmount };

let actingOrg = null;
// Staff open the studio for a client; every studio and module request then names that org.
export function setActingOrg(id) {
  actingOrg = id ? Number(id) : null;
}
export const getActingOrg = () => actingOrg;

export class ApiError extends Error {
  constructor(status, message, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

const scoped = (p) => /^\/(studio|modules)\//.test(p);

export async function api(path, { method = 'GET', body, form, signal } = {}) {
  let url = '/api' + path;
  const headers = { 'X-Requested-With': 'loopcue' };
  if (actingOrg && scoped(path)) {
    url += (url.includes('?') ? '&' : '?') + 'org=' + actingOrg;
    if (body && typeof body === 'object' && !Array.isArray(body))
      body = { orgId: actingOrg, ...body };
  }
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(url, { method, headers, body: payload, credentials: 'same-origin', signal });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError(0, 'No connection. Check your internet and try again.');
  }
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json().catch(() => ({})) : null;
  if (!res.ok)
    throw new ApiError(res.status, data?.error || `Something went wrong (${res.status})`, data);
  return data;
}
export const get = (p, o) => api(p, o);
export const post = (p, body = {}) => api(p, { method: 'POST', body });
export const put = (p, body = {}) => api(p, { method: 'PUT', body });
export const del = (p) => api(p, { method: 'DELETE' });

// Goes to another page of the app (e.g. a pay link). In the claude.ai artifact build the
// app runs in a frame with an in-memory router, so the frame navigates itself instead.
export function goTo(url) {
  if (import.meta.env.VITE_ARTIFACT && window.__lcGo) return window.__lcGo(url);
  window.location.href = url;
}

// Adds ?org= to file URLs for staff acting for a client.
export function fileUrl(u) {
  if (!u) return u;
  if (actingOrg && /^\/api\/(studio|modules)\//.test(u))
    return u + (u.includes('?') ? '&' : '?') + 'org=' + actingOrg;
  return u;
}

export const rupees = (paise, currency = 'INR') => formatMoney(paise || 0, currency);

const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export function fmtDate(v, opts = {}) {
  if (!v) return '—';
  const d =
    typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
      ? new Date(v + 'T00:00:00')
      : new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: opts.year === false ? undefined : 'numeric',
  });
}
export function fmtTime(v, { timeZone } = {}) {
  if (!v) return '—';
  return new Date(v).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: timeZone || tz(),
  });
}
export function fmtDateTime(v, { timeZone } = {}) {
  if (!v) return '—';
  return new Date(v).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: timeZone || tz(),
  });
}
// "3 min ago", "2 h ago", "4 Dec".
export function ago(v, nowMs = Date.now()) {
  if (!v) return 'never';
  const s = Math.round((nowMs - Date.parse(v)) / 1000);
  if (s < 0) return 'just now';
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return fmtDate(v, { year: false });
}
export function bytes(n) {
  if (n == null) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const daysBetween = (a, b) =>
  Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
