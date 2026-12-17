import { corridorTiles, fitTileBudget, OFFLINE, tileUrl } from '../../domain/tiles.ts';
import type { LatLng } from '../../domain/types.ts';
import { MAP_HOST, OFFLINE_CACHE, STYLE_URLS } from './mapCache.ts';

/**
 * "Save map offline" for one trip: downloads the vector map along the route
 * (plus fonts and icons) into the device's cache, within OpenFreeMap's limits
 * for offline downloads (≤ 3,000 tiles and 50 MB per download, ≤ 4 parallel
 * requests, started by the user). See ADR 0007.
 */

export interface OfflineRecord {
  tiles: number;
  bytes: number;
  maxZoom: number;
  savedAt: number;
}

export interface OfflineProgress {
  done: number;
  total: number;
  bytes: number;
}

const RECORDS_KEY = 'trailback.offline.v1';
/** Font ranges covering Latin text, punctuation and common symbols. */
const GLYPH_RANGES = ['0-255', '256-511', '8192-8447'];

export function offlineSupported(): boolean {
  return typeof caches !== 'undefined';
}

export function offlineRecords(): Record<string, OfflineRecord> {
  try {
    return JSON.parse(localStorage.getItem(RECORDS_KEY) ?? '{}') as Record<string, OfflineRecord>;
  } catch {
    return {};
  }
}

function saveRecord(tripId: string, record: OfflineRecord | null) {
  try {
    const records = offlineRecords();
    if (record) records[tripId] = record;
    else delete records[tripId];
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
  } catch {
    /* the map is still cached; only the badge is lost */
  }
}

export function forgetOfflineRecord(tripId: string) {
  saveRecord(tripId, null);
}

/** Deletes every map saved for offline use. */
export async function clearOfflineMaps(): Promise<void> {
  if (offlineSupported()) await caches.delete(OFFLINE_CACHE);
  try {
    localStorage.removeItem(RECORDS_KEY);
  } catch {
    /* ignore */
  }
}

interface StyleDoc {
  sources?: Record<string, { url?: string }>;
  glyphs?: string;
  sprite?: string | { id: string; url: string }[];
  layers?: { layout?: { 'text-font'?: unknown } }[];
}

/** Downloads the map for a route. Resolves with what was saved. */
export async function saveRouteOffline(
  tripId: string,
  path: readonly LatLng[],
  onProgress: (p: OfflineProgress) => void,
  signal?: AbortSignal,
): Promise<OfflineRecord> {
  if (!offlineSupported()) throw new Error('This browser cannot store maps for offline use.');
  const cache = await caches.open(OFFLINE_CACHE);

  // 1. Styles (light and dark), their tile index, icons and fonts.
  const urls = new Set<string>();
  const styles: StyleDoc[] = [];
  for (const styleUrl of Object.values(STYLE_URLS)) {
    const style = (await fetchAndStore(cache, styleUrl, signal)).json as StyleDoc;
    styles.push(style);
  }
  let tileTemplate: string | undefined;
  for (const style of styles) {
    for (const source of Object.values(style.sources ?? {})) {
      if (source.url?.startsWith(MAP_HOST)) {
        const index = (await fetchAndStore(cache, source.url, signal)).json as { tiles?: string[] };
        tileTemplate ??= index.tiles?.[0];
      }
    }
    const sprites = typeof style.sprite === 'string' ? [style.sprite] : (style.sprite ?? []).map((s) => s.url);
    for (const base of sprites) for (const suffix of ['.json', '.png', '@2x.json', '@2x.png']) urls.add(base + suffix);
    if (style.glyphs) {
      for (const font of fontStacks(style)) {
        for (const range of GLYPH_RANGES) urls.add(style.glyphs.replace('{fontstack}', font).replace('{range}', range));
      }
    }
  }
  if (!tileTemplate) throw new Error('The map service did not return a tile address.');

  // 2. Tiles along the route, within the per-download budget.
  const budget = OFFLINE.maxTiles - urls.size;
  const { tiles, maxZoom } = fitTileBudget(corridorTiles(path, OFFLINE.zooms, OFFLINE.bufferM), budget);
  for (const t of tiles) urls.add(tileUrl(tileTemplate, t));

  // 3. Download, at most 4 at a time, skipping anything already saved.
  const queue = [...urls];
  const total = queue.length;
  let done = 0;
  let bytes = 0;
  const worker = async () => {
    while (queue.length) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      if (bytes > OFFLINE.maxBytes) throw new Error('The download reached the 50 MB limit for one area.');
      const url = queue.shift()!;
      if (!(await cache.match(url))) {
        const { size } = await fetchAndStore(cache, url, signal).catch(() => ({ size: 0 }));
        bytes += size;
      }
      done += 1;
      onProgress({ done, total, bytes });
    }
  };
  await Promise.all(Array.from({ length: OFFLINE.concurrency }, worker));

  const record: OfflineRecord = { tiles: tiles.length, bytes, maxZoom, savedAt: Date.now() };
  saveRecord(tripId, record);
  return record;
}

async function fetchAndStore(cache: Cache, url: string, signal?: AbortSignal): Promise<{ json: unknown; size: number }> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  const blob = await response.clone().blob();
  await cache.put(url, response.clone());
  const isJson = (response.headers.get('content-type') ?? '').includes('json') || url.endsWith('.json') || !/\.[a-z0-9]+$/i.test(url);
  return { json: isJson ? await response.json().catch(() => null) : null, size: blob.size };
}

/** Font stacks named in a style's text layers, e.g. "Noto Sans Regular". */
function fontStacks(style: StyleDoc): string[] {
  const stacks = new Set<string>();
  for (const layer of style.layers ?? []) {
    const fonts = layer.layout?.['text-font'];
    if (Array.isArray(fonts) && fonts.every((f) => typeof f === 'string')) stacks.add(fonts.join(','));
    else stacks.add('Noto Sans Regular');
  }
  return [...stacks];
}
