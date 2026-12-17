# 0008. Snap to roads with OSRM map matching

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

Phone GPS drifts 5–30 m, so a recorded line can cut across buildings, and turn prompts fire early or late. The way back should follow the actual streets and paths.

## Decision

- After a trip is saved, match it to the road and path network with the **OSRM `match` service** on the **FOSSGIS community server** (`routing.openstreetmap.de`), which has walking (`routed-foot`), cycling (`routed-bike`) and driving (`routed-car`) networks built from OpenStreetMap.
- The **travel mode** is inferred from the median moving speed (under 9 km/h walking, under 25 km/h cycling, otherwise driving) and can be changed in the trip menu, which re-snaps.
- Requests follow the server's usage policy: one at a time with at least 1.1 s between them; at most 90 points each (one point per ≥ 12 m); only when a trip is saved or the user asks. The trip menu credits the service and links to OpenStreetMap's "fix the map".
- **Safety nets:** sections that do not match keep the raw GPS line; a result whose length differs from the recording by more than −30 % / +45 % is rejected; the raw track is always kept, and the user can switch back to it ("Follow the raw GPS line instead").
- Code: `src/domain/mapMatching.ts` (pure, tested) and `src/services/matching/osrmMatcher.ts` (network, tested with a fake server).

## Consequences

- The way back follows real streets and footpaths, and turns are detected where the roads actually turn.
- It needs a connection once, after saving. If offline, the trip keeps its raw line and can be snapped later from the trip menu.
- A free community service has no uptime guarantee; for a public launch, self-host OSRM or use a paid map-matching API. The endpoint is one constant in `osrmMatcher.ts`.
