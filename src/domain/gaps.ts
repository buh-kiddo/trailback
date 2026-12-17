import { distanceM } from './geo.ts';
import type { LatLng, TrackPoint } from './types.ts';

/**
 * GPS gaps: stretches where the recording has no points, so the trip line is a
 * straight jump between two fixes far apart. On the website this happens
 * whenever the screen is off (phones stop GPS for web pages); in apps, when the
 * phone's battery saver stops background apps.
 */
export const GAPS = {
  /** A jump longer than this (m) between two consecutive points is a gap. */
  minGapM: 300,
  /** ...and, for recordings (which have times), at least this long without a fix (ms). */
  minGapMs: 20_000,
} as const;

export interface Gap {
  /** The gap is between points[index] and points[index + 1]. */
  index: number;
  /** Straight-line length of the jump (m). */
  lengthM: number;
}

/** Gaps in a line, by distance only (for paths without times, e.g. matching input). */
export function findGapsByDistance(points: readonly LatLng[], minGapM: number = GAPS.minGapM): Gap[] {
  const gaps: Gap[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const lengthM = distanceM(points[i]!, points[i + 1]!);
    if (lengthM >= minGapM) gaps.push({ index: i, lengthM });
  }
  return gaps;
}

/** Gaps in a recording: a long jump that also took a long time, so GPS really was lost. */
export function findRecordingGaps(points: readonly TrackPoint[]): Gap[] {
  return findGapsByDistance(points).filter((g) => points[g.index + 1]!.t - points[g.index]!.t >= GAPS.minGapMs);
}

/** Splits a line into runs at the gaps: each run is continuous; the gap lies between one run's last point and the next run's first. */
export function splitAtGaps<T extends LatLng>(points: readonly T[], minGapM: number = GAPS.minGapM): T[][] {
  const runs: T[][] = [];
  let current: T[] = [];
  points.forEach((p, i) => {
    const previous = points[i - 1];
    if (previous && distanceM(previous, p) >= minGapM) {
      runs.push(current);
      current = [];
    }
    current.push(p);
  });
  if (current.length) runs.push(current);
  return runs;
}
