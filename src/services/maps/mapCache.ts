import type { AddProtocolAction, StyleSpecification } from 'maplibre-gl';

/**
 * Map data from OpenFreeMap (vector tiles built from OpenStreetMap; no API key).
 *
 * Every map request is routed through a custom `tbmap://` protocol so the app
 * decides where it comes from:
 *  - tiles, fonts and icons: this device's cache first, then the network
 *    (map areas already seen, or saved for offline, open with no signal);
 *  - style and tile index: the network first, falling back to the cache.
 *
 * This works the same in the browser and inside the Android app, and does not
 * depend on a service worker.
 */
export const MAP_HOST = 'https://tiles.openfreemap.org';
export const STYLE_URLS = {
  light: `${MAP_HOST}/styles/positron`,
  dark: `${MAP_HOST}/styles/dark`,
} as const;
export type MapScheme = keyof typeof STYLE_URLS;

export const PROTOCOL = 'tbmap';
const PREFIX = `${PROTOCOL}://`;
/** Tiles saved on purpose for a trip; never trimmed automatically. */
export const OFFLINE_CACHE = 'trailback-map-offline-v1';
/** Tiles seen while browsing; trimmed to stay small. */
const VIEWED_CACHE = 'trailback-map-viewed-v1';
const VIEWED_LIMIT = 2500;
const NETWORK_TIMEOUT_MS = 6000;

export const toProtocol = (url: string) => (url.startsWith(MAP_HOST) ? PREFIX + url.slice('https://'.length) : url);
const fromProtocol = (url: string) => (url.startsWith(PREFIX) ? `https://${url.slice(PREFIX.length)}` : url);
const hasCacheApi = () => typeof caches !== 'undefined';

/** Style JSON and the TileJSON index change weekly; prefer fresh copies. */
const isIndex = (url: string) => /\/styles\/[^/]+$/.test(url) || /\/planet\/?$/.test(url);

/** Handler registered with MapLibre's `addProtocol`. */
export const mapProtocol: AddProtocolAction = async (params, abortController) => {
  const url = fromProtocol(params.url);
  const response = isIndex(url) ? await networkFirst(url, abortController.signal) : await cacheFirst(url, abortController.signal);

  switch (params.type) {
    case 'json':
      return { data: rewriteIndex(await response.json()) as object };
    case 'string':
      return { data: await response.text() };
    case 'image':
      return { data: await createImageBitmap(await response.blob()) };
    default:
      return { data: await response.arrayBuffer() };
  }
};

/** The parts of a MapLibre style document this module rewrites. */
interface StyleUrls {
  sources?: Record<string, { url?: unknown; tiles?: unknown }>;
  glyphs?: unknown;
  sprite?: unknown;
}

/** Loads a style and points every URL in it at the `tbmap://` protocol. */
export async function loadStyle(scheme: MapScheme): Promise<StyleSpecification> {
  const response = await networkFirst(STYLE_URLS[scheme]);
  const style = (await response.json()) as StyleUrls;
  for (const source of Object.values(style.sources ?? {})) {
    if (typeof source.url === 'string') source.url = toProtocol(source.url);
    if (Array.isArray(source.tiles)) source.tiles = source.tiles.map((t) => (typeof t === 'string' ? toProtocol(t) : t));
  }
  if (typeof style.glyphs === 'string') style.glyphs = toProtocol(style.glyphs);
  if (typeof style.sprite === 'string') style.sprite = toProtocol(style.sprite);
  else if (Array.isArray(style.sprite)) {
    style.sprite = style.sprite.map((s: { id: string; url: string }) => ({ ...s, url: toProtocol(s.url) }));
  }
  return style as unknown as StyleSpecification;
}

/** TileJSON lists tile URLs; send those through the protocol too. */
function rewriteIndex(json: unknown): unknown {
  if (json && typeof json === 'object' && Array.isArray((json as { tiles?: unknown }).tiles)) {
    const index = json as { tiles: string[] };
    return { ...index, tiles: index.tiles.map(toProtocol) };
  }
  return json;
}

async function fetchWithTimeout(url: string, signal?: AbortSignal): Promise<Response> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), NETWORK_TIMEOUT_MS);
  const onAbort = () => timeout.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const response = await fetch(url, { signal: timeout.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
    return response;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/** Looks in the offline cache, then the viewed cache. */
export async function cachedResponse(url: string): Promise<Response | undefined> {
  if (!hasCacheApi()) return undefined;
  return (await (await caches.open(OFFLINE_CACHE)).match(url)) ?? (await (await caches.open(VIEWED_CACHE)).match(url));
}

async function networkFirst(url: string, signal?: AbortSignal): Promise<Response> {
  try {
    const response = await fetchWithTimeout(url, signal);
    void remember(url, response.clone());
    return response;
  } catch (error) {
    const cached = await cachedResponse(url);
    if (cached) return cached;
    throw error;
  }
}

async function cacheFirst(url: string, signal?: AbortSignal): Promise<Response> {
  const cached = await cachedResponse(url);
  if (cached) return cached;
  const response = await fetchWithTimeout(url, signal);
  void remember(url, response.clone());
  return response;
}

let writesSinceTrim = 0;

/** Stores a response in the viewed cache, trimming the oldest entries now and then. */
async function remember(url: string, response: Response): Promise<void> {
  if (!hasCacheApi()) return;
  try {
    const cache = await caches.open(VIEWED_CACHE);
    await cache.put(url, response);
    writesSinceTrim += 1;
    if (writesSinceTrim >= 100) {
      writesSinceTrim = 0;
      const keys = await cache.keys();
      for (const key of keys.slice(0, Math.max(0, keys.length - VIEWED_LIMIT))) await cache.delete(key);
    }
  } catch {
    /* storage full or unavailable: the map still works online */
  }
}
