import { angleDelta, bearingDeg } from './geo.ts';
import { cumulativeDistances, nearestPointIndex, resample } from './route.ts';
import { reversedTrip } from './sharedTrip.ts';
import { cleanPath } from './tripEdit.ts';
import { segmentNames, streetAt, streetSpans, type StreetSpan } from './streets.ts';
import { inferTravelMode } from './mapMatching.ts';
import { needsLegalReturn } from './legalReturn.ts';
import { ETA, tripSpeed } from './eta.ts';
import { tripPath, type LatLng, type TravelMode, type Trip } from './types.ts';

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
  /** The street you turn onto, when known and different from the one you leave. */
  street?: string;
}

/** "Turn left onto Moi Avenue", or just "Turn left" when the street isn't known. */
export function turnText(turn: Turn): string {
  return turn.street ? `${turn.instruction} onto ${turn.street}` : turn.instruction;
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
  /** How the trip is travelled; sets turn-warning distances and the off-route corridor. */
  mode: TravelMode;
  /** True when this is the planned legal way back by road (Drive/Ride), not the recorded line reversed. */
  byRoad: boolean;
  path: LatLng[];
  /** cumulative[i] = metres from the start of the return path to path[i]. */
  cumulative: number[];
  totalM: number;
  /** Stops in the order they will be passed on the way back (excluding the one you start at). */
  stops: RouteStop[];
  turns: Turn[];
  /** Street names along the path (empty when the trip was never snapped to roads, or before v0.9). */
  streets: StreetSpan[];
  /** The final destination (the trip's first stop, A). */
  destination: RouteStop;
  /** Expected speed (m/s), for the arrival time (domain/eta.ts). */
  speedMps: number;
}

/**
 * Builds the way back: the trip's path (snapped to roads when available) reversed, evenly resampled, with the
 * stops placed along it and the turns pre-computed for spoken guidance.
 */
export function buildReturnRoute(trip: Trip): ReturnRoute {
  const mode = trip.travelMode ?? inferTravelMode(trip.points);
  // Driving or riding: the legal way back by road, when it has been planned (domain/legalReturn.ts).
  const planned = usesWayBack(trip, mode) ? trip.wayBack : undefined;
  // The user may have chosen the shortest way back over the same roads.
  const wayBack = planned && trip.wayBackShortest && planned.shortest ? planned.shortest : planned;
  // Otherwise retrace the line. Clean GPS spikes and wander first, so a GPS zig-zag while
  // standing still doesn't become "Make a U-turn".
  const line = wayBack
    ? wayBack.path.map(({ lat, lng }) => ({ lat, lng }))
    : cleanPath(tripPath(trip)).map(({ lat, lng }) => ({ lat, lng })).reverse();

  // Street names come from the planned way back, or from the roads the trip was snapped to.
  const matched = trip.matched && !trip.useRawPath && trip.matched.path.length > 1 ? trip.matched : undefined;
  const streetSource = wayBack
    ? wayBack.streets?.length
      ? { path: wayBack.path, names: segmentNames(wayBack.streets, wayBack.path.length) }
      : undefined
    : matched?.streets?.length
      ? { path: [...matched.path].reverse(), names: segmentNames(matched.streets, matched.path.length).reverse() }
      : undefined;

  const first = trip.stops[0];
  return assembleRoute({
    tripId: trip.id,
    direction: 'back',
    mode,
    byRoad: Boolean(wayBack),
    line,
    stops: trip.stops.map((s) => ({ label: s.label, name: s.name, note: s.note, photoId: s.photoId, position: { lat: s.lat, lng: s.lng } })),
    destination: first
      ? { label: first.label, name: first.name, note: first.note, photoId: first.photoId, position: { lat: first.lat, lng: first.lng } }
      : undefined,
    streetSource,
    speedMps: tripSpeed(trip, mode),
  });
}

/** A stop before it is placed along a route. */
export type UnplacedStop = Omit<RouteStop, 'at'>;

/**
 * Turns a line into a route: evenly resampled, with stops placed along it,
 * street names, and the turns pre-computed for spoken guidance. Used for the
 * way back and for re-routes (domain/reroute.ts).
 */
export function assembleRoute(input: {
  tripId: string;
  direction: RouteDirection;
  mode: TravelMode;
  byRoad: boolean;
  /** The line to follow, in travel order. */
  line: readonly LatLng[];
  stops: readonly UnplacedStop[];
  /** Where it ends; without one, the line's end, called "Start" (label A). */
  destination: UnplacedStop | undefined;
  /** A line with a street name for each of its segments, if known. */
  streetSource?: { path: readonly LatLng[]; names: readonly string[] } | undefined;
  /** Expected speed (m/s); a typical one for the mode if not given. */
  speedMps?: number;
}): ReturnRoute {
  const path = resample(input.line, RETURN_STEP_M);
  if (path.length < 2) throw new Error('Trip is too short to navigate');
  const cumulative = cumulativeDistances(path);
  const totalM = cumulative[cumulative.length - 1]!;

  const stops = input.stops
    .map((s) => ({ ...s, at: cumulative[nearestPointIndex(path, s.position)]! }))
    .sort((a, b) => a.at - b.at);
  const destination: RouteStop = input.destination
    ? { ...input.destination, at: totalM }
    : { label: 'A', name: 'Start', position: path[path.length - 1]!, at: totalM };

  const streets = input.streetSource ? streetSpans(path, cumulative, input.streetSource.path, input.streetSource.names) : [];
  const turns = detectTurns(path, cumulative).map((turn) => {
    // Compare the street a little before and after the turn; name it only if it changes.
    const before = streetAt(streets, turn.at - 24);
    const after = streetAt(streets, turn.at + 24);
    return after && after !== before ? { ...turn, street: after } : turn;
  });

  return {
    tripId: input.tripId,
    direction: input.direction,
    mode: input.mode,
    byRoad: input.byRoad,
    path,
    cumulative,
    totalM,
    // Drop the stop you are standing at and the destination (it gets its own message).
    stops: stops.filter((s) => s.at > 15 && s.at < totalM - 15),
    turns,
    streets,
    destination,
    speedMps: input.speedMps ?? ETA.typicalMps[input.mode],
  };
}

/** Whether the way back follows the planned road route: Drive or Ride, planned for this mode, and not switched off. */
export function usesWayBack(trip: Trip, mode: TravelMode = trip.travelMode ?? inferTravelMode(trip.points)): boolean {
  return Boolean(trip.wayBack && !trip.retraceExactly && needsLegalReturn(mode) && trip.wayBack.mode === mode && trip.wayBack.path.length > 1);
}

/** Builds guidance along a trip in either direction. 'forward' follows it as recorded, ending at its last stop. */
export function buildRoute(trip: Trip, direction: RouteDirection): ReturnRoute {
  return direction === 'back' ? buildReturnRoute(trip) : { ...buildReturnRoute(reversedTrip(trip)), direction: 'forward', byRoad: false };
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
