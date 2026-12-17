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

## Next

- **Release signing** and a Google Play listing (private key in GitHub Secrets).
- **iPhone app** (needs a Mac and an Apple developer account; the code is ready for `npx cap add ios`).

- **IndexedDB storage** behind the same `TripRepository`, for very long trips and larger histories ([ADR 0003](decisions/0003-local-storage-behind-a-repository.md)).
- **Smarter off-route help:** when far from the path, offer road directions back to the nearest point of it (a routing service such as OSRM or GraphHopper).
- **Driving awareness:** flag stretches where the reverse direction may be one-way, using OpenStreetMap road tags.
- **Trip editing:** trim the start and end, rename or move stops, delete GPS spikes.
- **Share a trip** as a link or file, so someone else can follow the same path.
- **Automated UI tests** (Playwright) for the record → return flow in CI, using the simulated location source.

## Ideas to validate first

- Turn-by-turn instructions read from street names (reverse geocoding)
