import { bearingDeg, interpolate } from './geo.ts';
import { needsLegalReturn } from './legalReturn.ts';
import type { NamedPath } from './mapMatching.ts';
import { assembleRoute, type ReturnRoute } from './returnRoute.ts';
import { streetAt } from './streets.ts';
import type { LatLng, TravelMode } from './types.ts';

/**
 * Re-routing for Drive and Ride (ADR 0019).
 *
 * On foot, "the path is 40 m on your left" is enough: you can walk back to it.
 * In a car, after a missed exit, you can't; you need a legal route back onto
 * your way. So when a driver or rider has been off route for a while, the
 * routing service is asked for a route from where they are to a point on the
 * route ahead, arriving in the route's own direction of travel (the right side
 * of a divided road). Guidance then follows that detour and the rest of the
 * route as one new route.
 */
export const REROUTE = {
  /** Off route for this long (ms) before asking: a brief GPS wobble or a lay-by shouldn't trigger it. */
  afterOffMs: { drive: 8000, ride: 10000 } as Record<'drive' | 'ride', number>,
  /** Rejoin the route this far beyond the furthest point reached (m). */
  aheadM: { drive: 400, ride: 200 } as Record<'drive' | 'ride', number>,
  /** Only this many times the phone's GPS accuracy away from the route: poor GPS alone must not re-route. */
  accuracyFactor: 2,
  /** At least this long between re-routes (ms). */
  minGapMs: 20000,
  /** Never more than this many re-routes in one trip (fair use of the free routing service). */
  maxPerTrip: 30,
  /** Start: how far off the phone's heading the road may point (degrees either side). */
  startBearingRange: 90,
  /** Rejoin point: snap within this distance (m), heading the route's way within this angle. */
  joinRadiusM: 40,
  joinBearingRange: 45,
} as const;

export function canReroute(mode: TravelMode): mode is 'drive' | 'ride' {
  return needsLegalReturn(mode);
}

/** Time to ask for a new route? */
export function rerouteDue(input: {
  mode: TravelMode;
  /** When the user went off route (ms), or undefined if on route. */
  offSince: number | undefined;
  /** When the last re-route was asked for (ms), 0 if never. */
  lastAt: number;
  count: number;
  now: number;
  /** A request is already running. */
  busy: boolean;
  /** How far from the route now (m), and the phone's own accuracy for this reading (m). */
  offsetM: number;
  accuracyM: number;
}): boolean {
  if (!canReroute(input.mode) || input.offSince === undefined || input.busy) return false;
  if (input.offsetM < input.accuracyM * REROUTE.accuracyFactor) return false;
  if (input.count >= REROUTE.maxPerTrip) return false;
  return input.now - input.offSince >= REROUTE.afterOffMs[input.mode] && input.now - input.lastAt >= REROUTE.minGapMs;
}

export interface JoinPoint {
  position: LatLng;
  /** Distance along the route (m). */
  atM: number;
  /** The route's direction of travel there. */
  bearingDeg: number;
}

/** Where to rejoin: a little ahead of the furthest point reached, but not past the end. */
export function joinPoint(route: ReturnRoute, reachedM: number): JoinPoint {
  const mode = route.mode === 'ride' ? 'ride' : 'drive';
  const atM = Math.min(route.totalM, Math.max(0, reachedM) + REROUTE.aheadM[mode]);
  const { cumulative, path } = route;
  let i = 1;
  while (i < path.length - 1 && cumulative[i]! < atM) i++;
  const a = path[i - 1]!;
  const b = path[i]!;
  const span = cumulative[i]! - cumulative[i - 1]!;
  const position = span > 0 ? interpolate(a, b, Math.min(1, (atM - cumulative[i - 1]!) / span)) : b;
  return { position, atM, bearingDeg: bearingDeg(a, b) };
}

/** OSRM /route request from the user to the join point. */
export function rerouteRequest(from: LatLng, headingDeg: number | undefined, join: JoinPoint): { coordinates: string; query: string } {
  const coordinates = [from, join.position].map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
  const start = headingDeg === undefined ? '' : `${Math.round((headingDeg + 360) % 360)},${REROUTE.startBearingRange}`;
  const end = `${Math.round((join.bearingDeg + 360) % 360)},${REROUTE.joinBearingRange}`;
  return {
    coordinates,
    query: new URLSearchParams({
      overview: 'full',
      geometries: 'geojson',
      steps: 'true',
      bearings: `${start};${end}`,
      radiuses: `50;${REROUTE.joinRadiusM}`,
    }).toString(),
  };
}

/**
 * The new route: the detour to the join point, then the rest of the old route
 * from there, with the remaining stops, the same destination and street names
 * for both parts.
 */
export function reroutedRoute(route: ReturnRoute, detour: NamedPath, join: JoinPoint): ReturnRoute {
  const rest: LatLng[] = [join.position];
  const restNames: string[] = [];
  route.path.forEach((p, i) => {
    if (route.cumulative[i]! > join.atM) {
      rest.push(p);
      restNames.push(streetAt(route.streets, route.cumulative[i]! - 1));
    }
  });
  // OSRM names are per point; a segment takes the name of the point it starts from.
  const detourNames = detour.path.slice(1).map((_, i) => detour.names[i] ?? '');
  const line = [...detour.path, ...rest.slice(1)];
  const names = [...detourNames, ...restNames];
  return assembleRoute({
    tripId: route.tripId,
    direction: route.direction,
    mode: route.mode,
    byRoad: true,
    line,
    stops: route.stops.filter((s) => s.at > join.atM),
    destination: route.destination,
    streetSource: names.some(Boolean) ? { path: line, names } : undefined,
    speedMps: route.speedMps,
  });
}
