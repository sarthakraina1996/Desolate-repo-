import { useEffect, useState } from 'react';
import { eventById } from './data/events.js';
import { getProfile, loadCart, saveCart } from './lib/store.js';
import Welcome from './pages/Welcome.jsx';
import Home from './pages/Home.jsx';
import Explore from './pages/Explore.jsx';
import EventPage from './pages/EventPage.jsx';
import Tickets from './pages/Tickets.jsx';
import BookingPage from './pages/BookingPage.jsx';
import Checkout from './pages/Checkout.jsx';
import Confirmation from './pages/Confirmation.jsx';
import MyBookings from './pages/MyBookings.jsx';
import Profile from './pages/Profile.jsx';
import Arena from './pages/Arena.jsx';

// A tiny hash router:
// #/welcome, #/, #/explore, #/event/:id, #/tickets/:id, #/book/:id,
// #/checkout, #/ticket/:id, #/bookings, #/profile, #/arena
function useHash() {
  const [hash, setHash] = useState(() => window.location.hash || '#/');
  useEffect(() => {
    const on = () => setHash(window.location.hash || '#/');
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash;
}

export const go = (path) => {
  window.location.hash = path;
};

export default function App() {
  const hash = useHash();
  const [cart, setCartState] = useState(loadCart);
  const [welcomed, setWelcomed] = useState(() => getProfile().welcomed);
  const setCart = (c) => {
    setCartState(c);
    saveCart(c);
  };

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [hash.split('?')[0]]);

  const [path, query = ''] = hash.slice(1).split('?');
  const params = new URLSearchParams(query);
  const parts = path.split('/').filter(Boolean);
  const event = eventById(parts[1]);
  const cartFor = (ev) =>
    cart?.eventId === ev.id ? cart : { eventId: ev.id, cat: null, qty: 0, seats: [], ga: 0 };

  // First visit: the welcome screen.
  if (parts[0] === 'welcome' || (!parts.length && !welcomed)) {
    return (
      <Welcome
        onDone={() => {
          setWelcomed(true);
          go('/');
        }}
      />
    );
  }
  if (parts[0] === 'event' && event) return <EventPage event={event} />;
  if (parts[0] === 'tickets' && event) {
    return (
      <Tickets
        key={event.id}
        event={event}
        cart={cartFor(event)}
        setCart={setCart}
        area={params.get('area')}
      />
    );
  }
  if (parts[0] === 'book' && event) {
    return (
      <BookingPage
        key={event.id}
        event={event}
        cart={cartFor(event)}
        setCart={setCart}
        preview={params.get('seat')}
      />
    );
  }
  if (parts[0] === 'checkout' && cart?.eventId) {
    return <Checkout event={eventById(cart.eventId)} cart={cart} setCart={setCart} />;
  }
  if (parts[0] === 'ticket') return <Confirmation id={parts[1]} fresh={params.has('new')} />;
  if (parts[0] === 'bookings') return <MyBookings />;
  if (parts[0] === 'profile') return <Profile />;
  if (parts[0] === 'arena') return <Arena />;
  if (parts[0] === 'explore') return <Explore query={params.get('q') || ''} genre={params.get('g') || 'all'} />;
  return <Home />;
}
