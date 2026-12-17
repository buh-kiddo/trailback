import { OSRM_PROFILE } from '../../domain/mapMatching.ts';
import type { TravelMode } from '../../domain/types.ts';

/**
 * Which OSRM server snaps trips to roads and plans routes (ADR 0020).
 *
 * By default the free FOSSGIS community server, which is right for testing
 * but shared, rate-limited and without guarantees. For real users, run your
 * own (docs/07-routing-server.md) and set, when building:
 *
 *   VITE_ROUTING_URL=https://osrm.example.com/{profile}
 *   VITE_ROUTING_NAME=Trailback routing
 *   VITE_ROUTING_GAP_MS=0
 *
 * `{profile}` becomes foot, bike or car. The server must speak the OSRM HTTP
 * API (`/route/v1/…`, `/match/v1/…`) and allow requests from the app's origin
 * (osrm-routed does by default).
 */
interface ViteEnv {
  VITE_ROUTING_URL?: string;
  VITE_ROUTING_NAME?: string;
  VITE_ROUTING_GAP_MS?: string;
}
// import.meta.env exists in Vite builds only; in Node (tests and scripts) it is undefined.
const env: ViteEnv = (import.meta as unknown as { env?: ViteEnv }).env ?? {};

const FOSSGIS = 'https://routing.openstreetmap.de/routed-{profile}';

export const ROUTING_SERVER = {
  /** Base URL per profile, with `{profile}` in it. */
  template: env.VITE_ROUTING_URL?.trim() || FOSSGIS,
  /** Shown in credits. */
  name: env.VITE_ROUTING_NAME?.trim() || (env.VITE_ROUTING_URL ? 'OSRM' : 'OSRM (FOSSGIS)'),
  /** Usage-policy page, for the credits. */
  url: env.VITE_ROUTING_URL ? '' : 'https://routing.openstreetmap.de/about.html',
  /** Minimum time between requests (ms): the FOSSGIS usage policy asks for one at a time, a second apart. */
  gapMs: Number.isFinite(Number(env.VITE_ROUTING_GAP_MS)) && env.VITE_ROUTING_GAP_MS ? Number(env.VITE_ROUTING_GAP_MS) : 1100,
};

/** E.g. https://routing.openstreetmap.de/routed-car/route/v1/driving/ */
export function serviceUrl(service: 'route' | 'match', mode: TravelMode, template: string = ROUTING_SERVER.template): string {
  const base = template.replace('{profile}', OSRM_PROFILE[mode]).replace(/\/+$/, '');
  return `${base}/${service}/v1/driving/`;
}
