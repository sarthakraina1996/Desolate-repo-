import { useEffect, useState } from 'react';
import { eventById } from './data/events.js';
import { loadCart, saveCart } from './lib/store.js';
import Home from './pages/Home.jsx';
import EventPage from './pages/EventPage.jsx';
import BookingPage from './pages/BookingPage.jsx';
import Checkout from './pages/Checkout.jsx';
import Confirmation from './pages/Confirmation.jsx';
import MyBookings from './pages/MyBookings.jsx';

// A tiny hash router: #/, #/event/:id, #/book/:id, #/checkout, #/ticket/:id, #/bookings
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
  const setCart = (c) => {
    setCartState(c);
    saveCart(c);
  };

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [hash]);

  const [path, query = ''] = hash.slice(1).split('?');
  const params = new URLSearchParams(query);
  const parts = path.split('/').filter(Boolean);

  if (parts[0] === 'event' && eventById(parts[1])) {
    return <EventPage event={eventById(parts[1])} cart={cart} setCart={setCart} />;
  }
  if (parts[0] === 'book' && eventById(parts[1])) {
    const event = eventById(parts[1]);
    const c = cart?.eventId === event.id ? cart : { eventId: event.id, qty: 0, seats: [], ga: 0 };
    return (
      <BookingPage
        key={event.id}
        event={event}
        cart={c}
        setCart={setCart}
        preview={params.get('seat')}
      />
    );
  }
  if (parts[0] === 'checkout' && cart?.eventId) {
    return <Checkout event={eventById(cart.eventId)} cart={cart} setCart={setCart} />;
  }
  if (parts[0] === 'ticket') return <Confirmation id={parts[1]} />;
  if (parts[0] === 'bookings') return <MyBookings />;
  return <Home />;
}
