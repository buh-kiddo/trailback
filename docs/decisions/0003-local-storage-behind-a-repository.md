# 0003. localStorage behind a repository interface

- **Status:** Superseded by [0012](0012-trips-in-indexeddb.md) (the repository interface stays; the store behind it changed)
- **Date:** 2026-12-16

## Context

Trips must persist on the phone between visits, and a recording in progress must survive the app being closed. There is no account system or server in v0.1.

## Decision

Store trips as JSON in **localStorage**, accessed only through `TripRepository` (`src/services/storage/tripRepository.ts`).

- Keys are versioned (`trailback.trips.v1`) and each trip carries `schemaVersion`, so formats can be migrated.
- Everything read back is validated (`isTrip`); corrupt or foreign data is skipped rather than crashing the app.
- If localStorage is unavailable (some private-browsing modes), an in-memory store is used for the session.

## Consequences

- Simple and synchronous; no extra dependency.
- Capacity is about 5 MB per site. A trip uses roughly 30 bytes per kept point, about 300 KB for a 50 km drive, so dozens of trips fit. When this becomes a limit, an IndexedDB implementation of the same interface replaces it with no UI changes.
- Data is per phone and per browser. *Backup / restore* covers moving it.
