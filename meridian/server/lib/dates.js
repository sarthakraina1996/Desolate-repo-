// Date helpers on plain 'YYYY-MM-DD' strings (UTC arithmetic, no time zones),
// and reporting periods: daily, weekly (ISO weeks), monthly, quarterly and yearly
// (quarters and years follow the company's fiscal year start month).

const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
export const parse = (s) => new Date(`${s}T00:00:00Z`);

// Today's date in the server's local time zone (or MERIDIAN_TODAY for tests and demos).
export function today() {
  if (process.env.MERIDIAN_TODAY) return process.env.MERIDIAN_TODAY;
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(s, n) {
  const d = parse(s);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}

export function addMonths(s, n) {
  const d = parse(s);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return iso(d);
}

export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
export const monthKey = (s) => s.slice(0, 7);
export const monthStart = (s) => `${s.slice(0, 7)}-01`;
export const monthEnd = (s) => addDays(addMonths(monthStart(s), 1), -1);
export const daysInMonth = (s) => Number(monthEnd(s).slice(8));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthLabel = (key) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
export const shortDate = (s) => `${Number(s.slice(8))} ${MONTHS[Number(s.slice(5, 7)) - 1]} ${s.slice(0, 4)}`;

// ISO week: the week (Mon-Sun) containing s, keyed 'YYYY-Www' by the year of its Thursday.
function isoWeek(s) {
  const d = parse(s);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  const monday = addDays(s, -dow);
  const thursday = addDays(monday, 3);
  const year = Number(thursday.slice(0, 4));
  const jan4 = `${year}-01-04`;
  const week1Monday = addDays(jan4, -((parse(jan4).getUTCDay() + 6) % 7));
  const week = Math.floor(daysBetween(week1Monday, monday) / 7) + 1;
  return { key: `${year}-W${pad(week)}`, start: monday, end: addDays(monday, 6) };
}

// Start year of the fiscal year containing s.
export function fiscalYearOf(s, fyStart = 1) {
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(5, 7));
  return m >= fyStart ? y : y - 1;
}

export const fyStartDate = (fy, fyStart = 1) => `${fy}-${pad(fyStart)}-01`;

export function fyLabel(fy, fyStart = 1) {
  return fyStart === 1 ? String(fy) : `FY ${fy}-${String(fy + 1).slice(2)}`;
}

export const PERIOD_TYPES = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'];

// The period of the given type containing date s: { type, key, start, end, label }.
export function periodFor(type, s, fyStart = 1) {
  if (type === 'daily') return { type, key: s, start: s, end: s, label: shortDate(s) };
  if (type === 'weekly') {
    const w = isoWeek(s);
    return { type, ...w, label: `Week ${Number(w.key.slice(6))}, ${w.key.slice(0, 4)} (${shortDate(w.start)} - ${shortDate(w.end)})` };
  }
  if (type === 'monthly') {
    const key = monthKey(s);
    return { type, key, start: monthStart(s), end: monthEnd(s), label: monthLabel(key) };
  }
  const fy = fiscalYearOf(s, fyStart);
  const fyFirst = fyStartDate(fy, fyStart);
  if (type === 'quarterly') {
    const months = (Number(s.slice(0, 4)) - fy) * 12 + Number(s.slice(5, 7)) - fyStart;
    const q = Math.floor(months / 3) + 1;
    const start = addMonths(fyFirst, (q - 1) * 3);
    return {
      type, key: `FY${fy}-Q${q}`, start, end: addDays(addMonths(start, 3), -1),
      label: fyStart === 1 ? `Q${q} ${fy}` : `Q${q} ${fyLabel(fy, fyStart)}`,
    };
  }
  if (type === 'yearly') {
    return { type, key: `FY${fy}`, start: fyFirst, end: addDays(addMonths(fyFirst, 12), -1), label: fyLabel(fy, fyStart) };
  }
  throw new Error(`Unknown period type: ${type}`);
}

// Period from its key, e.g. ('monthly', '2026-11') or ('quarterly', 'FY2026-Q3').
export function periodFromKey(type, key, fyStart = 1) {
  const bad = () => { throw new Error(`Invalid ${type} period: ${key}`); };
  if (type === 'daily') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) bad();
    return periodFor(type, key, fyStart);
  }
  if (type === 'weekly') {
    const m = /^(\d{4})-W(\d{2})$/.exec(key);
    if (!m) bad();
    const jan4 = `${m[1]}-01-04`;
    const week1Monday = addDays(jan4, -((parse(jan4).getUTCDay() + 6) % 7));
    return periodFor(type, addDays(week1Monday, (Number(m[2]) - 1) * 7), fyStart);
  }
  if (type === 'monthly') {
    if (!/^\d{4}-\d{2}$/.test(key)) bad();
    return periodFor(type, `${key}-01`, fyStart);
  }
  if (type === 'quarterly') {
    const m = /^FY(\d{4})-Q([1-4])$/.exec(key);
    if (!m) bad();
    return periodFor(type, addMonths(fyStartDate(Number(m[1]), fyStart), (Number(m[2]) - 1) * 3), fyStart);
  }
  if (type === 'yearly') {
    const m = /^FY(\d{4})$/.exec(key);
    if (!m) bad();
    return periodFor(type, fyStartDate(Number(m[1]), fyStart), fyStart);
  }
  return bad();
}

// The period just before p, of the same type.
export const previousPeriod = (p, fyStart = 1) => periodFor(p.type, addDays(p.start, -1), fyStart);

// The same period one year earlier (for year-over-year comparisons).
export function yearAgoPeriod(p, fyStart = 1) {
  if (p.type === 'weekly') return periodFor('weekly', addDays(p.start, -364), fyStart);
  return periodFor(p.type, addMonths(p.start, -12), fyStart);
}

// The most recent `count` periods of a type ending at or before date s, newest first.
export function recentPeriods(type, s, count, fyStart = 1) {
  const out = [];
  let p = periodFor(type, s, fyStart);
  for (let i = 0; i < count; i++) {
    out.push(p);
    p = previousPeriod(p, fyStart);
  }
  return out;
}
