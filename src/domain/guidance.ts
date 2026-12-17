import { sideOf, type Side } from './course.ts';
import { bearingDeg, compassName, distanceM, interpolate, projectOntoSegment } from './geo.ts';
import { turnText, type ReturnRoute, type RouteStop, type Turn } from './returnRoute.ts';
import { streetAt } from './streets.ts';
import { MODE_PROFILE } from './modes.ts';
import type { Fix, LatLng } from './types.ts';

export const GUIDANCE = {
  /** Look this many segments behind / ahead of the last known position first. */
  searchBehind: 15,
  searchAhead: 60,
  /** If the local search is worse than this (m), search the whole route. */
  globalSearchThresholdM: 50,
  /**
   * Once off route, the user must come back within this share of the corridor to be "on route"
   * again. The gap (hysteresis) stops the warning flickering when walking along its edge.
   */
  rejoinFactor: 0.7,
  /** Point the arrow at the path this many segments ahead (≈ 24 m), to smooth out wobble. */
  lookAheadSegments: 3,
  /**
   * When off route, aim for a point up to this far (m) further along the path than the nearest
   * one, if it is barely further away (see `rejoinTolerance`). Never past the next stop.
   */
  rejoinLookAheadM: 60,
  /** "Barely further": within this factor of the nearest distance, plus `rejoinSlackM`. */
  rejoinTolerance: 1.02,
  rejoinSlackM: 3,
} as const;

/** Where to head when off route. */
export interface Rejoin {
  point: LatLng;
  /** Straight-line distance (m) from the user to `point`. */
  distanceM: number;
  /** Where the point lies relative to the direction of travel, when that is known. */
  side: Side | undefined;
}

export interface Progress {
  /** Index of the path segment the user is on (segment i joins path[i] and path[i+1]). */
  segmentIndex: number;
  /** Metres travelled along the return path. */
  alongM: number;
  remainingM: number;
  /** Distance from the user to the path (m). */
  offsetM: number;
  isOffRoute: boolean;
  hasArrived: boolean;
  /** Closest spot on the path. */
  snapped: LatLng;
  /** Compass bearing the user should head in now. */
  headingDeg: number;
  nextTurn: Turn | undefined;
  nextStop: RouteStop | undefined;
  /** Set when off route: the point on the path to head for. */
  rejoin: Rejoin | undefined;
  /** The street the user is on, when known ('' otherwise). */
  street: string;
}

/**
 * Locates a fix on the return route. `previousSegment` lets us search near the
 * last known position first, which stops the tracker jumping to another part of
 * the route where the path crosses or doubles back on itself. `wasOffRoute`
 * (the previous result) makes leaving and rejoining the route use different
 * distances, so the warning doesn't flicker at the edge.
 */
export function locateOnRoute(
  route: ReturnRoute,
  fix: Fix,
  previousSegment: number,
  wasOffRoute = false,
  /** Direction of travel (degrees), when known; lets us say "on your left" when off route. */
  courseDeg?: number,
): Progress {
  const { path, cumulative } = route;
  const lastSegment = path.length - 2;

  let best = { distanceM: Infinity, segment: 0, fraction: 0 };
  const scan = (from: number, to: number) => {
    for (let i = Math.max(0, from); i <= Math.min(lastSegment, to); i++) {
      const p = projectOntoSegment(fix, path[i]!, path[i + 1]!);
      if (p.distanceM < best.distanceM) best = { distanceM: p.distanceM, segment: i, fraction: p.fraction };
    }
  };
  scan(previousSegment - GUIDANCE.searchBehind, previousSegment + GUIDANCE.searchAhead);
  if (best.distanceM > GUIDANCE.globalSearchThresholdM) scan(0, lastSegment);

  const start = cumulative[best.segment]!;
  const end = cumulative[best.segment + 1]!;
  const alongM = start + best.fraction * (end - start);
  const remainingM = Math.max(0, route.totalM - alongM);
  const snapped = interpolate(path[best.segment]!, path[best.segment + 1]!, best.fraction);

  // Off-route distance, arrival radius and turn distances depend on how the user travels (modes.ts).
  const profile = MODE_PROFILE[route.mode];
  const corridor = Math.min(profile.offRouteMaxM, Math.max(profile.offRouteMinM, fix.accuracy));
  const isOffRoute = wasOffRoute ? best.distanceM > corridor * GUIDANCE.rejoinFactor : best.distanceM > corridor;

  const nextStop = route.stops.find((s) => s.at > alongM + 15);
  let rejoin: Rejoin | undefined;
  if (isOffRoute) {
    const target = rejoinTarget(route, fix, best.segment, alongM, best.distanceM, snapped, nextStop?.at ?? route.totalM);
    const bearing = bearingDeg(fix, target.point);
    rejoin = { ...target, side: courseDeg === undefined ? undefined : sideOf(courseDeg, bearing) };
  }
  const aim = rejoin
    ? rejoin.point
    : path[Math.min(best.segment + 1 + GUIDANCE.lookAheadSegments, path.length - 1)]!;

  return {
    segmentIndex: best.segment,
    alongM,
    remainingM,
    offsetM: best.distanceM,
    isOffRoute,
    hasArrived: !isOffRoute && remainingM <= profile.arrivalM,
    snapped,
    headingDeg: bearingDeg(fix, aim),
    nextTurn: route.turns.find((t) => t.at > alongM + 5),
    nextStop,
    rejoin,
    street: streetAt(route.streets, alongM),
  };
}

