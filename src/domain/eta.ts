import { distanceM } from './geo.ts';
import type { TrackPoint, TravelMode, Trip } from './types.ts';

/**
 * Estimated time of arrival on the way back.
 *
 * The best guide to how fast the user will go back is how fast they went out:
 * the trip's own moving speed (time stopped at stops and in jams excluded,
 * since the way back may not repeat them). Shared trips carry no real times,
 * so they use a typical speed for the mode.
 */
export const ETA = {
  /** Typical moving speeds (m/s): walking 4.7 km/h, cycling 15 km/h, city driving 29 km/h. */
  typicalMps: { walk: 1.3, ride: 4.2, drive: 8 } as Record<TravelMode, number>,
  /** A step counts as moving between these speeds (m/s); slower is standing, faster is a GPS jump. */
  movingMinMps: 0.5,
  movingMaxMps: 45,
  /** Steps longer than this (ms) are GPS gaps and are left out. */
  maxStepMs: 120_000,
  /** Need at least this much moving time (ms) to trust the trip's own speed. */
  minMovingMs: 120_000,
  /** The trip's speed is kept within these multiples of the typical one. */
  clamp: [0.4, 2.5] as const,
};

/** Average speed (m/s) over the steps where the user was moving, or undefined if too little to tell. */
export function movingSpeed(points: readonly TrackPoint[]): number | undefined {
  let metres = 0;
  let ms = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const dt = Math.abs(b.t - a.t);
    if (dt <= 0 || dt > ETA.maxStepMs) continue;
    const d = distanceM(a, b);
    const speed = d / (dt / 1000);
    if (speed < ETA.movingMinMps || speed > ETA.movingMaxMps) continue;
    metres += d;
    ms += dt;
  }
  return ms >= ETA.minMovingMs ? metres / (ms / 1000) : undefined;
}

/** Expected speed (m/s) for guiding along this trip. */
export function tripSpeed(trip: Trip, mode: TravelMode): number {
  const typical = ETA.typicalMps[mode];
  const own = trip.receivedAt ? undefined : movingSpeed(trip.points);
  if (own === undefined) return typical;
  return Math.min(typical * ETA.clamp[1], Math.max(typical * ETA.clamp[0], own));
}

/** "about 12 min" / "about 1 h 5 min" / "under a minute". */
export function formatEta(remainingM: number, speedMps: number): string {
  const minutes = Math.round(remainingM / speedMps / 60);
  if (minutes < 1) return 'under a minute';
  if (minutes < 60) return `about ${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `about ${h} h${m ? ` ${m} min` : ''}`;
}

/** Clock time of arrival, e.g. "19:42". */
export function arrivalClock(remainingM: number, speedMps: number, now: number = Date.now()): string {
  const at = new Date(now + (remainingM / speedMps) * 1000);
  return at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}
