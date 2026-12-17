# 0012. Trips in IndexedDB, read from memory, written in the background

- **Status:** Accepted (supersedes [0003](0003-local-storage-behind-a-repository.md); the `TripRepository` interface from 0003 stays)
- **Date:** 2026-12-17

## Context

Trips were stored as one JSON text in localStorage, which browsers limit to about 5 MB per site. A one-hour drive is roughly 300 points of about 80 bytes each, plus the snapped route; a long day's drive with a snapped route can pass 500 KB. That is room for only a handful of long trips before saving fails. Every save also rewrote all trips. Stop photos already live in IndexedDB ([0011](0011-photos-in-indexeddb.md)).

## Decision

- Keep trips in **IndexedDB** (same `trailback` database as the photos, now version 2): store `trips` with one record per trip id, and store `state` with the recording draft. Code: `services/storage/idb.ts`, `openTripRepository.ts`.
- **Keep the synchronous `TripRepository` interface.** IndexedDB is asynchronous, but the UI reads trips in many places and reading should be instant. `openTripRepository()` loads everything once before the first screen is drawn. `createCachedTripRepository` then answers reads from memory and writes changes in the background, in order, one record at a time. The recording draft (saved every few GPS points) is coalesced: only the newest is written. Failed writes are reported to the user through `onError`.
- **Move old data automatically:** on first start, trips and any draft in localStorage are copied into IndexedDB. They are removed from localStorage only after the copy has committed. If anything fails, the app keeps using localStorage as before.
- **Fallback:** if IndexedDB can't be opened (rare; some private modes), the localStorage repository is used.
- Ask the browser to keep the storage (`navigator.storage.persist()`), so it isn't cleared when the phone is low on space.

## Consequences

- Room for hundreds of trips. In Chrome on Android, IndexedDB can use a large share of free space.
- Saving one trip writes one record, not all of them.
- A write still in flight when the app is killed is lost. For a finished trip the write takes milliseconds after tapping Save. For the draft, at most the last few seconds of a recording are lost; recovery still works.
- Start-up waits for IndexedDB (typically well under 100 ms).
- The repository logic is tested against an in-memory backend (`cachedTripRepository.test.ts`). The IndexedDB parts, including moving old trips, are checked in the browser.
