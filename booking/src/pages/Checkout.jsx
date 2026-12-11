import { useEffect, useState } from 'react';
import { formatDate, formatTime } from '../data/events.js';
import { CATEGORIES, feesFor, inr, loadVenue, priceFor } from '../lib/venue.js';
import { clearCart, newBookingId, saveBooking } from '../lib/store.js';
import { EventArt, TopNav } from '../components/common.jsx';
import { go } from '../App.jsx';

export default function Checkout({ event, cart }) {
  const [venue, setVenue] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', phone: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    loadVenue().then(setVenue, () => {});
  }, []);

  if (!venue) return <div className="page center">Loading…</div>;
  const seats = cart.seats.map((id) => venue.byId.get(id)).filter(Boolean);
  const count = cart.ga || seats.length;
  if (!count) {
    return (
      <div className="page center">
        <p>No seats chosen yet.</p>
        <a className="btn primary" href={`#/book/${event.id}`}>
          Choose seats
        </a>
      </div>
    );
  }

  // Group the tickets by category for the summary.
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

  const confirm = (e) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    const booking = {
      id: newBookingId(),
      eventId: event.id,
      seats: cart.seats,
      ga: cart.ga,
      lines: Object.entries(groups).map(([c, g]) => ({
        cat: c,
        n: g.n,
        price: priceFor(c, event),
        seats: g.seats.map((s) => ({
          id: s.id,
          section: s.sec.name,
          stand: s.sec.stand,
          row: s.rowLabel,
          num: s.num,
        })),
      })),
      subtotal,
      fee,
      gst,
      total,
      name: form.name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      createdAt: new Date().toISOString(),
    };
    saveBooking(booking);
    clearCart();
    go(`/ticket/${booking.id}`);
  };

  return (
    <div className="page">
      <TopNav />
      <div className="container checkout">
        <a className="back" href={`#/book/${event.id}`}>
          ← Change seats
        </a>
        <div className="two-col">
          <div className="panel">
            <EventArt event={event} />
            <h2>{event.title}</h2>
            <div className="muted">
              {event.artist} · {formatDate(event.date)} · {formatTime(event.date)} · JLN Stadium,
              New Delhi
            </div>
            <div className="lines">
              {Object.entries(groups).map(([c, g]) => (
                <div key={c} className="line">
                  <div>
                    <i className="dot" style={{ background: CATEGORIES[c].color }} />
                    <b>
                      {CATEGORIES[c].name} × {g.n}
                    </b>
                    <div className="muted small">
                      {c === 'pit'
                        ? 'Standing, enter by Gate 1'
                        : g.seats.map((s) => `${s.sec.name} ${s.rowLabel}${s.num}`).join(', ')}
                    </div>
                  </div>
                  <span>{inr(g.n * priceFor(c, event))}</span>
                </div>
              ))}
              <div className="line sub">
                <span>Booking fee</span>
                <span>{inr(fee)}</span>
              </div>
              <div className="line sub">
                <span>GST on booking fee (18%)</span>
                <span>{inr(gst)}</span>
              </div>
              <div className="line total-line">
                <b>Total</b>
                <b>{inr(total)}</b>
              </div>
            </div>
          </div>
          <form className="panel" onSubmit={confirm}>
            <h2>Your details</h2>
            <p className="muted small">The e-tickets go to this name and email.</p>
            <label>
              Full name
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                autoComplete="name"
                required
              />
            </label>
            <label>
              Email
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                autoComplete="email"
                required
              />
            </label>
            <label>
              Mobile (optional)
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                autoComplete="tel"
              />
            </label>
            <div className="demo-note">
              Demo booking: no payment is taken and nothing is sent. The booking is saved in this
              browser and its seats show as sold next time.
            </div>
            <button className="btn primary big full" disabled={!valid || busy}>
              Confirm booking · {inr(total)}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
