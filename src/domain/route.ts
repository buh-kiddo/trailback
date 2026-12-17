import { distanceM, interpolate } from './geo.ts';
import type { LatLng } from './types.ts';

/**
 * Re-spaces a polyline so consecutive points are `stepM` metres apart (the last
 * gap may be shorter). GPS tracks are irregular — dense when you stand still,
 * sparse at speed — and evenly spaced points make turn detection and progress
 * tracking behave the same at walking and driving speeds.
 */
export function resample(points: readonly LatLng[], stepM: number): LatLng[] {
  if (stepM <= 0) throw new RangeError('stepM must be positive');
  const first = points[0];
  if (!first) return [];
  const out: LatLng[] = [first];
  let prev = first;
  let carried = 0;
  for (let i = 1; i < points.length; i++) {
    const next = points[i]!;
    let segment = distanceM(prev, next);
    while (segment > 0 && carried + segment >= stepM) {
      const p = interpolate(prev, next, (stepM - carried) / segment);
      out.push(p);
      prev = p;
      segment = distanceM(prev, next);
      carried = 0;
    }
    carried += segment;
    prev = next;
  }
  const last = points[points.length - 1]!;
  if (distanceM(out[out.length - 1]!, last) > 0.5) out.push(last);
  return out;
}

/** Running distance from the first point to each point, in metres. */
export function cumulativeDistances(points: readonly LatLng[]): number[] {
  const cum: number[] = [];
  let total = 0;
  points.forEach((p, i) => {
    if (i > 0) total += distanceM(points[i - 1]!, p);
    cum.push(total);
  });
  return cum;
}

/** Index of the point closest to `target` (linear scan). */
export function nearestPointIndex(points: readonly LatLng[], target: LatLng): number {
  let best = 0;
  let bestD = Infinity;
  points.forEach((p, i) => {
    const d = distanceM(p, target);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** Distance (m) from `p` to the segment a–b, on a local flat projection (fine at these scales). */
function offsetFromSegmentM(p: LatLng, a: LatLng, b: LatLng): number {
  const kx = 111_320 * Math.cos((a.lat * Math.PI) / 180);
  const ky = 110_574;
  const bx = (b.lng - a.lng) * kx;
  const by = (b.lat - a.lat) * ky;
  const px = (p.lng - a.lng) * kx;
  const py = (p.lat - a.lat) * ky;
  const len2 = bx * bx + by * by;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len2));
  return Math.hypot(px - t * bx, py - t * by);
}

/**
 * Douglas–Peucker simplification: drops points that lie within `toleranceM` of
 * the line through their neighbours. Straight stretches shrink to their two
 * ends; bends keep their shape. Used to make share links short.
 */
export function simplify<T extends LatLng>(points: readonly T[], toleranceM: number): T[] {
  if (points.length <= 2) return [...points];
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [from, to] = stack.pop()!;
    let worst = -1;
    let worstM = toleranceM;
    for (let i = from + 1; i < to; i++) {
      const d = offsetFromSegmentM(points[i]!, points[from]!, points[to]!);
      if (d > worstM) {
        worstM = d;
        worst = i;
      }
    }
    if (worst >= 0) {
      keep[worst] = 1;
      stack.push([from, worst], [worst, to]);
    }
  }
  return points.filter((_, i) => keep[i]);
}
