import { useEffect, useMemo, useState } from 'react';
import { formatDate, formatTime } from '../data/events.js';
import {
  CATEGORIES,
  CATEGORY_ORDER,
  availabilityFor,
  categoryStats,
  inr,
  loadVenue,
  priceFor,
} from '../lib/venue.js';
import { EventArt, QuantityPicker, TopNav } from '../components/common.jsx';
import { Footer } from './Home.jsx';
import { go } from '../App.jsx';

export default function EventPage({ event, cart, setCart }) {
  const [venue, setVenue] = useState(null);
  const [askQty, setAskQty] = useState(false);
  useEffect(() => {
    loadVenue().then(setVenue, () => {});
  }, []);
  const stats = useMemo(
    () => venue && categoryStats(venue, availabilityFor(venue, event)),
    [venue, event],
  );
  const qty = cart?.eventId === event.id ? cart.qty : 0;

  const start = (n) => {
    setCart({ eventId: event.id, qty: n, seats: [], ga: 0 });
    go(`/book/${event.id}`);
  };

  return (
    <div className="page">
      <TopNav />
      <section className="event-hero">
        <EventArt event={event} big />
        <div className="event-info">
          <span className="pill">{event.genre}</span>
          <h1>{event.title}</h1>
          <p className="lead">{event.artist}</p>
          <ul className="facts">
            <li>
              <b>{formatDate(event.date)}</b> · show at {formatTime(event.date)}, gates open{' '}
              {event.doors}
            </li>
            <li>JLN Stadium, Lodhi Road, New Delhi</li>
            <li>
              {event.duration} · {event.language} · {event.age}
            </li>
          </ul>
          <p>{event.description}</p>
          <div className="row gap">
            <button className="btn primary big" onClick={() => setAskQty(true)}>
              Book tickets
            </button>
            <span className="muted">from {inr(priceFor('bronze', event))}</span>
          </div>
        </div>
      </section>

      <section className="container two-col">
        <div>
          <h2>Tickets</h2>
          <div className="price-table">
            {CATEGORY_ORDER.map((c) => {
              const st = stats?.[c];
              const left = st ? st.left / st.total : 1;
              return (
                <div key={c} className="price-row">
                  <i style={{ background: CATEGORIES[c].color }} />
                  <div className="grow">
                    <b>{CATEGORIES[c].name}</b>
                    <div className="muted small">{CATEGORIES[c].note}</div>
                    <div className="bar">
                      <span
                        style={{
                          width: `${Math.max(3, left * 100)}%`,
                          background: CATEGORIES[c].color,
                        }}
                      />
                    </div>
                  </div>
                  <div className="right">
                    <b>{inr(priceFor(c, event))}</b>
                    <div className={`small ${left < 0.25 ? 'warn' : 'muted'}`}>
                      {st
                        ? left < 0.25
                          ? 'Filling fast'
                          : `${st.left.toLocaleString('en-IN')} left`
                        : ''}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div>
          <h2>The venue</h2>
          <div className="venue-card">
            <img
              src="venue/stadium-render.jpg"
              alt="The stadium in concert layout, rendered in Blender"
            />
            <div className="venue-body">
              <b>Jawaharlal Nehru Stadium</b>
              <div className="muted small">
                {venue ? venue.seatedCapacity.toLocaleString('en-IN') : '…'} numbered seats + 2,500
                standing in the fan pit. Stage at the west end; the blocks right behind it are not
                sold.
              </div>
              <button className="btn ghost small" onClick={() => setAskQty(true)}>
                Choose seats in 3D
              </button>
            </div>
          </div>
        </div>
      </section>
      <Footer />
      {askQty && (
        <QuantityPicker event={event} qty={qty} onPick={start} onClose={() => setAskQty(false)} />
      )}
    </div>
  );
}
