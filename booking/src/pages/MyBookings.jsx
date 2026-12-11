import { eventById, formatDate } from '../data/events.js';
import { inr } from '../lib/venue.js';
import { listBookings } from '../lib/store.js';
import { EventArt, TopNav } from '../components/common.jsx';

export default function MyBookings() {
  const bookings = listBookings().filter((b) => eventById(b.eventId));
  return (
    <div className="page">
      <TopNav />
      <div className="container narrow">
        <h1>My bookings</h1>
        {bookings.length === 0 && (
          <p className="muted">
            No bookings in this browser yet. <a href="#/">Find a show</a>.
          </p>
        )}
        <div className="booking-list">
          {bookings.map((b) => {
            const e = eventById(b.eventId);
            const n = b.ga || b.seats.length;
            return (
              <a key={b.id} className="booking-item" href={`#/ticket/${b.id}`}>
                <EventArt event={e} />
                <div>
                  <b>{e.title}</b>
                  <div className="muted small">
                    {formatDate(e.date)} · {n} ticket{n > 1 ? 's' : ''} · {inr(b.total)}
                  </div>
                  <div className="muted small">{b.id}</div>
                </div>
              </a>
            );
          })}
        </div>
      </div>
    </div>
  );
}
