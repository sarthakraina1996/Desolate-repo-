import { useState } from 'react';
import { EVENTS, formatDate, formatTime } from '../data/events.js';
import { inr, priceFor } from '../lib/venue.js';
import { EventArt, TopNav } from '../components/common.jsx';

const GENRES = ['All', ...new Set(EVENTS.map((e) => e.genre))];

export default function Home() {
  const [genre, setGenre] = useState('All');
  const featured = EVENTS[0];
  const list = EVENTS.filter((e) => genre === 'All' || e.genre === genre);
  return (
    <div className="page">
      <TopNav />
      <section className="hero">
        <EventArt event={featured} big />
        <div className="hero-copy">
          <span className="pill">Featured · JLN Stadium, New Delhi</span>
          <h1>{featured.title}</h1>
          <p className="lead">{featured.tagline}</p>
          <p className="muted">
            {formatDate(featured.date)} · {formatTime(featured.date)} · from{' '}
            {inr(priceFor('bronze', featured))}
          </p>
          <div className="row gap">
            <a className="btn primary" href={`#/event/${featured.id}`}>
              Book tickets
            </a>
            <a className="btn ghost" href={`#/book/${featured.id}`}>
              Explore the stadium in 3D
            </a>
          </div>
        </div>
      </section>

      <section className="container">
        <div className="section-head">
          <h2>Upcoming at JLN Stadium</h2>
          <div className="chips">
            {GENRES.map((g) => (
              <button
                key={g}
                className={`chip ${g === genre ? 'on' : ''}`}
                onClick={() => setGenre(g)}
              >
                {g}
              </button>
            ))}
          </div>
        </div>
        <div className="grid">
          {list.map((e) => (
            <a key={e.id} className="card" href={`#/event/${e.id}`}>
              <EventArt event={e} />
              <div className="card-body">
                <div className="card-date">{formatDate(e.date)}</div>
                <h3>{e.title}</h3>
                <div className="muted">{e.artist}</div>
                <div className="card-foot">
                  <span>from {inr(priceFor('bronze', e))}</span>
                  <span className="btn small primary">Book</span>
                </div>
              </div>
            </a>
          ))}
        </div>
      </section>

      <section className="container how">
        <h2>Pick your seat like you're already there</h2>
        <div className="how-grid">
          <div>
            <b>1 · Choose a show</b>
            <p className="muted">Every event shows its date, line-up and prices by stand.</p>
          </div>
          <div>
            <b>2 · Fly through the stadium</b>
            <p className="muted">
              Turn the 3D stadium, tap a block, and glide down to the seats. Prefer a flat map?
              Switch to 2D.
            </p>
          </div>
          <div>
            <b>3 · See the view, see the price</b>
            <p className="muted">
              Tap a seat to see the stage from it, with the price for all your tickets.
            </p>
          </div>
        </div>
      </section>
      <Footer />
    </div>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      Demo app by BrainADZ Live. Artists and events are fictional; no payment is taken. Stadium
      modelled in Blender on Jawaharlal Nehru Stadium, New Delhi, in a simplified concert layout.
    </footer>
  );
}
