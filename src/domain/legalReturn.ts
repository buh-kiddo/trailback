import { bearingDeg, distanceM, interpolate, projectOntoSegment } from './geo.ts';
import type { LatLng, TravelMode } from './types.ts';

/**
 * The legal way back for vehicles.
 *
 * On foot, retracing your exact line is right. In a car or on a bike it often
 * isn't: on a dual carriageway, flyover or one-way street the way back must
 * use the other side of the road, which can be far away, with different exits
 * and on-ramps. So for Drive and Ride the way back is asked of a routing
 * service (which knows one-way streets, turn restrictions and ramps), with
 * checkpoints along the outbound route:
 *
 * - each checkpoint must be matched to a road heading the opposite way to the
 *   outbound trip there (OSRM "bearings"), which puts it on the other carriageway;
 * - within a radius (OSRM "radiuses"), so a carriageway up to ~100 m away is found.
 *
 * Checkpoints go only where the phone actually recorded the trip. Across a GPS
 * gap the outbound line is a guess (the road route between the two ends), and a
 * checkpoint there would hold the way back to roads the user may never have
 * used (field test: a 44.5 km way back for a 27.8 km trip, looping onto the
 * Southern Bypass, when the user had driven Mombasa Road past Cabanas).
 *
 * The plain best route from B to A is asked for first. If it already passes
 * every checkpoint, it is the way back. Otherwise the way back through the
 * checkpoints is used only if it is not much longer than the plain route;
 * if it is, it is retried with fewer checkpoints, and finally the plain route is used.
 */
export const LEGAL_RETURN = {
  /** Version of these rules, stored with each plan. 2: no checkpoints across gaps, compared with the plain route (v0.11.2). */
  rules: 2,
  /** Distance between checkpoints along the outbound route (m). */
  spacingM: { drive: 1500, ride: 1000 } as Record<'drive' | 'ride', number>,
  /** How far to the side the opposite carriageway may be (m). */
  radiusM: { drive: 100, ride: 60 } as Record<'drive' | 'ride', number>,
  /** Accepted difference from the reversed outbound direction (degrees either side). */
  bearingRangeDeg: 60,
  /** Snapping radius for the start (B) and the end (A). */
  endRadiusM: 60,
  /** No checkpoints this close to either end: the way out of B and into A are left to the router. */
  endClearM: 300,
  /** Never more than this many checkpoints (long trips get wider spacing). */
  maxCheckpoints: 50,
  /** Checkpoints only within this distance of a recorded stretch (not across GPS gaps). */
  recordedNearM: 60,
  /** A way back longer than this many times the plain route, plus `extraM`, is a detour: try fewer checkpoints. */
  maxLengthFactor: 1.15,
  extraM: 400,
  /** Offer the plain route as "Shortest" only if it saves at least this much (m) and this share of the length. */
  shortestSavesM: 200,
  shortestSavesShare: 0.03,
} as const;

/** Was this way back planned with older rules, so planning it again may give a better route? */
export function isOutdatedWayBack(wayBack: { rules?: number }): boolean {
  return (wayBack.rules ?? 1) < LEGAL_RETURN.rules;
}

export function needsLegalReturn(mode: TravelMode): mode is 'drive' | 'ride' {
  return mode === 'drive' || mode === 'ride';
}

export interface Checkpoint extends LatLng {
  /** Direction of the outbound trip at this point. */
  bearingDeg: number;
}

/** Is `p` within `withinM` of one of the lines? */
function nearRecorded(p: LatLng, recorded: readonly (readonly LatLng[])[], withinM: number = LEGAL_RETURN.recordedNearM): boolean {
  for (const run of recorded) {
    for (let i = 1; i < run.length; i++) {
      if (projectOntoSegment(p, run[i - 1]!, run[i]!).distanceM <= withinM) return true;
    }
  }
  return false;
}

