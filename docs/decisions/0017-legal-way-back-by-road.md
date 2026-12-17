# 0017. A legal way back by road for vehicles; GPS gaps filled by road

- **Status:** Accepted (extends [0008](0008-snap-to-roads-with-osrm.md) and [0014](0014-street-names-from-map-matching.md))
- **Date:** 2026-12-17

## Context

Trailback's way back reverses the recorded line. That is right on foot, but in a car or on a bike it is often illegal or impossible:
- on a dual carriageway the return is on the other side, sometimes far away where the two sides separate;
- flyovers, underpasses, exits and on-ramps differ by direction;
- one-way streets have to be avoided altogether.

The owner's second field test (a 24 km drive recorded on the website) also showed four GPS gaps of 3.7–5.8 km, because phones stop GPS for web pages when the screen is off. Reversed, those gaps would cut straight across the city.

## Decision

**The way back by road (Drive and Ride):**
- After a trip is snapped, ask OSRM's `route` service (the same FOSSGIS server and policy as matching) for a route from the last stop to the first.
- **Checkpoints** go every 1.5 km (driving) or 1 km (riding) along the outbound route, at most 50, none within 300 m of either end. Each carries:
  - a **bearing** constraint: the outbound direction reversed, ±60°, so it must be met on a road heading back;
  - a **radius**: 100 m driving, 60 m riding, so the opposite carriageway is found even where the two sides are apart.

  Together these keep the route on the same roads, on the correct side. Where the sides separate more than that, or a ramp differs, the router chooses the legal connection.
- **Fallbacks:**
  1. If no route is found, or it is longer than 1.6× the outbound trip plus 500 m (a detour), retry with every second checkpoint.
  2. Then every fourth.
  3. Then none (the best route from B to A).
- The plan is stored on the trip (`Trip.wayBack`), with street names, so it works offline. The offline map download covers it as well as the outbound line.
- Guidance runs on it unchanged: turns, street names, off-route help and turn timing.
- **When it is not used:**
  - walking;
  - following a trip forward;
  - when the user chooses *Retrace my exact line*;
  - when the plan was made for a different travel mode.
- Editing a trip's line drops the plan; it is planned again after the trip is re-snapped.

**GPS gaps:**
- When snapping, a jump of 300 m or more between consecutive points splits the track. Each continuous run is matched on its own.
- Each gap is filled with the road route between its ends, unless that is more than 3× the straight distance plus 1 km; then the straight line stays.
- The length check allows for the extra length the roads add.
- The trip card shows "GPS lost for …" for a recording with gaps (a jump of 300 m that also took 20 s or more), and "GPS gaps filled by road" once filled.

**Preventing gaps:**
- On the website, a notice appears after the screen was off during a recording.
- In the Android app, a one-time prompt to set battery use to Unrestricted, with a button to the app's settings.

## Consequences

- Driving back follows legal roads on the correct side. Without signal when the trip is saved, the way back retraces the line until it can be planned (trip menu: *Plan the way back by road*).
- One more request per trip, or a few with fallbacks; gaps add one request each. All are spaced at least 1.1 s apart.
- The route is the router's legal choice between checkpoints, so in places it can differ from the exact road taken (for example, a different ramp).
- Tested against responses in OSRM's documented shapes:
  - the opposite carriageway on a divided highway;
  - fallbacks after an unreachable checkpoint and a detour;
  - no route at all;
  - a 3 km gap filled by road.

  The live service couldn't be reached from the development machine. Phone checklist rows 37–40 are the field check.

## Amendment (v0.11.2, Test 2 way back)

- Checkpoints are placed only within 60 m of stretches the phone recorded, never across GPS gaps (where the outbound line is a guessed route).
- The plain best route from B to A is requested first. If it passes every checkpoint (within the checkpoint radius), it is the way back. This avoids pulling the route onto a road that only overlaps the one driven, such as the Nairobi Expressway above Mombasa Road.
- A way back through checkpoints is accepted only if it is at most 1.15 × the plain route + 400 m (it was 1.6 × the outbound trip + 500 m).
- Field result: Test 2 went from 44.5 km (Southern Bypass loop) to 29.85 km (Mombasa Road).
