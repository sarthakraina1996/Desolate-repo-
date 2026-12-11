import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { eventById, formatDate, formatTime } from '../data/events.js';
import { CATEGORIES, inr } from '../lib/venue.js';
import { getBooking } from '../lib/store.js';
import { EventArt, TopNav } from '../components/common.jsx';

// Which gate is nearest each stand.
const GATES = {
  North: 'Gate 6',
  South: 'Gate 14',
  East: 'Gate 10',
  West: 'Gate 2',
  Floor: 'Gate 1',
};

export default function Confirmation({ id }) {
  const booking = getBooking(id);
  const event = booking && eventById(booking.eventId);
  const [qr, setQr] = useState(null);
  useEffect(() => {
    if (booking) {
      QRCode.toDataURL(
        `${booking.id}|${booking.eventId}|${booking.seats.join(',') || 'GA' + booking.ga}`,
        {
          margin: 1,
          width: 220,
          color: { dark: '#0b0712', light: '#ffffff' },
        },
      ).then(setQr, () => {});
    }
  }, [id]);

  if (!booking || !event) {
    return (
      <div className="page center">
        <p>That booking isn't in this browser.</p>
        <a className="btn" href="#/bookings">
          My bookings
        </a>
      </div>
    );
  }
  return (
    <div className="page">
      <TopNav />
      <div className="container narrow">
        <div className="done-head">
          <div className="tick">✓</div>
          <h1>You're going!</h1>
          <p className="muted">
            Booking {booking.id} is confirmed (demo). Show this ticket at the gate.
          </p>
        </div>
        <div className="ticket">
          <EventArt event={event} />
          <div className="ticket-body">
            <div>
              <h2>{event.title}</h2>
              <div className="muted">
                {event.artist} · {formatDate(event.date)} · {formatTime(event.date)} · gates{' '}
                {event.doors}
              </div>
              <div className="ticket-lines">
                {booking.lines.map((l) => (
                  <div key={l.cat} className="tline">
                    <i className="dot" style={{ background: CATEGORIES[l.cat].color }} />
                    <div>
                      <b>
                        {CATEGORIES[l.cat].name} × {l.n}
                      </b>
                      <div className="muted small">
                        {l.cat === 'pit'
                          ? `Standing · ${GATES.Floor}`
                          : `${l.seats.map((s) => `${s.section}, Row ${s.row}, Seat ${s.num}`).join(' · ')} · ${
                              GATES[l.seats[0]?.stand] || 'Gate 1'
                            }`}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="muted small">
                {booking.name} · {booking.email} · paid {inr(booking.total)} (incl. fees)
              </div>
            </div>
            <div className="qr">
              {qr && <img src={qr} alt={`QR code for booking ${booking.id}`} />}
            </div>
          </div>
        </div>
        <div className="row gap center-row">
          {booking.seats.length > 0 && (
            <a className="btn primary" href={`#/book/${event.id}?seat=${booking.id}`}>
              See the view from your seat
            </a>
          )}
          {window.self === window.top && (
            <button className="btn ghost" onClick={() => window.print()}>
              Print / save as PDF
            </button>
          )}
          <a className="btn ghost" href="#/">
            More events
          </a>
        </div>
      </div>
    </div>
  );
}
