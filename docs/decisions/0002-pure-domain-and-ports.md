# 0002. Pure domain logic behind ports for location and storage

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

The valuable, error-prone part of the app is the geometry: filtering GPS noise, reversing and resampling the track, detecting turns, locating the user on the route, deciding when to speak. It has to be testable without a phone, and must survive changes of UI framework or platform.

## Decision

- All of that logic lives in `src/domain/` as **pure functions over plain data**. It does not import React or touch browser APIs. Recording state is immutable: each function returns a new value.
- The outside world is reached through two small interfaces ("ports"):
  - `LocationSource`: `start(handlers) → stop`. Implementations: browser Geolocation, and a simulator for demo mode.
  - `TripRepository`: list, save, remove, import, draft. Implementation: localStorage.
- React hooks (`useRecording`, `useReturnNavigation`) are the only place where these meet.

## Consequences

- The domain is covered by fast unit tests in plain Node ([0005](0005-node-test-runner.md)).
- Demo mode needed no special code paths: it is just another `LocationSource`.
- A native background-GPS source, or a different store, can be added without changing the logic or the screens.
- Slightly more files than putting everything in components, which is acceptable for the clarity it gives.
