import { parseNamedRouteResponse, OSRM_PROFILE, pathLength, type NamedPath } from '../../domain/mapMatching.ts';
import { attempts, checkpoints, isReasonableReturn, returnRequest } from '../../domain/legalReturn.ts';
import { compressStreets } from '../../domain/streets.ts';
import type { LatLng, TravelMode, WayBack } from '../../domain/types.ts';

/**
 * OSRM's `route` service on the same FOSSGIS server as matching
 * (osrmMatcher.ts), with the same usage policy: one request at a time, at
 * least a second apart, and attribution.
 */
export const ROUTE_PROVIDER = {
  name: 'OSRM (FOSSGIS)',
  endpoint: (mode: TravelMode) => `https://routing.openstreetmap.de/routed-${OSRM_PROFILE[mode]}/route/v1/driving/`,
};

/** Usage policy: at least this long between requests (tests may shorten it). */
export const REQUEST_POLICY = { gapMs: 1100 };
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
 * opposite side where possible. Tries all checkpoints, then fewer, then none.
 * Throws if the service can't be reached; resolves null if no route exists.
 */
export async function planWayBack(outbound: readonly LatLng[], mode: 'drive' | 'ride'): Promise<WayBack | null> {
  const start = outbound[outbound.length - 1];
  const finish = outbound[0];
  if (!start || !finish) return null;
  const all = checkpoints(outbound, mode);
  const outboundM = pathLength(outbound);
  for (const use of attempts(all.length)) {
    const via = use.map((i) => all[i]!);
    const { coordinates, query } = returnRequest(start, finish, via, mode);
    const route = await requestRoute(mode, coordinates, query);
    if (route && isReasonableReturn(pathLength(route.path), outboundM)) {
      return {
        path: route.path,
        ...(route.names.some(Boolean) ? { streets: compressStreets(route.names) } : {}),
        mode,
        provider: ROUTE_PROVIDER.name,
        plannedAt: Date.now(),
        checkpoints: via.length,
      };
    }
  }
  return null;
}
