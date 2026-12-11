// An event: the hero render, when and where, what's on, the areas you can
// sit in, and Book Now.

import { useState } from 'react';
import { formatDate, formatTime, MODE_INFO } from '../data/events.js';
import { CATEGORIES, categoriesFor, fromPrice, inr, priceFor } from '../lib/venue.js';
import { EventImage, HeartButton, Icon, Shell, Toast, areaRender } from '../components/common.jsx';
import { go } from '../App.jsx';

export default function EventPage({ event }) {
  const [more, setMore] = useState(false);
  const [toast, setToast] = useState(null);
  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: event.title, url });
      else {
        await navigator.clipboard.writeText(url);
        setToast('Link copied 🔗');
        setTimeout(() => setToast(null), 2000);
      }
    } catch {
      // cancelled
    }
  };
  return (
    <Shell tab="explore" bare>
      <div className="event-page">
        <EventImage event={event} className="hero" big>
          <div className="hero-bar">
            <a className="round-btn glass" href="#/" aria-label="Back">
              <Icon name="back" size={20} stroke={2.4} />
            </a>
            <div className="row gap-s">
              <button className="round-btn glass" onClick={share} aria-label="Share">
                <Icon name="share" size={18} stroke={2.2} />
              </button>
              <HeartButton id={event.id} className="round-btn glass" />
            </div>
          </div>
          <div className="hero-copy">
            <span className="chip-tag light">
              {MODE_INFO[event.mode].emoji} {event.tag}
            </span>
            <h1>{event.title}</h1>
            <p>{event.artist}</p>
          </div>
        </EventImage>

        <div className="event-body">
          <div className="info-card">
            <InfoRow icon="calendar" title={formatDate(event.date)} sub={`Doors open ${event.doors}`} />
            <InfoRow
              icon="clock"
              title={`${formatTime(event.date)} onwards`}
              sub={`${event.duration} · ${event.age}`}
            />
            <InfoRow
              icon="pin"
              title="BrainADZ Arena"
              sub="New Delhi · 11 gates · Metro: Arena Park"
              action={
                <a className="link" href={`#/book/${event.id}`}>
                  View in 3D
                </a>
              }
            />
          </div>

          <section>
            <h2>About Event</h2>
            <p className={`about ${more ? 'open' : ''}`}>
              {event.tagline} {event.description}
            </p>
            <button className="link" onClick={() => setMore(!more)}>
              {more ? 'Show less' : 'Read more'}
            </button>
          </section>

          <section>
            <h2>Event Highlights</h2>
            <div className="chips wrap">
              {event.highlights.map((h, i) => (
                <span key={h} className="chip soft" style={{ '--i': i }}>
                  {['🎶', '✨', '🎟️', '🍔', '🛍️', '🎆'][i % 6]} {h}
                </span>
              ))}
            </div>
          </section>

          <section>
            <div className="sec-head">
              <h2>Where you could sit</h2>
              <a href="#/arena">Arena guide</a>
            </div>
            <p className="muted small">
              Rendered views from each area, set up for {MODE_INFO[event.mode].label.toLowerCase()}.
            </p>
            <div className="carousel areas">
              {categoriesFor(event.mode).map((c) => {
                const cat = CATEGORIES[c];
                return (
                  <a
                    key={c}
                    href={`#/tickets/${event.id}?area=${c}`}
                    className="area-card"
                    style={{ '--c': cat.color }}
                  >
                    <span
                      className="area-pic"
                      style={{ backgroundImage: `url(${areaRender(c, event.mode)})` }}
                    >
                      <em>{cat.emoji}</em>
                    </span>
                    <b>{cat.name}</b>
                    <span className="muted small">{cat.note}</span>
                    <span className="price-pill">{inr(priceFor(c, event))}</span>
                  </a>
                );
              })}
            </div>
          </section>

          <section className="good-to-know">
            <h2>Good to know</h2>
            <ul>
              <li>🗣️ {event.language}</li>
              <li>🎒 Small bags only, no outside food</li>
              <li>♿ Step-free access at Gates 1, 6 and 9</li>
              <li>📱 E-tickets with a QR code, no printing</li>
            </ul>
          </section>
        </div>

        <div className="sticky-cta">
          <div>
            <span className="muted small">From</span>
            <b>{inr(fromPrice(event))}</b>
          </div>
          <button className="btn primary big" onClick={() => go(`/tickets/${event.id}`)}>
            Book Now
          </button>
        </div>
        <Toast>{toast}</Toast>
      </div>
    </Shell>
  );
}

function InfoRow({ icon, title, sub, action }) {
  return (
    <div className="info-row">
      <span className="info-icon">
        <Icon name={icon} size={20} />
      </span>
      <div>
        <b>{title}</b>
        <span className="muted small">{sub}</span>
      </div>
      {action}
    </div>
  );
}
