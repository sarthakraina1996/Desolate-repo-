// The stadium layout (exported from Blender as venue.json), turned into
// individual seats with positions, prices and availability.

import { bookedSeatIds, bookedGaCount } from './store.js';

// Ticket categories. Base prices are in rupees; each event scales them.
export const CATEGORIES = {
  pit: {
    name: 'Fan Pit',
    base: 4999,
    color: '#ff3d8b',
    demand: 0.72,
    note: 'Standing, right at the stage and the catwalk',
  },
  vip: {
    name: 'VIP Floor',
    base: 8999,
    color: '#ff7a45',
    demand: 0.5,
    note: 'Numbered chairs on the field, facing the stage',
  },
  lounge: {
    name: 'Lounge',
    base: 14999,
    color: '#ffb020',
    demand: 0.35,
    note: 'Padded seats in a glass box, food and drinks included',
  },
  platinum: {
    name: 'Platinum',
    base: 6499,
    color: '#a970ff',
    demand: 0.62,
    note: 'Lower tier, the stage-side half of the long stands',
  },
  gold: {
    name: 'Gold',
    base: 3999,
    color: '#e8c04a',
    demand: 0.5,
    note: 'Lower tier, the far half and the end facing the stage',
  },
  silver: {
    name: 'Silver',
    base: 2499,
    color: '#4fc3f7',
    demand: 0.45,
    note: 'Upper tier along the long stands, and side-stage lower blocks',
  },
  bronze: {
    name: 'Bronze',
    base: 1499,
    color: '#c98a5a',
    demand: 0.4,
    note: 'Upper tier at the ends: the whole show, from above',
  },
};
export const CATEGORY_ORDER = ['pit', 'vip', 'lounge', 'platinum', 'gold', 'silver', 'bronze'];

export const COLORS = {
  selected: '#2ef2a0',
  sold: '#3a3a46',
  closed: '#17171d',
  hover: '#ffffff',
};

export function priceFor(cat, event) {
  const raw = CATEGORIES[cat].base * (event?.priceFactor ?? 1);
  return Math.max(499, Math.round(raw / 50) * 50 - 1);
}

// Booking fee per ticket and GST on that fee, as Indian ticketing sites show it.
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

let venuePromise = null;

export function loadVenue() {
  venuePromise ??= fetch('venue/venue.json')
    .then((r) => {
      if (!r.ok) throw new Error('Could not load the stadium layout');
      return r.json();
    })
    .then(buildVenue);
  return venuePromise;
}

function buildVenue(raw) {
  const seats = [];
  const byId = new Map();
  const sections = raw.sections.map((sec, si) => {
    const out = { ...sec, index: si, rows: [], seatCount: 0 };
    if (sec.kind === 'ga') {
      out.seatCount = sec.capacity;
      return out;
    }
    for (const row of sec.rows) {
      const r = { label: row.label, seats: [] };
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
  const [fx, fy, fz] = raw.stageFocus;
  return {
    ...raw,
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
  gaSold = Math.min(pit.capacity, gaSold + bookedGaCount(event.id));
  return { sold, gaSold, gaLeft: pit.capacity - gaSold };
}

export function categoryStats(venue, avail) {
  const stats = {};
  for (const cat of CATEGORY_ORDER) stats[cat] = { total: 0, left: 0 };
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
