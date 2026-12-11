// Book Tickets: choose an area and how many, see the order summary, then
// pick the seats in 3D or take the best available.

import { useEffect, useMemo, useState } from 'react';
import { formatDate, formatTime } from '../data/events.js';
import {
  CATEGORIES,
  availabilityFor,
  bestAvailable,
  categoriesFor,
  categoryStats,
  feesFor,
  inr,
  loadVenue,
  priceFor,
} from '../lib/venue.js';
import { EventImage, Icon, PageHead, Shell, Stepper, Toast, areaRender } from '../components/common.jsx';
import { go } from '../App.jsx';

export default function Tickets({ event, cart, setCart, area }) {
  const [venue, setVenue] = useState(null);
  const [toast, setToast] = useState(null);
  useEffect(() => {
    loadVenue(event.mode).then(setVenue, () => {});
  }, [event.mode]);
  const avail = useMemo(() => venue && availabilityFor(venue, event), [venue, event]);
  const stats = useMemo(() => venue && avail && categoryStats(venue, avail), [venue, avail]);

  const cats = categoriesFor(event.mode);
  const initial = cart.cat && cart.qty ? cart : area && cats.includes(area) ? { cat: area, qty: 2 } : { cat: null, qty: 0 };
  const [cat, setCat] = useState(initial.cat);
  const [qty, setQty] = useState(initial.qty);

  const flash = (m) => {
    setToast(m);
    clearTimeout(flash.t);
    flash.t = setTimeout(() => setToast(null), 2200);
  };

  const change = (c, n) => {
    if (c !== cat && n > 0 && cat && qty) flash(`Switched to ${CATEGORIES[c].name} ✨`);
    const left = stats?.[c]?.left ?? 10;
    if (n > left) return flash(`Only ${left} left in ${CATEGORIES[c].name}`);
    setCat(n ? c : null);
    setQty(n);
  };

  const price = cat ? priceFor(cat, event) : 0;
  const subtotal = price * qty;
  const { fee, gst, total } = feesFor(subtotal);
  const ready = cat && qty > 0;

  const save = (extra) => setCart({ eventId: event.id, cat, qty, seats: [], ga: 0, ...extra });

  const pickIn3D = () => {
    save({});
    go(`/book/${event.id}`);
  };
  const bestSeats = () => {
    if (cat === 'pit') {
      if (avail.gaLeft < qty) return flash('Not enough standing tickets left');
      save({ ga: qty });
      return go('/checkout');
    }
    const ids = bestAvailable(venue, avail, cat, qty);
    if (!ids) return flash(`No ${qty} seats together in ${CATEGORIES[cat].name}. Try fewer or pick in 3D.`);
    save({ seats: ids });
    go('/checkout');
  };

  return (
    <Shell tab="explore" bare>
      <div className="tickets-page">
        <PageHead title="Book Tickets" back={`#/event/${event.id}`} />
        <div className="mini-event">
          <EventImage event={event} className="thumb" />
          <div>
            <b>{event.title}</b>
            <span className="muted small">
              {formatDate(event.date)} · {formatTime(event.date)}
            </span>
            <span className="muted small">
              <Icon name="pin" size={12} /> BrainADZ Arena, New Delhi
            </span>
          </div>
        </div>

        <h2>Select Tickets</h2>
        <div className="area-list">
          {cats.map((c) => {
            const info = CATEGORIES[c];
            const n = c === cat ? qty : 0;
            const left = stats?.[c]?.left;
            const low = left !== undefined && left < 400;
            return (
              <div key={c} className={`area-row ${n ? 'on' : ''}`} style={{ '--c': info.color }}>
                <span className="area-thumb" style={{ backgroundImage: `url(${areaRender(c, event.mode)})` }}>
                  <em>{info.emoji}</em>
                </span>
                <div className="area-info">
                  <b>{info.name}</b>
                  <span className="muted small">{info.note}</span>
                  <span className="area-price">
                    {inr(priceFor(c, event))}
                    {left !== undefined && (
                      <em className={low ? 'low' : ''}>
                        {left === 0 ? 'Sold out' : low ? `Only ${left} left!` : `${left.toLocaleString('en-IN')} left`}
                      </em>
                    )}
                  </span>
                </div>
                <Stepper
                  value={n}
                  onChange={(v) => change(c, v)}
                  max={Math.min(10, left ?? 10)}
                  label={`${info.name} tickets`}
                />
              </div>
            );
          })}
        </div>

        <div className="summary-card">
          <h2>Order Summary</h2>
          {ready ? (
            <>
              <div className="sum-line">
                <span>
                  {CATEGORIES[cat].name} × {qty}
                </span>
                <span>{inr(subtotal)}</span>
              </div>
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
            </>
          ) : (
            <p className="muted">Tap + on an area to add tickets. Up to 10 per booking. 🎟️</p>
          )}
        </div>

        <div className="sticky-cta">
          {cat === 'pit' ? (
            <button className="btn primary big full" disabled={!ready || !venue} onClick={bestSeats}>
              Continue to Pay · {inr(total)}
            </button>
          ) : (
            <>
              <button className="btn outline big" disabled={!ready || !venue} onClick={bestSeats}>
                <Icon name="bolt" size={18} /> Best available
              </button>
              <button className="btn primary big grow" disabled={!ready} onClick={pickIn3D}>
                <Icon name="cube" size={18} /> Pick seats in 3D
              </button>
            </>
          )}
        </div>
        <Toast>{toast}</Toast>
      </div>
    </Shell>
  );
}
