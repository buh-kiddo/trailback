import { distanceM } from './geo.ts';
import type { LatLng, TrackPoint, TravelMode } from './types.ts';

/**
 * Pure helpers for "snap to roads": preparing a recorded track for an OSRM
 * `match` request and turning the answers back into one path. The network
 * call itself lives in services/matching/osrmMatcher.ts.
 */
export const MATCHING = {
  /** Send at most one point per this many metres; OSRM needs shape, not every fix. */
  minSpacingM: 12,
  /** Points per request. OSRM servers usually allow 100; stay safely under. */
  maxPointsPerRequest: 90,
  /** Search radius per point (m), from the fix's GPS accuracy, clamped to this range. */
  minRadiusM: 10,
  maxRadiusM: 35,
  /** A matched path much shorter or longer than the raw track is suspicious, so it is rejected. */
  minLengthRatio: 0.7,
  maxLengthRatio: 1.45,
} as const;

/** OSRM profile per travel mode (FOSSGIS server paths: routed-foot, routed-bike, routed-car). */
export const OSRM_PROFILE: Record<TravelMode, 'foot' | 'bike' | 'car'> = {
  walk: 'foot',
  ride: 'bike',
  drive: 'car',
};

export const TRAVEL_MODE_LABEL: Record<TravelMode, string> = { walk: 'Walking', ride: 'Cycling', drive: 'Driving' };

/**
 * Guesses how a trip was travelled from its typical moving speed:
 * under 9 km/h is walking, under 25 km/h cycling, faster is a vehicle.
 */
export function inferTravelMode(points: readonly TrackPoint[]): TravelMode {
  const speeds: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const seconds = (b.t - a.t) / 1000;
    if (seconds <= 0) continue;
    const speed = distanceM(a, b) / seconds;
    if (speed > 0.5) speeds.push(speed); // ignore standing still
  }
  if (speeds.length < 3) return 'walk';
  speeds.sort((x, y) => x - y);
  const median = speeds[Math.floor(speeds.length / 2)]!;
  if (median < 2.5) return 'walk';
  if (median < 7) return 'ride';
  return 'drive';
}

/** Keeps the first and last point and every point at least `spacingM` from the last one kept. */
export function thinTrack(points: readonly TrackPoint[], spacingM: number = MATCHING.minSpacingM): TrackPoint[] {
  const first = points[0];
  if (!first) return [];
  const out: TrackPoint[] = [first];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    if (distanceM(out[out.length - 1]!, p) >= spacingM) out.push(p);
  }
  const last = points[points.length - 1]!;
  if (points.length > 1) out.push(last);
  return out;
}

/** Splits into chunks of at most `size` items; consecutive chunks share their boundary item. */
export function chunkWithOverlap<T>(items: readonly T[], size: number): T[][] {
  if (size < 2) throw new RangeError('size must be at least 2');
  if (items.length <= size) return items.length ? [items.slice()] : [];
  const chunks: T[][] = [];
  for (let start = 0; start < items.length - 1; start += size - 1) {
    chunks.push(items.slice(start, start + size));
  }
  return chunks;
}

/** Path and query string for `/match/v1/{profile}/{coordinates}?…`. */
export function buildMatchQuery(chunk: readonly TrackPoint[]): { coordinates: string; query: string } {
  const coordinates = chunk.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
  // OSRM requires strictly increasing timestamps (seconds).
  const timestamps: number[] = [];
  for (const p of chunk) {
    const s = Math.floor(p.t / 1000);
    const prev = timestamps[timestamps.length - 1];
    timestamps.push(prev !== undefined && s <= prev ? prev + 1 : s);
  }
  const radiuses = chunk.map((p) => Math.round(Math.min(MATCHING.maxRadiusM, Math.max(MATCHING.minRadiusM, p.accuracy))));
  const params = new URLSearchParams({
    geometries: 'geojson',
    overview: 'full',
    tidy: 'true',
    // Steps carry the name of each road, for "Turn left onto Moi Avenue".
    steps: 'true',
    gaps: 'split',
    timestamps: timestamps.join(';'),
    radiuses: radiuses.join(';'),
  });
  return { coordinates, query: params.toString() };
}

interface OsrmStep {
  name?: unknown;
  ref?: unknown;
  geometry?: { coordinates?: unknown };
}

interface OsrmMatching {
  geometry?: { coordinates?: unknown };
  confidence?: number;
  legs?: { steps?: OsrmStep[] }[];
}