/**
 * Picks the point on the path to head for when off route: the nearest point,
 * nudged forward along the path when a point a little further on is barely
 * further away. Without the nudge, someone walking beside the path is told to
 * cross to a spot level with them, and then has to walk back over ground they
 * have covered once they are on the path. The nudge is small (≤ 60 m along,
 * ≤ 2% + 3 m further away) so we never point people diagonally across blocks, and it
 * never skips a stop.
 */
function rejoinTarget(
  route: ReturnRoute,
  fix: LatLng,
  segment: number,
  alongM: number,
  nearestM: number,
  nearest: LatLng,
  limitAlongM: number,
): Omit<Rejoin, 'side'> {
  const { path, cumulative } = route;
  const maxM = nearestM * GUIDANCE.rejoinTolerance + GUIDANCE.rejoinSlackM;
  const lastAlong = Math.min(limitAlongM, alongM + GUIDANCE.rejoinLookAheadM);
  let best = { point: nearest, distanceM: nearestM };
  for (let i = segment + 1; i < path.length && cumulative[i]! <= lastAlong; i++) {
    const d = distanceM(fix, path[i]!);
    if (d <= maxM) best = { point: path[i]!, distanceM: d };
  }
  return best;
}

const SIDE_TEXT: Record<Side, string> = {
  ahead: 'The path is ahead of you',
  left: 'The path is on your left',
  right: 'The path is on your right',
  behind: 'Turn around: the path is behind you',
};

/** One line telling an off-route user which way the path is. */
export function rejoinAdvice(rejoin: Rejoin, headingDeg: number): string {
  const compass = `head ${compassName(headingDeg)}`;
  return rejoin.side ? `${SIDE_TEXT[rejoin.side]} · ${compass}` : `${compass[0]!.toUpperCase()}${compass.slice(1)} to rejoin the path`;
}

export interface Instruction {
  primary: string;
  secondary: string;
}

/** Converts progress into the two lines of text shown on the navigation card. */
export function instructionFor(progress: Progress, route: ReturnRoute, formatDistance: (m: number) => string): Instruction {
  const destination = route.destination.name;
  if (progress.hasArrived) {
    return route.direction === 'forward'
      ? { primary: `You've arrived at ${destination}`, secondary: `${formatDistance(route.totalM)} followed` }
      : { primary: `You're back at ${destination}`, secondary: `${formatDistance(route.totalM)} retraced` };
  }
  if (progress.isOffRoute && progress.rejoin) {
    return {
      primary: `${formatDistance(progress.rejoin.distanceM)} to the path`,
      secondary: rejoinAdvice(progress.rejoin, progress.headingDeg),
    };
  }
  const turn = progress.nextTurn;
  if (turn && turn.at - progress.alongM <= MODE_PROFILE[route.mode].turnPreviewM) {
    return {
      primary: `${turnText(turn)} in ${formatDistance(turn.at - progress.alongM)}`,
      secondary: `Heading ${compassName(progress.headingDeg)}`,
    };
  }
  return {
    primary: progress.street ? `Continue on ${progress.street}` : `Continue ${compassName(progress.headingDeg)}`,
    secondary: turn
      ? `${formatDistance(turn.at - progress.alongM)}, then ${lowerFirst(turnText(turn))}`
      : `Straight on to ${destination}`,
  };
}

/** "Turn left onto Moi Avenue" → "turn left onto Moi Avenue" (street names keep their capitals). */
export function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
