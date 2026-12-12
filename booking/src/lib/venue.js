// The stadium layout (exported from Blender as venue.json), turned into
// individual seats with positions, prices and availability.

import { bookedSeatIds, bookedGaCount } from './store.js';

// Ticket areas. Prices are in rupees for a concert; sports events use the
// `sports` price, and each event scales them with its priceFactor.
export const CATEGORIES = {
  pit: {
    name: 'Fan Pit',
    short: 'Pit',
    base: 4999,
    color: '#e0457b',
    demand: 0.72,
    emoji: '🤘',
    render: 'view-pit',
    note: 'Standing, right against the stage barrier',
  },
  floor: {
    name: 'Event Floor',
    short: 'Floor',
    base: 8999,
    color: '#b9529f',
    demand: 0.55,
    emoji: '🎤',
    render: 'view-floor',
    note: 'Numbered chairs on the floor, facing the stage',
  },
  suite: {
    name: 'Premium Suites',
    short: 'Suite',
    base: 19999,
    sports: 14999,
    color: '#e3a822',
    demand: 0.4,
    emoji: '🥂',
    render: 'view-suite',
    note: 'Leather lounge chairs behind glass, food and drinks included',
  },
  club: {
    name: 'Club Seats',
    short: 'Club',
    base: 9999,
    sports: 6999,
    color: '#7a5cc2',
    demand: 0.5,
    emoji: '💺',
    render: 'view-club',
    note: 'Padded seats with armrests and cupholders, club lounge access',
  },
  lower: {
    name: 'Lower Tier',
    short: 'Lower',
    base: 3999,
    sports: 2499,
    color: '#3b78c3',
    demand: 0.58,
    emoji: '🎟️',
    render: 'view-lower',
    note: 'Close to the action, L1 to L44',
  },
  middle: {
    name: 'Middle Tier',
    short: 'Middle',
    base: 2999,
    sports: 1799,
    color: '#2a9d8f',
    demand: 0.48,
    emoji: '👀',
    render: 'view-middle',
    note: 'The classic view over the whole bowl, M1 to M48',
  },
  upper: {
    name: 'Upper Tier',
    short: 'Upper',
    base: 1499,
    sports: 899,
    color: '#5fa04e',
    demand: 0.42,
    emoji: '🌌',
    render: 'view-upper',
    note: 'The whole show from up high, U1 to U40',
  },
};
export const CATEGORY_ORDER = ['pit', 'floor', 'suite', 'club', 'lower', 'middle', 'upper'];

// The areas on sale for a stadium mode.
export function categoriesFor(mode) {
  return mode === 'concert' ? CATEGORY_ORDER : CATEGORY_ORDER.filter((c) => c !== 'pit' && c !== 'floor');
}

export const COLORS = {
  selected: '#d2451e',
  sold: '#5d574f',
  closed: '#2b2824',
  hover: '#ffffff',
};

export function priceFor(cat, event) {
  const c = CATEGORIES[cat];
  const base = event?.mode && event.mode !== 'concert' && c.sports ? c.sports : c.base;
  const raw = base * (event?.priceFactor ?? 1);
  return Math.max(499, Math.round(raw / 50) * 50 - 1);
}

export function fromPrice(event) {
  return Math.min(...categoriesFor(event.mode).map((c) => priceFor(c, event)));
}

// Convenience fee per ticket and GST on that fee, as Indian ticketing apps show it.
export function feesFor(subtotal) {
  const fee = Math.round(subtotal * 0.06);
  const gst = Math.round(fee * 0.18);
  return { fee, gst, total: subtotal + fee + gst };
}

export const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');

// --- Geometry -------------------------------------------------------------
// Same ring shape as the Blender script: two straights joined by half circles.

function pointOnRing(A, r, s) {
  const L = 2 * Math.PI * r + 4 * A;
  s = ((s % L) + L) % L;
  const q = (Math.PI * r) / 2;
  let th;
  if (s < q) {
    th = s / r;
    return [A + r * Math.cos(th), r * Math.sin(th), Math.cos(th), Math.sin(th)];
  }
  s -= q;
  if (s < 2 * A) return [A - s, r, 0, 1];
  s -= 2 * A;
  if (s < Math.PI * r) {
    th = Math.PI / 2 + s / r;
    return [-A + r * Math.cos(th), r * Math.sin(th), Math.cos(th), Math.sin(th)];
  }
  s -= Math.PI * r;
  if (s < 2 * A) return [-A + s, -r, 0, -1];
  s -= 2 * A;
  th = 1.5 * Math.PI + s / r;
  return [A + r * Math.cos(th), r * Math.sin(th), Math.cos(th), Math.sin(th)];
}

