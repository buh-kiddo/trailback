import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MatchingError, snapToRoads } from './osrmMatcher.ts';
import type { TrackPoint } from '../../domain/types.ts';

const M = 111_320;
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** A walk east, `count` points 15 m apart, 10 s apart. */
const walk = (count: number): TrackPoint[] =>
  Array.from({ length: count }, (_, i) => ({ lat: -1.2864, lng: 36.8172 + (i * 15) / M, t: 1_700_000_000_000 + i * 10_000, accuracy: 8 }));

/** Fake OSRM: answers every match request with the input line moved 5 m north ("onto the road"). */
function fakeOsrm(log: string[], respond: 'ok' | 'nomatch' | 'down' = 'ok') {
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    log.push(url);
    if (respond === 'down') throw new TypeError('Failed to fetch');
    if (respond === 'nomatch') return new Response(JSON.stringify({ code: 'NoMatch' }), { status: 400 });
    const coords = decodeURIComponent(url.split('/driving/')[1]!.split('?')[0]!)
      .split(';')
      .map((pair) => pair.split(',').map(Number))
      .map(([lng, lat]) => [lng!, lat! + 5 / M]);
    return new Response(JSON.stringify({ code: 'Ok', matchings: [{ confidence: 0.9, geometry: { coordinates: coords } }] }));
  }) as typeof fetch;
}

describe('snapToRoads', () => {
  it('uses the profile for the travel mode and returns the matched line', async () => {
    const log: string[] = [];
    fakeOsrm(log);
    const matched = await snapToRoads(walk(20), 'walk');
    assert.match(log[0]!, /routing\.openstreetmap\.de\/routed-foot\/match\/v1\/driving\//);
    assert.equal(matched.coverage, 1);
    assert.equal(matched.mode, 'walk');
    assert.ok(Math.abs(matched.path[0]!.lat - (-1.2864 + 5 / M)) < 1e-9, 'moved onto the "road"');
  });

  it('splits long trips into requests of at most 90 points, one at a time', async () => {
    const log: string[] = [];
    fakeOsrm(log);
    const start = Date.now();
    const matched = await snapToRoads(walk(150), 'drive');
    assert.equal(log.length, 2);
    assert.ok(log.every((u) => u.includes('routed-car')));
    assert.ok(Date.now() - start >= 1000, 'waits about a second between requests (usage policy)');
    assert.ok(matched.path.length >= 149);
  });

  it('reports no connection as an offline error', async () => {
    fakeOsrm([], 'down');
    await assert.rejects(snapToRoads(walk(20), 'walk'), (e: unknown) => e instanceof MatchingError && e.reason === 'offline');
  });

  it('reports a trip with no matching roads as a poor match', async () => {
    fakeOsrm([], 'nomatch');
    await assert.rejects(snapToRoads(walk(20), 'walk'), (e: unknown) => e instanceof MatchingError && e.reason === 'poor-match');
  });
});
