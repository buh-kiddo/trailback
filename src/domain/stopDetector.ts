import { distanceM } from './geo.ts';
import type { Fix, LatLng } from './types.ts';

/**
 * Notices when the user has stayed in one place for a while during a recording
 * ("dwelled"), so the app can offer to mark it as a stop. It suggests; the user
 * decides.
 */
export const DWELL = {
  /** Staying within this distance (m) of where the pause began counts as "in one place". */
  radiusM: 35,
  /** How long (minutes) to stay before suggesting a stop. */
  minMinutes: 3,
  /** Don't suggest places this close (m) to a stop that is already marked. */
  nearExistingStopM: 60,
  /** After a suggestion, the user must move this far (m) away before the next one. */
  leaveRadiusM: 80,
} as const;

export interface DwellSuggestion {
  /** Where the pause is: the average of the fixes during it. */
  position: LatLng;
  /** When the pause began (epoch ms). */
  since: number;
  minutes: number;
}

export interface StopDetector {
  /**
   * Feeds a (smoothed) fix; returns a suggestion the moment a pause qualifies, else null.
   * `minMinutes` can change during a recording (the travel mode sets it, see modes.ts).
   */
  next(fix: Fix, existingStops: readonly LatLng[], minMinutes?: number): DwellSuggestion | null;
}

export function createStopDetector(): StopDetector {
  let anchor: { at: LatLng; since: number; sumLat: number; sumLng: number; count: number } | null = null;
  /** Where the last suggestion was made; no new one until the user has left it. */
  let suggestedAt: LatLng | null = null;

  return {
    next(fix, existingStops, minMinutes = DWELL.minMinutes) {
      if (suggestedAt) {
        if (distanceM(suggestedAt, fix) < DWELL.leaveRadiusM) return null;
        suggestedAt = null;
      }

      if (!anchor || distanceM(anchor.at, fix) > DWELL.radiusM) {
        anchor = { at: { lat: fix.lat, lng: fix.lng }, since: fix.timestamp, sumLat: fix.lat, sumLng: fix.lng, count: 1 };
        return null;
      }
      anchor.sumLat += fix.lat;
      anchor.sumLng += fix.lng;
      anchor.count += 1;

      const minutes = (fix.timestamp - anchor.since) / 60_000;
      if (minutes < minMinutes) return null;

      const position = { lat: anchor.sumLat / anchor.count, lng: anchor.sumLng / anchor.count };
      const since = anchor.since;
      anchor = null;
      suggestedAt = position;
      if (existingStops.some((s) => distanceM(s, position) < DWELL.nearExistingStopM)) return null;
      return { position, since, minutes: Math.floor(minutes) };
    },
  };
}
