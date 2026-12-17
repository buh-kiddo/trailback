# 3. Development log

A step-by-step record of how Trailback was built, so anyone can follow the reasoning or repeat the process.

## 16 December 2026: v0.1

### Step 1: Define the problem

Requirement as given: *"An app that records a drive, ride or walk from point A through B and C to D. When the person is done, they want to move from D back to A the way they came."*

Turned into user stories and scope: see [01-product-brief.md](01-product-brief.md). Key interpretation: "the way they came" means **the recorded path itself**, not a computed road route. The app must therefore record a GPS track and guide along it in reverse.

### Step 2: Throwaway prototype

A single HTML file was built first to prove the idea: record with `watchPosition`, mark stops, reverse the track, guide with an arrow. It confirmed the approach and showed that phones only allow GPS on **https** pages. That fact shaped the hosting decision (Step 9). The prototype was then set aside and the app rebuilt properly as described below.

### Step 3: Choose the platform and stack

Compared a web app (PWA), React Native/Expo, and native/Flutter against "testable on a phone today from a link" and "background GPS later". Chose a **TypeScript + React + Vite PWA**, with GPS behind an interface so a native wrapper can add background tracking later. Recorded in [ADR 0001](decisions/0001-installable-web-app-with-react-typescript-vite.md).

### Step 4: Set up the project

- `package.json` with scripts: `dev`, `build`, `typecheck`, `test`, `lint`, `format`, `check`.
- `tsconfig.json` in **strict** mode, plus `noUncheckedIndexedAccess` (array lookups may be `undefined`) and `verbatimModuleSyntax`.
- `vite.config.ts` with relative asset paths for GitHub Pages.
- ESLint (TypeScript and React Hooks rules), Prettier, `.editorconfig`, `.gitattributes` (consistent line endings across Windows and other systems), `.nvmrc`.
- Folder layout by responsibility: `domain/`, `services/`, `hooks/`, `components/`, `screens/`. See [02-architecture.md](02-architecture.md).

### Step 5: Domain logic, test-first in spirit

Written as pure functions with no browser dependencies ([ADR 0002](decisions/0002-pure-domain-and-ports.md)):

| File | Responsibility |
|---|---|
| `types.ts` | Data model: `Fix`, `TrackPoint`, `Stop`, `Trip` |
| `geo.ts` | Distance (haversine), bearing, angle difference, point-to-segment projection, compass names |
| `route.ts` | Resampling to even spacing, cumulative distance, nearest point |
| `recorder.ts` | GPS filtering (accuracy, jitter, glitches), stops A/B/C…, finishing a trip |
| `returnRoute.ts` | Reversing the trip, placing stops, detecting and grading turns |
| `guidance.ts` | Locating the user on the route, off-route detection, arrow direction, on-screen text |
| `announcer.ts` | Which voice prompts are due, each said once |
| `format.ts`, `gpx.ts`, `sampleRoute.ts` | Display formats, GPX export, demo walk |

