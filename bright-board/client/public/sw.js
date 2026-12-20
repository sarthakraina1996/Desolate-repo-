// Bright Board service worker: precaches the built app so it opens offline after one visit.
// API calls are never cached: identity and permissions always come from the server.
const SHELL = ['/', '/favicon.svg', '/manifest.webmanifest', '/icons/br-192.png', '/icons/br-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const res = await fetch('/precache.json', { cache: 'no-store' });
    const { version, files } = await res.json();
    const cache = await caches.open(`bb-${version}`);
    await cache.addAll([...new Set([...SHELL, ...files])]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const res = await fetch('/precache.json', { cache: 'no-store' }).catch(() => null);
    const current = res ? `bb-${(await res.json()).version}` : null;
    for (const k of await caches.keys()) if (k.startsWith('bb-') && current && k !== current) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Pages: network first so updates arrive; the cached shell when offline.
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(async () => (await caches.match('/')) || Response.error()));
    return;
  }
  // Hashed assets: cache first.
  event.respondWith(caches.match(event.request).then((hit) => hit || fetch(event.request)));
});
