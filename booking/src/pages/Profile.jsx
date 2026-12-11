// The demo profile: a name, saved events and a reset button.

import { useState } from 'react';
import { EVENTS } from '../data/events.js';
import { getProfile, listBookings, resetDemo, saveProfile } from '../lib/store.js';
import { EventRow, Shell, useFavs } from '../components/common.jsx';
import { go } from '../App.jsx';

export default function Profile() {
  const [name, setName] = useState(getProfile().name || '');
  const [saved, setSaved] = useState(false);
  const favs = useFavs();
  const bookings = listBookings();
  const tickets = bookings.reduce((n, b) => n + (b.ga || b.seats.length), 0);
  return (
    <Shell tab="profile">
      <div className="profile-page">
        <div className="profile-card">
          <span className="avatar big">{(name || 'G')[0].toUpperCase()}</span>
          <h1>{name || 'Guest'}</h1>
          <p className="muted small">EventBook demo account · New Delhi</p>
          <div className="stats">
            <div>
              <b>{bookings.length}</b>
              <span>Bookings</span>
            </div>
            <div>
              <b>{tickets}</b>
              <span>Tickets</span>
            </div>
            <div>
              <b>{favs.length}</b>
              <span>Saved</span>
            </div>
          </div>
        </div>

        <form
          className="summary-card"
          onSubmit={(e) => {
            e.preventDefault();
            saveProfile({ name: name.trim() });
            setSaved(true);
            setTimeout(() => setSaved(false), 1500);
          }}
        >
          <label className="field">
            Your first name
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} />
          </label>
          <button className="btn primary full">{saved ? 'Saved ✓' : 'Save'}</button>
        </form>

        <section>
          <h2>Saved events ❤️</h2>
          {favs.length ? (
            <div className="rows-list">
              {EVENTS.filter((e) => favs.includes(e.id)).map((e) => (
                <EventRow key={e.id} event={e} />
              ))}
            </div>
          ) : (
            <p className="muted">Tap the heart on an event to save it here.</p>
          )}
        </section>

        <button
          className="btn ghost full danger"
          onClick={() => {
            if (window.confirm('Clear your demo bookings, saved events and name?')) {
              resetDemo();
              go('/welcome');
            }
          }}
        >
          Reset demo data
        </button>
      </div>
    </Shell>
  );
}
