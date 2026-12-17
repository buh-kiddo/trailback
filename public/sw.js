/*
 * Trailback service worker (web version only; the Android app ships its files).
 *
 * App files (same origin): network first, falling back to cache, so updates
 * arrive immediately when online and the app still opens with no signal.
 *
 * Map data is NOT handled here: the app caches it itself
 * (src/services/maps/mapCache.ts), which also works inside the Android app.
 * This worker must never delete those caches.
 *
 * Bump CACHE_VERSION to discard old app-file caches after a breaking change.
 */
const CACHE_VERSION = 'v5';
const APP_CACHE = `trailback-app-${CACHE_VERSION}`;
/** Caches this worker owns: current and older app caches, and the old tile cache from v0.2. */
const OWNED = /^trailback-(app|tiles)-/;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(APP_CACHE).then((cache) => cache.addAll(['./', './index.html'])));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => OWNED.test(k) && k !== APP_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) event.respondWith(networkFirst(request));
});

async function networkFirst(request) {
  const cache = await caches.open(APP_CACHE);
  try {
    // The page itself is checked with the server every time (the browser may otherwise reuse
    // GitHub Pages' copy for 10 minutes); its scripts have content hashes in their names.
    const isPage = request.mode === 'navigate' || new URL(request.url).pathname.endsWith('/index.html');
    const response = await fetch(request, isPage ? { cache: 'no-cache' } : undefined);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    return (await cache.match(request)) || (await cache.match('./index.html')) || Response.error();
  }
}
