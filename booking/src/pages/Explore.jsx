// Explore: search and filter every event.

import { useState } from 'react';
import { EVENTS, GENRES } from '../data/events.js';
import { EventCard, Icon, Shell } from '../components/common.jsx';

export default function Explore({ query, genre }) {
  const [q, setQ] = useState(query);
  const [g, setG] = useState(GENRES.some((x) => x.id === genre) ? genre : 'all');
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = EVENTS.filter((e) => g === 'all' || e.genre === g).filter((e) => {
    const text = `${e.title} ${e.artist} ${e.tag} ${e.genre}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  return (
    <Shell tab="explore">
      <div className="explore">
        <h1>Explore</h1>
        <div className="search">
          <Icon name="search" size={20} />
          <input
            placeholder="Search events, artists, teams…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search events"
            autoFocus={Boolean(query)}
          />
          {q && (
            <button className="search-go ghost" onClick={() => setQ('')} aria-label="Clear search">
              <Icon name="close" size={16} stroke={2.6} />
            </button>
          )}
        </div>
        <div className="chips" role="tablist" aria-label="Categories">
          {GENRES.map((x) => (
            <button
              key={x.id}
              className={`chip ${g === x.id ? 'on' : ''}`}
              onClick={() => setG(x.id)}
              role="tab"
              aria-selected={g === x.id}
            >
              {x.emoji} {x.label}
            </button>
          ))}
        </div>
        <p className="muted small">
          {list.length} event{list.length === 1 ? '' : 's'} at the BrainADZ Arena
        </p>
        {list.length ? (
          <div className="grid-cards">
            {list.map((e) => (
              <EventCard key={e.id} event={e} wide />
            ))}
          </div>
        ) : (
          <div className="empty">
            <span>🔍</span>
            <b>Nothing matches “{q}”</b>
            <p className="muted">Try an artist, a team or a category.</p>
          </div>
        )}
      </div>
    </Shell>
  );
}
