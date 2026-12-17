# Architecture decision records

Each file records one significant technical decision: the context, what was decided, and what it costs. New decisions get the next number. A decision that is later changed is not edited; a new record supersedes it.

| # | Decision | Status |
|---|---|---|
| [0001](0001-installable-web-app-with-react-typescript-vite.md) | Installable web app with React, TypeScript and Vite | Accepted |
| [0002](0002-pure-domain-and-ports.md) | Pure domain logic behind ports for location and storage | Accepted |
| [0003](0003-local-storage-behind-a-repository.md) | localStorage behind a repository interface | Superseded by 0012 |
| [0004](0004-leaflet-and-openstreetmap.md) | Leaflet with OpenStreetMap tiles | Superseded by 0007 |
| [0005](0005-node-test-runner.md) | Node's built-in test runner for unit tests | Accepted |
| [0006](0006-github-pages-via-actions.md) | GitHub Actions and GitHub Pages for checks and hosting | Accepted |
| [0007](0007-vector-maps-with-offline-download.md) | Vector maps from OpenFreeMap, with offline download per trip | Accepted |
| [0008](0008-snap-to-roads-with-osrm.md) | Snap to roads with OSRM map matching | Accepted |
| [0009](0009-native-android-app-with-capacitor.md) | Native Android app with Capacitor, built by GitHub Actions | Accepted |
| [0010](0010-gps-smoothing.md) | GPS smoothing with a Kalman-style filter | Accepted |
| [0011](0011-photos-in-indexeddb.md) | Stop photos in IndexedDB, separate from trips | Accepted |
| [0012](0012-trips-in-indexeddb.md) | Trips in IndexedDB, read from memory, written in the background | Accepted |
| [0013](0013-share-trips-as-self-contained-links.md) | Share trips as self-contained links | Accepted |
| [0014](0014-street-names-from-map-matching.md) | Street names from the map-matching request | Accepted |
| [0015](0015-turn-timing-and-confirmation.md) | Turn timing: allow for lag, confirm turns before moving on | Accepted |
| [0016](0016-wayfinding-signage-design.md) | Visual design: wayfinding signage | Accepted |
| [0017](0017-legal-way-back-by-road.md) | A legal way back by road for vehicles; GPS gaps filled by road | Accepted |
| [0018](0018-field-test-logs.md) | Field-test logs: every GPS reading, exportable and replayable | Accepted |
| [0019](0019-re-routing-for-vehicles.md) | Re-routing for Drive and Ride | Accepted |
| [0020](0020-configurable-routing-server.md) | The routing server is a build setting | Accepted |
