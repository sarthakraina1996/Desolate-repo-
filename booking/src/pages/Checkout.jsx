// Checkout: the order, who the tickets are for, a (pretend) way to pay.

import { useEffect, useState } from 'react';
import { formatDate, formatTime } from '../data/events.js';
import { CATEGORIES, feesFor, inr, loadVenue, priceFor } from '../lib/venue.js';
import { clearCart, getProfile, newBookingId, saveBooking } from '../lib/store.js';
import { EventImage, Icon, PageHead, Shell } from '../components/common.jsx';
import { go } from '../App.jsx';

const PAY = [
  { id: 'upi', label: 'UPI', emoji: '⚡' },
  { id: 'card', label: 'Card', emoji: '💳' },
  { id: 'wallet', label: 'Wallet', emoji: '👛' },
];

// The gate nearest a block (gate signs are in venue.json).
export function gateFor(venue, sec) {
  if (!sec) return 'Gate 1';
  let best = null;
  let bd = Infinity;
  for (const s of venue.signs || []) {
    if (s.kind !== 'gate') continue;
    const d = Math.hypot(s.pos[0] - sec.centre[0], s.pos[1] - sec.centre[1]);
    if (d < bd) [best, bd] = [s, d];
  }
  return best ? best.text.replace('GATE', 'Gate') : 'Gate 1';
}

export default function Checkout({ event, cart }) {
  const [venue, setVenue] = useState(null);
  const [form, setForm] = useState({ name: getProfile().name || '', email: '' });
  const [pay, setPay] = useState('upi');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    loadVenue(event.mode).then(setVenue, () => {});
  }, [event.mode]);

  if (!venue) return <div className="page center">Loading… 🎟️</div>;
  const seats = cart.seats.map((id) => venue.byId.get(id)).filter(Boolean);
  const count = cart.ga || seats.length;
  if (!count) {
    return (
      <div className="page center">
        <p>No seats chosen yet.</p>
        <a className="btn primary" href={`#/tickets/${event.id}`}>
          Choose tickets
        </a>
      </div>
    );
  }

  const groups = {};
  if (cart.ga) groups.pit = { n: cart.ga, seats: [] };
  for (const s of seats) {
    groups[s.sec.cat] ??= { n: 0, seats: [] };
    groups[s.sec.cat].n++;
    groups[s.sec.cat].seats.push(s);
  }
  const subtotal = Object.entries(groups).reduce((n, [c, g]) => n + g.n * priceFor(c, event), 0);
  const { fee, gst, total } = feesFor(subtotal);
  const valid = form.name.trim().length > 1 && /^\S+@\S+\.\S+$/.test(form.email);
  const gate = cart.ga ? gateFor(venue, venue.sectionById.get('PIT')) : gateFor(venue, seats[0]?.sec);

  const confirm = (e) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    const booking = {
      id: newBookingId(),
      eventId: event.id,
      mode: event.mode,
      seats: cart.seats,
      ga: cart.ga,
      gate,
      lines: Object.entries(groups).map(([c, g]) => ({
        cat: c,
        n: g.n,
        price: priceFor(c, event),
        seats: g.seats.map((s) => ({
          id: s.id,
          section: s.sec.name,
          block: s.sec.id,
          stand: s.sec.stand,
          row: s.rowLabel,
          num: s.num,
        })),
      })),
      subtotal,
      fee,
      gst,
      total,
      pay,
      name: form.name.trim(),
      email: form.email.trim(),
      createdAt: new Date().toISOString(),
    };
    // A short "processing" beat, then the confetti.
    setTimeout(() => {
      saveBooking(booking);
      clearCart();
      go(`/ticket/${booking.id}?new`);
    }, 900);
  };

  return (
    <Shell tab="explore" bare>
      <div className="checkout-page">
        <PageHead title="Checkout" back={cart.ga || !seats.length ? `#/tickets/${event.id}` : `#/book/${event.id}`} />
        <div className="mini-event">
          <EventImage event={event} className="thumb" />
          <div>
            <b>{event.title}</b>
            <span className="muted small">
              {formatDate(event.date)} · {formatTime(event.date)}
            </span>
            <span className="muted small">
              <Icon name="door" size={12} /> BrainADZ Arena · enter by {gate}
            </span>
          </div>
        </div>

        <div className="summary-card">
          <h2>Your tickets</h2>
          {Object.entries(groups).map(([c, g]) => (
            <div key={c} className="sum-line">
              <div>
                <span className="dot" style={{ background: CATEGORIES[c].color }} />
                <b>
                  {CATEGORIES[c].name} × {g.n}
                </b>
                <div className="seat-tags">
                  {c === 'pit' ? (
                    <span className="seat-tag">Standing</span>
                  ) : (
                    g.seats.map((s) => (
                      <span key={s.id} className="seat-tag">
                        {s.sec.id} · {s.rowLabel}
                        {s.num}
                      </span>
                    ))
                  )}
                </div>
              </div>
              <span>{inr(g.n * priceFor(c, event))}</span>
            </div>
          ))}
          <div className="sum-line muted">
            <span>Convenience fee</span>
            <span>{inr(fee)}</span>
          </div>
          <div className="sum-line muted">
            <span>GST on fee (18%)</span>
            <span>{inr(gst)}</span>
          </div>
          <div className="sum-line total">
            <b>Total</b>
            <b>{inr(total)}</b>
          </div>
          {!cart.ga && (
            <a className="link" href={`#/book/${event.id}`}>
              <Icon name="cube" size={14} /> See or change the seats in 3D
            </a>
          )}
        </div>

        <form className="summary-card" onSubmit={confirm}>
          <h2>Tickets go to</h2>
          <label className="field">
            Full name
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              autoComplete="name"
              required
            />
          </label>
          <label className="field">
            Email
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              autoComplete="email"
              required
            />
          </label>
          <h2>Pay with</h2>
          <div className="pay-options" role="radiogroup" aria-label="Payment method">
            {PAY.map((p) => (
              <button
                type="button"
                key={p.id}
                role="radio"
                aria-checked={pay === p.id}
                className={`pay ${pay === p.id ? 'on' : ''}`}
                onClick={() => setPay(p.id)}
              >
                <span>{p.emoji}</span>
                {p.label}
              </button>
            ))}
          </div>
          <div className="demo-note">
            🧪 Demo: no payment is taken and nothing is sent. The booking is saved in this browser and
            its seats show as sold next time.
          </div>
          <div className="sticky-cta in-form">
            <button className="btn primary big full" disabled={!valid || busy}>
              {busy ? (
                <>
                  <span className="spinner small" /> Processing…
                </>
              ) : (
                `Pay ${inr(total)}`
              )}
            </button>
          </div>
        </form>
      </div>
    </Shell>
  );
}