/**
 * Checkpoints along the outbound route, in outbound order.
 * `recorded`: the stretches the phone recorded (the track split at GPS gaps).
 * When given, no checkpoint is placed away from them.
 */
export function checkpoints(
  outbound: readonly LatLng[],
  mode: 'drive' | 'ride',
  recorded?: readonly (readonly LatLng[])[],
): Checkpoint[] {
  let total = 0;
  for (let i = 1; i < outbound.length; i++) total += distanceM(outbound[i - 1]!, outbound[i]!);
  const spacing = Math.max(LEGAL_RETURN.spacingM[mode], total / (LEGAL_RETURN.maxCheckpoints + 1));
  const out: Checkpoint[] = [];
  let along = 0;
  let next = spacing;
  for (let i = 1; i < outbound.length; i++) {
    const a = outbound[i - 1]!;
    const b = outbound[i]!;
    const d = distanceM(a, b);
    while (d > 0 && along + d >= next) {
      if (next > LEGAL_RETURN.endClearM && next < total - LEGAL_RETURN.endClearM) {
        const point = interpolate(a, b, (next - along) / d);
        if (!recorded || nearRecorded(point, recorded)) out.push({ ...point, bearingDeg: bearingDeg(a, b) });
      }
      next += spacing;
    }
    along += d;
  }
  return out;
}

/** Which checkpoints each attempt uses: all, every second, every fourth, none (the plain route). */
export function attempts(count: number): number[][] {
  const every = (n: number) => Array.from({ length: count }, (_, i) => i).filter((i) => i % n === n - 1 || n === 1);
  const list = [every(1), every(2), every(4), []];
  // Drop repeats (short trips have few checkpoints).
  return list.filter((a, i) => list.findIndex((b) => b.join() === a.join()) === i);
}

/** Path and query for an OSRM /route request: from B, through the checkpoints in reverse, to A. */
export function returnRequest(
  start: LatLng,
  finish: LatLng,
  via: readonly Checkpoint[],
  mode: 'drive' | 'ride',
): { coordinates: string; query: string } {
  const points = [start, ...[...via].reverse(), finish];
  const coordinates = points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
  const reversedVia = [...via].reverse();
  const bearings = ['', ...reversedVia.map((c) => `${Math.round((c.bearingDeg + 180) % 360)},${LEGAL_RETURN.bearingRangeDeg}`), ''];
  const radiuses = [LEGAL_RETURN.endRadiusM, ...reversedVia.map(() => LEGAL_RETURN.radiusM[mode]), LEGAL_RETURN.endRadiusM];
  const params = new URLSearchParams({
    overview: 'full',
    geometries: 'geojson',
    steps: 'true',
    bearings: bearings.join(';'),
    radiuses: radiuses.join(';'),
  });
  return { coordinates, query: params.toString() };
}

/**
 * Does `path` already pass every checkpoint (within the checkpoint radius)?
 * Then the plain route already goes back the way the user came, and forcing
 * checkpoints can only pull it onto a road that merely overlaps (field test:
 * the Nairobi Expressway, built directly above Mombasa Road).
 */
export function passesCheckpoints(path: readonly LatLng[], via: readonly LatLng[], mode: 'drive' | 'ride'): boolean {
  return via.every((c) => nearRecorded(c, [path], LEGAL_RETURN.radiusM[mode]));
}

/** Is the plain route worth offering as a shorter alternative? */
export function worthOfferingShortest(sameRoadsM: number, plainM: number): boolean {
  const saved = sameRoadsM - plainM;
  return saved >= LEGAL_RETURN.shortestSavesM && saved >= sameRoadsM * LEGAL_RETURN.shortestSavesShare;
}

/** Is a way back that keeps to the outbound roads a sensible length compared with the plain best route? */
export function isReasonableReturn(returnM: number, plainM: number): boolean {
  return returnM <= plainM * LEGAL_RETURN.maxLengthFactor + LEGAL_RETURN.extraM;
}
