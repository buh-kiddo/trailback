# 0015. Turn timing: allow for lag, and confirm turns before moving on

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

The first real walk ("Test 1 Trm") reported two problems:
- turn instructions came about 20 m early;
- after stepping off the path and coming back at a corner, the app showed "30 m to go" while the user stood at the corner.

At a junction, split-second instructions must be right. A simulation of that trip used its real shape, about ±5 m of GPS error, a 1 s fix delay, and the full smoothing → guidance → voice pipeline. It showed:

1. "Turn … now" was set at 25 m when walking, about 18 seconds early.
2. The position used lagged the walker by about 5 m: 1 s of fix delay plus about 2.5 s of smoothing lag (smoothing predicts ahead only above 4 m/s; see [0010](0010-gps-smoothing.md)).
3. The next turn was "the first turn more than 5 m ahead", so a turn disappeared 5 m before its corner. Together with the lag, it could vanish while the walker was still approaching.
4. Coming back to a corner from a side street, the nearest point on the path is often on the street *after* the corner. The turn was then treated as made and the next one shown. In the simulation that happened in 6 of 12 returns to a corner.

## Decision

- **Lead for lag:** when on the path and moving along it (direction of travel within 50° of the path), the user's position along the route is moved forward by speed × 3.5 s (walking) or × 1 s (above 4 m/s, where smoothing predicts), capped at 15 m. No lead when off the path, crossing it, or standing still.
- **"Now" distances** are measured from that corrected position: 10 m walking, 18 m riding, 45 m driving. The banner shows **Now** within that distance, never a negative distance.
- **Confirmed progress:** guidance keeps `confirmedM`, the furthest point reached while on the path *and moving along it*.
  - A turn stays current until `confirmedM` is 10 m past it.
  - Arriving across the path can bring `confirmedM` up to the next turn, but not past it.
  - Walking against the path, or being on it 30 m behind `confirmedM`, moves it back, so turns ahead return.
- The tests cover these situations: keeping the turn at the corner, coming back from a side street (including "Turn right now" being said), the lead only when moving along the path, "now" at 8–11 m, and going back to a corner.

## Consequences

- In the simulation:
  - "now" is said 8–9 m before each corner (was 15–19 m);
  - at the corner the screen shows 0–1 m (was 5–6 m);
  - returns to a corner from a side street give the right instruction 11 times in 12 (was 6).
- The remaining case is GPS error placing the walker on the next street, already facing the new way. Showing the following instruction is then consistent with the way they face.
- The lead assumes typical phone lag; field tests may tune `lagSecondsSlow` (`domain/guidance.ts`).

## Amendment (v0.11.1, field test 3)

- **Rejoining past a turn skips it:** if the user comes back to the path more than 25 m past a turn not yet taken, that turn is dropped. Before this, coming back across the path kept it pending and repeated its command.
- **Early off-route:** moving away from the path (heading within 50° of the line from the path to the user) counts as off route once the user is at least 15 m off and 8 m further away than when this began (walking; per mode in `modes.ts`). Both thresholds scale with the phone's raw GPS accuracy.
- Simulated on the field-test trip:
  - missed turns are noticed after 21–31 m (was 40–52 m);
  - 0 of 16 rejoins repeat the skipped command (was 9);
  - no false alarms in 320 walks along the path with GPS error up to about 14 m.

## Amendment (v0.12.2, field test 4)

A turn not yet taken is also dropped without leaving the corridor, when the user has cut the corner: they are past it along the path by 25 m, at least 0.85 × `offRouteMinM` from the corner (30 m walking), and moving more than 90° away from it. Heading towards the corner keeps the turn, so the far leg of a hairpin, close to the near one, can't skip it.
