# Changelog

All notable changes to this project. Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [0.12.2] - 2026-12-17

### Fixed
Field test 4 ("Test 3 WTE" walked again, website on iPhone, with screenshots).
- **A cut corner no longer leaves a stale turn on the sign.** The walker cut across an open space before the sharp right at B, staying within the path's corridor, and reached the path 50 m past B. The sign still said "Now · Turn sharp right" until they had walked along the path for a while.
  - The fix for field test 3 only covered rejoining after being *off route*.
  - Now a turn not yet taken is also dropped when you are past it along the path, 30 m or more from its corner (walking; 34 m riding, 43 m driving), and moving away from it.
  - Heading towards the corner keeps it, so the far side of a hairpin can't skip a turn you are still approaching.
  - The earlier simulations are unchanged (turn timing, corner returns, missed turns, false alarms).
- **The website no longer stays on an old version.**
  - The service worker checks the start page with the server every time, instead of a copy the browser may keep for 10 minutes.
  - When you come back to the app on the home screen and a new version has been published, it offers **Reload** (never during a recording or way back).
  - In the test, a tab left open showed a design replaced hours earlier.

## [0.12.1] - 2026-12-17

### Added
- **Arrival time** on the way back: "Arrive about 19:42" under the distance. It's estimated from your own moving speed on the way out (time at stops and standing still left out); shared trips use a typical speed for the mode.
- **Weak GPS warning.**
  - While guiding: a note under the sign when the phone's accuracy is worse than 30 m walking, 40 m riding or 50 m driving ("Weak GPS (±80 m): directions may come late").
  - While recording: the GPS chip says "Weak GPS ±70 m".
  - Both use the phone's own figure, not the smoothed one.
- **iPhone tip** on the first recording on the website: keep Trailback open and set Auto-Lock to Never, because Safari stops GPS for websites when the screen locks.
- **Spoken directions in the Android app.** The Android WebView has no web speech, so the app was silent. It now uses the phone's text-to-speech engine through `@capacitor-community/text-to-speech` (v6, for Capacitor 7). **Install it once:** `npm install @capacitor-community/text-to-speech@^6`. Until then the app is silent, as before. The Android build declares the speech-engine query that Android 11+ requires.

### Changed
- **Re-routing waits for good GPS:** it now also needs the car to be more than twice the phone's accuracy from the route ([ADR 0019](docs/decisions/0019-re-routing-for-vehicles.md)). In simulated drives with very poor GPS (about 15 m of error, accuracy ±30 m), one drive in 20 re-routed by mistake before; none now. Real wrong turns still re-route as before.

### Checked
- The earlier field-test simulations, re-run on v0.12:
  - turn timing and corner returns unchanged;
  - missed turns still noticed after 21–31 m;
  - no false "off route" in 320 walks.

## [0.12.0] - 2026-12-17

### Added
- **Field-test logs** ([ADR 0018](docs/decisions/0018-field-test-logs.md)).
  - Every recording and way back keeps each raw GPS reading and what the app said and did (prompts, off route, re-routes).
  - Trip menu → **Export field-test log** sends it through the share sheet, for example to WhatsApp, or downloads it.
  - `npm run replay -- file.json` replays it through the current guidance code, next to what was said in the field.
- **Re-routing for Drive and Ride** ([ADR 0019](docs/decisions/0019-re-routing-for-vehicles.md)).
  - After about 8 seconds off route, Trailback asks for a legal route from where you are back onto your way, about 400 m ahead, arriving on the correct side of the road.
  - It says "New route." and guides you along it. The banner shows *Finding a new route…*, or that there was no signal.
  - Walking keeps "the path is 40 m on your left".
- **Choose the way back**: when the way back that keeps to your roads is noticeably longer than the shortest route, *Take me back* asks **Which way back?**, with both on the map and their lengths.
- **iPhone app build** ([docs/06-iphone-app.md](docs/06-iphone-app.md)).
  - `ci/ios.yml` builds the app on GitHub's Mac machines (for the simulator, which needs no Apple account).
  - `scripts/configure-ios.mjs` sets the location texts and background location.
  - The guide covers TestFlight once there is an Apple Developer account.
- **Own routing server** ([ADR 0020](docs/decisions/0020-configurable-routing-server.md), [docs/07-routing-server.md](docs/07-routing-server.md)). The OSRM server is now a build setting; the guide runs OSRM with Kenya's map data.

