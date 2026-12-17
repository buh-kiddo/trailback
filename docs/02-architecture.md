# 2. Architecture

## Layers

```mermaid
flowchart TD
  UI["screens/ + components/<br/>React UI"] --> App["app/<br/>App's helper hooks: trip services, logs, shared trips"]
  UI --> Hooks["hooks/<br/>useRecording, useReturnNavigation"]
  App --> Hooks
  App --> Services
  Hooks --> Domain["domain/<br/>pure TypeScript logic"]
  Hooks --> Services["services/<br/>GPS, storage, speech, wake lock"]
  Services -. "implements" .-> Ports["LocationSource / TripRepository interfaces"]
```

Dependencies point one way only: the UI knows about hooks, hooks know about the domain and services, and the **domain depends on nothing**: no React, no browser APIs. That gives three benefits:

1. **Testable.** All of the routing logic is unit-tested in plain Node, with no browser.
2. **Replaceable edges.** GPS comes through a `LocationSource` interface with three implementations: the browser's Geolocation API, Android background GPS (Capacitor plugin) and a simulator for demo mode. `services/location/index.ts` picks the right one. Storage works the same way through `TripRepository`.
3. **Portable.** The domain folder can be reused unchanged in a React Native or Capacitor app.

## Data model

```ts
Trip {
  schemaVersion: 1
  id, name, startedAt, endedAt, distanceM
  points: TrackPoint[]   // { lat, lng, t, accuracy }, in recorded order
  stops:  Stop[]         // { id, label: "A", name: "Office", lat, lng, t, pointIndex }
}
```

`schemaVersion` exists so that saved trips can be migrated if the format changes. Old data must always still load.

## Recording: what happens to each GPS fix

```mermaid
flowchart LR
  G[raw GPS fix] --> K[smoother: weigh by accuracy, predict at vehicle speed, drop glitches] --> F[smoothed fix]
  F --> A{accuracy ≤ 50 m?}
  A -- no --> X1[show on map only]
  A -- yes --> B{moved ≥ max 4 m, 0.4 × accuracy?}
  B -- no --> X2[ignore: standing still / jitter]
  B -- yes --> C{speed ≤ 70 m/s?}
  C -- no --> X3[ignore: GPS glitch]
  C -- yes --> K[keep point, add distance]
  K --> D[every 5 points: save draft]
```

- The first kept point becomes stop **A**.
- On **Finish**, if the last marked stop is more than 25 m from where you are, the finishing point is added as the final stop, so the way back always has a clear start.
- A **draft** is saved every 5 points. If the app is closed mid-trip, the next launch offers to recover it.

Code: `src/domain/recorder.ts`.

**Storage:** trips and the draft are in IndexedDB, one record per trip ([ADR 0012](decisions/0012-trips-in-indexeddb.md)). `openTripRepository()` loads them all before the first screen is drawn; after that, reads come from memory and saves are written in the background, in order (`cachedTripRepository.ts`). Draft saves are coalesced so only the newest is written. Trips saved in localStorage by v0.6 and earlier are moved across on first start.

**Travel modes** (`domain/modes.ts`): one profile per mode (walk, ride, drive) holds the turn-warning distances, the off-route corridor, the arrival radius and the stop-suggestion wait. The route carries its mode, and guidance, voice and the recorder read the profile instead of fixed numbers.

**Street names** ([ADR 0014](decisions/0014-street-names-from-map-matching.md)): the road-matching request asks for steps, and each step is one named road. The snapped path is rebuilt from the steps, so every point knows its road; names are stored as runs (`domain/streets.ts`). A name belongs to the segment ending at a point, because road data has few points on straight roads. When the route is built, names are copied onto it by nearest segment, and each turn is named after the road it turns onto when that differs from the road it leaves.

**Editing** (`domain/tripEdit.ts`): `findSpikes` finds one or two points that jump at least 25 m away and straight back. `applyEdit` trims by distance, removes spikes and stops, re-adds start and end stops, re-letters, and drops the snapped route when the line changed.

**Sharing** ([ADR 0013](decisions/0013-share-trips-as-self-contained-links.md)): `domain/sharedTrip.ts` turns a trip into a small payload: the simplified path (`route.ts` `simplify`, Douglas–Peucker) as an encoded polyline (`polyline.ts`), plus stops and notes. `services/shareLink.ts` compresses it into the `#trip=` part of a link. `services/share.ts` hands the link to the share sheet, or copies it. Incoming payloads and GPX files (`gpx.ts` `gpxToTrip`) are untrusted: `tripFromPath` checks coordinates and trims text and counts before anything is saved. **Following forward** builds guidance on the reversed trip (`reversedTrip`, `buildRoute(trip, 'forward')`), so all the way-back logic is reused unchanged.

**Compass mode:** `hooks/useHeading.ts` decides which way is "up". Above 2.5 m/s (riding, driving) it uses the direction of travel from GPS, because a phone in a pocket or a car mount doesn't face the way you go. Slower, it uses the phone's compass (`services/compass.ts`) when there is one. The map is turned to match, the position dot shows a cone for the heading, and the arrow in the instruction banner is turned by the same amount so it agrees with the map.

**Stop suggestions:** every smoothed fix also goes to `stopDetector.ts`. Staying within 35 m for 3 minutes, away from existing stops, raises a suggestion; the user chooses whether to mark it. Stops can carry a note and a photo id; photos themselves are in IndexedDB (`services/storage/photoStore.ts`, [ADR 0011](decisions/0011-photos-in-indexeddb.md)).

