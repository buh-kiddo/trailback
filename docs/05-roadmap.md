# 5. Roadmap

Ordered by value to users.

## Done in v0.3

- ~~Native app for background tracking~~: Android app via Capacitor ([ADR 0009](decisions/0009-native-android-app-with-capacitor.md)).
- ~~Offline maps~~: per-trip download ([ADR 0007](decisions/0007-vector-maps-with-offline-download.md)).
- ~~Snap to roads~~ ([ADR 0008](decisions/0008-snap-to-roads-with-osrm.md)).

## Done in v0.4

- ~~GPS smoothing~~ and a steadier off-route warning ([ADR 0010](decisions/0010-gps-smoothing.md)).

## Done in v0.5

- ~~Vibration on turns~~ (left = 2 pulses, right = 3).
- ~~Swipeable bottom panel~~.

## Done in v0.6

- ~~Automatic stop suggestions~~.
- ~~Photos and notes on stops~~ ([ADR 0011](decisions/0011-photos-in-indexeddb.md)).

## Done in v0.7

- ~~Directions back to the path~~ when off route (which side, distance, dashed line).
- ~~Compass mode~~: the map turns with you.
- ~~IndexedDB storage~~ for trips ([ADR 0012](decisions/0012-trips-in-indexeddb.md)).

## Done in v0.8

- ~~Share a trip~~ as a link ([ADR 0013](decisions/0013-share-trips-as-self-contained-links.md)), receive it, and follow it from the start.
- Open GPX files from other apps.

## Next

- **Release signing** and a Google Play listing (private key in GitHub Secrets).
- **iPhone app** (needs a Mac and an Apple developer account; the code is ready for `npx cap add ios`).

- **Road directions back to the path** when far from it (a routing service such as OSRM), instead of a straight-line pointer.
- **Backups with photos** (a .zip with the trip data and images), now that everything is in IndexedDB.
- **Driving awareness:** flag stretches where the reverse direction may be one-way, using OpenStreetMap road tags.
- **Trip editing:** trim the start and end, rename or move stops, delete GPS spikes.
- **Open share links straight in the Android app** (Android App Links). Needs a site we control at the root of a domain to host `assetlinks.json`; today links open in the browser, and the app has *Paste a shared link*.
- **Photos in shared trips**, via a file (a .zip) rather than a link.
- **Automated UI tests** (Playwright) for the record → return flow in CI, using the simulated location source.

## Ideas to validate first

- Turn-by-turn instructions read from street names (reverse geocoding)
