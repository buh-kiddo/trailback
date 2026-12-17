# Changelog

All notable changes to this project. Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [0.9.1] - 2026-12-17

### Fixed
- **False "Make a U-turn" at the start of a trip.** Found in the first real test ("Test 1 Trm"): while standing still at the start, the GPS position drifted 10–20 m back and forth, and each drift was recorded as movement. The zig-zag added about 50 m to a 430 m walk, and directions said "Make a U-turn" 30 m after setting off. New `findWander` (in `domain/tripEdit.ts`) finds runs of points that stay within 25 m of where they began while the path through them is much longer than the straight line, and drops their middle points. It is applied:
  - when a recording is saved, so new trips are clean;
  - when directions are built, which fixes existing and shared trips without re-recording;
  - in shared links;
  - in the trip editor's clean-up ("Remove N GPS glitches").

  Steady walking, slow walking with dense points, and a real loop round a block are unaffected (tested).

## [0.9.0] - 2026-12-17

### Added
- **Street names in directions:** "Turn right onto Moi Avenue", "Continue on A104", in the banner and the voice. Names come from the same road-matching request that snaps trips to roads ([ADR 0014](docs/decisions/0014-street-names-from-map-matching.md)). Trips snapped by earlier versions get *Snap again to add street names* in the trip menu; shared trips are snapped when added.
- **Edit a trip:** trip menu → *Edit: trim ends, remove GPS spikes*. Cut the start or end (where recording began early or ran on), remove GPS spikes, drop stops. The map shows the result live. Stops are re-lettered, a start or end stop is added if needed, and the trip is snapped to roads again.
- **Walk / Ride / Drive while recording**, or *Auto* (decided from your speed, as before). The mode now also sets how the way back behaves:

  | | Walk | Ride | Drive |
  |---|---|---|---|
  | First turn warning | 120 m | 200 m | 400 m |
  | "Turn now" | 25 m | 40 m | 70 m |
  | Off route beyond | 35 m | 40 m | 50 m |
  | Stop suggested after | 3 min | 3 min | 6 min (not in traffic) |

## [0.8.0] - 2026-12-17

### Added
- **Share a trip:** trip menu → *Share trip* → *Send link*. On Android the share sheet opens (WhatsApp, SMS, email…); where there is none, the link is copied. The link carries the whole trip (path, stop names and notes) inside itself; nothing is uploaded ([ADR 0013](docs/decisions/0013-share-trips-as-self-contained-links.md)). Long trips are simplified so links stay short (about 300 characters for a 3 km walk, under 3,000 for a 40 km drive).
- **Receive a trip:** opening a link offers to add the trip, tagged *Shared with you*. In the Android app, use *Backup & import → Paste a shared link*.
- **Follow a trip from its start (A → D)**, not only back. It is the main button (*Follow trip*) for shared trips; for your own trips it is in the trip menu (*Follow from the start*). Arrival says "You've arrived at…", and the destination pin is green.
- **Open GPX files** from other apps (Strava, OsmAnd, Google Earth…) via *Backup & import → Restore or open GPX*. Waypoints near the track become stops.

### Changed
- The *Backup* dialog is now *Backup & import*.

## [0.7.0] - 2026-12-17

### Added
- **Directions back to the path:** when you leave the path, the banner says how far it is and where: "The path is on your right · head west" (or ahead of you, or behind you), using the direction you are moving. The voice says the same ("The path is 40 metres to your left"), and a dashed line on the map shows the way.
- **Compass mode:** the new compass button turns the map so the way you face or go points up. Walking or standing it uses the phone's compass; riding or driving it uses the direction of travel from GPS. The position dot shows a cone for your heading, and the needle on the button shows where north is. Tap again for north up. The choice is remembered.

### Changed
- **Trips are stored in IndexedDB** instead of localStorage ([ADR 0012](docs/decisions/0012-trips-in-indexeddb.md)). localStorage holds about 5 MB, enough for only a handful of long drives; IndexedDB has room for hundreds of trips. Existing trips (and an unfinished recording) are moved across automatically the first time v0.7 opens. The app also asks the browser to keep its storage when the phone runs low on space.
- The off-route arrow now aims at a point slightly further along the path when it is barely further away, so you aren't sent back over ground you've covered. It never skips a stop.

## [0.6.0] - 2026-12-17

### Added
- **Automatic stop suggestions:** while recording, staying within about 35 m of one spot for 3 minutes brings up "You've been here 3 min. Mark it as a stop?" (with a short vibration). It won't suggest a place already marked, and it suggests each place once. The demo walk now pauses at a corner to show this.
- **Notes and photos on stops:** marking a stop opens an editor for its name, a note ("blue gate, turn left after the kiosk") and a photo from the camera or gallery. On the way back the next stop shows its photo and note.
- **Stops, notes & photos** in the trip menu: view and edit the stops of a saved trip at any time.
- Notes are included in GPX exports (as waypoint descriptions) and in backups.

### Changed
- Photos are resized (longest side 1280 px) and stored in IndexedDB, separately from trips ([ADR 0011](docs/decisions/0011-photos-in-indexeddb.md)). Deleting a trip or discarding a recording deletes its photos.

## [0.5.0] - 2026-12-17

### Added
- **Vibration on turns**, so the phone can stay in a pocket: a light buzz about 120 m before a turn, then **2 pulses for left, 3 for right** (one long pulse for a U-turn) at the turn, a tap when passing a stop, a long double buzz when off route, and a pattern on arrival. Toggle with the new button next to voice; the setting is remembered.
- **Swipeable bottom panel:** drag or flick the handle down to see more map (the key line stays visible: *Start recording*, the distance left, voice/vibration/End), tap or drag up to bring it back. Keyboard: Enter/Space on the handle. Fixed side panel on wide screens.

### Fixed
- `capacitor.config.ts` was accidentally emptied in 0.4.0, which breaks the Android build. Restored, and the Android workflow now checks the file first and fails with a clear message if it is incomplete.

## [0.4.0] - 2026-12-17

### Added
- **GPS smoothing** while recording and on the way back: a Kalman-style filter weighs each fix by its accuracy, predicts ahead at vehicle speeds, and drops impossible jumps. In simulation it cuts position error by about 38% when walking (7.9 → 4.9 m; 16.7 → 10.5 m in a city) and 16% when driving (5.0 → 4.2 m), and settles within 1–3 m when a car stops.
- **Steadier off-route warning:** once off route you must come back within 70% of the corridor to be "on route" again, so the warning no longer flickers along the edge of the path.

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