## The way back: how guidance is computed

Built once when the user taps **Take me back** (`src/domain/returnRoute.ts`):

1. **Reverse** the recorded points.
2. **Resample** to an even 8 m spacing. Raw GPS is dense when stationary and sparse at speed; even spacing makes turn detection and progress work the same for walking and driving.
3. **Cumulative distance** for every point, so any position can be expressed as "metres along the route".
4. **Place stops** on the route by nearest point, in the order they will be passed.
5. **Detect turns**: at each point, compare the bearing of the 16 m before it with the 16 m after it. A change of 35° or more is a turn. Neighbouring detections of the same bend are merged, keeping the sharpest. Turns are graded *keep* (35–55°), *turn* (55–100°), *sharp* (100–150°) and *U-turn* (over 150°).

Run on every GPS fix (`src/domain/guidance.ts`):

1. **Locate** the user: project the fix onto route segments, searching first from 15 segments behind to 60 ahead of the last known position. Searching locally stops the tracker jumping to another part of a route that crosses itself. If nothing local is within 50 m, search the whole route.
2. **Progress** = distance along the route at the projected point; **remaining** = total − progress.
3. **Off route** if the distance to the path is more than 35 m (widened up to 60 m when GPS accuracy is poor). Once off route, the user must come back within 70% of that distance to count as on route again, so the warning doesn't flicker at the edge. Fixes are smoothed first (`domain/smoothing.ts`, [ADR 0010](decisions/0010-gps-smoothing.md)).
4. **Arrow**: on route, it points at the path about 24 m ahead, which smooths out GPS wobble. Off route, it points back to the path: to the nearest spot, nudged up to 60 m further along when that is barely further away (≤ 2% + 3 m), so someone walking beside the path isn't sent back over ground already covered. It never aims past the next stop. A dashed line on the map joins the user to that spot.
5. **Which side:** the direction of travel comes from successive positions (`domain/course.ts`: a new direction once the user has moved 8 m or more, forgotten after 20 s standing still). Off route, it turns the compass direction into "The path is on your left / right / ahead / behind you", on screen and spoken.
5. **Arrived** when on route within the mode's arrival distance (25 m walking).
6. **Where you are now** ([ADR 0015](decisions/0015-turn-timing-and-confirmation.md)): the position is a few seconds old (about 1 s from the phone, plus about 2.5 s of smoothing lag when walking). When moving along the path, the user is placed that much further on (at most 15 m).
7. **Which turn is next:** a turn stays current until the user is 10 m past it *and moving along the path*. Coming back to the path across it (from a side street at a corner) therefore can't skip the turn. Walking back against the path's direction brings turns ahead back.

Voice prompts (`src/domain/announcer.ts`) are decided by a pure function that remembers what it has said, so each prompt is spoken once: an early warning before a turn and "now" just before it (walking: 120 m and 10 m; distances per mode in `modes.ts`), "Passing C" at each stop, an off-route warning (repeatable after rejoining), and arrival.

## Snap to roads (v0.3)

After saving, the track is thinned to one point per ≥ 12 m, split into requests of ≤ 90 points that share their boundary point, and sent one by one (≥ 1.1 s apart) to OSRM's `match` service for the travel mode's network. Answers are stitched together; sections that fail keep the raw line. The result is stored as `trip.matched` beside the untouched raw points, and `tripPath(trip)` decides which line the map and the way back use. See [ADR 0008](decisions/0008-snap-to-roads-with-osrm.md).

## Maps and offline (v0.3)

```mermaid
flowchart LR
  ML[MapLibre] -- "tbmap://…" --> P[mapProtocol]
  P -- "tiles, fonts, icons" --> C{in cache?}
  C -- yes --> R[serve from device]
  C -- no --> N[fetch OpenFreeMap] --> V[(viewed cache)]
  P -- "style, tile index" --> NF[network first] -->|offline| R
  S[Save map for offline use] --> O[(offline cache)]
```

`MapEngine` (`components/mapEngine.ts`) owns the MapLibre map and Trailback's layers; `MapView.tsx` is a thin React wrapper. See [ADR 0007](decisions/0007-vector-maps-with-offline-download.md).

## Platform features used

| Feature | Used for | If unavailable |
|---|---|---|
| Geolocation (`watchPosition`, high accuracy) | GPS in the browser | Clear error message; demo still works |
| Background geolocation (Android app) | GPS with the screen locked | Falls back to the help dialog with *Open settings* |
| Cache API | Map data on the device (viewed and offline) | Map works online only |
| Screen Wake Lock | Keep screen on so GPS continues | Note on screen asks the user to keep it on |
| Speech synthesis | Voice prompts | Silent; on-screen guidance continues |
| Service worker (web only) | Open the app offline | Works online only |
| IndexedDB | Trips, draft and stop photos ([ADR 0012](decisions/0012-trips-in-indexeddb.md)) | Trips fall back to localStorage, then to memory for the session (e.g. private browsing) |
| Device orientation (compass) | Compass mode while standing or walking | The map turns with the direction of travel from GPS instead |

## Tuning values

All thresholds are named constants at the top of the files they belong to (`TRACK_FILTER`, `GUIDANCE`, `RETURN_STEP_M`, …), so field testing can adjust them in one place.