/** A matched line with the street name at each point ('' when unnamed). */
export interface NamedPath {
  path: LatLng[];
  names: string[];
}

const toPoints = (coords: unknown): LatLng[] =>
  Array.isArray(coords)
    ? coords.flatMap((c) => (Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number' ? [{ lat: c[1], lng: c[0] }] : []))
    : [];

/** A road's name, else its number (e.g. "A104"), else ''. Trimmed and capped: the text comes from a web service. */
const roadName = (step: OsrmStep): string => {
  const name = typeof step.name === 'string' ? step.name.trim() : '';
  const ref = typeof step.ref === 'string' ? step.ref.trim() : '';
  return (name || ref).slice(0, 60);
};

/** Builds one named line from OSRM matchings or routes (both have the same legs → steps shape). */
function namedFromItems(items: readonly OsrmMatching[]): NamedPath | null {
  const out: NamedPath = { path: [], names: [] };
  const push = (p: LatLng, name: string) => {
    const last = out.path[out.path.length - 1];
    if (last && distanceM(last, p) < 0.5) return; // steps share their end points
    out.path.push(p);
    out.names.push(name);
  };
  for (const m of items) {
    const steps = m.legs?.flatMap((leg) => leg.steps ?? []) ?? [];
    const fromSteps = steps.flatMap((step) => toPoints(step.geometry?.coordinates).map((p) => ({ p, name: roadName(step) })));
    if (fromSteps.length > 1) fromSteps.forEach(({ p, name }) => push(p, name));
    else toPoints(m.geometry?.coordinates).forEach((p) => push(p, ''));
  }
  return out.path.length > 1 ? out : null;
}

/**
 * Reads an OSRM match response with street names. The line is built from the
 * steps (each step is one road), so every point knows its street; without
 * steps it falls back to the overall geometry with no names. Null when nothing
 * could be matched.
 */
export function parseNamedMatchResponse(json: unknown): NamedPath | null {
  if (typeof json !== 'object' || json === null) return null;
  const body = json as { code?: unknown; matchings?: unknown };
  if (body.code !== 'Ok' || !Array.isArray(body.matchings)) return null;
  return namedFromItems(body.matchings as OsrmMatching[]);
}

/** Reads an OSRM route response (the best route only), with street names. Null when there is no route. */
export function parseNamedRouteResponse(json: unknown): NamedPath | null {
  if (typeof json !== 'object' || json === null) return null;
  const body = json as { code?: unknown; routes?: unknown };
  if (body.code !== 'Ok' || !Array.isArray(body.routes) || body.routes.length === 0) return null;
  return namedFromItems([body.routes[0] as OsrmMatching]);
}

/**
 * Reads an OSRM match response. Returns the matched line (all sub-matchings in
 * order), or null when nothing could be matched.
 */
export function parseMatchResponse(json: unknown): LatLng[] | null {
  return parseNamedMatchResponse(json)?.path ?? null;
}

/** Joins chunk results into one line, dropping the duplicated point where chunks meet. */
export function stitchPaths(parts: readonly (readonly LatLng[])[]): LatLng[] {
  return stitchNamed(parts.map((path) => ({ path: [...path], names: path.map(() => '') }))).path;
}

/** stitchPaths, keeping each point's street name. */
export function stitchNamed(parts: readonly NamedPath[]): NamedPath {
  const out: NamedPath = { path: [], names: [] };
  for (const part of parts) {
    part.path.forEach((p, i) => {
      const prev = out.path[out.path.length - 1];
      if (i === 0 && prev && distanceM(prev, p) < 3) return;
      out.path.push(p);
      out.names.push(part.names[i] ?? '');
    });
  }
  return out;
}

/** Total length of a line in metres. */
export function pathLength(path: readonly LatLng[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += distanceM(path[i - 1]!, path[i]!);
  return total;
}

/**
 * Accepts a snapped path only if its length is in line with the raw track's.
 * `extraM` is length legitimately added by filling GPS gaps with roads.
 */
export function assessMatch(raw: readonly LatLng[], matched: readonly LatLng[], extraM = 0): { accepted: boolean; ratio: number } {
  const rawLength = pathLength(raw) + extraM;
  if (rawLength === 0 || matched.length < 2) return { accepted: false, ratio: 0 };
  const ratio = pathLength(matched) / rawLength;
  return { accepted: ratio >= MATCHING.minLengthRatio && ratio <= MATCHING.maxLengthRatio, ratio };
}
