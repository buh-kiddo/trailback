# 0010. GPS smoothing with a Kalman-style filter

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

Phone GPS wobbles by 5–30 m, more between tall buildings. That made the recorded line zig-zag, gave road matching ([0008](0008-snap-to-roads-with-osrm.md)) a noisier input, made the dot and arrow jitter on the way back, and made the off-route warning switch on and off at the edge of the path. Snapping to roads only helps after saving, and only with a connection.

## Decision

Smooth every fix, both while recording and on the way back, with a small Kalman-style filter (`src/domain/smoothing.ts`):

- **Weigh by accuracy.** Each fix is blended with the current estimate in proportion to the two uncertainties: a precise fix pulls hard, a vague one barely.
- **Movement noise from speed.** Between fixes, uncertainty grows with how fast the user seems to move, after subtracting the expected GPS wobble, so walking is not mistaken for driving.
- **Predict at vehicle speeds only.** Above 4 m/s the estimate is moved ahead along a running velocity, so it does not trail behind a car. Below that, steps are smaller than the wobble, so prediction would only add noise.
- **Catch up and stop cleanly.** A fix far outside the expected error widens the uncertainty so the estimate catches up after a turn. When a vehicle's fixes stop moving, its velocity is dropped quickly.
- **Glitches.** A single fix implying more than 70 m/s from the estimate is discarded; three in a row mean the estimate is wrong, so it restarts there. It also restarts after a gap of more than 60 s.
- **Off-route hysteresis** (`guidance.ts`): leave the route at more than 35 m, rejoin at less than 70% of that.

Tuning was chosen by simulation (`smoothing.test.ts` plus a measurement script; results in the development log):

| Case | Raw error | Smoothed |
|---|---|---|
| Walking, ±10 m wobble | 7.9 m | 4.9 m |
| Walking in a city, ±20 m | 16.7 m | 10.5 m |
| Driving 54 km/h, ±6 m | 5.0 m | 4.2 m |
| Car stops at lights | | within 1–3 m after 10 s |

## Consequences

- Smoother lines, a steadier dot and arrow, and fewer false off-route warnings, with or without a connection.
- The smoothed positions are what gets saved; the raw fixes are not kept. Snap to roads still runs on top.
- The settings are named constants (`SMOOTHING`, `VELOCITY_BLEND`, `PREDICT_ABOVE_MPS`, `GUIDANCE.rejoinFactor`) for tuning after field tests.
