import type { TravelMode } from './types.ts';

/**
 * How guidance behaves for each way of travelling. A car covers 120 m in a few
 * seconds, so it needs turn warnings much earlier than someone on foot, and a
 * wider corridor before "off route" (lanes, slip roads and GPS lag at speed).
 * Values are starting points for field testing.
 */
export interface ModeProfile {
  /** First spoken warning before a turn (m). */
  turnEarlyM: number;
  /** "Turn left now" (m), measured from where the user is now (guidance allows for GPS lag). */
  turnNowM: number;
  /** Show the turn in the banner from this far ahead (m). */
  turnPreviewM: number;
  /** Distance from the path (m) that counts as off route; widened up to the max when GPS is poor. */
  offRouteMinM: number;
  offRouteMaxM: number;
  /** "You've arrived" within this distance of the end (m). */
  arrivalM: number;
  /** Minutes in one place before suggesting a stop. Longer when driving, so traffic jams don't count. */
  dwellMinutes: number;
  /**
   * Early off-route: moving away from the path, at least this far from it (m)...
   * (instead of waiting for offRouteMinM, which took ~40 m of walking the wrong way in field test 3)
   */
  earlyOffM: number;
  /** ...and having moved this much further away (m) since heading away began. */
  earlyGrowthM: number;
  /**
   * GPS worse than this (the phone's accuracy, m) is shown as "Weak GPS": directions
   * may come late and off-route warnings are held back, so the user knows why.
   */
  weakGpsM: number;
}

export const MODE_PROFILE: Record<TravelMode, ModeProfile> = {
  walk: { turnEarlyM: 120, turnNowM: 10, turnPreviewM: 250, offRouteMinM: 35, offRouteMaxM: 60, arrivalM: 25, dwellMinutes: 3, earlyOffM: 15, earlyGrowthM: 8, weakGpsM: 30 },
  ride: { turnEarlyM: 200, turnNowM: 18, turnPreviewM: 400, offRouteMinM: 40, offRouteMaxM: 70, arrivalM: 30, dwellMinutes: 3, earlyOffM: 20, earlyGrowthM: 10, weakGpsM: 40 },
  drive: { turnEarlyM: 400, turnNowM: 45, turnPreviewM: 800, offRouteMinM: 50, offRouteMaxM: 90, arrivalM: 40, dwellMinutes: 6, earlyOffM: 30, earlyGrowthM: 15, weakGpsM: 50 },
};

export const TRAVEL_MODES: readonly TravelMode[] = ['walk', 'ride', 'drive'];

/** Short labels for buttons. */
export const MODE_SHORT_LABEL: Record<TravelMode, string> = { walk: 'Walk', ride: 'Ride', drive: 'Drive' };
