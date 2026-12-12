// Shared bits: icons, the app shell (top bar on desktop, tab bar on
// phones), event cards, the stepper, sheets and confetti.

import { useEffect, useState } from 'react';
import { dayMonth, formatDate, formatTime, heroFor, MODE_INFO } from '../data/events.js';
import { CATEGORIES, fromPrice, inr } from '../lib/venue.js';
import { getFavs, getProfile, toggleFav } from '../lib/store.js';

const PATHS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  explore: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm3.5 5.5-2 5-5 2 2-5z',
  ticket:
    'M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4zm10-2v12',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9a8 8 0 0 1 16 0',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zm4 3a2 2 0 0 0 4 0',
  heart:
    'M12 20s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9z',
  share: 'M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M12 3v12M7 8l5-5 5 5',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  calendar: 'M4 6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v14H4zM4 10h16M8 3v4M16 3v4',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l3 2',
  pin: 'M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11zm0-9a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7',
  cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zm0 9 8-4.5M12 12 4 7.5M12 12v9',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zm0 0v14m6-12v14',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  close: 'M6 6l12 12M18 6 6 18',
  seat: 'M6 4h12v8H6zM4 12h16v3H4zM6 15v5m12-5v5',
  sparkle: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
  door: 'M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17M3 21h18M14 12h1',
};

export function Icon({ name, size = 20, stroke = 2, fill = 'none', className = '' }) {
  return (
    <svg
      className={`icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill}
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

const TABS = [
  { id: 'home', href: '#/', label: 'Home', icon: 'home' },
  { id: 'explore', href: '#/explore', label: 'Explore', icon: 'explore' },
  { id: 'bookings', href: '#/bookings', label: 'Bookings', icon: 'ticket' },
  { id: 'profile', href: '#/profile', label: 'Profile', icon: 'user' },
];

export function Brand() {
  return (
    <a href="#/" className="brand" aria-label="EventBook home">
      <span className="brand-mark">
        <Icon name="ticket" size={18} stroke={2.4} />
      </span>
      <span>EventBook</span>
    </a>
  );
}

// The page frame: a top bar on wide screens, a tab bar at the bottom on phones.
export function Shell({ tab, children, bare = false }) {
  return (
    <div className={`shell ${bare ? 'bare' : ''}`}>
      <header className="topbar">
        <Brand />
        <nav className="top-tabs">
          {TABS.map((t) => (
            <a key={t.id} href={t.href} className={tab === t.id ? 'on' : ''}>
              {t.label}
            </a>
          ))}
          <a href="#/arena" className={`arena-link ${tab === 'arena' ? 'on' : ''}`}>
            🏟️ The Arena
          </a>
        </nav>
      </header>
      <main className="shell-main">{children}</main>
      {!bare && (
        <nav className="tabbar" aria-label="Main">
          {TABS.map((t) => (
            <a key={t.id} href={t.href} className={tab === t.id ? 'on' : ''}>
              <Icon name={t.icon} size={22} fill={tab === t.id && t.id !== 'explore' ? 'currentColor' : 'none'} />
              <span>{t.label}</span>
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}

export function useFavs() {
  const [favs, setFavs] = useState(getFavs);
  useEffect(() => {
    const on = () => setFavs(getFavs());
    window.addEventListener('bzl-favs', on);
    return () => window.removeEventListener('bzl-favs', on);
  }, []);
  return favs;
}

export function useProfile() {
  return getProfile();
}

export function HeartButton({ id, className = '' }) {
  const favs = useFavs();
  const on = favs.includes(id);
  return (
    <button
      className={`heart ${on ? 'on' : ''} ${className}`}
      aria-label={on ? 'Remove from saved' : 'Save event'}
      aria-pressed={on}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleFav(id);
      }}
    >
      <Icon name="heart" size={18} fill={on ? 'currentColor' : 'none'} />
    </button>
  );
}

// The picture for an event: a Blender render of the arena in the event's
// layout, washed in the event's colours, with its emoji as a sticker.
export function EventImage({ event, className = '', children, render, big = false }) {
  const [a, b] = event.colors;
  return (
    <div
      className={`ev-img ${className}`}
      style={{ '--a': a, '--b': b, backgroundImage: `url(${render || heroFor(event, big)})` }}
    >
      <div className="ev-wash" />
      <span className="ev-sticker" aria-hidden="true">
        {event.emoji}
      </span>
      {children}
    </div>
  );
}

export function DateBadge({ iso }) {
  const { day, month } = dayMonth(iso);
  return (
    <span className="date-badge">
      <b>{day}</b>
      <span>{month}</span>
    </span>
  );
}

export function EventCard({ event, wide = false }) {
  return (
    <a href={`#/event/${event.id}`} className={`ev-card ${wide ? 'wide' : ''}`}>
      <EventImage event={event}>
        <DateBadge iso={event.date} />
        <HeartButton id={event.id} />
      </EventImage>
      <div className="ev-body">
        <span className="chip-tag" style={{ '--c': event.colors[0] }}>
          {MODE_INFO[event.mode].emoji} {event.tag}
        </span>
        <h3>{event.title}</h3>
        <div className="ev-meta">
          <Icon name="pin" size={14} /> BrainADZ Arena, New Delhi
        </div>
        <div className="ev-foot">
          <span className="from">
            From <b>{inr(fromPrice(event))}</b>
          </span>
          <span className="go-btn" aria-hidden="true">
            <Icon name="next" size={16} stroke={2.6} />
          </span>
        </div>
      </div>
    </a>
  );
}

export function EventRow({ event }) {
  return (
    <a href={`#/event/${event.id}`} className="ev-row">
      <EventImage event={event} className="thumb" />
      <div className="ev-row-body">
        <span className="muted small">
          {formatDate(event.date, { year: undefined })} · {formatTime(event.date)}
        </span>
        <b>{event.title}</b>
        <span className="muted small">
          <Icon name="pin" size={12} /> BrainADZ Arena
        </span>
      </div>
      <div className="ev-row-end">
        <span className="price-pill">{inr(fromPrice(event))}</span>
        <HeartButton id={event.id} className="small" />
      </div>
    </a>
  );
}

export function Stepper({ value, onChange, min = 0, max = 10, label }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label={`Fewer ${label}`}
      >
        <Icon name="minus" size={16} stroke={2.6} />
      </button>
      <b aria-live="polite">{value}</b>
      <button
        className="plus"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label={`More ${label}`}
      >
        <Icon name="plus" size={16} stroke={2.6} />
      </button>
    </div>
  );
}

