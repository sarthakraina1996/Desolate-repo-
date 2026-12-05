// What should a screen play right now? The same resolver runs on the server (preview,
// "what's on" in the studio) and on the display player, which evaluates it offline from its
// saved manifest. Layers, highest first:
//   1. override  - a temporary takeover between startsAt and expiresAt
//   2. schedule  - recurring dayparts (breakfast, lunch...) within an optional date range
//   3. now       - the newest "play now" publish that has started and not expired
//   4. fallback  - the evergreen loop saved on the player
// When an override ends, the schedule valid at that moment applies again automatically,
// because nothing is replaced: each layer is evaluated fresh for the instant asked about.
import { zonedParts, hmToMinutes } from './time.js';

const ms = (iso) => (iso ? Date.parse(iso) : null);

// True if a recurring window { days:[0..6], start:'07:00', end:'11:00' } covers the instant.
// Windows that end before they start (22:00-02:00) run past midnight.
export function inRecurrence(rec, nowMs, tz) {
  if (!rec) return false;
  const p = zonedParts(nowMs, tz);
  const start = hmToMinutes(rec.start || '00:00');
  const end = hmToMinutes(rec.end || '24:00');
  const days = Array.isArray(rec.days) && rec.days.length ? rec.days : [0, 1, 2, 3, 4, 5, 6];
  if (start <= end) return days.includes(p.dow) && p.minutes >= start && p.minutes < end;
  // Overnight: the evening part belongs to today, the early-morning part to yesterday.
  if (p.minutes >= start) return days.includes(p.dow);
  if (p.minutes < end) return days.includes((p.dow + 6) % 7);
  return false;
}

// Whether a manifest entry is within its overall start/expiry.
export function withinDates(entry, nowMs) {
  const s = ms(entry.startsAt);
  const e = ms(entry.expiresAt);
  return (s == null || nowMs >= s) && (e == null || nowMs < e);
}

// True once an entry can never play again.
export const isExpired = (entry, nowMs) => entry.expiresAt != null && nowMs >= ms(entry.expiresAt);

const newestFirst = (a, b) =>
  (b.priority || 0) - (a.priority || 0) || ms(b.createdAt) - ms(a.createdAt) || b.cueId - a.cueId;

// Picks the content layer for an instant. Returns { layer, entry, sponsors }.
export function resolve(entries, nowMs, tz = 'Asia/Kolkata', fallback = null) {
  const live = (entries || []).filter((e) => e.kind !== 'sponsor' && withinDates(e, nowMs));
  const sponsors = (entries || []).filter(
    (e) =>
      e.kind === 'sponsor' &&
      withinDates(e, nowMs) &&
      (!e.recurrence || inRecurrence(e.recurrence, nowMs, tz)),
  );
  const pick = (mode, extra = () => true) =>
    live.filter((e) => e.mode === mode && extra(e)).sort(newestFirst)[0];
  const override = pick('override');
  if (override) return { layer: 'override', entry: override, sponsors };
  const sched = pick('schedule', (e) => inRecurrence(e.recurrence, nowMs, tz));
  if (sched) return { layer: 'schedule', entry: sched, sponsors };
  const now = pick('now');
  if (now) return { layer: 'now', entry: now, sponsors };
  return { layer: 'fallback', entry: fallback, sponsors };
}

// Chooses the next item to show, interleaving sponsor creatives so they take their booked
// share of airtime. `state` is kept by the caller between calls:
//   { entryKey, index, contentMs, sponsorMs, sponsorIndex }
export function nextItem(resolved, state) {
  const entry = resolved.entry;
  const items = (entry && entry.items) || [];
  const key = entry ? `${entry.cueId}:${entry.version || ''}` : 'none';
  if (state.entryKey !== key) Object.assign(state, { entryKey: key, index: 0, finished: false });
  const share = Math.min(
    90,
    resolved.sponsors.reduce((s, e) => s + (e.sharePercent || 0), 0),
  );
  const total = state.contentMs + state.sponsorMs;
  const sponsorItems = resolved.sponsors.flatMap((e) =>
    e.items.map((it) => ({ ...it, sponsorId: e.sponsorId, cueId: e.cueId })),
  );
  if (
    sponsorItems.length &&
    share > 0 &&
    (total === 0 ? false : state.sponsorMs / total < share / 100)
  ) {
    const it = sponsorItems[state.sponsorIndex % sponsorItems.length];
    state.sponsorIndex++;
    state.sponsorMs += it.durationMs;
    return { item: it, sponsor: true };
  }
  if (!items.length) return { item: null };
  if (state.index >= items.length) {
    // A loop with repeat off holds its last item.
    if (entry.repeat === false) {
      const it = items[items.length - 1];
      state.contentMs += it.durationMs;
      return { item: { ...it, cueId: entry.cueId }, held: true };
    }
    state.index = 0;
  }
  const it = items[state.index++];
  state.contentMs += it.durationMs;
  return { item: { ...it, cueId: entry.cueId } };
}

// Next instant (within `horizonMs`) at which the resolved layer may change, so a player can
// wake up exactly at a daypart boundary instead of polling.
export function nextBoundary(entries, nowMs, tz, horizonMs = 36 * 3600000) {
  let best = nowMs + horizonMs;
  for (const e of entries || []) {
    for (const t of [ms(e.startsAt), ms(e.expiresAt)]) if (t && t > nowMs && t < best) best = t;
  }
  // Recurrence edges: step minute by minute is too slow; check each minute boundary on edges.
  const step = 60000;
  const startMin = Math.ceil(nowMs / step) * step;
  for (const e of entries || []) {
    if (!e.recurrence) continue;
    const marks = [
      hmToMinutes(e.recurrence.start || '00:00'),
      hmToMinutes(e.recurrence.end || '24:00') % 1440,
    ];
    for (let t = startMin; t < best; t += step) {
      if (marks.includes(zonedParts(t, tz).minutes)) {
        best = t;
        break;
      }
    }
  }
  return best;
}
