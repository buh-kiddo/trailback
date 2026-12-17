# 0014. Street names from the map-matching request

- **Status:** Accepted (extends [0008](0008-snap-to-roads-with-osrm.md))
- **Date:** 2026-12-17

## Context

"Turn left in 80 m" is harder to follow than "Turn left onto Moi Avenue in 80 m". The usual way to get names is reverse geocoding (one lookup per position), which is slow and needs another service with its own usage limits.

## Decision

- Trips are already snapped to roads with OSRM's `match` service. Adding `steps=true` to that request makes OSRM return the route as **steps, one per road, each with its name** (`name`, or the road number `ref` when unnamed) and its own geometry. No extra requests, no extra service.
- The snapped path is built from the step geometries, so each point carries its road name. Names are stored on `MatchedRoute.streets` as runs (index where a name starts), which is a few dozen entries per trip. The text is capped at 60 characters, since it comes from a web service.
- **A name belongs to a segment** (the road from point i to i+1), not to a point. OSRM geometries have few points along straight roads, so nearest-point matching gave corners the wrong name; this was caught in testing.
- When guidance is built, names are copied onto the evenly spaced route by nearest segment, searching forward along the path. Each turn gets the name of the road after it when that differs from the road before it. The banner and the voice use it ("Continue on A104", "Turn right onto Moi Avenue now").

## Consequences

- Names appear only on snapped trips (most trips: snapping runs after saving when there is signal). Unsnapped trips are guided as before.
- Trips snapped before v0.9 have no names. The trip menu offers *Snap again to add street names*.
- Names are as good as OpenStreetMap's. In Nairobi most main roads are named; many small lanes aren't, and then the instruction simply has no name.
- Responses are larger with steps (roughly double), still a few tens of KB per kilometre.
