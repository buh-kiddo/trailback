/*
 * Trailback service worker.
 *
 * Strategy:
 *  - App files (same origin): network first, falling back to cache, so updates
 *    arrive immediately when online and the app still opens with no signal.
 *  - Map tiles (CARTO basemaps on OpenStreetMap data): cache first, keeping up to MAX_TILES, so areas
 *    you have already viewed still show when the connection drops on the way back.
 *
 * Bump CACHE_VERSION to discard old caches after a breaking change.
 */
const CACHE_VERSION = 'v2';
const APP_CACHE = `trailback-app-${CACHE_VERSION}`;
const TILE_CACHE = `trailback-tiles-${CACHE_VERSION}`;
const MAX_TILES = 1500;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(APP_CACHE).then((cache) => cache.addAll(['./', './index.html'])));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![APP_CACHE, TILE_CACHE].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.hostname.endsWith('basemaps.cartocdn.com') || url.hostname.endsWith('tile.openstreetmap.org')) {
    event.respondWith(cacheFirstTile(request));
  } else if (url.origin === self.location.origin) {
    event.respondWith(networkFirst(request));
  }
});

async function networkFirst(request) {
  const cache = await caches.open(APP_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    return (await cache.match(request)) || (await cache.match('./index.html')) || Response.error();
  }
}

async function cacheFirstTile(request) {
  const cache = await caches.open(TILE_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok || response.type === 'opaque') {
      await cache.put(request, response.clone());
      trimCache(cache);
    }
    return response;
  } catch {
    return Response.error();
  }
}

async function trimCache(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await cache.delete(keys[i]);
}
