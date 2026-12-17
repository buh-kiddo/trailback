import { sideOf, type Side } from './course.ts';
import { angleDelta, bearingDeg, compassName, distanceM, interpolate, projectOntoSegment } from './geo.ts';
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
  /**
   * A turn counts as taken once the user is this far (m) past it while on the path. Until then it
   * stays on screen, so GPS lag or coming back to the path at the corner can't skip it.
   */
  turnPassedM: 10,
  /**
   * The position shown is a few seconds old: the phone's fix is about 1 s old, and smoothing
   * (smoothing.ts) trails a walker by about 2.5 s more; above 4 m/s it predicts ahead, leaving the 1 s.
   * Distances to turns are measured from where the user is now: this many seconds of travel ahead.
   */
  lagSecondsSlow: 3.5,
  lagSecondsFast: 1,
  fastAboveMps: 4,
  /** Never move the user ahead by more than this (m). */
  maxLeadM: 15,
  /**
   * Coming back to the path more than this far (m) past a turn not yet taken means the user skipped
   * it (cut through elsewhere), so it is dropped. Closer than this, they are back at its corner.
   */
  rejoinSkipM: 25,
  /**
   * Cutting a corner without ever leaving the path's corridor (field test 4: across an open
   * space before a sharp turn). A turn not yet taken is dropped when the user is this many
   * times `MODE_PROFILE.offRouteMinM` from its corner, `rejoinSkipM` past it along the path,
   * and moving away from it (so not on the far side of a hairpin, still heading for the corner).
   */
  cutCornerFactor: 0.85,
  /** "Moving away from the corner": direction of travel more than this angle off the line to it. */
  cutAwayAngleDeg: 90,
  /** "Moving away from the path": direction of travel within this angle of the line from the path to the user. */
  awayAngleDeg: 50,
  /** Early off-route needs at least this many times the GPS accuracy as distance, and this share of it as growth. */
  earlyAccuracyFactor: 1.4,
  earlyGrowthAccuracyFactor: 0.6,
  /**
   * On the path but this far (m) behind the furthest point reached, or walking against the path's direction:
   * the user went back, so turns ahead count again.
   */
  backtrackM: 30,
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
  /**
   * The furthest point (m along) the user has reached while on the path. Turns before it (by
   * GUIDANCE.turnPassedM) are taken. Pass it back in with the next fix.
   */
  confirmedM: number;
  /** While the user moves away from the path: their distance from it when that began. Pass it back in. */
  awayFromM: number | undefined;
}

/** What locateOnRoute remembers between fixes, beyond the segment. */
export interface Tracking {
  /** Speed of travel (m/s) from the direction-of-travel tracker, to allow for GPS lag. */
  speedMps?: number;
  /** Progress.confirmedM from the previous fix. */
  confirmedM?: number;
  /** Progress.awayFromM from the previous fix. */
  awayFromM?: number;
  /**
   * The phone's own accuracy for this fix (m), before smoothing. Smoothing tightens the reported
   * accuracy, but a poor fix still wanders, so early off-route uses the phone's figure.
   */
  gpsAccuracyM?: number;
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
  tracking: Tracking = {},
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
  const projectedM = start + best.fraction * (end - start);
  const snapped = interpolate(path[best.segment]!, path[best.segment + 1]!, best.fraction);

  // Off-route distance, arrival radius and turn distances depend on how the user travels (modes.ts).
  const profile = MODE_PROFILE[route.mode];
  const corridor = Math.min(profile.offRouteMaxM, Math.max(profile.offRouteMinM, fix.accuracy));
  // Moving away from the path (heading roughly along the line from the path to the user)? Then
  // don't wait for the full corridor: a growing distance while heading away is enough.
  const awayBearing = bearingDeg(snapped, fix);
  const away =
    courseDeg !== undefined && best.distanceM >= 5 && Math.abs(angleDelta(courseDeg, awayBearing)) < GUIDANCE.awayAngleDeg;
  const awayFromM = away ? Math.min(tracking.awayFromM ?? best.distanceM, best.distanceM) : undefined;
  // Poor GPS wanders further, so it needs more evidence: the thresholds grow with the phone's accuracy.
  const gpsAccuracy = Math.max(fix.accuracy, tracking.gpsAccuracyM ?? 0);
  const earlyOff =
    away &&
    best.distanceM >= Math.max(profile.earlyOffM, gpsAccuracy * GUIDANCE.earlyAccuracyFactor) &&
    best.distanceM - awayFromM! >= Math.max(profile.earlyGrowthM, gpsAccuracy * GUIDANCE.earlyGrowthAccuracyFactor);
  const isOffRoute = wasOffRoute
    ? best.distanceM > corridor * GUIDANCE.rejoinFactor || (away && best.distanceM > profile.earlyOffM * GUIDANCE.rejoinFactor)
    : best.distanceM > corridor || earlyOff;

