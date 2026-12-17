import { parseNamedRouteResponse, pathLength, type NamedPath } from '../../domain/mapMatching.ts';
import { ROUTING_SERVER, serviceUrl } from './routingServer.ts';
import { attempts, checkpoints, isReasonableReturn, LEGAL_RETURN, passesCheckpoints, returnRequest, worthOfferingShortest } from '../../domain/legalReturn.ts';
import { compressStreets } from '../../domain/streets.ts';
import type { LatLng, TravelMode, WayBack } from '../../domain/types.ts';
import { rerouteRequest, type JoinPoint } from '../../domain/reroute.ts';

/**
 * OSRM's `route` service on the same FOSSGIS server as matching
 * (osrmMatcher.ts), with the same usage policy: one request at a time, at
 * least a second apart, and attribution.
 */
export const ROUTE_PROVIDER = {
  name: ROUTING_SERVER.name,
  endpoint: (mode: TravelMode) => serviceUrl('route', mode),
};

/** Usage policy: at least this long between requests (tests may shorten it). */
export const REQUEST_POLICY = { gapMs: ROUTING_SERVER.gapMs };
const REQUEST_TIMEOUT_MS = 15_000;
let lastRequestAt = 0;

/** Waits so requests (matching and routing together) stay at least a second apart. */
export async function politePause(): Promise<void> {
  const wait = lastRequestAt + REQUEST_POLICY.gapMs - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequestAt = Date.now();
}

/** One route request. Null when there is no route; throws on network failure. */
export async function requestRoute(mode: TravelMode, coordinates: string, query: string): Promise<NamedPath | null> {
  await politePause();
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${ROUTE_PROVIDER.endpoint(mode)}${coordinates}?${query}`, { signal: timeout.signal });
    const body: unknown = await response.json().catch(() => null);
    return parseNamedRouteResponse(body);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The road route across a GPS gap, from `a` to `b`, in the direction travelled.
 * Null if there is none or it is an implausible detour (then the gap stays a straight line).
 */
export async function routeAcrossGap(a: LatLng, b: LatLng, mode: TravelMode): Promise<NamedPath | null> {
  const coordinates = `${a.lng.toFixed(6)},${a.lat.toFixed(6)};${b.lng.toFixed(6)},${b.lat.toFixed(6)}`;
  const query = new URLSearchParams({ overview: 'full', geometries: 'geojson', steps: 'true', radiuses: '50;50' }).toString();
  const route = await requestRoute(mode, coordinates, query);
  if (!route) return null;
  const straight = pathLength([a, b]);
  return pathLength(route.path) <= straight * 3 + 1000 ? route : null;
}

/**
 * Plans the legal way back for Drive or Ride (see domain/legalReturn.ts):
 * from the last stop to the first, keeping to the outbound roads on the
 * opposite side where possible, but never much longer than the plain best
 * route. `recorded` is the track split at GPS gaps: checkpoints go only there.
 * Uses the plain route if it already passes every checkpoint; otherwise tries
 * all checkpoints, then fewer, then the plain route. When the route that keeps
 * to the outbound roads is noticeably longer, the plain one comes with it as
 * `shortest`, for the user to choose.
 * Throws if the service can't be reached; resolves null if no route exists.
 */
export async function planWayBack(
  outbound: readonly LatLng[],
  mode: 'drive' | 'ride',
  recorded?: readonly (readonly LatLng[])[],
): Promise<WayBack | null> {
  const start = outbound[outbound.length - 1];
  const finish = outbound[0];
  if (!start || !finish) return null;
  const all = checkpoints(outbound, mode, recorded);
  const plan = (route: NamedPath, via: number): WayBack => ({
    path: route.path,
    ...(route.names.some(Boolean) ? { streets: compressStreets(route.names) } : {}),
    mode,
    provider: ROUTE_PROVIDER.name,
    plannedAt: Date.now(),
    checkpoints: via,
    rules: LEGAL_RETURN.rules,
  });
  const plainRequest = returnRequest(start, finish, [], mode);
  const plain = await requestRoute(mode, plainRequest.coordinates, plainRequest.query);
  if (!plain) return null;
  // The plain route already goes back the way the user came: nothing to force.
  if (passesCheckpoints(plain.path, all, mode)) return plan(plain, 0);
  const plainM = pathLength(plain.path);
  for (const use of attempts(all.length)) {
    if (use.length === 0) break;
    const via = use.map((i) => all[i]!);
    const { coordinates, query } = returnRequest(start, finish, via, mode);
    const route = await requestRoute(mode, coordinates, query);
    if (route && isReasonableReturn(pathLength(route.path), plainM)) {
      const chosen = plan(route, via.length);
      // Keeping to your roads costs some distance: offer the shortest too.
      if (worthOfferingShortest(pathLength(route.path), plainM)) {
        chosen.shortest = { path: plain.path, ...(plain.names.some(Boolean) ? { streets: compressStreets(plain.names) } : {}) };
      }
      return chosen;
    }
  }
  return plan(plain, 0);
}

/**
 * A route from where the user is back onto their route (domain/reroute.ts).
 * Null if there is none or it is an implausible detour; throws when offline.
 */
export async function requestReroute(
  mode: 'drive' | 'ride',
  from: LatLng,
  headingDeg: number | undefined,
  join: JoinPoint,
): Promise<NamedPath | null> {
  // First starting the way the vehicle faces; if no road nearby runs that way
  // (GPS heading off, or on a road the map doesn't have), from any nearby road.
  let route: NamedPath | null = null;
  for (const heading of headingDeg === undefined ? [undefined] : [headingDeg, undefined]) {
    const { coordinates, query } = rerouteRequest(from, heading, join);
    route = await requestRoute(mode, coordinates, query);
    if (route && route.path.length >= 2) break;
  }
  if (!route || route.path.length < 2) return null;
  // Allow for one-way systems and roundabouts, but not a tour of the city.
  return pathLength(route.path) <= pathLength([from, join.position]) * 4 + 2000 ? route : null;
}
