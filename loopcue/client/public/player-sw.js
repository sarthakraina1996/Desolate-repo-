// Service worker for the display player: keeps the player app itself available offline.
// Content files are stored by the player in Cache Storage and never pass through here.
const SHELL = 'lcp-shell-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(['/player']))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('lcp-shell-') && k !== SHELL)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (
    e.request.method !== 'GET' ||
    url.origin !== location.origin ||
    url.pathname.startsWith('/api/')
  )
    return;
  // Built files are content-hashed: cache first.
  if (url.pathname.startsWith('/assets/') || url.pathname === '/icon.svg') {
    e.respondWith(
      caches.match(e.request).then(
        (hit) =>
          hit ||
          fetch(e.request).then((res) => {
            if (res.ok) caches.open(SHELL).then((c) => c.put(e.request, res.clone()));
            return res;
          }),
      ),
    );
    return;
  }
  // The player page: network first, saved copy when offline.
  if (e.request.mode === 'navigate' && url.pathname.startsWith('/player')) {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          if (res.ok) caches.open(SHELL).then((c) => c.put('/player', res.clone()));
          return res;
        })
        .catch(() => caches.match('/player')),
    );
  }
});
