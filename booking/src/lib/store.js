// Bookings made in this browser (kept in localStorage, so they show as sold
// next time) and the booking in progress (sessionStorage).

const BOOKINGS = 'bzl.bookings.v1';
const CART = 'bzl.cart.v1';

function read(storage, key, fallback) {
  try {
    const v = storage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
}

function write(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or storage full: the app still works for this visit.
  }
}

export function listBookings() {
  return read(localStorage, BOOKINGS, []);
}

export function getBooking(id) {
  return listBookings().find((b) => b.id === id) || null;
}

export function saveBooking(booking) {
  write(localStorage, BOOKINGS, [booking, ...listBookings()]);
}

export function bookedSeatIds(eventId) {
  return listBookings()
    .filter((b) => b.eventId === eventId)
    .flatMap((b) => b.seats);
}

export function bookedGaCount(eventId) {
  return listBookings()
    .filter((b) => b.eventId === eventId)
    .reduce((n, b) => n + (b.ga || 0), 0);
}

export function loadCart() {
  return read(sessionStorage, CART, null);
}

export function saveCart(cart) {
  write(sessionStorage, CART, cart);
}

export function clearCart() {
  try {
    sessionStorage.removeItem(CART);
  } catch {
    // ignore
  }
}

export function newBookingId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = 'BZL-';
  for (let i = 0; i < 8; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}