  // Allow for GPS and smoothing lag: on the path and moving along it, the user is a little further on.
  const speed = tracking.speedMps ?? 0;
  const againstPath = courseDeg === undefined ? 0 : Math.abs(angleDelta(courseDeg, bearingDeg(path[best.segment]!, path[best.segment + 1]!)));
  const alongPath = courseDeg !== undefined && againstPath < 50;
  const goingBack = courseDeg !== undefined && againstPath > 130;
  const lagS = speed >= GUIDANCE.fastAboveMps ? GUIDANCE.lagSecondsFast : GUIDANCE.lagSecondsSlow;
  const leadM = !isOffRoute && alongPath && speed > 0.5 ? Math.min(GUIDANCE.maxLeadM, speed * lagS) : 0;
  const alongM = Math.min(route.totalM, projectedM + leadM);
  const remainingM = Math.max(0, route.totalM - alongM);

  // A turn is taken only once the user is on the path, past it, and moving along the path. Coming
  // back to the path across it (from a side street, at a corner) can put the nearest point on the street
  // after the corner; without the "moving along" rule that would skip the turn the user still has to make.
  const previousConfirmedM = tracking.confirmedM ?? 0;
  let confirmedM = previousConfirmedM;
  if (!isOffRoute && (alongM < previousConfirmedM - GUIDANCE.backtrackM || (goingBack && alongM < previousConfirmedM))) {
    // Going back along the path (e.g. to a corner the app thought was already behind): turns ahead count again.
    confirmedM = alongM;
  } else if (!isOffRoute) {
    const pending = route.turns.find((t) => t.at + GUIDANCE.turnPassedM > previousConfirmedM);
    // Back on the path well past a turn not yet taken (cut through elsewhere): that turn is skipped,
    // never repeated. Field test 3: rejoining ahead repeated the command from where the user left.
    const skippedIt = wasOffRoute && pending !== undefined && alongM > pending.at + GUIDANCE.rejoinSkipM;
    // Cut across the corner while staying near the path (field test 4): now past it and walking away
    // from it, so that turn won't be made. Without this, "Now · Turn sharp right" stayed on screen
    // 50 m beyond the corner until the user had walked along the path for a while.
    const cutIt =
      pending !== undefined &&
      courseDeg !== undefined &&
      alongM > pending.at + GUIDANCE.rejoinSkipM &&
      (() => {
        const corner = pointAlong(route, pending.at);
        return (
          distanceM(fix, corner) >= profile.offRouteMinM * GUIDANCE.cutCornerFactor &&
          Math.abs(angleDelta(courseDeg, bearingDeg(fix, corner))) > GUIDANCE.cutAwayAngleDeg
        );
      })();
    confirmedM = Math.max(previousConfirmedM, alongPath || skippedIt || cutIt ? alongM : Math.min(alongM, pending?.at ?? Infinity));
  }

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
    nextTurn: route.turns.find((t) => t.at + GUIDANCE.turnPassedM > confirmedM),
    nextStop,
    rejoin,
    street: streetAt(route.streets, alongM),
    confirmedM,
    awayFromM,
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
  const toTurn = turn ? turn.at - progress.alongM : Infinity;
  if (turn && toTurn <= MODE_PROFILE[route.mode].turnNowM) {
    return { primary: `${turnText(turn)} now`, secondary: `Heading ${compassName(progress.headingDeg)}` };
  }
  if (turn && toTurn <= MODE_PROFILE[route.mode].turnPreviewM) {
    return {
      primary: `${turnText(turn)} in ${formatDistance(toTurn)}`,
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

/** The point `atM` metres along the route. */
function pointAlong(route: ReturnRoute, atM: number): LatLng {
  const { path, cumulative } = route;
  let i = 1;
  while (i < path.length - 1 && cumulative[i]! < atM) i++;
  const span = cumulative[i]! - cumulative[i - 1]!;
  return span > 0 ? interpolate(path[i - 1]!, path[i]!, Math.min(1, Math.max(0, (atM - cumulative[i - 1]!) / span))) : path[i]!;
}
