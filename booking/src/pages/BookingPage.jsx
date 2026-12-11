// Choosing seats: the 3D stadium (or the flat map), the price categories,
// the view from the chosen seat and the running total.

import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDate, formatTime } from '../data/events.js';
import {
  CATEGORIES,
  CATEGORY_ORDER,
  availabilityFor,
  bestSectionFor,
  categoryStats,
  inr,
  loadVenue,
  pickSeats,
  priceFor,
  sectionLeft,
  seatLabel,
  shortSeatLabel,
} from '../lib/venue.js';
import { getBooking } from '../lib/store.js';
import { StadiumScene } from '../three/StadiumScene.js';
import SeatMap2D from '../components/SeatMap2D.jsx';
import { QuantityPicker } from '../components/common.jsx';
import { go } from '../App.jsx';

export default function BookingPage({ event, cart, setCart, preview }) {
  const ticket = preview ? getBooking(preview) : null; // looking at a booked ticket's seats
  const [venue, setVenue] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('3d');
  const [askQty, setAskQty] = useState(!cart.qty && !ticket);
  const [view, setView] = useState({ mode: 'intro', payload: null });
  const [hover, setHover] = useState(null);
  const [focusCat, setFocusCat] = useState(null);
  const [section2D, setSection2D] = useState(null);
  const [toast, setToast] = useState(null);
  const holder = useRef(null);
  const sceneRef = useRef(null);
  const handlers = useRef({});
  const toastTimer = useRef(null);

  useEffect(() => {
    loadVenue().then(setVenue, setError);
  }, []);

  const avail = useMemo(() => venue && availabilityFor(venue, event), [venue, event]);
  const stats = useMemo(() => venue && avail && categoryStats(venue, avail), [venue, avail]);
  const selectedIds = ticket ? ticket.seats : cart.seats;
  const selectedSeats = venue ? selectedIds.map((id) => venue.byId.get(id)).filter(Boolean) : [];

  const flash = (msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2800);
  };

  // Latest handlers for the 3D scene's callbacks (the scene is created once).
  handlers.current.seat = (seat) => {
    if (ticket) {
      if (mode === '3d') sceneRef.current?.flyToSeat(seat);
      return;
    }
    if (seat.sec.closed) return flash('This block is behind the stage, so it is not on sale.');
    if (avail.sold.has(seat.id) && !cart.seats.includes(seat.id)) {
      return flash(`${shortSeatLabel(seat)} is sold. Coloured seats are free.`);
    }
    if (!cart.qty) return setAskQty(true);
    const next = pickSeats(seat, cart.qty, cart.seats, avail.sold);
    setCart({ ...cart, seats: next, ga: 0 });
    if (next.includes(seat.id)) {
      if (mode === '3d') sceneRef.current?.flyToSeat(seat);
      if (next.length < cart.qty)
        flash(`Pick ${cart.qty - next.length} more seat${cart.qty - next.length > 1 ? 's' : ''}.`);
    }
  };
  handlers.current.ga = () => {
    if (ticket) return;
    if (!cart.qty) return setAskQty(true);
    if (avail.gaLeft < cart.qty) return flash('Not enough standing tickets left for your group.');
    setCart({ ...cart, seats: [], ga: cart.qty });
    if (mode === '3d') sceneRef.current?.flyToPit();
  };

  // The 3D scene lives as long as this page.
  useEffect(() => {
    if (!venue || !holder.current) return undefined;
    const sc = new StadiumScene(holder.current, {
      venue,
      event,
      onHover: (target, px) => setHover(target ? { target, px } : null),
      onSeatClick: (s) => handlers.current.seat(s),
      onGaClick: () => handlers.current.ga(),
      onView: (m, payload) => setView({ mode: m, payload }),
      onReady: () => setLoading(false),
      onError: (e) => setError(e),
    });
    sceneRef.current = sc;
    return () => {
      sc.dispose();
      sceneRef.current = null;
    };
  }, [venue, event]);

  useEffect(() => {
    if (!avail) return;
    sceneRef.current?.setState({
      sold: avail.sold,
      selected: selectedIds,
      ga: cart.ga > 0,
      focusCat,
    });
  }, [avail, selectedIds.join(','), cart.ga, focusCat, loading]);

  useEffect(() => {
    sceneRef.current?.setPaused(mode !== '3d');
  }, [mode]);

  // Showing a booked ticket: after the fly-in, glide to its first seat.
  const previewed = useRef(false);
  useEffect(() => {
    if (ticket && !previewed.current && view.mode === 'overview' && selectedSeats[0]) {
      previewed.current = true;
      sceneRef.current?.flyToSeat(selectedSeats[0]);
    }
  }, [view.mode, ticket, selectedSeats.length]);

  const chooseCategory = (c) => {
    const next = focusCat === c ? null : c;
    setFocusCat(next);
    if (!next) return;
    const sec = bestSectionFor(venue, avail, c);
    if (!sec) return;
    if (mode === '3d') sceneRef.current?.flyToSection(sec);
    else if (sec.kind !== 'ga') setSection2D(sec);
  };

  const changeQty = (n) => {
    setAskQty(false);
    setCart({ ...cart, qty: n, seats: cart.seats.slice(0, n), ga: cart.ga ? n : 0 });
  };

  const lines = cart.ga
    ? [
        {
          key: 'ga',
          label: `Fan Pit (standing) × ${cart.ga}`,
          price: priceFor('pit', event) * cart.ga,
        },
      ]
    : selectedSeats.map((s) => ({
        key: s.id,
        label: shortSeatLabel(s),
        price: priceFor(s.sec.cat, event),
        seat: s,
      }));
  const subtotal = lines.reduce((n, l) => n + l.price, 0);
  const count = cart.ga || selectedSeats.length;
  const complete = cart.qty > 0 && count === cart.qty;

  if (error) {
    return (
      <div className="page center">
        <p>Sorry, the stadium could not be loaded. {String(error.message || error)}</p>
        <a className="btn" href="#/">
          Back to events
        </a>
      </div>
    );
  }

  return (
    <div className="booking">
      <header className="book-top">
        <button
          className="icon-btn"
          onClick={() => go(ticket ? `/ticket/${ticket.id}` : `/event/${event.id}`)}
          aria-label="Back"
        >
          ←
        </button>
        <div className="book-title">
          <b>{event.title}</b>
          <span className="muted small">
            {formatDate(event.date)} · {formatTime(event.date)} · JLN Stadium
          </span>
        </div>
        <div className="seg" role="tablist" aria-label="View">
          <button className={mode === '3d' ? 'on' : ''} onClick={() => setMode('3d')}>
            3D
          </button>
          <button className={mode === '2d' ? 'on' : ''} onClick={() => setMode('2d')}>
            2D
          </button>
        </div>
        {!ticket && (
          <button className="qty-chip" onClick={() => setAskQty(true)}>
            {cart.qty || '–'} ticket{cart.qty === 1 ? '' : 's'} ✎
          </button>
        )}
      </header>

      {!ticket && (
        <aside className="cats">
          <div className="cats-title">Prices</div>
          {CATEGORY_ORDER.map((c) => {
            const st = stats?.[c];
            return (
              <button
                key={c}
                className={`cat ${focusCat === c ? 'on' : ''}`}
                style={{ '--c': CATEGORIES[c].color }}
                onClick={() => chooseCategory(c)}
                title={CATEGORIES[c].note}
              >
                <i />
                <span className="cat-name">{CATEGORIES[c].name}</span>
                <b>{inr(priceFor(c, event))}</b>
                <span className="cat-left">
                  {st ? `${st.left.toLocaleString('en-IN')} left` : ''}
                </span>
              </button>
            );
          })}
        </aside>
      )}

      <main className="stage-area">
        <div
          ref={holder}
          className="three-holder"
          style={{ display: mode === '3d' ? 'block' : 'none' }}
        />
        {mode === '3d' && loading && (
          <div className="loading">
            <div className="spinner" />
            Building the stadium…
          </div>
        )}
        {mode === '3d' && !loading && (
          <ViewBanner
            {...{ view, event, avail, sceneRef, ticket }}
            gaChosen={cart.ga > 0}
            onChooseGa={() => handlers.current.ga()}
          />
        )}
        {mode === '3d' && hover && hover.px && (
          <Tooltip hover={hover} event={event} avail={avail} selected={selectedIds} />
        )}
        {mode === '2d' && venue && avail && (
          <SeatMap2D
            venue={venue}
            avail={avail}
            event={event}
            selected={selectedIds}
            ga={cart.ga}
            focusCat={focusCat}
            section={section2D}
            setSection={setSection2D}
            onSeat={(s) => handlers.current.seat(s)}
            onGa={() => handlers.current.ga()}
            onSeeView={
              selectedSeats.length
                ? () => {
                    setMode('3d');
                    setTimeout(() => sceneRef.current?.flyToSeat(selectedSeats[0]), 50);
                  }
                : null
            }
          />
        )}
        {toast && <div className="toast">{toast}</div>}
      </main>

      {ticket ? (
        <footer className="summary">
          <div className="sum-left">
            <div className="muted small">Booking {ticket.id}</div>
            <div className="sum-seats">
              {selectedSeats.map((s) => (
                <button
                  key={s.id}
                  className="seat-chip"
                  onClick={() => sceneRef.current?.flyToSeat(s)}
                >
                  {shortSeatLabel(s)}
                </button>
              ))}
              {ticket.ga > 0 && <span className="seat-chip">Fan Pit × {ticket.ga}</span>}
            </div>
          </div>
          <a className="btn primary" href={`#/ticket/${ticket.id}`}>
            Back to ticket
          </a>
        </footer>
      ) : (
        <footer className="summary">
          <div className="sum-left">
            {count === 0 ? (
              <div className="muted">
                {cart.qty
                  ? `Tap ${cart.qty === 1 ? 'a seat' : `a seat to pick ${cart.qty} side by side`}, or the fan pit for standing.`
                  : 'Choose how many tickets first.'}
              </div>
            ) : (
              <>
                <div className="muted small">
                  {count} of {cart.qty} selected
                  {!complete ? ` · pick ${cart.qty - count} more` : ''}
                </div>
                <div className="sum-seats">
                  {lines.map((l) => (
                    <button
                      key={l.key}
                      className="seat-chip"
                      onClick={() =>
                        l.seat
                          ? mode === '3d' && sceneRef.current?.flyToSeat(l.seat)
                          : sceneRef.current?.flyToPit()
                      }
                      title="See the view from here"
                    >
                      {l.label} · {inr(l.price)}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          <div className="sum-right">
            <div className="total">
              <span className="muted small">Total</span>
              <b>{inr(subtotal)}</b>
            </div>
            <button className="btn primary" disabled={!complete} onClick={() => go('/checkout')}>
              {complete ? `Book ${count} ticket${count > 1 ? 's' : ''}` : 'Select seats'}
            </button>
          </div>
        </footer>
      )}

      {askQty && (
        <QuantityPicker
          event={event}
          qty={cart.qty}
          onPick={changeQty}
          onClose={() => (cart.qty ? setAskQty(false) : changeQty(2))}
        />
      )}
    </div>
  );
}

function ViewBanner({ view, event, avail, sceneRef, ticket, gaChosen, onChooseGa }) {
  const sc = sceneRef.current;
  const { mode, payload } = view;
  if (mode === 'seat' && payload === 'PIT') {
    return (
      <div className="view-banner">
        <div>
          <span className="muted small">View from</span>
          <b>Fan Pit (standing)</b>
          <span className="cat-tag" style={{ '--c': CATEGORIES.pit.color }}>
            {inr(priceFor('pit', event))} · {avail.gaLeft.toLocaleString('en-IN')} left
          </span>
        </div>
        <div className="row gap-s">
          {!ticket && !gaChosen && (
            <button className="btn small primary" onClick={onChooseGa}>
              Stand here
            </button>
          )}
          <button className="btn small" onClick={() => sc?.flyToOverview()}>
            ← Stadium
          </button>
        </div>
      </div>
    );
  }
  if (mode === 'seat' && payload) {
    const cat = CATEGORIES[payload.sec.cat];
    return (
      <div className="view-banner">
        <div>
          <span className="muted small">View from your seat</span>
          <b>{seatLabel(payload)}</b>
          <span className="cat-tag" style={{ '--c': cat.color }}>
            {cat.name} · {inr(priceFor(payload.sec.cat, event))}
          </span>
        </div>
        <div className="row gap-s">
          <button className="btn small ghost" onClick={() => sc?.flyToSection(payload.sec)}>
            Block
          </button>
          <button className="btn small" onClick={() => sc?.flyToOverview()}>
            ← Stadium
          </button>
        </div>
        <div className="drag-hint">Drag to look around</div>
      </div>
    );
  }
  if (mode === 'section' && payload) {
    const cat = CATEGORIES[payload.cat];
    return (
      <div className="view-banner">
        <div>
          <b>{payload.name}</b>
          <span className="cat-tag" style={{ '--c': cat.color }}>
            {cat.name} · {inr(priceFor(payload.cat, event))}
          </span>
          <span className="muted small">
            {sectionLeft(payload, avail).toLocaleString('en-IN')} seats left · tap a seat
          </span>
        </div>
        <button className="btn small" onClick={() => sc?.flyToOverview()}>
          ← Stadium
        </button>
      </div>
    );
  }
  if (mode === 'overview') {
    return (
      <div className="hint">
        {ticket
          ? 'Your seats are marked in green.'
          : 'Tap a seat to choose it · drag to turn · scroll or pinch to zoom'}
      </div>
    );
  }
  return null;
}

function Tooltip({ hover, event, avail, selected }) {
  const { target, px } = hover;
  let body;
  if (target === 'PIT') {
    body = (
      <>
        <b>Fan Pit · standing</b>
        <span>
          {inr(priceFor('pit', event))} · {avail.gaLeft.toLocaleString('en-IN')} left
        </span>
      </>
    );
  } else {
    const sec = target.sec;
    const sold = avail.sold.has(target.id) && !selected.includes(target.id);
    body = (
      <>
        <b>
          {sec.name} · Row {target.rowLabel} · Seat {target.num}
        </b>
        <span style={{ color: sec.closed || sold ? undefined : CATEGORIES[sec.cat].color }}>
          {sec.closed
            ? 'Not on sale (behind the stage)'
            : sold
              ? 'Sold'
              : `${CATEGORIES[sec.cat].name} · ${inr(priceFor(sec.cat, event))}`}
        </span>
      </>
    );
  }
  return (
    <div className="tooltip" style={{ left: px[0] + 14, top: px[1] + 14 }}>
      {body}
    </div>
  );
}
