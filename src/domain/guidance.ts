import { bearingDeg, compassName, interpolate, projectOntoSegment } from './geo.ts';
import type { ReturnRoute, RouteStop, Turn } from './returnRoute.ts';
import type { Fix, LatLng } from './types.ts';

export const GUIDANCE = {
  /** Look this many segments behind / ahead of the last known position first. */
  searchBehind: 15,
  searchAhead: 60,
  /** If the local search is worse than this (m), search the whole route. */
  globalSearchThresholdM: 50,
  /** Minimum distance (m) from the path that counts as "off route". */
  offRouteMinM: 35,
  /** Upper cap for how much poor GPS accuracy may widen the off-route corridor. */
  offRouteMaxM: 60,
  /**
   * Once off route, the user must come back within this share of the corridor to be "on route"
   * again. The gap (hysteresis) stops the warning flickering when walking along its edge.
   */
  rejoinFactor: 0.7,
  /** Remaining distance (m) at which we say "you have arrived". */
  arrivalM: 25,
  /** Show the upcoming turn when it is closer than this (m). */
  turnPreviewM: 250,
  /** Point the arrow at the path this many segments ahead (≈ 24 m), to smooth out wobble. */
  lookAheadSegments: 3,
} as const;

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
}

/**
 * Locates a fix on the return route. `previousSegment` lets us search near the
 * last known position first, which stops the tracker jumping to another part of
 * the route where the path crosses or doubles back on itself. `wasOffRoute`
 * (the previous result) makes leaving and rejoining the route use different
 * distances, so the warning doesn't flicker at the edge.
 */
export function locateOnRoute(route: ReturnRoute, fix: Fix, previousSegment: number, wasOffRoute = false): Progress {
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

  const corridor = Math.min(GUIDANCE.offRouteMaxM, Math.max(GUIDANCE.offRouteMinM, fix.accuracy));
  const isOffRoute = wasOffRoute ? best.distanceM > corridor * GUIDANCE.rejoinFactor : best.distanceM > corridor;

  const aim = isOffRoute
    ? snapped
    : path[Math.min(best.segment + 1 + GUIDANCE.lookAheadSegments, path.length - 1)]!;

  return {
    segmentIndex: best.segment,
    alongM,
    remainingM,
    offsetM: best.distanceM,
    isOffRoute,
    hasArrived: !isOffRoute && remainingM <= GUIDANCE.arrivalM,
    snapped,
    headingDeg: bearingDeg(fix, aim),
    nextTurn: route.turns.find((t) => t.at > alongM + 5),
    nextStop: route.stops.find((s) => s.at > alongM + 15),
  };
}

export interface Instruction {
  primary: string;
  secondary: string;
}

/** Converts progress into the two lines of text shown on the navigation card. */
export function instructionFor(progress: Progress, route: ReturnRoute, formatDistance: (m: number) => string): Instruction {
  const destination = route.destination.name;
  if (progress.hasArrived) {
    return { primary: `You're back at ${destination}`, secondary: `${formatDistance(route.totalM)} retraced` };
  }
  if (progress.isOffRoute) {
    return {
      primary: `Off route by ${formatDistance(progress.offsetM)}`,
      secondary: `Head ${compassName(progress.headingDeg)} to rejoin the path`,
    };
  }
  const turn = progress.nextTurn;
  if (turn && turn.at - progress.alongM <= GUIDANCE.turnPreviewM) {
    return {
      primary: `${turn.instruction} in ${formatDistance(turn.at - progress.alongM)}`,
      secondary: `Heading ${compassName(progress.headingDeg)}`,
    };
  }
  return {
    primary: `Continue ${compassName(progress.headingDeg)}`,
    secondary: turn
      ? `${formatDistance(turn.at - progress.alongM)}, then ${turn.instruction.toLowerCase()}`
      : `Straight on to ${destination}`,
  };
}