### Fixed
- The *Can't find you yet* help no longer reappears with every GPS dropout during a recording or way back. Each kind of problem is explained once; the banner still shows it.
- On iPhone, the screen-off notice now says how to keep the screen on (Auto-Lock), instead of pointing to the Android app.

### Changed
- App.tsx (1,100 lines) is split: trip services, field logs, incoming shared trips, map pins and settings now live in `src/app/`. Guidance per GPS reading is in `domain/guideSession.ts`, and route building is shared (`assembleRoute`). Behaviour is unchanged.
- Tests: 163 (19 new).

## [0.11.3] - 2026-12-17

### Fixed
Found in a code review.
- **The screen now stays on after switching apps** (website). The browser drops the screen-awake lock whenever the page is hidden: another app, a notification, the app switcher. Trailback never asked for it again, so the phone could lock, which stops GPS for websites and leaves gaps. Now it is requested again each time the page is visible. A lock arriving after recording or guidance had already stopped is released at once.
- **Turning the voice on speaks "Voice on"** straight away. On iPhone a page may only start speaking from a tap. If the voice was off when guidance started, later directions could stay silent. Speaking from the tap unlocks it.
- **A way back planned for an old line is not saved.** If the trip was trimmed or cut while its way back was being planned, the old plan used to be saved onto the edited trip. Now it is skipped; the edit plans its own.

## [0.11.2] - 2026-12-17

### Fixed
**The way back by road no longer takes a long detour.** Tested on "Test 2 two way", a 27.8 km drive. The way back went onto the Southern Bypass and back down to Pipeline, instead of along Mombasa Road past Cabanas. Reproduced with the real routing service: 44.5 km, against 29.9 km for the plain best route.

Causes ([ADR 0017](docs/decisions/0017-legal-way-back-by-road.md)):
- **Checkpoints were placed across GPS gaps.** In a gap, the outbound line is only a guess (here, the Nairobi Expressway), and checkpoints held the way back to it. Now checkpoints go only where the phone recorded.
- **The detour check was too loose.** A way back up to 1.6× the outbound trip, plus 500 m, was accepted. Now it may be at most 15% longer than the plain best route, plus 400 m. Otherwise fewer checkpoints are tried, and then the plain route.
- **Checkpoints could pull the route onto a road above or beside the one driven** (the Expressway is built over Mombasa Road). Now, if the plain best route already passes every checkpoint, it is used as it is.

The way back on Test 2 is now 29.85 km, all on Mombasa Road. Trips planned before this version offer **Plan the way back again (shorter routes)** in the trip menu.

## [0.11.1] - 2026-12-17

### Fixed
Field test 3 ("Test 3 WTE", a 500 m walk, with screenshots): "it took about 40 m to notice", and after rejoining the route further ahead, "it gave me the same command from where I deviated". Both were reproduced on the trip's shape with realistic GPS error.
- **Leaving the path is noticed sooner.** Off route used to mean only "more than 35 m from the path" (walking). Now it also counts *moving away* from the path:
  - heading within 50° of the line from the path to you;
  - at least 15 m off, and 8 m further than when you started moving away (riding 20/10 m, driving 30/15 m).

  Walking straight past a missed turn is now flagged after 21–31 m instead of 40–52 m. With poor GPS the thresholds grow with the phone's reported accuracy. In 320 simulated walks along the path, with typical GPS error from 3.5 to 14 m, there were no false alarms.
- **A skipped turn is no longer repeated.** Rejoining more than 25 m past a turn you didn't take now drops that turn, so the app goes on to the next one. Closer than that, you're back at its corner and it is still given. In 16 simulated detours that rejoin past a turn, the old command came back in 9 before and none now. Returning to a corner from a side street still works (11 of 12).

## [0.11.0] - 2026-12-17

### Added
- **A legal way back for driving and cycling** ([ADR 0017](docs/decisions/0017-legal-way-back-by-road.md)). Retracing the exact line is right on foot but wrong in a car: on a divided highway, flyover or one-way street the way back must use the other side, which can be far away, with different exits and on-ramps.
  - For Drive and Ride, after a trip is snapped, the routing service plans the way back from B to A. Checkpoints every 1.5 km (1 km riding) along the outbound roads must be met *heading the opposite way*, up to 100 m to the side, which keeps the route on the opposite carriageway of the same roads.
  - Checkpoints that can't be reached legally are dropped; detours are rejected; the plain best route is the last resort.
  - The way back is stored with the trip, covered by the offline map, and guided with street names.
  - The trip menu can switch back to retracing the exact line. Walking always retraces.
