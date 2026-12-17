# 0007. Vector maps from OpenFreeMap, with offline download per trip

- **Status:** Accepted (supersedes the tile choices in [0004](0004-leaflet-and-openstreetmap.md))
- **Date:** 2026-12-16

## Context

Users need the map on the way back even with no signal. The OpenStreetMap tile server used in v0.2.1 does not allow this: its usage policy forbids prefetching or "save area for later" features and blocks apps that do it. CARTO now requires an API key.

## Decision

- Draw the map with **MapLibre GL JS** (vector maps, GPU-rendered) instead of Leaflet.
- Use **OpenFreeMap** vector tiles and styles (*Positron* by day, *Dark* at night). They are free, need no key, and OpenFreeMap's terms explicitly allow offline downloads of **up to 3,000 tiles and 50 MB per download, at most 4 parallel requests, started by the user**.
- Every map request goes through a custom `tbmap://` protocol (`src/services/maps/mapCache.ts`):
  - tiles, fonts and icons come from the device cache first, then the network;
  - the style and tile index come from the network first, falling back to the cache when offline.
  This works in the browser and in the Android app alike, without a service worker.
- **Save map for offline use** (trip menu) downloads a corridor 400 m wide around the route at zooms 10–14 (vector tiles are drawn sharply at closer zooms), plus fonts and icons for both styles. The budget is 2,800 tiles and 48 MB, and the most detailed zoom levels are dropped first if a long trip would exceed it. Code: `src/domain/tiles.ts`, `src/services/maps/offlineMaps.ts`.

## Consequences

- Sharper maps that look the same on every screen, and a proper dark style.
- Offline maps work for any trip that fits the per-download limit; very long trips get fewer zoom levels.
- Areas viewed normally are also cached (up to 2,500 items, oldest dropped first), so a route seen on the way out often works offline on the way back even without saving.
- OpenFreeMap asks offline downloaders to send a unique User-Agent. Web browsers do not let pages set one; the Android app adds `Trailback/0.3` to its User-Agent (see `capacitor.config.ts`).
- MapLibre is larger than Leaflet (about 800 KB). It loads once and is then cached.
