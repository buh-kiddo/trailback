# Changelog

All notable changes to this project. Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [0.3.0] - 2026-12-16

### Added
- **Snap to roads.** Saved trips are matched to real streets and footpaths (OSRM map matching, FOSSGIS server) so the way back follows the roads instead of GPS drift. The travel mode (walking, cycling, driving) is detected from speed and can be changed. Unmatched sections keep the GPS line, and you can switch back to the raw line at any time.
- **Offline maps.** "Save map for offline use" downloads the map along a trip (400 m either side, zoom 10–14, within OpenFreeMap's 3,000-tile / 50 MB limit). Areas you have already viewed are also cached.
- **Android app.** Built with Capacitor; records with the screen locked using a background-location foreground service and notification. GitHub builds the APK on every push and publishes it as the "Trailback for Android (latest)" release.
- Trip cards show *On roads*, *Offline map* and progress tags; the trip menu is now a list.
- Tests for map matching, tile maths, the map cache and the matching client (52 tests).

### Changed
- Map engine: MapLibre GL JS with OpenFreeMap vector maps (Positron by day, Dark at night) replaces Leaflet and raster tiles.
- The service worker no longer handles map tiles and never deletes the app's map caches.

## [0.2.1] - 2026-12-16

### Fixed
- Map showed "API key required": CARTO tiles now need a key. Switched back to keyless OpenStreetMap tiles, restyled with CSS filters (softer by day, inverted dark map at night).
- Home screen showed "GPS off" with no way to switch it on. The chip is now a **Turn on GPS** button that shows your position and asks for permission up front.

### Added
- Step-by-step help when location is blocked or unavailable, worded for Android (Chrome) or iPhone (Safari), on the home screen and while recording or navigating.

## [0.2.0] - 2026-12-16

### Changed
- New visual design: full-screen map with floating frosted-glass panels; light and dark themes that follow the phone's setting.
- Modern basemap (CARTO; replaced in 0.2.1); routes drawn with a white outline; pulsing "you are here" dot.
- Way back: turn-by-turn banner at the top (turn icon, distance, instruction), progress bar with stops, arrival screen.
- Recording: live REC pill with timer, stops timeline (A → B → C → next).
- Trip cards with a drawing of the route, stop badges and a clear "Take me back" button.
- Inline SVG icon set; Inter typeface; new app icon.
- Service worker caches CARTO tiles (cache version bumped to v2).

## [0.1.0] - 2026-12-16

### Added
- Record a trip with GPS; first point becomes stop A; mark and name further stops (B, C, D, …).
- GPS filtering for poor accuracy, standing-still jitter and impossible jumps.
- Save, rename, delete trips; recover an interrupted recording.
- *Take me back*: reversed route with direction arrow, turn warnings, next stop, distance remaining, progress, off-route warning and arrival.
- Voice prompts with an on/off switch.
- Demo mode for both recording and the way back (Nairobi CBD sample walk).
- GPX export per trip; JSON backup and restore of all trips.
- Installable to the home screen; opens offline; caches map tiles already viewed.
- Unit tests for all domain logic and storage (29 tests).
- GitHub Actions workflow: type-check, test, build, deploy to GitHub Pages.
- Documentation: product brief, architecture, decision records, development log, phone testing guide, roadmap.