Tests (`*.test.ts`, run with Node's built-in runner, [ADR 0005](decisions/0005-node-test-runner.md)) cover:

- geometry against known values (one degree of latitude ≈ 111.2 km; cardinal bearings; wrap-around at north)
- GPS filtering (inaccurate fix, standing-still jitter, impossible jumps)
- recording, stop labelling, automatic final stop
- an L-shaped test trip: reversed length, stop order, **exactly one right turn** detected at the corner on the way back
- progress, off-route detection with the arrow pointing back to the path, arrival
- voice prompts said once, early and "now"
- the demo walk producing stops A–D and a navigable return
- storage: ordering, import validation, corrupt data, draft

**Result: 29 tests, all passing.**

### Step 6: Services (adapters)

- `LocationSource` interface with two implementations: the browser's Geolocation API (`browserLocationSource`, with clear messages for not-https, blocked and timeout) and a `simulatedLocationSource` for demo mode.
- `TripRepository` over localStorage, with versioned keys, validation and an in-memory fallback ([ADR 0003](decisions/0003-local-storage-behind-a-repository.md)).
- Device helpers: screen wake lock, speech, vibration, file download. Each fails quietly because none is essential.

### Step 7: User interface

- `MapView`: Leaflet wrapped once in React; layers updated from props ([ADR 0004](decisions/0004-leaflet-and-openstreetmap.md)). Stop names are inserted as text, never HTML.
- Hooks `useRecording` and `useReturnNavigation` connect location sources to the domain. A ref mirrors state so GPS callbacks always see the latest recording.
- Screens: **Home** (record, saved trips, demo, backup), **Recording** (distance, time, last stop, Mark stop, Finish), **Way back** (arrow, instruction, distance to A, next stop, % done, voice toggle).
- A custom bottom-sheet `Dialog` replaces `alert`/`prompt`, which look poor on phones.
- Design: dark theme for outdoor contrast; red = recording, blue = way back; buttons at least 44–48 px tall; respects reduced-motion and phone safe areas.

### Step 8: Installable and offline

- `manifest.webmanifest` and an app icon (192 and 512 px PNGs rendered from an SVG) so it can be added to the home screen.
- `sw.js` service worker: app files network-first (updates arrive at once, still opens offline); map tiles cache-first, up to 1,500, so areas already seen still show without signal.

### Step 9: Continuous integration and hosting

- `ci/deploy.yml`, installed by the publish script as `.github/workflows/deploy.yml`: on every push, install, type-check, test and build; on `main`, publish to **GitHub Pages** ([ADR 0006](decisions/0006-github-pages-via-actions.md)).
- `scripts/publish-to-github.ps1` (Windows; double-click `publish-to-github.cmd`) and `.sh` (macOS/Linux): sign in, pin dependencies, create the repository, commit in logical steps under the owner's own Git identity, enable Pages, push, print the app link.

### Step 10: Verification

- Unit tests: 29 of 29 pass.
- Type check of the domain, services and tests: clean.
- The full app was bundled and driven in a phone-sized (390 × 800) headless browser: demo recording (stops B, C, D marked automatically, trip saved), then *Take me back → Simulate* through to "You're back at A", with **no console errors**. During that run the map library was replaced by a stand-in, because packages could not be downloaded in the build environment. The real Leaflet map is first exercised by the GitHub build and on the phone.
- The tools used to save files onto the computer may not write into `.github` folders, a sensible safeguard. The workflow is therefore kept in `ci/` and put in place by the publish script, which the owner runs.
- Fix from review: stop captions no longer repeat the letter ("C · C" → "next stop · 240 m").

### Open items after v0.1

- Commit `package-lock.json` (created by the publish script's `npm install`) so builds use exact versions.
- Run `npm run lint` locally once dependencies are installed.
- Field test using the checklist in [04-testing-on-your-phone.md](04-testing-on-your-phone.md), then tune thresholds.

## 16 December 2026 (evening): v0.2 visual redesign

Request: make it look like a modern app.

1. **Layout.** The map now fills the whole screen. Controls float above it: a brand pill and GPS chip at the top, and a frosted-glass bottom sheet (a side panel on wide screens). A locate button sits above the sheet while recording or navigating.
2. **Theme.** New colour tokens in `styles.css` with light and dark variants, chosen automatically by `prefers-color-scheme`. Red/orange gradient means recording, blue means the way back, green marks the start (A). Inter typeface; tabular figures so numbers don't jump.
3. **Map.** CARTO Voyager / Dark Matter tiles (amendment to [ADR 0004](decisions/0004-leaflet-and-openstreetmap.md)). Lines drawn twice, a white casing under a coloured line, as in commercial navigation apps. Stop pins are filled circles; the current position is a pulsing dot.
4. **Way back.** A turn-by-turn banner (`NavBanner`) shows the manoeuvre icon (keep, turn, sharp, U-turn, left/right), the distance to it and the instruction. Off route it turns red and the arrow points back to the path; on arrival it turns green. The sheet shows the distance left, a progress bar with stop markers, voice and End controls, and an arrival summary.
5. **Recording.** A REC pill with a pulsing dot and timer; the sheet shows distance, time, stop count and a timeline of stops with the next letter waiting.
6. **Trips.** Cards with a drawing of the route (`RouteThumbnail`, start green, end red), stop badges and a clear *Take me back* button.
7. **Icons.** A small inline SVG icon set (`Icon.tsx`), so no icon font or images are downloaded.
8. **Checked** in a phone-sized browser in light and dark mode through demo recording → saved trip → simulated way back → arrival: no errors. Fixes from that review: brand spacing, trip-card layout (names were cut off), stat numbers wrapping, map fitting under the banner. 29 unit tests still pass; the domain logic was not changed.

## 16 December 2026 (night): v0.2.1 fixes from the first phone test

Reported after publishing to GitHub Pages: (1) the map showed "API key required"; (2) the home screen said "GPS off" with no way to turn it on.

1. **Map:** CARTO basemaps now require an API key. Switched to OpenStreetMap's keyless tiles and kept the modern look with CSS filters, including a dark map at night ([ADR 0004](decisions/0004-leaflet-and-openstreetmap.md), v0.2.1 amendment). Service-worker cache bumped to v3 so no broken tiles are kept.
2. **GPS:** GPS was only started by *Start recording*, so the home screen's "GPS off" chip was a dead end. It is now a **Turn on GPS** button (`useLocationPreview` hook) that shows your position on the map and triggers the browser's permission prompt before a trip.
3. **Help when blocked:** `locationHelp.ts` gives step-by-step instructions for Android/Chrome or iPhone/Safari, shown in a dialog whenever location is blocked or unavailable, on the home screen or mid-trip.
4. **Checked** with location allowed (blue dot, "GPS ±8 m" in green) and blocked (help dialog), plus the full demo flow. One slip was caught in review: an edit had turned every GPS dot red; it was fixed before release.

## 16 December 2026 (late night): v0.3 snap to roads, offline maps, Android app

Request: build improvements 1 (snap to roads), 5 (native app) and 6 (offline maps).

1. **Research first.** Checked the rules before building:
   - OpenStreetMap's tile server **forbids** offline downloads ("Save area for later" features are blocked), so offline maps needed another source.
   - OpenFreeMap allows offline downloads within 3,000 tiles / 50 MB, 4 parallel requests ([ADR 0007](decisions/0007-vector-maps-with-offline-download.md)).
   - The FOSSGIS OSRM server allows 1 request per second, no heavy use, with attribution ([ADR 0008](decisions/0008-snap-to-roads-with-osrm.md)).
   - The community background-geolocation plugin supports Capacitor 7 and needs `useLegacyBridge` ([ADR 0009](decisions/0009-native-android-app-with-capacitor.md)).
2. **Domain logic (tested):**
   - `mapMatching.ts`: travel-mode detection, thinning, chunking, query building, response parsing, stitching, a length sanity check.
   - `tiles.ts`: slippy-map tile maths, route-corridor tile sets, fitting a tile budget.
   - `tripPath()` chooses the snapped or the raw line, and the way back uses it.
3. **Services:**
   - `osrmMatcher.ts`: rate-limited, falls back per section, clear errors when offline.
   - `mapCache.ts`: the `tbmap://` protocol, cache-first tiles and network-first index.
   - `offlineMaps.ts`: corridor download, 4 at a time, within limits.
   - `nativeLocationSource.ts`: Android background GPS with notification permission.
4. **Map engine** moved from Leaflet to MapLibre (`mapEngine.ts`), type-checked against MapLibre's own type definitions.
5. **UI:**
   - Trips are snapped automatically after saving.
   - Trip cards show *On roads* / *Offline map* / progress.
   - The trip menu (now a list) offers: snap / follow raw line, travel mode, save map offline, rename, export, delete.
   - The Android app gets an *Open settings* button when location is refused, and a recording note that it works with the screen locked.
6. **Android build:** `capacitor.config.ts`; `scripts/configure-android.mjs` sets permissions, version and signing (tested against a mock project, safe to rerun); `ci/android.yml` builds the APK on GitHub and publishes it as a release; icon sources in `assets/`; a fixed test signing key in `android-signing/`.
7. **Bug caught in review:** the service worker deleted every cache it did not recognise when updating, which would have wiped saved offline maps. It now only touches its own caches.
8. **Checked:**
   - 52 unit tests pass, including the matching client against a fake OSRM server (profile choice, 90-point chunks, about 1 s spacing, offline and no-match errors) and the map protocol (URL rewriting, binary tiles).
   - Full app flow in a phone-sized browser: demo → auto-snap (offline: fails quietly) → trip menu → travel mode → offline save (offline: friendly error) → way back → arrival, with no errors.
   - The map engine was type-checked against MapLibre's real definitions but driven by a stand-in during the browser test. MapLibre itself, the Capacitor packages and the APK build are first exercised by GitHub Actions and on the phone.

## 17 December 2026: v0.4 GPS smoothing

Picked improvement #2 next because it strengthens the three v0.3 features: cleaner lines without a connection, better input for road matching, and a steadier way back.

1. **Filter** (`domain/smoothing.ts`): a Kalman-style position filter weighted by each fix's accuracy, with movement noise from apparent speed, glitch rejection and a reset after gaps.
2. **Tuned by simulation, not guesswork.** A measurement script compared raw against smoothed error for walking, city walking and driving, plus a car stopping at lights. Iterations:
   - Speed taken from raw fixes was inflated by wobble, which weakened smoothing (−25% only). Fixed by subtracting the expected wobble.
   - A car lagged behind its true position, so prediction along a velocity estimate was added.
   - Prediction made a stopped car overshoot by 28 m, so velocity is now taken from raw movement and a big disagreement makes the filter catch up.
   - "Stopped" detection broke walking, because steps are smaller than the wobble, so prediction and stop detection now apply only at vehicle speeds.
   - Final: walking error −38% (7.9 → 4.9 m; city 16.7 → 10.5 m), driving −16% (5.0 → 4.2 m), stopped car within 1 m after 10 s. These cases are locked in as tests.
3. **Off-route hysteresis** in `guidance.ts` (leave at 35 m, rejoin under 70% of that), with a test at the corridor edge.
4. **Wired in** to recording (`useRecording`) and the way back (`useReturnNavigation`); glitch fixes are dropped before they reach either.
5. **Checked:** 62 unit tests pass; full demo flow and the GPS button flows run without errors in the phone-sized browser.

## 17 December 2026: v0.5 vibration on turns, swipeable panel

1. **Found a broken file before building:** comparing the Desktop folder with the tested copy showed `capacitor.config.ts` was empty, and it had been pushed in v0.4. Cause: the v0.4 version-bump edit opened the file for writing before reading it. Restored it, and added `scripts/check-config.mjs` as the first step of the Android build, so an incomplete config now fails immediately with a clear message.
2. **Vibration on turns** (#15):
   - `announcer.ts` now returns typed *cues* (turn-early, turn-now, stop, off-route, arrived) instead of plain text.
   - `vibrationFor()` maps each cue to a pattern: left turn = 2 long pulses, right = 3, U-turn = 1 very long. Several cues at once are joined with a pause.
   - Voice and vibration are separate switches, both remembered. The Android build gains the `VIBRATE` permission.
   - Tests check that left and right can be told apart by pulse count.
3. **Swipeable bottom panel** (#13):
   - `Dock.tsx` wraps the floating buttons and the panel. A full-width handle supports drag, flick (over 0.4 px/ms), tap and keyboard toggle; it snaps to open or "peek".
   - Peek heights per screen keep the key line visible (home 200 px, recording 120 px, way back 100 px).
   - The panel stays open when the screen changes, and is fixed on wide screens.
4. **Checked:**
   - 64 unit tests pass.
   - In the phone-sized browser, dragging the home panel moved it down 239 px and a tap restored it exactly.
   - During the simulated way back, the requested vibrations were `[70]`, `[220,150,220]` (left turn), `[50]` (passing a stop), repeated for the second turn, then `[100,80,100,80,400]` (arrival). No errors.

## 17 December 2026: v0.6 automatic stops, notes and photos

1. **Pause detection** (`domain/stopDetector.ts`, tested): staying within 35 m for 3 minutes suggests a stop. It ignores places within 60 m of a marked stop, and needs 80 m of movement before suggesting again. Tests cover a real pause with GPS wobble, slow walking (no suggestion), an existing stop nearby, and two separate pauses. The demo walk gained a 3½-minute pause at a corner so the feature can be shown.
2. **Stop model:** optional `note` and `photoId` on `Stop`. `markStop` accepts details and trims or omits empty notes. Notes flow into the way back (`RouteStop`) and into GPX `<desc>`.
3. **Photos** (`services/storage/photoStore.ts`): resized to 1280 px JPEG and kept in IndexedDB ([ADR 0011](decisions/0011-photos-in-indexeddb.md)). `usePhotoUrl` shows them and releases memory afterwards.
4. **UI:**
   - `StopEditor` (name, note, camera/gallery photo with change/remove), used for new stops and suggestions.
   - `StopsList` in the trip menu, for editing stops later.
   - A suggestion card with vibration while recording.
   - A next-stop card with photo and note on the way back.
5. **Bug avoided in review:** the editor's focus effect depended on a callback that changes on every GPS update, which would have pulled the cursor back to the name field every second while typing. It now keeps the latest callback in a ref, so effects run once.
6. **Checked:**
   - 69 unit tests pass.
   - The phone-sized browser ran the whole flow with no errors:
     - The demo pause raised "You've been here 3 min. Mark it as stop C?".
     - The stop was saved with name, note and an attached photo, and typing survived live GPS updates.
     - Labels became A–E.
     - A note was added to stop B from the trip menu.
     - On the way back, the next-stop card showed the photo and note for "Kiosk corner".

## 17 December 2026: v0.7 directions back to the path, compass mode, IndexedDB

1. **Direction of travel** (`domain/course.ts`, tested): the bearing between positions at least 8 m apart (more when GPS is poor), forgotten after 20 s standing still. `sideOf` turns a target bearing into ahead / left / right / behind.
2. **Off route** (`domain/guidance.ts`, tested): `Progress.rejoin` gives the point to head for, its distance and its side.
   - The point is the nearest one, nudged forward when a point up to 60 m further along is barely further away.
   - A first version chose the point that made "walk to it + path from there" shortest. That sent the arrow diagonally across city blocks, so it was replaced by the small nudge.
   - The banner, the voice ("The path is 100 metres to your left") and a dashed line on the map use it.
3. **Compass mode:**
   - `services/compass.ts` reads `deviceorientationabsolute` on Android and `webkitCompassHeading` on iPhone, after permission.
   - `hooks/useHeading.ts` uses GPS direction above 2.5 m/s and the compass when slower; it smooths the readings and ignores changes under 4°.
   - The map engine turns the map, gives the position dot a heading cone, and the banner arrow is turned by the map's rotation so the two agree.
   - The setting is remembered.
4. **Storage** ([ADR 0012](decisions/0012-trips-in-indexeddb.md)): `idb.ts` (database v2, shared with photos), `cachedTripRepository.ts` (memory reads, ordered background writes, draft coalescing; tested with an in-memory backend), and `openTripRepository.ts` (load, move from localStorage, fall back). `main.tsx` opens storage before drawing the app.
5. **Checked:**
   - 79 unit tests pass.
   - A browser run used the real IndexedDB and fake GPS:
     - A trip saved v0.6-style in localStorage appeared after reload, was in IndexedDB (database version 2) and was gone from localStorage, and was still there after another reload.
     - Walking the way back with compass mode on turned the map to 180° (heading south).
     - Veering 85 m off to the south-east turned the banner red: "The path is on your right · head west". A dashed line appeared and the north needle turned.
     - Walking back onto the path cleared the warning and the line.
     - Switching compass mode off returned the map to north up.

## 17 December 2026: v0.8 sharing trips, following forward, GPX import

1. **Path compression** (tested):
   - `polyline.ts` checks against the format's published reference example.
   - `simplify` (Douglas–Peucker) turns a straight line into its two ends and keeps corners.
2. **Shared payload** (`domain/sharedTrip.ts`, tested):
   - The round trip keeps the path, stops, notes and mode.
   - Junk and truncated links are rejected with readable messages.
   - Oversized names and notes are trimmed.
   - A trip without stops gets A and B.
3. **Following forward:** `reversedTrip` and `buildRoute(trip, 'forward')`. The way-back guidance is reused unchanged, so turns, off-route help and stop cards all work forward. Tested: A → B → C is guided from A, with a left turn at B. Arrival wording and the green destination pin follow the direction.
4. **Links** (`services/shareLink.ts`, tested): deflate plus base64url in the `#trip=` fragment, with the simplification tightened until the link is at most 6,000 characters. A 40 km winding test drive gives about 2,800 characters. The link is also found inside a pasted message.
5. **Sending** (`services/share.ts`): the Capacitor Share plugin, then the Web Share API, then the clipboard, then a copy-it-yourself dialog. The plugin is optional: install `@capacitor/share` for the Android share sheet.
6. **GPX import** (`gpx.ts` `gpxToTrip`, tested): reads Trailback's own files (labels and notes kept) and other apps' files (route points, metadata name, escaped text). Waypoints far from the track are ignored.
7. **Browser check** (three separate browser profiles acting as phones):
   - The sender shared a trip; the link (263 characters) was copied.
   - The receiver opened it, was offered the trip and added it. The card showed *Shared with you* and *Follow trip*.
   - Following it guided A → C with the note card at B, the destination pin C in green, and "Arrived at Market".
   - After a reload the trip was still there and was not offered again.
   - A third phone pasted the whole message into *Paste a shared link*, and opened an OsmAnd-style GPX file.
   - No errors.
8. **Fixed on the way:** the next-stop card's letter badge (shown when a stop has a note but no photo) was pushed into a corner by a CSS rule meant for the text.

## 17 December 2026: v0.9 street names, trip editing, travel modes

1. **Travel modes** (`domain/modes.ts`):
   - The off-route corridor, arrival radius and turn-warning distances moved from fixed constants into a profile per mode. The route carries its mode.
   - The recording screen has an Auto / Walk / Ride / Drive picker, and the choice is saved on the trip.
   - The stop suggestion waits 6 minutes when driving.
   - Tested:
     - On a 2 km L-shaped trip, the first turn warning came at about 110 m walking and about 400 m driving.
     - 45 m beside the road is off route on foot but not in a car.
     - The chosen mode is saved; the drive wait is 6 minutes.
2. **Street names** ([ADR 0014](decisions/0014-street-names-from-map-matching.md)):
   - `steps=true` is added to the match request. `parseNamedMatchResponse` builds the path from steps with names and falls back to the overall geometry.
   - `stitchNamed` keeps names aligned across request chunks; `domain/streets.ts` handles the runs.
   - **Bug found by the tests:** naming by nearest point gave a corner the old road's name, because road data has few points on straight roads. Names now follow segments.
   - Tested against a response in OSRM's documented shape:
     - The names are read correctly, using the road number when a road has no name.
     - The way back says "Turn right onto Moi Avenue", and following forward says "left onto A104".
     - The voice says "In 100 metres, turn right onto Moi Avenue."
     - Trips without names are unchanged.
   - I couldn't call the live service from my test machine; check row 32 on the phone.
3. **Trip editing** (`domain/tripEdit.ts`, `components/TripEditor.tsx`):
   - Spike detection catches single and double spikes, but not a real U-turn at a dead end.
   - Trimming has half a metre of slack, so exact cuts don't lose a point to rounding.
   - Stops are kept, moved or dropped and then re-lettered.
   - The editor previews on the map: the kept part in red over the original in grey.
   - Photos of dropped stops are deleted.
4. **Browser check:**
   - A snapped trip with names gave this banner sequence on the way back:
     - "Continue on A104 · Then turn right onto Moi Avenue"
     - "Turn right onto Moi Avenue"
     - "Continue on Moi Avenue"
     - "You're back at Office"
   - The editor found the one spike. Cutting 100 m and unticking "Bank" saved a 500 m trip with stops A and B.
   - Picking *Drive* while recording saved the trip as a drive.
   - No errors.

## 17 December 2026: v0.9.1 first real-world test

The first trip recorded on the phone and shared as a link ("Test 1 Trm", a 430 m walk from A to "Quest") arrived intact: a 284-character link, walk mode, two stops. Decoding it showed a problem.

1. **What the data showed:** the first ~60 m of the path went 12 m at 326°, 17 m at 176°, 16 m at 321°, 16 m at 146°, all within 20 m of the start. That is GPS drift while standing still, recorded because each drift exceeded the recorder's jitter threshold. Effects:
   - about 50 m of distance never walked;
   - "Make a U-turn" 30 m after setting off when following the trip, and again near the end of the way back.
2. **Fix:** `findWander`. Points that stay within 25 m of where a run began, while the path through them is more than twice the straight distance plus 10 m, are collapsed to a straight line. It is applied on saving, when building directions, in share links, and in the editor.
3. **Test:** built from the recording's step lengths and directions only (not its coordinates, as the repository is public).
   - It finds exactly the 4 zig-zag points.
   - Neither direction gives a U-turn, and the length drops from 467 m to 433 m.
   - Steady walking, dense slow walking, a 100 m block loop and a mid-trip stop behave correctly.
4. The real link, re-checked locally: the first instruction following the trip is now "Keep right" after 24 m, instead of "Make a U-turn" after 30 m.

## 17 December 2026: v0.9.2 turn timing (from the field test)

Report: "it told me to turn with 20 m away", and after leaving the path and coming back to a corner, "it showed 30 meters to go".

1. **Reproduced it before changing anything.** I simulated the shared trip's way back with realistic GPS error (correlated ±5 m wobble and a 1 s fix delay) through the real smoothing, guidance and voice code. I recorded what the screen showed and when "now" was said while the simulated walker stood at each corner. I also ran 12 "side street" runs: 50 m out from the path 40 m before a corner, wait, walk straight back to the corner, both sides, with and without GPS wobble.
2. **Findings:**
   - "now" came 15–19 m early;
   - the screen lagged by 5–6 m;
   - in 6 of 12 side-street returns the corner's turn had already been skipped, for example "Turn left in 190 m" while standing at a "Keep right" corner.
3. **Fixes** ([ADR 0015](decisions/0015-turn-timing-and-confirmation.md)):
   - a lead for lag when moving along the path;
   - "now" at 10 m walking;
   - turns confirmed only by moving along the path past them;
   - going back brings turns back.

   Iterating against the side-street runs went from 6/12 to 8/12, then 10/12 once turns needed movement along the path, and 11/12 once moving back counted.
4. **After:** "now" is said 8–9 m before the corner, and the screen shows 0–1 m at it. Five new unit tests cover the situations; 120 tests pass.

## 17 December 2026: review and v0.10 redesign

1. **Review:**
   - Every flow was run on a phone-sized screen in light and dark (13 screens each), plus a wide screen. No errors.
   - The review is summarised in [ADR 0016](decisions/0016-wayfinding-signage-design.md).
   - Found without a device, to check on the phone:
     - voice uses the browser's speech feature, which Android's in-app web view probably lacks;
     - GPX export and backup use browser downloads, which probably do nothing in the Android app.

     Both need native plugins; they are the next work items.
2. **Redesign** ("wayfinding signage"): a yellow instruction sign, Anton and Fira Sans (bundled), the jacaranda violet route, flat colours, a grouped trip menu with icons, a home tool row, and a new icon.
3. **Checks:**
   - Contrast was calculated for every text and fill pair. Red and green fills were darkened, and lighter text variants added for dark mode, to meet 4.5:1.
   - The screen tour was re-run in both themes and on a wide screen, with no errors.
   - All 120 tests pass.

## 17 December 2026: v0.11 the way back by road, and GPS gaps

1. **Field test 2:** "Test 2 two way", a 24.4 km drive recorded on the website. Decoding the link showed four gaps of 3.7, 5.8, 3.9 and 5.3 km: about 19 of 24 km had no recorded road. The cause was the screen being off (phones stop GPS for web pages).
2. **The owner's question:** on divided highways, flyovers and one-way roads, how does a driver go back? Reversing the line is wrong for vehicles.
3. **Built** ([ADR 0017](decisions/0017-legal-way-back-by-road.md)):
   - `domain/legalReturn.ts`: checkpoints, the request with reversed bearings and radiuses, fallbacks, and the detour check.
   - `domain/gaps.ts`.
   - `services/matching/osrmRouter.ts`: route requests, gap filling and the planner, with one shared request pace.
   - Snapping split at gaps.
   - `buildReturnRoute` uses `Trip.wayBack` for Drive and Ride.
   - Trip menu options, trip tags, the offline map covering the way back, the website screen-off notice, and the Android battery prompt.
4. **Tests:** 13 new (133 total), including:
   - a divided highway (the way back on the southbound side, 40 m away, is not "off route");
   - fallbacks (all checkpoints, then every second, then none);
   - gap filling;
   - the documented OSRM route response shape.

   A browser run checked the tags, the menu, the dialog wording, guidance on the planned route ("Continue on Thika Road"), switching to retracing, and the screen-off notice. No errors.

## 17 December 2026: v0.11.1 field test 3

"Test 3 WTE", a 500 m walk on the website, with screenshots. Reports: off route noticed only after ~40 m; after rejoining ahead, the command from where the user left the path came back.

1. **Reproduced** on the trip's shape, with GPS error and 1 s delay, through the real smoothing, guidance and voice code:
   - Missing a turn was noticed after 40–52 m.
   - In 16 detours that leave the path 40 m before a turn and rejoin 50 m past it, the skipped turn's command came back in 9.
   - The screenshots also show "Now · Turn right" while 25 m beside the path.
2. **Cause of the repeat:** this morning's fix (ADR 0015) keeps a turn until the user moves *along* the path past it. Rejoining across the path, well past the turn, it was still the "pending" turn.
3. **Fixes:**
   - A turn is skipped when rejoining more than 25 m past it.
   - Early off-route: moving away from the path, with distance and growth thresholds per mode that scale with the phone's raw accuracy (`Tracking.gpsAccuracyM`).

     The first version used the *smoothed* accuracy, which is much tighter than the phone's. It gave false alarms in 4–7 of 20 walks with very poor GPS, against none for the old rule. Using the phone's own figure brought that to none.
4. **After:**
   - missed turns are noticed after 21–31 m;
   - 0 of 16 detours repeat the skipped turn;
   - 0 false alarms in 320 simulated walks (typical GPS error 3.5–14 m);
   - corner returns 11 of 12;
   - turn timing unchanged.

   Four unit tests were added (137 total).

## 17 December 2026: v0.11.2 way back by road takes a detour

The user simulated the way back of "Test 2 two way" (Drive, "on road"). It took the Southern Bypass and came back down to Pipeline instead of the shorter Mombasa Road past Cabanas, which they had driven.

1. **Reproduced** with the real routing service (allowed in this session for the first time):
   - snapped trip 27.8 km with 8 gaps filled;
   - way back 44.5 km through 18 checkpoints, including the Southern Bypass;
   - plain best route 29.9 km.

   It passed the old check because 44.5 ≤ 27.8 × 1.6 + 0.5.
2. **Causes:**
   - checkpoints on gap fills (guessed roads);
   - a detour check measured against the outbound trip, not the best route;
   - a checkpoint on Mombasa Road also matches the Nairobi Expressway built above it.

   OSRM on this server does not accept `exclude=toll`.
3. **Fixes:**
   - `checkpoints(…, recorded)` keeps only checkpoints within 60 m of a recorded stretch;
   - the plain route is requested first and used if it passes every checkpoint (`passesCheckpoints`);
   - otherwise a way back through checkpoints is accepted only within 1.15 × the plain route + 400 m.
4. **After:** Test 2's way back is 29.85 km, Mombasa Road throughout, with no Expressway or Bypass.

   Tests: five added or changed (141 total).

## 17 December 2026: v0.11.3 code review

The user asked for a check for bugs. A read through the recording and guidance hooks, the device wrappers and the trip actions found three:

1. **Wake lock lost after the page is hidden.** `requestWakeLock()` asked once. Browsers release the lock when the page is hidden and never restore it, so after a glance at another app the phone could lock, which on the website stops GPS. A lock resolving after teardown was also never released. Replaced by `keepScreenOn()`, which asks again on `visibilitychange` and releases late arrivals; two tests use a fake Wake Lock API.
2. **iPhone speech.** Safari may only start speech from a user gesture. Turning the voice on now speaks "Voice on" from the tap.
3. **Stale way back.** `planTripWayBack` saved its plan onto the latest trip even if its line had changed meanwhile. It now checks the line is unchanged.

Tests: 144.

## 17 December 2026: v0.12.0 six improvements

The user asked for all six suggested improvements, one after the other.

1. **Field-test logs** (ADR 0018).
   - Raw readings and events per session, in a new IndexedDB store. Exported as JSON through the share sheet.
   - The guidance step moved to `domain/guideSession.ts`, so `npm run replay` runs exactly the app's code. A test checks a replay says the same as live guidance.
2. **Re-routing** (ADR 0019).
   - `domain/reroute.ts` decides when, where to rejoin, the request, and the combined route.
   - Checked against the real routing service on test 2's roads with a car facing the wrong way: two of three positions found a route at once. The third found none with the car's heading, so a retry without the heading was added.
3. **Way-back choice.**
   - `WayBack.shortest` is kept when the plain route saves at least 200 m and 3%. `Trip.wayBackShortest` stores the choice.
   - The dialog shows both lines on a clear map.
4. **iPhone build**: `ci/ios.yml` (simulator, no signing), `scripts/configure-ios.mjs`, docs/06. Not run here; it needs GitHub's Mac machines.
5. **Routing server setting** (ADR 0020), docs/07.
6. **App.tsx split** into `src/app/` hooks (1,103 → about 900 lines), with no behaviour change.

**Browser run** (Playwright, with GPS positions and the routing service mocked):
- the way-back choice;
- leaving the route by car, a re-route requested and followed (new banner and "New route.");
- the field-test log exported, with readings and events.

**Fixes from that run:**
- The help dialog for "location unavailable" reopened with every failed reading. Now it is explained once per session. *This was in earlier versions too.*
- The trip menu didn't offer a log saved at the very end of guidance. Saves are now counted, and the list refreshes after each.
- Repeated GPS errors are logged once.

Tests: 163.

## 17 December 2026: v0.12.1 while the user field-tests

1. **Regression:** the field-test 1–3 simulations, re-run against v0.12, give the same results as before.
2. **New check: false re-routes in a car.** 20 simulated 6 km drives at each GPS quality, with correlated (drifting) error:
   - ~5 m of error: 0 off route;
   - ~10 m of error: 1 off route;
   - ~15 m of error: 6 off route, and 1 long enough to re-route.

   Re-routing now also requires an offset of at least 2× the phone's accuracy. That brought the very poor case to 0 re-routes (1.5× still let one through).
3. **Arrival time** (`domain/eta.ts`): from the trip's moving speed (steps between 0.5 and 45 m/s, gaps over 2 min left out, at least 2 min of moving). Clamped to 0.4–2.5× a typical speed for the mode.
4. **Weak GPS:** `ModeProfile.weakGpsM`. Both hooks expose the phone's raw accuracy.
5. **iPhone recording tip**, once (`trailback.iphoneTip`).
6. **Android speech** (`services/speech.ts`): the TextToSpeech plugin through `registerPlugin`, so the code works with or without the package; the browser speech API on the web. `configure-android.mjs` adds the `TTS_SERVICE` query.

**Browser run:**
- the arrival time;
- the weak-GPS note appears at ±80 m and clears when GPS recovers;
- the iPhone tip, with an iPhone user agent, then the "Weak GPS ±70 m" chip;
- re-routing and log export still work.

Tests: 166.

## 17 December 2026: v0.12.2 field test 4

The user walked "Test 3 WTE" (233 m way back, stops A, B "Ngooni", C) on the website on iPhone, v0.12.0, and sent six screenshots and the share link. No message.

**Screenshots:**
- **19:39:** "25 m · Turn sharp right"; the walker is off the line, cutting across towards the road, before B.
- **19:40:** "Now · Turn sharp right" at 65 m to A, 50 m past B: a **stale turn**.
- Then "Now · Keep left" at the road crossing, "Continue", and "You're back".
- **18:10:** the pre-v0.10 design, hours after the redesign went live: an **old version** in the tab.

**Cause of the stale turn:** a turn waits until the user moves *along* the path past it (ADR 0015). The fix from field test 3 dropped it only on rejoining from off route. Cutting across inside the corridor, the walker never went off route, and wasn't moving along the path's direction.

**Reproducing:**
- The share link carries the raw line, which has a plain right turn. The phone guided along the snapped line, which has a sharp one. So the exact route needs the field-test log.
- A unit test with a sharp right and a cut at 250° shows the stale turn without the fix and none with it.
- A hairpin approach keeps the turn.

**Fix:** `cutIt` in guidance.ts. The user is:
- past the turn by `rejoinSkipM`;
- at least 0.85 × `offRouteMinM` from the corner;
- moving more than 90° away from it.

The field-test 1–3 simulations, re-run, give the same results.

**Old version:** `sw.js` fetches the page with `cache: 'no-cache'` (cache v5). `services/updates.ts` compares the published main script name with the running one when the page becomes visible on the home screen, and offers Reload.

Tests: 170.
