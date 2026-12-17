# 0019. Re-routing for Drive and Ride

- **Status:** Accepted (builds on [0017](0017-legal-way-back-by-road.md))
- **Date:** 2026-12-17

## Context

Off route, guidance says how far the path is and in which direction ("The path is 60 metres to your right"). On foot that is enough. In a car, after a missed exit or a closed road, the driver can't head straight for the path. They need a legal route back onto it, on the correct side of a divided road.

## Decision

- **When:** Drive or Ride, off route for 8 s (riding: 10 s), at most once every 20 s and 30 times per trip (fair use of the free routing service). Never on foot.
- **Where to:** a join point 400 m (riding: 200 m) beyond the furthest point reached on the route, so the route ahead is rejoined, not the bit just missed.
- **Request:** OSRM `route` from the current position to the join point.
  - The start's bearing is the direction of travel (±90°), so the route doesn't begin with a U-turn behind the car. If no road nearby runs that way, it is asked again without it.
  - The join point's bearing is the route's direction there (±45°, within 40 m), so it arrives on the right carriageway.
  - A route more than 4× the straight distance + 2 km is refused.
- **Then:** the detour and the rest of the route become one new route (`domain/reroute.ts`, built by the shared `assembleRoute`), with:
  - street names for both parts;
  - the remaining stops;
  - the same destination.

  Guidance restarts on it, says "New route.", and the banner and map update.
- **Without signal,** or with no route found, the banner says so ("No signal for a new route: head back to the path") and guidance carries on as before.
- A late answer is ignored if guidance stopped, restarted or the user got back on route meanwhile.

## Consequences

- Drivers get usable directions after a mistake. The way back stays the planned one wherever the user is on it.
- Each re-route is a request to the routing service. The limits keep a trip well within the FOSSGIS usage policy, and an own server ([ADR 0020](0020-configurable-routing-server.md)) removes the concern.
- Checked against the real service on field test 2's roads, with a car facing the wrong way:
  - at 5 km: a 347 m loop;
  - at 20 km: a 2.6 km highway turnaround;
  - at 12 km: no road ran the car's way nearby, and the request without the heading found the route.

## Amendment (v0.12.1)

Re-routing also requires the user to be more than 2× the phone's own GPS accuracy from the route. In simulated drives with very poor GPS (±30 m), this removed the one false re-route in 20, without delaying real ones (a wrong road soon puts the car well beyond that).
