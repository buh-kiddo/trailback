import { projectOntoSegment } from './geo.ts';
import type { LatLng } from './types.ts';

/**
 * Street names along a path, stored compactly: one entry where each name
 * starts ("from" is an index into the path), rather than a name per point.
 * An empty name means an unnamed road or path, or a stretch that couldn't be
 * matched to roads.
 *
 * A point's name is the road of the segment that ends at it (the first point
 * takes its first segment's). So a corner belongs to the road you arrive on,
 * and the segment from point i to i+1 is named by point i+1. Road data has few
 * points along straight roads, so names must follow segments, not nearest points.
 */
export interface StreetRun {
  from: number;
  name: string;
}

export function compressStreets(names: readonly string[]): StreetRun[] {
  const runs: StreetRun[] = [];
  names.forEach((name, i) => {
    if (runs[runs.length - 1]?.name !== name) runs.push({ from: i, name });
  });
  return runs;
}

export function expandStreets(runs: readonly StreetRun[], length: number): string[] {
  const names: string[] = new Array<string>(length).fill('');
  runs.forEach((run, r) => {
    const end = Math.min(length, runs[r + 1]?.from ?? length);
    for (let i = Math.max(0, run.from); i < end; i++) names[i] = run.name;
  });
  return names;
}

/** Name of each segment: entry i is the road from point i to point i+1. */
export function segmentNames(runs: readonly StreetRun[], length: number): string[] {
  return expandStreets(runs, length).slice(1);
}

/** The runs for the same path travelled the other way (keeping the segment rule above). */
export function reverseStreets(runs: readonly StreetRun[], length: number): StreetRun[] {
  const segments = segmentNames(runs, length).reverse();
  return compressStreets(segments.length ? [segments[0]!, ...segments] : []);
}

/** A street name, measured as distance along a route. */
export interface StreetSpan {
  at: number;
  name: string;
}

/**
 * Transfers street names from the snapped path onto the evenly resampled route
 * (which follows the same line). Each route point takes the name of the nearest
 * snapped segment, searched in a window that moves forward along the snapped
 * path, so it stays fast for long trips and doesn't jump to a crossing road.
 * `names[i]` is the name of segment source[i] → source[i+1].
 */
export function streetSpans(
  route: readonly LatLng[],
  cumulative: readonly number[],
  source: readonly LatLng[],
  names: readonly string[],
): StreetSpan[] {
  const spans: StreetSpan[] = [];
  let cursor = 0;
  route.forEach((p, i) => {
    let best = cursor;
    let bestM = Infinity;
    for (let j = Math.max(0, cursor - 3); j < Math.min(source.length - 1, cursor + 120); j++) {
      // A tie (a corner touches both roads) goes to the later segment: the road being turned onto.
      const d = projectOntoSegment(p, source[j]!, source[j + 1]!).distanceM;
      if (d <= bestM + 0.01) {
        if (d < bestM - 0.01 || j > best) best = j;
        bestM = Math.min(bestM, d);
      }
    }
    cursor = best;
    const name = bestM < 40 ? (names[best] ?? '') : '';
    if (spans[spans.length - 1]?.name !== name) spans.push({ at: cumulative[i]!, name });
  });
  return spans;
}

/** The street at a distance along the route ('' if unnamed or unknown). */
export function streetAt(spans: readonly StreetSpan[], alongM: number): string {
  let name = '';
  for (const s of spans) {
    if (s.at > alongM) break;
    name = s.name;
  }
  return name;
}