// Blender (x, y, z-up) to three.js (x, y-up, z).
export const toThree = (x, y, z) => [x, z, -y];

let rawPromise = null;
const venues = {};

export function loadRaw() {
  rawPromise ??= fetch('venue/venue.json').then((r) => {
    if (!r.ok) throw new Error('Could not load the stadium layout');
    return r.json();
  });
  return rawPromise;
}

// The arena set up for one mode: cricket, football or concert.
export function loadVenue(mode = 'concert') {
  venues[mode] ??= loadRaw().then((raw) => buildVenue(raw, mode));
  return venues[mode];
}

// The light grey seats that make the diagonal pattern in the stands
// (the same rule as the Blender script).
export const accentSeat = (k, row) => (k + 2 * row) % 13 < 2;

function buildVenue(raw, mode) {
  const seats = [];
  const byId = new Map();
  const list = raw.sections.filter((sec) => !sec.modes || sec.modes.includes(mode));
  const sections = list.map((sec, si) => {
    const out = {
      ...sec,
      index: si,
      rows: [],
      seatCount: 0,
      closed: (sec.closedIn || []).includes(mode),
    };
    if (sec.kind === 'ga') {
      out.seatCount = sec.capacity;
      return out;
    }
    for (const [ri, row] of sec.rows.entries()) {
      const r = { label: row.label, index: ri, seats: [] };
      for (let k = 0; k < row.n; k++) {
        let bx, by, fx, fy;
        if (sec.kind === 'bowl') {
          const [x, y, nx, ny] = pointOnRing(raw.straightHalf, row.r, row.s + k * row.p);
          bx = x;
          by = y;
          fx = -nx;
          fy = -ny;
        } else {
          bx = row.x;
          by = row.y + k * row.dy;
          [fx, fy] = sec.face;
        }
        const [x, y, z] = toThree(bx, by, row.h);
        // Direction the seat faces, in three.js, and the matching turn about Y.
        const dx = fx;
        const dz = -fy;
        const seat = {
          id: `${sec.id}-${row.label}-${k + 1}`,
          sec: out,
          row: r,
          rowLabel: row.label,
          num: k + 1,
          k,
          pos: [x, y, z],
          dir: [dx, dz],
          yaw: Math.atan2(-dz, dx),
          index: seats.length,
          accent: sec.chair === 'stadium' && accentSeat(k, ri),
        };
        seats.push(seat);
        byId.set(seat.id, seat);
        r.seats.push(seat);
      }
      out.rows.push(r);
      out.seatCount += r.seats.length;
    }
    return out;
  });
  const [fx, fy, fz] = raw.modes[mode].focus;
  return {
    ...raw,
    mode,
    capacity: raw.modes[mode].capacity,
    sections,
    seats,
    byId,
    sectionById: new Map(sections.map((s) => [s.id, s])),
    stageFocus: toThree(fx, fy, fz),
  };
}

// --- Availability ---------------------------------------------------------
// Each event gets its own repeatable pattern of sold seats (sold in small
// groups, like real bookings), plus the bookings made in this browser.

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function availabilityFor(venue, event) {
  const rand = rng(hashString(event.id));
  const sold = new Set();
  let gaSold = 0;
  for (const sec of venue.sections) {
    if (sec.closed) continue;
    const demand = Math.min(0.95, CATEGORIES[sec.cat].demand * event.hype);
    if (sec.kind === 'ga') {
      gaSold = Math.round(sec.capacity * demand);
      continue;
    }
    // Front rows sell first.
    sec.rows.forEach((row, ri) => {
      const rowDemand = Math.min(
        0.8,
        demand * (1.2 - (0.45 * ri) / Math.max(1, sec.rows.length - 1)),
      );
      let k = 0;
      while (k < row.seats.length) {
        const group = 2 + Math.floor(rand() * 5);
        const take = rand() < rowDemand;
        for (let g = 0; g < group && k < row.seats.length; g++, k++) {
          if (take) sold.add(row.seats[k].id);
        }
      }
    });
  }
  for (const id of bookedSeatIds(event.id)) sold.add(id);
  const pit = venue.sectionById.get('PIT');
  if (!pit) return { sold, gaSold: 0, gaLeft: 0 };
  gaSold = Math.min(pit.capacity, gaSold + bookedGaCount(event.id));
  return { sold, gaSold, gaLeft: pit.capacity - gaSold };
}