export function PageHead({ title, back, right }) {
  return (
    <div className="page-head">
      <a className="round-btn" href={back} aria-label="Back">
        <Icon name="back" size={20} stroke={2.4} />
      </a>
      <h1>{title}</h1>
      <div className="page-head-right">{right}</div>
    </div>
  );
}

export function Sheet({ children, onClose, label }) {
  useEffect(() => {
    const on = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onClose]);
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={label} onClick={(e) => e.stopPropagation()}>
        <span className="sheet-grip" />
        {children}
      </div>
    </div>
  );
}

// A burst of confetti, in CSS.
export function Confetti({ count = 60 }) {
  const colors = ['#d2451e', '#f7c544', '#2f855a', '#3b78c3', '#e0457b', '#1d1b18'];
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i
          key={i}
          style={{
            '--x': `${(i * 37) % 100}%`,
            '--d': `${(i % 7) * 0.12}s`,
            '--r': `${(i * 53) % 360}deg`,
            '--dx': `${((i * 29) % 80) - 40}px`,
            background: colors[i % colors.length],
          }}
        />
      ))}
    </div>
  );
}

export function Toast({ children }) {
  return children ? <div className="toast">{children}</div> : null;
}

export const render = (name, big = false) => `venue/renders/${big ? '' : 'sm/'}${name}.jpg`;

// The rendered view from an area: the concert views show the stage, the
// sports ones the field in that layout.
export const areaRender = (cat, mode, big = false) =>
  render(mode === 'concert' ? CATEGORIES[cat].render : `${CATEGORIES[cat].render}-${mode}`, big);
