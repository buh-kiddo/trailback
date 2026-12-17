import { distanceM } from './geo.ts';
import { stopLabel } from './recorder.ts';
import type { LatLng, Stop, TrackPoint, Trip } from './types.ts';

export const EDIT = {
  /** A GPS spike jumps at least this far (m) away and back. */
  spikeMinJumpM: 25,
  /** ...and the detour through it is at least this many times the direct step (plus one jump). */
  spikeDetourFactor: 3,
  /** A trip must keep at least this length (m) after trimming. */
  minKeptM: 30,
  /** If no stop is this close (m) to the new start or end, one is added there. */
  endStopRadiusM: 25,
  /** GPS wander: points that stay within this distance (m) of a spot... */
  wanderRadiusM: 25,
  /** ...while the path through them is more than this many times the direct distance, plus `wanderSlackM`. */
  wanderPathFactor: 2,
  wanderSlackM: 10,
} as const;

/**
 * Finds GPS spikes: one or two points that jump far away and straight back,
 * which real movement doesn't do at the spacing we record. A genuine U-turn at
 * the end of a road is recorded as many short steps, so it isn't caught.
 */
export function findSpikes(points: readonly LatLng[]): number[] {
  const spikes = new Set<number>();
  const d = distanceM;
  /** Leaving `from` for `out`, then coming back from `back` to `to`: a spike if both jumps are long and the detour is absurd. */
  const isSpike = (from: LatLng, out: LatLng, back: LatLng, to: LatLng) => {
    if (d(from, out) < EDIT.spikeMinJumpM || d(back, to) < EDIT.spikeMinJumpM) return false;
    const detour = d(from, out) + d(out, back) + d(back, to);
    return detour >= EDIT.spikeDetourFactor * d(from, to) + EDIT.spikeMinJumpM;
  };
  for (let i = 1; i < points.length - 1; i++) {
    const before = points[i - 1]!;
    const p = points[i]!;
    if (isSpike(before, p, p, points[i + 1]!)) {
      spikes.add(i); // one bad point: away and straight back
      continue;
    }
    const q = points[i + 1]!;
    const after2 = points[i + 2];
    if (after2 && d(p, q) < EDIT.spikeMinJumpM && isSpike(before, p, q, after2)) {
      spikes.add(i); // two bad points close together
      spikes.add(i + 1);
    }
  }
  return [...spikes].sort((a, b) => a - b);
}

/**
 * Finds GPS wander: while you stand still (at the start, or at a stop), the
 * position drifts back and forth by 10–20 m. Each drift is too large for the
 * recorder to treat as jitter, so a zig-zag gets recorded. That adds distance
 * you never walked and makes directions say "Make a U-turn" when there is none.
 *
 * A run of points that all stay within 25 m of where it began, while the path
 * through them is much longer than the straight line from first to last, is
 * wander. Its middle points are dropped and the line goes straight from the
 * first to the last. Walking steadily never qualifies: points 25 m on are
 * outside the circle.
 */
export function findWander(points: readonly LatLng[]): number[] {
  const drop: number[] = [];
  let i = 0;
  while (i < points.length - 1) {
    const anchor = points[i]!;
    let j = i;
    let pathM = 0;
    while (j + 1 < points.length && distanceM(anchor, points[j + 1]!) <= EDIT.wanderRadiusM) {
      pathM += distanceM(points[j]!, points[j + 1]!);
      j += 1;
    }
    if (j > i + 1 && pathM > EDIT.wanderPathFactor * distanceM(anchor, points[j]!) + EDIT.wanderSlackM) {
      for (let k = i + 1; k < j; k++) drop.push(k);
      i = j;
    } else {
      i += 1;
    }
  }
  return drop;
}

/** Everything the GPS clean-up removes: spikes and wander, as sorted point indices. */
export function findGpsNoise(points: readonly LatLng[]): number[] {
  return [...new Set([...findSpikes(points), ...findWander(points)])].sort((a, b) => a - b);
}

/** A path with GPS spikes and wander removed (used when building directions, for any trip). */
export function cleanPath<T extends LatLng>(points: readonly T[]): T[] {
  const drop = new Set(findGpsNoise(points));
  return drop.size ? points.filter((_, i) => !drop.has(i)) : [...points];
}

