// Booking confirmed: the ticket with its QR code, and what to do next.

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { eventById, formatDate, formatTime } from '../data/events.js';
import { CATEGORIES, inr } from '../lib/venue.js';
import { getBooking } from '../lib/store.js';
import { Confetti, EventImage, Icon, PageHead, Shell } from '../components/common.jsx';

function icsFor(booking, event) {
  const start = new Date(event.date);
  const hours = parseFloat(event.duration) || 4;
  const end = new Date(start.getTime() + hours * 3600e3);
  const fmt = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const seats = booking.lines
    .map((l) => (l.cat === 'pit' ? `Fan Pit x${l.n}` : l.seats.map((s) => `${s.block} ${s.row}${s.num}`).join(', ')))
    .join('; ');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//EventBook demo//EN',
    'BEGIN:VEVENT',
    `UID:${booking.id}@eventbook.demo`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${event.title}`,
    `LOCATION:BrainADZ Arena\\, New Delhi (${booking.gate || 'Gate 1'})`,
    `DESCRIPTION:Booking ${booking.id} · ${seats}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export default function Confirmation({ id, fresh }) {
  const booking = getBooking(id);
  const event = booking && eventById(booking.eventId);
  const [qr, setQr] = useState(null);
  useEffect(() => {
    if (booking) {
      QRCode.toDataURL(`${booking.id}|${booking.eventId}|${booking.seats.join(',') || 'GA' + booking.ga}`, {
        margin: 1,
        width: 240,
        color: { dark: '#1d1b18', light: '#ffffff' },
      }).then(setQr, () => {});
    }
  }, [id]);

  if (!booking || !event) {
    return (
      <Shell tab="bookings">
        <div className="page center">
          <p>That booking isn't in this browser.</p>
          <a className="btn primary" href="#/bookings">
            My bookings
          </a>
        </div>
      </Shell>
    );
  }
  const addToCalendar = () => {
    const blob = new Blob([icsFor(booking, event)], { type: 'text/calendar' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${event.id}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const tickets = booking.ga || booking.seats.length;
  return (
    <Shell tab="bookings" bare={fresh}>
      <div className="confirm-page">
        {fresh ? (
          <>
            <Confetti />
            <div className="done-head">
              <div className="done-badge">
                <Icon name="check" size={40} stroke={3} />
              </div>
              <h1>Booking Confirmed! 🎉</h1>
              <p className="muted">Your tickets are ready. See you at the arena!</p>
            </div>
          </>
        ) : (
          <PageHead title="Your Ticket" back="#/bookings" />
        )}

        <div className={`ticket ${fresh ? 'pop' : ''}`}>
          <EventImage event={event} className="ticket-top">
            <div className="ticket-title">
              <span className="chip-tag light">{event.tag}</span>
              <b>{event.title}</b>
              <span>{event.artist}</span>
            </div>
          </EventImage>
          <div className="ticket-grid">
            <div>
              <span className="muted tiny">Date</span>
              <b>{formatDate(event.date, { year: undefined })}</b>
            </div>
            <div>
              <span className="muted tiny">Time</span>
              <b>{formatTime(event.date)}</b>
            </div>
            <div>
              <span className="muted tiny">Venue</span>
              <b>BrainADZ Arena</b>
            </div>
            <div>
              <span className="muted tiny">Entry</span>
              <b>{booking.gate || 'Gate 1'}</b>
            </div>
          </div>
          <div className="ticket-seats">
            {booking.lines.map((l) => (
              <div key={l.cat} className="seat-line">
                <span className="dot" style={{ background: CATEGORIES[l.cat]?.color }} />
                <b>
                  {CATEGORIES[l.cat]?.name} × {l.n}
                </b>
                <div className="seat-tags">
                  {l.cat === 'pit' ? (
                    <span className="seat-tag">Standing</span>
                  ) : (
                    l.seats.map((s) => (
                      <span key={s.id} className="seat-tag">
                        {s.block} · Row {s.row} · {s.num}
                      </span>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="ticket-tear" />
          <div className="ticket-qr">
            {qr ? <img src={qr} alt={`QR code for booking ${booking.id}`} /> : <div className="qr-wait" />}
            <div>
              <span className="muted tiny">Booking ID</span>
              <b className="mono">{booking.id}</b>
              <span className="muted tiny">
                {tickets} ticket{tickets > 1 ? 's' : ''} · {inr(booking.total)} paid (demo)
              </span>
              <span className="muted tiny">For {booking.name}</span>
            </div>
          </div>
        </div>

        <div className="confirm-actions">
          {booking.seats.length > 0 && (
            <a className="btn primary big full" href={`#/book/${event.id}?seat=${booking.id}`}>
              <Icon name="cube" size={18} /> View my seats in 3D
            </a>
          )}
          <button className="btn outline big full" onClick={addToCalendar}>
            <Icon name="calendar" size={18} /> Add to Calendar
          </button>
          {fresh && (
            <a className="btn ghost full" href="#/bookings">
              All my tickets
            </a>
          )}
        </div>
      </div>
    </Shell>
  );
}
