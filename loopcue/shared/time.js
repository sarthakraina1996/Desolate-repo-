// Time-zone helpers shared by the server, the web studio and the display player.
// Everything works from epoch milliseconds plus an IANA zone name, using Intl only.

const fmtCache = new Map();
function formatter(tz) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
    });
    fmtCache.set(tz, f);
  }
  return f;
}
const DOW = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

// Wall-clock parts of an instant in a zone: { ymd: '2026-12-05', hm: '09:30', dow: 6, ... }.
export function zonedParts(ms, tz = 'Asia/Kolkata') {
  const parts = {};
  for (const p of formatter(tz).formatToParts(new Date(ms))) parts[p.type] = p.value;
  const ymd = `${parts.year}-${parts.month}-${parts.day}`;
  const hm = `${parts.hour}:${parts.minute}`;
  return {
    ymd,
    hm,
    seconds: Number(parts.second),
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    dow: DOW[parts.weekday],
  };
}

// Offset of a zone from UTC at an instant, in minutes.
function offsetMinutes(ms, tz) {
  const p = zonedParts(ms, tz);
  const asUtc = Date.parse(`${p.ymd}T${p.hm}:${String(p.seconds).padStart(2, '0')}Z`);
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

// UTC instant (ms) of a wall-clock date and time in a zone.
export function zonedToUtc(ymd, hm = '00:00', tz = 'Asia/Kolkata') {
  const guess = Date.parse(`${ymd}T${hm}:00Z`);
  let ms = guess - offsetMinutes(guess, tz) * 60000;
  // A second pass settles daylight-saving boundaries.
  ms = guess - offsetMinutes(ms, tz) * 60000;
  return ms;
}

// Adds days to a YYYY-MM-DD date.
export function addDays(ymd, n) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Adds whole months, clamping to the month's last day (31 Jan + 1 month = 28/29 Feb).
export function addMonths(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

// Whole days from a to b (b - a).
export function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

// "09:30" -> 570
export const hmToMinutes = (hm) => {
  const [h, m] = String(hm || '0:0')
    .split(':')
    .map(Number);
  return h * 60 + (m || 0);
};

// Readable date like "5 Dec 2026".
export function prettyDate(ymd) {
  if (!ymd) return '';
  const d = new Date(`${ymd}T00:00:00Z`);
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
