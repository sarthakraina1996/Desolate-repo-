import { CATEGORIES, CATEGORY_ORDER, inr, priceFor } from '../lib/venue.js';

export function TopNav({ children }) {
  return (
    <header className="topnav">
      <a href="#/" className="brand">
        <span className="brand-mark">B</span>
        <span>
          BrainADZ <b>Live</b>
        </span>
      </a>
      <nav>
        {children}
        <a href="#/bookings" className="navlink">
          My bookings
        </a>
      </nav>
    </header>
  );
}

// Poster art for an event, drawn with CSS from the event's two colours.
export function EventArt({ event, big = false, className = '' }) {
  const [a, b] = event.colors;
  return (
    <div
      className={`art ${big ? 'art-big' : ''} ${className}`}
      style={{ '--a': a, '--b': b }}
      aria-label={`${event.artist}: ${event.title}`}
    >
      <div className="art-glow" />
      <div className="art-beams" />
      <div className="art-text">
        <span className="art-genre">{event.genre}</span>
        <span className="art-artist">{event.artist}</span>
        <span className="art-title">{event.title}</span>
      </div>
    </div>
  );
}

export function QuantityPicker({ event, qty, onPick, onClose }) {
  return (
    <div className="modal-back" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-label="How many tickets"
        onClick={(e) => e.stopPropagation()}
      >
        <h2>How many tickets?</h2>
        <p className="muted">You can choose up to 10. Seats are picked side by side.</p>
        <div className="qty-grid">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <button key={n} className={`qty ${n === qty ? 'on' : ''}`} onClick={() => onPick(n)}>
              {n}
            </button>
          ))}
        </div>
        <div className="qty-prices">
          {CATEGORY_ORDER.map((c) => (
            <div key={c}>
              <i style={{ background: CATEGORIES[c].color }} />
              <span>{CATEGORIES[c].name}</span>
              <b>{inr(priceFor(c, event))}</b>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
