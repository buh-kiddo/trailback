import { resample } from './route.ts';
import type { LatLng } from './types.ts';

/**
 * A short walk through Nairobi's CBD, used by demo mode so the app can be shown
 * without travelling. The corners double as stops B, C and D.
 */
const WAYPOINTS: LatLng[] = [
  { lat: -1.28745, lng: 36.81722 },
  { lat: -1.28472, lng: 36.81998 },
  { lat: -1.28339, lng: 36.82278 }, // B
  { lat: -1.28531, lng: 36.82488 },
  { lat: -1.28842, lng: 36.82733 }, // C
  { lat: -1.2912, lng: 36.82497 },
  { lat: -1.29268, lng: 36.82197 },
  { lat: -1.2946, lng: 36.82085 }, // D
];
const STOP_AT_WAYPOINT = new Set([2, 4, 7]);

export interface SampleTrack {
  points: LatLng[];
  /** Indices into `points` where demo mode marks a stop. */
  stopIndices: number[];
}

/** Builds the demo walk, spaced `stepM` apart with a little random GPS-like noise. */
export function sampleTrack(stepM = 7, noiseDeg = 0.00003, random: () => number = Math.random): SampleTrack {
  const points: LatLng[] = [];
  const stopIndices: number[] = [];
  for (let i = 0; i < WAYPOINTS.length - 1; i++) {
    const leg = resample([WAYPOINTS[i]!, WAYPOINTS[i + 1]!], stepM);
    leg.forEach((p, j) => {
      if (j === 0 && i > 0) return; // shared corner already added
      points.push({ lat: p.lat + (random() - 0.5) * noiseDeg, lng: p.lng + (random() - 0.5) * noiseDeg });
    });
    if (STOP_AT_WAYPOINT.has(i + 1)) stopIndices.push(points.length - 1);
  }
  return { points, stopIndices };
}

/** Adds GPS-like noise to an existing path (used to simulate the way back). */
export function jitter(path: readonly LatLng[], noiseDeg = 0.00004, random: () => number = Math.random): LatLng[] {
  return path.map((p) => ({ lat: p.lat + (random() - 0.5) * noiseDeg, lng: p.lng + (random() - 0.5) * noiseDeg }));
}
