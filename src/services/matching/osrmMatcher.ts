import {
  assessMatch,
  buildMatchQuery,
  chunkWithOverlap,
  MATCHING,
  OSRM_PROFILE,
  parseNamedMatchResponse,
  stitchNamed,
  thinTrack,
  type NamedPath,
} from '../../domain/mapMatching.ts';
import { compressStreets } from '../../domain/streets.ts';
import type { MatchedRoute, TrackPoint, TravelMode } from '../../domain/types.ts';

/**
 * Snaps a recorded track to roads and paths using OSRM's `match` service on the
 * FOSSGIS community server (routing.openstreetmap.de), which has walking,
 * cycling and driving networks.
 *
 * Its usage policy: at most one request per second, no heavy use, and
 * attribution. We send one request per ~1 km of track, one at a time, only when
 * a trip is saved or the user asks.
 */
export const MATCH_PROVIDER = {
  name: 'OSRM (FOSSGIS)',
  url: 'https://routing.openstreetmap.de/about.html',
  endpoint: (mode: TravelMode) => `https://routing.openstreetmap.de/routed-${OSRM_PROFILE[mode]}/match/v1/driving/`,
};

const REQUEST_GAP_MS = 1100;
const REQUEST_TIMEOUT_MS = 15_000;

export class MatchingError extends Error {
  readonly reason: 'offline' | 'service' | 'poor-match';
  constructor(reason: 'offline' | 'service' | 'poor-match', message: string) {
    super(message);
    this.reason = reason;
  }
}

export interface SnapOptions {
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}

/**
 * Returns the snapped route. Sections the service cannot match keep the raw GPS
 * line, so the result always covers the whole trip. Throws MatchingError when
 * nothing at all could be matched or the result does not resemble the trip.
 */
export async function snapToRoads(points: readonly TrackPoint[], mode: TravelMode, options: SnapOptions = {}): Promise<MatchedRoute> {
  const chunks = chunkWithOverlap(thinTrack(points), MATCHING.maxPointsPerRequest);
  if (chunks.length === 0) throw new MatchingError('poor-match', 'The trip is too short to snap.');

  const parts: NamedPath[] = [];
  let matchedChunks = 0;
  let networkFailures = 0;

  for (let i = 0; i < chunks.length; i++) {
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (i > 0) await delay(REQUEST_GAP_MS, options.signal);
    const chunk = chunks[i]!;
    const matched = await matchChunk(chunk, mode, options.signal).catch((e: unknown) => {
      if (e instanceof DOMException && e.name === 'AbortError' && options.signal?.aborted) throw e;
      networkFailures += 1;
      return null;
    });
    if (matched) matchedChunks += 1;
    parts.push(matched ?? { path: chunk.map(({ lat, lng }) => ({ lat, lng })), names: chunk.map(() => '') });
    options.onProgress?.(i + 1, chunks.length);
  }

  if (matchedChunks === 0) {
    throw networkFailures === chunks.length
      ? new MatchingError('offline', 'Could not reach the road-matching service. Check your connection and try again.')
      : new MatchingError('poor-match', 'No roads or paths matched this trip.');
  }

  const { path, names } = stitchNamed(parts);
  const { accepted } = assessMatch(points, path);
  if (!accepted) throw new MatchingError('poor-match', 'The snapped route did not resemble the recording, so the GPS line was kept.');

  const route: MatchedRoute = { path, mode, provider: MATCH_PROVIDER.name, matchedAt: Date.now(), coverage: matchedChunks / chunks.length };
  return names.some(Boolean) ? { ...route, streets: compressStreets(names) } : route;
}

async function matchChunk(chunk: readonly TrackPoint[], mode: TravelMode, signal?: AbortSignal): Promise<NamedPath | null> {
  const { coordinates, query } = buildMatchQuery(chunk);
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => timeout.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const response = await fetch(`${MATCH_PROVIDER.endpoint(mode)}${coordinates}?${query}`, { signal: timeout.signal });
    // A 400 with code "NoMatch"/"TooBig" is a normal "couldn't match", not a network failure.
    const body: unknown = await response.json().catch(() => null);
    return parseNamedMatchResponse(body);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const id = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(id);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });
}
