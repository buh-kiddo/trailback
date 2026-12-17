import { resample } from './route.ts';
import type { LatLng } from './types.ts';

/** A map tile in the standard Web-Mercator "slippy map" scheme. */
export interface TileId {
  z: number;
  x: number;
  y: number;
}

export const OFFLINE = {
  /** Vector tiles exist up to zoom 14; the map draws closer zooms from them. */
  zooms: [10, 11, 12, 13, 14],
  /** Keep this much map (m) either side of the route. */
  bufferM: 400,
  /** OpenFreeMap allows up to 3,000 tiles and 50 MB per offline download; stay under both. */
  maxTiles: 2800,
  maxBytes: 48 * 1024 * 1024,
  /** OpenFreeMap allows at most 4 parallel requests for offline downloads. */
  concurrency: 4,
} as const;

const M_PER_DEG_LAT = 111_320;

/** Tile containing a coordinate at zoom `z`. */
export function tileFor(lat: number, lng: number, z: number): TileId {
  const n = 2 ** z;
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clampedLat * Math.PI) / 180;
  const x = Math.floor(((lng + 180) / 360) * n);
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
  return { z, x: Math.min(n - 1, Math.max(0, x)), y: Math.min(n - 1, Math.max(0, y)) };
}

/**
 * Tiles covering a corridor `bufferM` wide around a route, at each zoom.
 * A corridor rather than a bounding box keeps long, winding trips small.
 * Sorted low zoom first, so trimming to a budget drops the most detailed level first.
 */
export function corridorTiles(path: readonly LatLng[], zooms: readonly number[], bufferM: number): TileId[] {
  if (path.length === 0) return [];
  const samples = path.length > 1 ? resample(path, Math.max(25, bufferM / 2)) : [...path];
  const seen = new Set<string>();
  const tiles: TileId[] = [];
  for (const z of [...zooms].sort((a, b) => a - b)) {
    for (const p of samples) {
      const dLat = bufferM / M_PER_DEG_LAT;
      const dLng = bufferM / (M_PER_DEG_LAT * Math.max(0.01, Math.cos((p.lat * Math.PI) / 180)));
      const nw = tileFor(p.lat + dLat, p.lng - dLng, z);
      const se = tileFor(p.lat - dLat, p.lng + dLng, z);
      for (let x = nw.x; x <= se.x; x++) {
        for (let y = nw.y; y <= se.y; y++) {
          const key = `${z}/${x}/${y}`;
          if (seen.has(key)) continue;
          seen.add(key);
          tiles.push({ z, x, y });
        }
      }
    }
  }
  return tiles;
}

/**
 * Trims a tile list to `max`, dropping whole zoom levels from the most
 * detailed end so the map stays usable at every remaining zoom.
 */
export function fitTileBudget(tiles: readonly TileId[], max: number): { tiles: TileId[]; maxZoom: number } {
  const byZoom = new Map<number, TileId[]>();
  for (const t of tiles) byZoom.set(t.z, [...(byZoom.get(t.z) ?? []), t]);
  const zooms = [...byZoom.keys()].sort((a, b) => a - b);
  const kept: TileId[] = [];
  let maxZoom = zooms[0] ?? 0;
  for (const z of zooms) {
    const level = byZoom.get(z)!;
    if (kept.length + level.length > max) break;
    kept.push(...level);
    maxZoom = z;
  }
  return { tiles: kept, maxZoom };
}

/** Fills a `{z}/{x}/{y}` URL template. */
export function tileUrl(template: string, t: TileId): string {
  return template.replace('{z}', String(t.z)).replace('{x}', String(t.x)).replace('{y}', String(t.y));
}
