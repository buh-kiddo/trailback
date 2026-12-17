import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { loadStyle, mapProtocol, toProtocol } from './mapCache.ts';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('map protocol', () => {
  it('only rewrites OpenFreeMap addresses', () => {
    assert.equal(toProtocol('https://tiles.openfreemap.org/planet'), 'tbmap://tiles.openfreemap.org/planet');
    assert.equal(toProtocol('https://example.com/x'), 'https://example.com/x');
  });

  it('points a loaded style’s sources, fonts and icons at the protocol', async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          version: 8,
          sources: { openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
          glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
          sprite: 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm',
          layers: [],
        }),
      )) as typeof fetch;
    const style = (await loadStyle('light')) as unknown as Record<string, unknown> & {
      sources: Record<string, { url: string }>;
    };
    assert.equal(style.sources.openmaptiles!.url, 'tbmap://tiles.openfreemap.org/planet');
    assert.equal(style.glyphs, 'tbmap://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf');
    assert.equal(style.sprite, 'tbmap://tiles.openfreemap.org/sprites/ofm_f384/ofm');
  });

  it('serves the tile index with its tile addresses rewritten', async () => {
    const requested: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      requested.push(String(input));
      return new Response(JSON.stringify({ tiles: ['https://tiles.openfreemap.org/planet/2026/{z}/{x}/{y}.pbf'] }));
    }) as typeof fetch;
    const result = await mapProtocol({ url: 'tbmap://tiles.openfreemap.org/planet', type: 'json' }, new AbortController());
    assert.equal(requested[0], 'https://tiles.openfreemap.org/planet');
    assert.deepEqual((result.data as { tiles: string[] }).tiles, ['tbmap://tiles.openfreemap.org/planet/2026/{z}/{x}/{y}.pbf']);
  });

  it('returns tiles as binary data', async () => {
    globalThis.fetch = (async () => new Response(new Uint8Array([1, 2, 3]))) as typeof fetch;
    const result = await mapProtocol({ url: 'tbmap://tiles.openfreemap.org/planet/2026/14/1/2.pbf', type: 'arrayBuffer' }, new AbortController());
    assert.deepEqual([...new Uint8Array(result.data as ArrayBuffer)], [1, 2, 3]);
  });
});
