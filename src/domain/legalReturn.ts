import { bearingDeg, distanceM, interpolate } from './geo.ts';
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
 * If that fails or makes a long detour, it is retried with fewer checkpoints,
 * and finally with none (the plain best route from B to A).
 */
export const LEGAL_RETURN = {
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
  /** A way back longer than this many times the outbound trip, plus `extraM`, is a detour: try fewer checkpoints. */
  maxLengthFactor: 1.6,
  extraM: 500,
} as const;

export function needsLegalReturn(mode: TravelMode): mode is 'drive' | 'ride' {
  return mode === 'drive' || mode === 'ride';
}

export interface Checkpoint extends LatLng {
  /** Direction of the outbound trip at this point. */
  bearingDeg: number;
}

/** Checkpoints along the outbound route, in outbound order. */
export function checkpoints(outbound: readonly LatLng[], mode: 'drive' | 'ride'): Checkpoint[] {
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
        out.push({ ...interpolate(a, b, (next - along) / d), bearingDeg: bearingDeg(a, b) });
      }
      next += spacing;
    }
    along += d;
  }
  return out;
}

/** Which checkpoints each attempt uses: all, every second, every fourth, none. */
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

/** Is a planned way back a sensible length compared with the outbound trip? */
export function isReasonableReturn(returnM: number, outboundM: number): boolean {
  return returnM <= outboundM * LEGAL_RETURN.maxLengthFactor + LEGAL_RETURN.extraM;
}