export interface TripEdit {
  /** Metres to cut from the start and from the end. */
  trimStartM: number;
  trimEndM: number;
  /** Remove GPS spikes and wander (see findGpsNoise). */
  removeSpikes: boolean;
  removedStopIds: readonly string[];
}

export const NO_EDIT: TripEdit = { trimStartM: 0, trimEndM: 0, removeSpikes: false, removedStopIds: [] };

export interface EditResult {
  trip: Trip;
  /** Stops that are gone (their photos can be deleted). */
  droppedStops: Stop[];
  /** True when the line itself changed, so the trip should be matched to roads again. */
  pathChanged: boolean;
}

function lengthOf(points: readonly TrackPoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distanceM(points[i - 1]!, points[i]!);
  return total;
}

/**
 * Applies an edit. Stops in the cut parts, or removed by the user, go. If the
 * new start or end has no stop nearby, one is added, because the way back
 * needs both. Stops are re-lettered A, B, C… in order; a stop still named after
 * its old letter takes the new one. A changed line drops the snapped route, so
 * it is matched again.
 */
export function applyEdit(trip: Trip, edit: TripEdit): EditResult {
  const spikes = new Set(edit.removeSpikes ? findGpsNoise(trip.points) : []);
  // Old point index → index in the cleaned list.
  const cleanIndex: number[] = [];
  const clean: TrackPoint[] = [];
  trip.points.forEach((p, i) => {
    cleanIndex.push(Math.max(0, clean.length - (spikes.has(i) ? 1 : 0)));
    if (!spikes.has(i)) clean.push(p);
  });

  const total = lengthOf(clean);
  const startM = Math.max(0, edit.trimStartM);
  const endM = Math.max(0, edit.trimEndM);
  if (total - startM - endM < EDIT.minKeptM) throw new Error(`Keep at least ${EDIT.minKeptM} m of the trip.`);

  let first = 0;
  let last = clean.length - 1;
  let along = 0;
  for (let i = 0; i < clean.length; i++) {
    if (i > 0) along += distanceM(clean[i - 1]!, clean[i]!);
    // Half a metre of slack, so cutting exactly 100 m at 10 m spacing doesn't lose a point to rounding.
    if (along < startM - 0.5) first = i + 1;
    if (along <= total - endM + 0.5) last = i;
  }
  const points = clean.slice(first, last + 1);
  if (points.length < 2) throw new Error('Too little of the trip would be left.');

  const removed = new Set(edit.removedStopIds);
  const kept: Stop[] = [];
  const droppedStops: Stop[] = [];
  for (const s of trip.stops) {
    const index = (cleanIndex[s.pointIndex] ?? 0) - first;
    if (removed.has(s.id) || index < 0 || index >= points.length) droppedStops.push(s);
    else kept.push({ ...s, pointIndex: index });
  }

  const startPoint = points[0]!;
  const endPoint = points[points.length - 1]!;
  const made = (where: TrackPoint, pointIndex: number, tag: string): Stop => ({
    id: `${trip.id}-${tag}-${where.t}`,
    label: '',
    name: '',
    lat: where.lat,
    lng: where.lng,
    t: where.t,
    pointIndex,
  });
  if (!kept[0] || distanceM(kept[0], startPoint) > EDIT.endStopRadiusM) kept.unshift(made(startPoint, 0, 'start'));
  const lastKept = kept[kept.length - 1]!;
  if (kept.length < 2 || distanceM(lastKept, endPoint) > EDIT.endStopRadiusM) kept.push(made(endPoint, points.length - 1, 'end'));

  const stops = kept
    .sort((a, b) => a.pointIndex - b.pointIndex)
    .map((s, i) => {
      const label = stopLabel(i);
      return { ...s, label, name: !s.name || s.name === s.label ? label : s.name };
    });

  const pathChanged = points.length !== trip.points.length;
  const edited: Trip = {
    ...trip,
    points,
    stops,
    distanceM: Math.round(lengthOf(points)),
    startedAt: trip.receivedAt ? trip.startedAt : startPoint.t,
    endedAt: trip.receivedAt ? trip.endedAt : endPoint.t,
  };
  if (pathChanged) {
    delete edited.matched;
    delete edited.useRawPath;
    delete edited.wayBack;
  }
  return { trip: edited, droppedStops, pathChanged };
}