export function categoryStats(venue, avail) {
  const stats = {};
  for (const cat of categoriesFor(venue.mode)) stats[cat] = { total: 0, left: 0 };
  for (const sec of venue.sections) {
    if (sec.closed) continue;
    const st = stats[sec.cat];
    if (sec.kind === 'ga') {
      st.total += sec.capacity;
      st.left += avail.gaLeft;
      continue;
    }
    for (const row of sec.rows) {
      for (const seat of row.seats) {
        st.total++;
        if (!avail.sold.has(seat.id)) st.left++;
      }
    }
  }
  return stats;
}

export function sectionLeft(sec, avail) {
  if (sec.closed) return 0;
  if (sec.kind === 'ga') return avail.gaLeft;
  let n = 0;
  for (const row of sec.rows) for (const s of row.seats) if (!avail.sold.has(s.id)) n++;
  return n;
}

// The open section of a category with the most seats left, to show first.
export function bestSectionFor(venue, avail, cat) {
  let best = null;
  let bestLeft = -1;
  for (const sec of venue.sections) {
    if (sec.cat !== cat || sec.closed) continue;
    const left = sectionLeft(sec, avail);
    if (left > bestLeft) {
      best = sec;
      bestLeft = left;
    }
  }
  return best;
}

// --- Choosing seats -------------------------------------------------------
// Like the big Indian ticketing apps: pick how many tickets first, then a
// click takes that many seats side by side, starting at the seat clicked.

export function pickSeats(seat, qty, current, sold) {
  if (current.includes(seat.id)) return current.filter((id) => id !== seat.id);
  if (sold.has(seat.id) || seat.sec.closed) return current;
  const keep = current.length >= qty ? [] : current;
  const need = qty - keep.length;
  const taken = new Set(keep);
  const free = (s) => s && !sold.has(s.id) && !taken.has(s.id);
  const row = seat.row.seats;
  const picks = [seat];
  for (let i = seat.k + 1; picks.length < need && free(row[i]); i++) picks.push(row[i]);
  for (let i = seat.k - 1; picks.length < need && free(row[i]); i--) picks.unshift(row[i]);
  return [...keep, ...picks.map((s) => s.id)];
}

export function seatLabel(seat) {
  return `${seat.sec.name} · Row ${seat.rowLabel} · Seat ${seat.num}`;
}

export function shortSeatLabel(seat) {
  return `${seat.sec.id} · ${seat.rowLabel}${seat.num}`;
}

// "Best available": qty free seats side by side in the area, favouring
// blocks that face the stage (or the middle of the field) and the middle of
// a row, a few rows back.
export function bestAvailable(venue, avail, cat, qty) {
  const [fx, , fz] = venue.stageFocus;
  let best = null;
  let bestScore = Infinity;
  for (const sec of venue.sections) {
    if (sec.cat !== cat || sec.closed || sec.kind === 'ga') continue;
    for (const row of sec.rows) {
      const seats = row.seats;
      let run = 0;
      for (let i = 0; i < seats.length; i++) {
        run = avail.sold.has(seats[i].id) ? 0 : run + 1;
        if (run < qty) continue;
        const group = seats.slice(i - qty + 1, i + 1);
        const mid = group[Math.floor(qty / 2)];
        const d = Math.hypot(mid.pos[0] - fx, mid.pos[2] - fz);
        const centred = Math.abs(i - qty / 2 - seats.length / 2) / seats.length;
        const score = d + centred * 25 + Math.abs(row.index - 4) * 0.8;
        if (score < bestScore) {
          bestScore = score;
          best = group;
        }
      }
    }
  }
  return best ? best.map((s) => s.id) : null;
}
