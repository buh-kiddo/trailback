import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { planWayBack, REQUEST_POLICY } from './osrmRouter.ts';
import { snapToRoads } from './osrmMatcher.ts';
import type { LatLng, TrackPoint } from '../../domain/types.ts';

const M = 111_320;
const O = { lat: -1.3, lng: 36.8 };
const at = (east: number, north: number): LatLng => ({ lat: O.lat + north / M, lng: O.lng + east / M });
const realFetch = globalThis.fetch;
beforeEach(() => {
  REQUEST_POLICY.gapMs = 0; // no need to be polite to a fake server
});
afterEach(() => {
  globalThis.fetch = realFetch;
  REQUEST_POLICY.gapMs = 1100;
});

const coordsOf = (url: string) =>
  decodeURIComponent(url.split('/driving/')[1]!.split('?')[0]!)
    .split(';')
    .map((pair) => pair.split(',').map(Number) as [number, number]);

/** A route response through the given coordinates, as one named step. */
const routeBody = (coords: [number, number][], name = 'Mombasa Road') => ({
  code: 'Ok',
  routes: [{ geometry: { coordinates: coords }, legs: [{ steps: [{ name, geometry: { coordinates: coords } }] }] }],
});

describe('planWayBack', () => {
  const outbound = Array.from({ length: 121 }, (_, i) => at(0, i * 50)); // 6 km north

  it('keeps to the other carriageway through checkpoints facing the other way', async () => {
    const urls: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      urls.push(String(input));
      // The router answers along the southbound carriageway, 40 m east.
      const coords = coordsOf(String(input)).map(([lng, lat]) => [lng + 40 / M, lat] as [number, number]);
      return new Response(JSON.stringify(routeBody(coords)));
    }) as typeof fetch;
    const plan = await planWayBack(outbound, 'drive');
    assert.equal(urls.length, 1);
    assert.match(urls[0]!, /routed-car\/route\/v1\/driving\//);
    assert.match(decodeURIComponent(urls[0]!), /bearings=;180,60;180,60;180,60;/);
    assert.equal(plan?.checkpoints, 3);
    assert.equal(plan?.mode, 'drive');
    assert.deepEqual(plan?.streets, [{ from: 0, name: 'Mombasa Road' }]);
    assert.ok(plan!.path[0]!.lat > plan!.path[plan!.path.length - 1]!.lat, 'runs from B (north) to A (south)');
  });

  it('drops checkpoints that cannot be reached, and rejects detours, before settling', async () => {
    const seen: number[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      const coords = coordsOf(String(input));
      seen.push(coords.length - 2);
      if (seen.length === 1) return new Response(JSON.stringify({ code: 'NoSegment', message: 'Could not find a matching segment' }), { status: 400 });
      if (seen.length === 2) {
        // A route with a 10 km detour: too long.
        return new Response(JSON.stringify(routeBody([coords[0]!, [O.lng + 0.05, O.lat + 0.02], coords[coords.length - 1]!])));
      }
      return new Response(JSON.stringify(routeBody(coords)));
    }) as typeof fetch;
    const plan = await planWayBack(outbound, 'drive');
    assert.deepEqual(seen, [3, 1, 0], 'all checkpoints, then every second, then none');
    assert.equal(plan?.checkpoints, 0);
  });

  it('gives up quietly when there is no route at all', async () => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ code: 'NoRoute', routes: [] }))) as typeof fetch;
    assert.equal(await planWayBack(outbound, 'drive'), null);
  });
});

describe('snapToRoads with a GPS gap', () => {
  it('matches each side of the gap and fills it with the road route', async () => {
    // 1 km recorded, then nothing for 3 km (screen off), then 1 km recorded.
    const before = Array.from({ length: 41 }, (_, i): TrackPoint => ({ ...at(0, i * 25), t: i * 2000, accuracy: 6 }));
    const after = Array.from({ length: 41 }, (_, i): TrackPoint => ({ ...at(0, 4000 + i * 25), t: 400_000 + i * 2000, accuracy: 6 }));
    const urls: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      urls.push(url);
      const coords = coordsOf(url);
      if (url.includes('/match/')) {
        return new Response(JSON.stringify({ code: 'Ok', matchings: [{ geometry: { coordinates: coords }, legs: [{ steps: [{ name: 'Waiyaki Way', geometry: { coordinates: coords } }] }] }] }));
      }
      // The road across the gap bends 300 m east.
      const [a, b] = [coords[0]!, coords[1]!];
      const bend: [number, number] = [O.lng + 300 / M, (a[1] + b[1]) / 2];
      return new Response(JSON.stringify(routeBody([a, bend, b], 'Waiyaki Way')));
    }) as typeof fetch;
    const matched = await snapToRoads([...before, ...after], 'drive');
    assert.deepEqual(urls.map((u) => (u.includes('/match/') ? 'match' : 'route')), ['match', 'route', 'match']);
    assert.equal(matched.filledGaps, 1);
    assert.ok(matched.path.some((p) => Math.abs(p.lng - (O.lng + 300 / M)) < 1e-7), 'the gap follows the road, not a straight line');
    assert.deepEqual(matched.streets, [{ from: 0, name: 'Waiyaki Way' }]);
  });
});
