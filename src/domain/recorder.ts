import { distanceM } from './geo.ts';
import type { Fix, Stop, StopDetails, TrackPoint, TravelMode, Trip } from './types.ts';

/** Tuning for which GPS fixes are kept. Values chosen for walking through driving. */
export const TRACK_FILTER = {
  /** Fixes less accurate than this (metres) are shown on the map but not recorded. */
  maxAccuracyM: 50,
  /** Ignore movement smaller than this, to avoid "GPS jitter" while standing still. */
  minStepM: 4,
  /** Fraction of the reported accuracy that a move must exceed to count. */
  accuracyFactor: 0.4,
  /** Anything implying a faster speed than this (m/s, ≈ 250 km/h) is treated as a glitch. */
  maxPlausibleSpeedMps: 70,
} as const;

export type FixDecision = 'accepted' | 'inaccurate' | 'too-close' | 'implausible-jump';

/** Decides whether a new fix should be added to the track after `previous`. */
export function evaluateFix(previous: TrackPoint | undefined, fix: Fix): FixDecision {
  if (fix.accuracy > TRACK_FILTER.maxAccuracyM) return 'inaccurate';
  if (!previous) return 'accepted';
  const moved = distanceM(previous, fix);
  if (moved < Math.max(TRACK_FILTER.minStepM, fix.accuracy * TRACK_FILTER.accuracyFactor)) {
    return 'too-close';
  }
  const seconds = Math.max(1, (fix.timestamp - previous.t) / 1000);
  if (moved / seconds > TRACK_FILTER.maxPlausibleSpeedMps) return 'implausible-jump';
  return 'accepted';
}

/** In-progress recording. Treated as immutable: every operation returns a new object. */
export interface Recording {
  startedAt: number;
  /** Chosen while recording (v0.9). Unset means "work it out from the speed" when saving. */
  mode?: TravelMode;
  points: TrackPoint[];
  stops: Stop[];
  distanceM: number;
}

export function startRecording(now: number): Recording {
  return { startedAt: now, points: [], stops: [], distanceM: 0 };
}

/** Label for the n-th stop: A, B, ... Z, then A2, B2, ... */
export function stopLabel(index: number): string {
  const letter = String.fromCharCode(65 + (index % 26));
  const round = Math.floor(index / 26);
  return round === 0 ? letter : `${letter}${round + 1}`;
}

/**
 * Adds a fix to the recording if it passes the filter. The first accepted fix
 * automatically becomes stop A (the starting point).
 */
export function addFix(rec: Recording, fix: Fix): { recording: Recording; decision: FixDecision } {
  const previous = rec.points[rec.points.length - 1];
  const decision = evaluateFix(previous, fix);
  if (decision !== 'accepted') return { recording: rec, decision };

  const point: TrackPoint = {
    lat: round6(fix.lat),
    lng: round6(fix.lng),
    t: fix.timestamp,
    accuracy: Math.round(fix.accuracy),
  };
  let next: Recording = {
    ...rec,
    points: [...rec.points, point],
    distanceM: rec.distanceM + (previous ? distanceM(previous, point) : 0),
  };
  if (next.points.length === 1) next = markStop(next, undefined, fix.timestamp);
  return { recording: next, decision };
}

/** Marks the latest recorded point as a stop. Returns the recording unchanged if there is no point yet. */
export function markStop(rec: Recording, nameOrDetails: string | StopDetails | undefined, now: number): Recording {
  const details: StopDetails = typeof nameOrDetails === 'string' ? { name: nameOrDetails } : (nameOrDetails ?? {});
  const pointIndex = rec.points.length - 1;
  const point = rec.points[pointIndex];
  if (!point) return rec;
  const label = stopLabel(rec.stops.length);
  const stop: Stop = {
    id: `${now.toString(36)}-${rec.stops.length}`,
    label,
    name: details.name?.trim() || label,
    lat: point.lat,
    lng: point.lng,
    t: now,
    pointIndex,
    ...(details.note?.trim() ? { note: details.note.trim() } : {}),
    ...(details.photoId ? { photoId: details.photoId } : {}),
  };
  return { ...rec, stops: [...rec.stops, stop] };
}

/** Distance (m) within which the final point counts as already being a marked stop. */
const END_STOP_RADIUS_M = 25;

/**
 * Turns a recording into a saved trip. If the user did not mark the place where
 * they finished, it is added as the final stop so the way back has a clear origin.
 */
export function finishRecording(rec: Recording, name: string, now: number, id: string): Trip {
  if (rec.points.length < 2) throw new Error('A trip needs at least two recorded points');
  const last = rec.points[rec.points.length - 1]!;
  const lastStop = rec.stops[rec.stops.length - 1];
  const withEnd =
    !lastStop || distanceM(lastStop, last) > END_STOP_RADIUS_M ? markStop(rec, undefined, now) : rec;
  return {
    schemaVersion: 1,
    id,
    name: name.trim() || 'Untitled trip',
    startedAt: rec.startedAt,
    endedAt: now,
    distanceM: Math.round(withEnd.distanceM),
    points: withEnd.points,
    stops: withEnd.stops,
    ...(rec.mode ? { travelMode: rec.mode } : {}),
  };
}

function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}
