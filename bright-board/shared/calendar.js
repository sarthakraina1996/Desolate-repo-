// The week, as pure sums: which days it has, where a lesson stands in it, and which free time comes
// next. Days are written 2026-12-24 and times are minutes since midnight, as the person's own clock
// shows them, so a change to summer time never moves a lesson.
export const SNAP = 15;       // a dragged lesson lands on a quarter of an hour
export const SHOWN = [8, 17]; // the hours always on view; earlier and later ones appear when used
export const LEAST = 36;      // minutes a block takes up at the least, so that a finger can hit it
const DAY = 86_400_000, pad = (n) => String(n).padStart(2, '0');
const utc = (day) => Date.parse(`${day}T00:00:00Z`);

export const addDays = (day, n) => new Date(utc(day) + n * DAY).toISOString().slice(0, 10);
export const mondayOf = (day) => addDays(day, -((new Date(utc(day)).getUTCDay() + 6) % 7));
export const weekOf = (day) => { const m = mondayOf(day); return Array.from({ length: 7 }, (_, i) => addDays(m, i)); };
export const isDay = (v) => /^\d{4}-\d\d-\d\d$/.test(String(v || '')) && !Number.isNaN(utc(v)) && addDays(v, 0) === v && v >= '1970-01-05' && v <= '9998-12-20';
export const minuteOf = (at) => Number(at.slice(11, 13)) * 60 + Number(at.slice(14, 16));
export const stampOf = (day, minute) => `${day}T${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
export const snap = (minute, length = SNAP) => Math.min(24 * 60 - Math.max(SNAP, Math.min(length, 24 * 60)), Math.max(0, Math.round(minute / SNAP) * SNAP));
// For names of days: noon in UTC, to be written with timeZone 'UTC'.
export const dayDate = (day) => new Date(utc(day) + DAY / 2);

export function weekTitle(days, locale) {
  const f = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return days.length > 1 ? f.formatRange(dayDate(days[0]), dayDate(days[days.length - 1])) : f.format(dayDate(days[0]));
}

// Whole hours that hold everything: [first, last).
export function hoursFor(items) {
  let [a, b] = SHOWN;
  for (const x of items) { a = Math.min(a, Math.floor(x.start / 60)); b = Math.max(b, Math.ceil(Math.min(24 * 60, Math.max(x.end, x.start + LEAST)) / 60)); }
  return [a, b];
}

// Those that overlap share the width of the day: each gets a lane, and the number of lanes in its bunch.
export function spread(items) {
  const out = [], list = [...items].sort((a, b) => a.start - b.start || b.end - a.end || String(a.id).localeCompare(String(b.id)));
  let bunch = [], ends = [], until = -1;
  const close = () => { for (const x of bunch) x.lanes = ends.length; bunch = []; ends = []; };
  for (const x of list) {
    const end = Math.max(x.end, x.start + LEAST);
    if (x.start >= until) close();
    let lane = ends.findIndex((e) => e <= x.start);
    if (lane < 0) lane = ends.length;
    ends[lane] = end; until = bunch.length ? Math.max(until, end) : end;
    const put = { ...x, lane, lanes: 1 };
    bunch.push(put); out.push(put);
  }
  close();
  return out;
}

// The next time that day with room for a lesson, from nine o'clock (or from now, today).
export function freeTime(items, length = 40, from = 9 * 60) {
  const first = Math.min(23 * 60, Math.ceil(from / 30) * 30);
  for (let t = first; t + length <= Math.max(SHOWN[1] * 60, first + length); t += 30) if (!items.some((x) => x.start < t + length && Math.max(x.end, x.start + 1) > t)) return t;
  return first;
}

// Each class keeps one colour, in the order the classes first came up, so a new one changes none.
export const TINTS = ['mint', 'sky', 'honey', 'lilac', 'coral'];
export function classTints(plans) {
  const out = new Map();
  for (const p of [...plans].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))) { const g = p.group.trim().toLowerCase(); if (g && !out.has(g)) out.set(g, TINTS[out.size % TINTS.length]); }
  return (group) => out.get(group.trim().toLowerCase()) || 'sky';
}

// A live session as it stands in the week. Before it has ended nobody knows how long it takes, so it
// has a start and no end of its own. `stamp` writes a time as the person's clock shows it.
export function sessionItem(s, stamp, now = Date.now()) {
  const from = s.status === 'scheduled' ? s.scheduledFor : s.startedAt || s.scheduledFor;
  if (!from) return null;
  const at = stamp(new Date(from)), start = minuteOf(at), till = s.status === 'ended' ? s.endedAt : s.status === 'live' ? new Date(now).toISOString() : null;
  const long = till ? Math.max(0, Math.round((Date.parse(till) - Date.parse(from)) / 60_000)) : 0;
  return { id: s.id, day: at.slice(0, 10), start, end: Math.min(24 * 60, start + long), session: s };
}