- **GPS gaps filled by road.** Where a recording has no points for 300 m or more (for example, the website with the screen off), snapping no longer draws a straight line. It asks the routing service for the road between the two ends. Trips show "GPS lost for 3.7 km" until filled, then "GPS gaps filled by road".
- **Website: "Recording paused while the screen was off"** appears when you come back to a recording after the screen was off, explaining that phones stop GPS for websites and pointing to the Android app.
- **Android app: a one-time prompt** on the first recording to set Trailback's battery use to Unrestricted, with a button to open the settings. Some phones (Tecno, Infinix, Xiaomi, Samsung and others) stop background apps otherwise.

### Changed
- Requests to the routing server, for matching and routing together, are spaced at least 1.1 s apart, per its usage policy.

## [0.10.0] - 2026-12-17

### Changed: new look ("wayfinding signage", [ADR 0016](docs/decisions/0016-wayfinding-signage-design.md))
- **The instruction is now a road sign:** a signal-yellow plate with an ink keyline, a big condensed distance and the instruction in bold. Ink on yellow is 10.7:1 contrast, readable in full sun. It turns red when you're off the path and green when you arrive.
- **New colours, each with one meaning:** red for recording, jacaranda violet for the way back, green for where you're heading, yellow for what to do now. The light theme uses a cool grey-green background.
- **New type:** Anton (condensed, sign-like) for distances, big numbers and the wordmark; Fira Sans for everything else.
- **Trip menu** grouped by purpose (go, tidy up, roads and maps, files) with icons; *Close* is now a quiet button instead of the main action.
- **Home:** *Try the demo*, *Backup & import* and *Appearance* sit in one row of equal buttons, so they no longer wrap.
- Flat colours instead of gradients and glows; fewer, softer shadows; corner rounding by importance.
- New app icon: a yellow trail sign with the trip line.

### Fixed
- **Fonts now work offline.** The app loaded Inter from Google's servers, so with no signal it fell back to a plain system font. Fonts are now bundled (about 125 KB, SIL Open Font License; licence texts in `src/assets/fonts`).
- The "Saved" message no longer covers open menus or the app name. Menus leave room for it and scroll if long.
- Dates read day first ("17 Dec 2026, 10:56" instead of "12/17/2026, 10:56:20 AM").
- Buttons in the top bar and the panel handle are at least 44 px tall, the comfortable thumb size.
- Text and button colours meet WCAG AA contrast (4.5:1) in both themes. Darker red and green fills; separate lighter red and violet for coloured text in dark mode.

## [0.9.3] - 2026-12-17

### Added
- **Appearance setting:** *Appearance* on the home screen offers **Match phone** (the default, as before), **Light** or **Dark**. The screens and the map follow it, and the choice is remembered on the device (`services/theme.ts`; the page carries `data-theme`, which the CSS and the map read instead of the phone setting directly).

## [0.9.2] - 2026-12-17

### Fixed
Field report from the first real walk: "it told me to turn 20 m away", and after leaving the path and coming back, "I was at the place where I'm supposed to turn right yet it showed 30 meters to go". Reproduced by simulating that trip with realistic GPS error ([ADR 0015](docs/decisions/0015-turn-timing-and-confirmation.md)):

- **Turns skipped after coming back to the path.** A turn was dropped from the screen 5 m *before* the corner. Coming back to a corner from a side street, the nearest point on the path is often on the street after the corner, so the app treated the turn as made and showed the next one. Now:
  - a turn stays on screen until you are 10 m past it and moving along the path;
  - walking back against the path brings turns ahead back.

  In the simulation, coming back to a corner from a side street gave the right instruction in 11 of 12 cases, against 6 before. The remaining case is GPS error placing the walker on the new street, already facing the new way.
- **"Turn now" came 15–20 m early when walking.** It was set at 25 m (about 18 seconds at walking pace), and the position shown lagged about 5 m behind. Now:
  - "now" is said at 10 m when walking (18 m riding, 45 m driving);
  - the position allows for GPS and smoothing lag when moving along the path;
  - the banner says **Now** at the corner instead of a distance.

  Simulated, "now" is said 8–9 m before each corner, and the banner shows 0–1 m to go at the corner.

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
  | "Turn now" | 25 m | 40 m | 70 m (10 / 18 / 45 m since 0.9.2) |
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
