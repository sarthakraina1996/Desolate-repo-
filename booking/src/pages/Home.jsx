// Home: a greeting, search, categories, trending events and what's next.

import { useState } from 'react';
import { EVENTS, GENRES, MODE_INFO } from '../data/events.js';
import { EventCard, EventRow, Icon, Shell, render, useProfile } from '../components/common.jsx';
import { go } from '../App.jsx';

export default function Home() {
  const { name } = useProfile();
  const [q, setQ] = useState('');
  const trending = EVENTS.filter((e) => e.trending);
  const upcoming = [...EVENTS].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <Shell tab="home">
      <div className="home">
        <div className="hello">
          <a href="#/profile" className="avatar" aria-label="Profile">
            {(name || 'G')[0].toUpperCase()}
          </a>
          <div>
            <h1>Hi {name || 'there'} 👋</h1>
            <p className="muted">Find your next experience</p>
          </div>
          <button className="round-btn bell" aria-label="Notifications" onClick={() => go('/bookings')}>
            <Icon name="bell" size={20} />
            <i className="dot" />
          </button>
        </div>

        <form
          className="search"
          onSubmit={(e) => {
            e.preventDefault();
            go(`/explore?q=${encodeURIComponent(q)}`);
          }}
        >
          <Icon name="search" size={20} />
          <input
            placeholder="Search events, artists, teams…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search events"
          />
          <button className="search-go" aria-label="Search">
            <Icon name="next" size={18} stroke={2.6} />
          </button>
        </form>

        <div className="cat-tiles">
          {GENRES.filter((g) => g.id !== 'all').map((g, i) => (
            <a key={g.id} href={`#/explore?g=${g.id}`} className="cat-tile" style={{ '--i': i }}>
              <span className="tile-icon">{g.emoji}</span>
              <span>{g.label}</span>
            </a>
          ))}
        </div>

        <section>
          <div className="sec-head">
            <h2>Trending Events 🔥</h2>
            <a href="#/explore">See all</a>
          </div>
          <div className="carousel">
            {trending.map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </div>
        </section>

        <a href="#/arena" className="arena-promo">
          <div className="promo-copy">
            <span className="chip-tag light">New · Built in Blender</span>
            <h2>Step inside the BrainADZ Arena</h2>
            <p>57,000 seats, 48 glass suites, an open roof and a stage that turns into a pitch.</p>
            <span className="btn small white">
              Take the tour <Icon name="next" size={14} stroke={2.6} />
            </span>
          </div>
          <div className="promo-pics">
            {Object.entries(MODE_INFO).map(([m, info]) => (
              <span key={m} style={{ backgroundImage: `url(${render(info.render)})` }}>
                <em>
                  {info.emoji} {info.label}
                </em>
              </span>
            ))}
          </div>
        </a>

        <section>
          <div className="sec-head">
            <h2>Upcoming Near You</h2>
            <a href="#/explore">See all</a>
          </div>
          <div className="rows-list">
            {upcoming.slice(0, 5).map((e) => (
              <EventRow key={e.id} event={e} />
            ))}
          </div>
        </section>
      </div>
    </Shell>
  );
}
