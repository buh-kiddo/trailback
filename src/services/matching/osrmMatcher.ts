import {
  assessMatch,
  buildMatchQuery,
  chunkWithOverlap,
  MATCHING,
  OSRM_PROFILE,
  parseNamedMatchResponse,
  pathLength,
  stitchNamed,
  thinTrack,
  type NamedPath,
} from '../../domain/mapMatching.ts';
import { GAPS, splitAtGaps } from '../../domain/gaps.ts';
import { politePause, routeAcrossGap } from './osrmRouter.ts';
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
  // GPS gaps (no fixes for hundreds of metres, e.g. the website with the screen off) are not
  // matched: each continuous run is matched on its own, and each gap is filled with the road route.
  const runs = splitAtGaps(thinTrack(points), GAPS.minGapM);
  const chunksPerRun = runs.map((run) => (run.length >= 2 ? chunkWithOverlap(run, MATCHING.maxPointsPerRequest) : []));
  const chunkCount = chunksPerRun.reduce((n, c) => n + c.length, 0);
  const steps = chunkCount + runs.length - 1;
  if (steps <= 0) throw new MatchingError('poor-match', 'The trip is too short to snap.');

  const parts: NamedPath[] = [];
  let matchedChunks = 0;
  let networkFailures = 0;
  let filledGaps = 0;
  /** Extra length the road adds over the straight jumps it replaces, so the length check allows for it. */
  let gapExtraM = 0;
  let done = 0;
  const abortIfAsked = () => {
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  };
  const raw = (pts: readonly TrackPoint[]): NamedPath => ({ path: pts.map(({ lat, lng }) => ({ lat, lng })), names: pts.map(() => '') });

  for (let r = 0; r < runs.length; r++) {
    const run = runs[r]!;
    if (chunksPerRun[r]!.length === 0) parts.push(raw(run));
    for (const chunk of chunksPerRun[r]!) {
      abortIfAsked();
      await politePause();
      const matched = await matchChunk(chunk, mode, options.signal).catch((e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError' && options.signal?.aborted) throw e;
        networkFailures += 1;
        return null;
      });
      if (matched) matchedChunks += 1;
      parts.push(matched ?? raw(chunk));
      options.onProgress?.(++done, steps);
    }
    const next = runs[r + 1];
    if (!next) continue;
    // The gap between this run and the next: the road route, or the straight jump if there is none.
    abortIfAsked();
    const a = run[run.length - 1]!;
    const b = next[0]!;
    const route = await routeAcrossGap(a, b, mode).catch(() => {
      networkFailures += 1;
      return null;
    });
    if (route) {
      filledGaps += 1;
      gapExtraM += pathLength(route.path) - pathLength([a, b]);
      parts.push(route);
    }
    options.onProgress?.(++done, steps);
  }

  if (matchedChunks === 0 && filledGaps === 0) {
    throw networkFailures >= steps
      ? new MatchingError('offline', 'Could not reach the road-matching service. Check your connection and try again.')
      : new MatchingError('poor-match', 'No roads or paths matched this trip.');
  }

  const { path, names } = stitchNamed(parts);
  const { accepted } = assessMatch(points, path, gapExtraM);
  if (!accepted) throw new MatchingError('poor-match', 'The snapped route did not resemble the recording, so the GPS line was kept.');

  const coverage = chunkCount ? matchedChunks / chunkCount : 1;
  const route: MatchedRoute = { path, mode, provider: MATCH_PROVIDER.name, matchedAt: Date.now(), coverage };
  return {
    ...route,
    ...(names.some(Boolean) ? { streets: compressStreets(names) } : {}),
    ...(filledGaps ? { filledGaps } : {}),
  };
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
