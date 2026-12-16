# 5. Roadmap

Ordered by value to users.

## Next (v0.2): native app for background tracking

**Why:** browsers stop GPS for web pages when the screen locks. This is the main limitation of v0.1.

**How:** wrap the existing web app with **Capacitor** (Android and iOS projects generated from this codebase) and add a third `LocationSource` backed by a background-geolocation plugin. The domain logic, screens and storage interface stay as they are. That is the purpose of the `LocationSource` interface (see [ADR 0002](decisions/0002-pure-domain-and-ports.md)). Android can be tested by installing a debug APK; iOS needs a Mac and an Apple developer account.

## Then

- **IndexedDB storage** behind the same `TripRepository`, for very long trips and larger histories ([ADR 0003](decisions/0003-local-storage-behind-a-repository.md)).
- **Offline maps:** download map tiles for a trip's area when it is saved, so the way back shows the map with no signal (today only tiles already viewed are cached).
- **Smarter off-route help:** when far from the path, offer road directions back to the nearest point of it (a routing service such as OSRM or GraphHopper).
- **Driving awareness:** flag stretches where the reverse direction may be one-way, using OpenStreetMap road tags.
- **Trip editing:** trim the start and end, rename or move stops, delete GPS spikes.
- **Share a trip** as a link or file, so someone else can follow the same path.
- **Automated UI tests** (Playwright) for the record → return flow in CI, using the simulated location source.

## Ideas to validate first

- Automatic stop detection (stationary for more than N minutes)
- Photos attached to stops
- Turn-by-turn instructions read from street names (reverse geocoding)
