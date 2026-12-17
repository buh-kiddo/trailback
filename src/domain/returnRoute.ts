import { angleDelta, bearingDeg } from './geo.ts';
import { cumulativeDistances, nearestPointIndex, resample } from './route.ts';
import { reversedTrip } from './sharedTrip.ts';
import { tripPath, type LatLng, type Trip } from './types.ts';

/** Spacing (m) of the evenly resampled return path. */
export const RETURN_STEP_M = 8;
/** How many resampled points either side of a vertex are used to measure a turn (≈ 16 m). */
const TURN_WINDOW = 2;
/** Direction changes smaller than this (degrees) are not announced. */
const MIN_TURN_DEG = 35;

export type TurnKind = 'keep' | 'turn' | 'sharp' | 'u-turn';

export interface Turn {
  /** Distance along the return path (m). */
  at: number;
  /** Signed angle, positive = right. */
  angle: number;
  kind: TurnKind;
  side: 'left' | 'right';
  /** Ready-to-show instruction, e.g. "Turn left". */
  instruction: string;
}

export interface RouteStop {
  label: string;
  name: string;
  note?: string;
  photoId?: string;
  /** Distance along the return path (m). */
  at: number;
  position: LatLng;
}

/** 'back': from the last stop to the first (the way back). 'forward': from the first stop to the last, following the trip as recorded. */
export type RouteDirection = 'back' | 'forward';

export interface ReturnRoute {
  tripId: string;
  direction: RouteDirection;
  path: LatLng[];
  /** cumulative[i] = metres from the start of the return path to path[i]. */
  cumulative: number[];
  totalM: number;
  /** Stops in the order they will be passed on the way back (excluding the one you start at). */
  stops: RouteStop[];
  turns: Turn[];
  /** The final destination (the trip's first stop, A). */
  destination: RouteStop;
}

/**
 * Builds the way back: the trip's path (snapped to roads when available) reversed, evenly resampled, with the
 * stops placed along it and the turns pre-computed for spoken guidance.
 */
export function buildReturnRoute(trip: Trip): ReturnRoute {
  const reversed = tripPath(trip).map(({ lat, lng }) => ({ lat, lng })).reverse();
  const path = resample(reversed, RETURN_STEP_M);
  if (path.length < 2) throw new Error('Trip is too short to navigate');
  const cumulative = cumulativeDistances(path);
  const totalM = cumulative[cumulative.length - 1]!;

  const stops = trip.stops
    .map((s) => ({
      label: s.label,
      name: s.name,
      note: s.note,
      photoId: s.photoId,
      position: { lat: s.lat, lng: s.lng },
      at: cumulative[nearestPointIndex(path, s)]!,
    }))
    .sort((a, b) => a.at - b.at);

  const first = trip.stops[0];
  const destination: RouteStop = first
    ? { label: first.label, name: first.name, note: first.note, photoId: first.photoId, position: { lat: first.lat, lng: first.lng }, at: totalM }
    : { label: 'A', name: 'Start', position: path[path.length - 1]!, at: totalM };

  return {
    tripId: trip.id,
    direction: 'back',
    path,
    cumulative,
    totalM,
    // Drop the stop you are standing at and the destination (it gets its own message).
    stops: stops.filter((s) => s.at > 15 && s.at < totalM - 15),
    turns: detectTurns(path, cumulative),
    destination,
  };
}

/** Builds guidance along a trip in either direction. 'forward' follows it as recorded, ending at its last stop. */
export function buildRoute(trip: Trip, direction: RouteDirection): ReturnRoute {
  return direction === 'back' ? buildReturnRoute(trip) : { ...buildReturnRoute(reversedTrip(trip)), direction: 'forward' };
}

/** Finds significant direction changes along an evenly spaced path. */
export function detectTurns(path: readonly LatLng[], cumulative: readonly number[]): Turn[] {
  const candidates: { index: number; angle: number }[] = [];
  for (let i = TURN_WINDOW; i < path.length - TURN_WINDOW; i++) {
    const before = bearingDeg(path[i - TURN_WINDOW]!, path[i]!);
    const after = bearingDeg(path[i]!, path[i + TURN_WINDOW]!);
    const angle = angleDelta(before, after);
    if (Math.abs(angle) >= MIN_TURN_DEG) candidates.push({ index: i, angle });
  }

  // A single bend shows up on several neighbouring points; keep the sharpest one.
  const merged: { index: number; angle: number }[] = [];
  for (const c of candidates) {
    const prev = merged[merged.length - 1];
    if (prev && c.index - prev.index <= TURN_WINDOW * 2) {
      if (Math.abs(c.angle) > Math.abs(prev.angle)) merged[merged.length - 1] = c;
    } else {
      merged.push(c);
    }
  }

  return merged.map(({ index, angle }) => describeTurn(cumulative[index]!, angle));
}

export function describeTurn(at: number, angle: number): Turn {
  const abs = Math.abs(angle);
  const side = angle > 0 ? 'right' : 'left';
  const kind: TurnKind = abs > 150 ? 'u-turn' : abs > 100 ? 'sharp' : abs > 55 ? 'turn' : 'keep';
  const instruction = {
    'u-turn': 'Make a U-turn',
    sharp: `Turn sharp ${side}`,
    turn: `Turn ${side}`,
    keep: `Keep ${side}`,
  }[kind];
  return { at, angle, kind, side, instruction };
}
