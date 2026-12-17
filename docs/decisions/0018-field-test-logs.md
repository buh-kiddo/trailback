# 0018. Field-test logs: every GPS reading, exportable and replayable

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

Three field tests so far have been diagnosed from screenshots and the saved trip line. The saved line is smoothed, thinned and snapped to roads, so it can't show:
- what the phone actually reported, reading by reading, with its accuracy;
- when the app noticed something (off route, a turn) and what it said.

Every fix so far was checked against *simulated* GPS built to resemble the trip.

## Decision

- **Record raw readings** (time, position, accuracy, and the phone's speed and heading when it gives them) for every recording and every guided trip. Also record events:
  - prompts spoken, with the distance along the route;
  - leaving and rejoining the route;
  - re-routes, stops marked, mode changes;
  - GPS errors, a repeated one noted once.
- **Store** them in IndexedDB (new `logs` store, database version 3), keyed by trip id, separate from trips like photos (ADR 0011).
  - A running session is saved every 30 readings, so closing the tab loses little.
  - At most 12 sessions per trip and 14,400 readings (4 hours) per session.
  - Deleted with the trip. Logs of recordings that were never saved are removed at start-up.
- **Export** from the trip menu ("Export field-test log") as JSON (`trailback-field-log/1`).
  - On phones with a share sheet for files (iPhone, Android Chrome) it opens the sheet, so it can go straight to WhatsApp or email. Otherwise it downloads.
  - The file includes the trip's line, stops and planned way back, so it replays without the trip.
- **Replay**: `npm run replay -- file.json` runs the logged readings through the same guidance code the app uses, and prints what was said in the field next to what the current code says.
  - To make that exact, the per-reading guidance step moved from the `useReturnNavigation` hook into `domain/guideSession.ts`, which both use.

## Consequences

- Field tests become reproducible: a reported problem can be replayed exactly, then fixed and checked against the same readings.
- Logs hold real locations. They stay on the phone until the user exports them, and are never committed to the repository (tests use relative shapes only).
- A 1-hour drive is about 250 KB of log, small next to the map tiles kept offline.
