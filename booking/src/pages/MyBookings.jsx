// Every booking made in this browser.

import { eventById, formatDate, formatTime } from '../data/events.js';
import { CATEGORIES } from '../lib/venue.js';
import { listBookings } from '../lib/store.js';
import { EventImage, Icon, Shell } from '../components/common.jsx';

export default function MyBookings() {
  const bookings = listBookings().filter((b) => eventById(b.eventId));
  return (
    <Shell tab="bookings">
      <div className="bookings-page">
        <h1>My Tickets 🎟️</h1>
        {bookings.length === 0 ? (
          <div className="empty">
            <span>🎫</span>
            <b>No tickets yet</b>
            <p className="muted">When you book, your tickets show up here.</p>
            <a className="btn primary" href="#/explore">
              Find an event
            </a>
          </div>
        ) : (
          <div className="rows-list">
            {bookings.map((b) => {
              const e = eventById(b.eventId);
              const n = b.ga || b.seats.length;
              return (
                <a key={b.id} href={`#/ticket/${b.id}`} className="ev-row booking-row">
                  <EventImage event={e} className="thumb" />
                  <div className="ev-row-body">
                    <span className="muted small">
                      {formatDate(e.date, { year: undefined })} · {formatTime(e.date)}
                    </span>
                    <b>{e.title}</b>
                    <span className="seat-tags">
                      {b.lines.map((l) => (
                        <span key={l.cat} className="seat-tag" style={{ '--c': CATEGORIES[l.cat]?.color }}>
                          {CATEGORIES[l.cat]?.short} × {l.n}
                        </span>
                      ))}
                      <span className="seat-tag">{b.gate || 'Gate 1'}</span>
                    </span>
                  </div>
                  <div className="ev-row-end">
                    <span className="price-pill">
                      {n} 🎟️
                    </span>
                    <Icon name="next" size={18} />
                  </div>
                </a>
              );
            })}
          </div>
        )}
      </div>
    </Shell>
  );
}
