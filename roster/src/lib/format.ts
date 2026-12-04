// Indian formatting helpers. Written by hand so iOS and Android show the same output
// whatever Intl support the JavaScript engine has.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DAY_MS = 24 * 60 * 60 * 1000;

/** Groups digits the Indian way: 1,25,000. */
export function groupIndian(n: number): string {
  const sign = n < 0 ? '-' : '';
  const s = Math.round(Math.abs(n)).toString();
  if (s.length <= 3) return sign + s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${sign}${rest},${last3}`;
}

export function inr(n: number): string {
  return `₹${groupIndian(n)}`;
}

/** 48,200 stays readable; 1,20,000 becomes 1.2L; 1,00,00,000 becomes 1Cr. */
export function compactIndian(n: number): string {
  if (n >= 1e7) return `${trim(n / 1e7)}Cr`;
  if (n >= 1e5) return `${trim(n / 1e5)}L`;
  return groupIndian(n);
}

function trim(n: number) {
  return n.toFixed(1).replace(/\.0$/, '');
}

/** 9 Dec 2026 */
export function fmtDate(ts: number): string {
  const d = new Date(ts);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Dec */
export function fmtMonth(ts: number): string {
  return MONTHS[new Date(ts).getMonth()];
}

/** 9 Dec */
export function fmtShort(ts: number): string {
  const d = new Date(ts);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** Wed, 9 Dec */
export function fmtDay(ts: number): string {
  const d = new Date(ts);
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** 10:24 am */
export function fmtTime(ts: number): string {
  const d = new Date(ts);
  const h = d.getHours();
  const m = d.getMinutes().toString().padStart(2, '0');
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m} ${h < 12 ? 'am' : 'pm'}`;
}

export function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function endOfDay(ts: number): number {
  return startOfDay(ts) + DAY_MS - 1;
}

export function sameDay(a: number, b: number): boolean {
  return startOfDay(a) === startOfDay(b);
}

/** List timestamp: time today, "Yesterday", weekday this week, else "6 Dec". */
export function fmtListTime(ts: number, now: number): string {
  const diffDays = Math.round((startOfDay(now) - startOfDay(ts)) / DAY_MS);
  if (diffDays <= 0) return fmtTime(ts);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return DAYS[new Date(ts).getDay()];
  return fmtShort(ts);
}

/** Divider label inside a conversation. */
export function fmtDayLabel(ts: number, now: number): string {
  const diffDays = Math.round((startOfDay(now) - startOfDay(ts)) / DAY_MS);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays === -1) return 'Tomorrow';
  return fmtDay(ts);
}

/** "Today, 10:00 am", "Tomorrow, 10:00 am", "Fri, 11 Dec, 10:00 am" */
export function fmtDue(ts: number, now: number): string {
  const label = fmtDayLabel(ts, now);
  return `${label}, ${fmtTime(ts)}`;
}

export function firstName(name: string): string {
  return name.split(' ')[0];
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return (
    (parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')
  ).toUpperCase();
}

/** Last ten digits, so +91 98100 45213 and 9810045213 match. */
export function normalisePhone(p?: string): string {
  return (p ?? '').replace(/\D/g, '').slice(-10);
}

export function normaliseEmail(e?: string): string {
  return (e ?? '').trim().toLowerCase();
}

export function domainOf(url: string): string {
  const m = url.match(/^https?:\/\/([^/]+)/i);
  return m ? m[1].replace(/^www\./, '') : url;
}

export function parseAmount(s: string): number {
  const n = parseInt(s.replace(/[^\d]/g, ''), 10);
  return Number.isFinite(n) ? n : 0;
}
