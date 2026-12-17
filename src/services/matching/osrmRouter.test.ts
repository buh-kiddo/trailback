import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { planWayBack, requestReroute, REQUEST_POLICY } from './osrmRouter.ts';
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
  /** A plain route that bends 300 m off the outbound road on the way (another street). */
  const elsewhere = (coords: [number, number][]) =>
    routeBody([coords[0]!, [O.lng + 300 / M, O.lat + 3000 / M], coords[coords.length - 1]!], 'Other Street');

  it('keeps to the other carriageway through checkpoints facing the other way', async () => {
    const urls: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      urls.push(String(input));
      if (urls.length === 1) return new Response(JSON.stringify(elsewhere(coordsOf(String(input)))));
      // The router answers along the southbound carriageway, 40 m east.
      const coords = coordsOf(String(input)).map(([lng, lat]) => [lng + 40 / M, lat] as [number, number]);
      return new Response(JSON.stringify(routeBody(coords)));
    }) as typeof fetch;
    const plan = await planWayBack(outbound, 'drive');
    assert.equal(urls.length, 2, 'the plain route, then the one through the checkpoints');
    assert.match(urls[1]!, /routed-car\/route\/v1\/driving\//);
    assert.match(decodeURIComponent(urls[1]!), /bearings=;180,60;180,60;180,60;/);
    assert.equal(plan?.checkpoints, 3);
    assert.equal(plan?.mode, 'drive');
    assert.deepEqual(plan?.streets, [{ from: 0, name: 'Mombasa Road' }]);
    assert.ok(plan!.path[0]!.lat > plan!.path[plan!.path.length - 1]!.lat, 'runs from B (north) to A (south)');
  });

  it('drops checkpoints that cannot be reached', async () => {
    const seen: number[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      const coords = coordsOf(String(input));
      seen.push(coords.length - 2);
      if (seen.length === 1) return new Response(JSON.stringify(elsewhere(coords)));
      if (seen.length === 2) return new Response(JSON.stringify({ code: 'NoSegment', message: 'Could not find a matching segment' }), { status: 400 });
      return new Response(JSON.stringify(routeBody(coords)));
    }) as typeof fetch;
    const plan = await planWayBack(outbound, 'drive');
    assert.deepEqual(seen, [0, 3, 1], 'the plain route, then all checkpoints, then every second');
    assert.equal(plan?.checkpoints, 1);
  });

  it('uses the plain route when keeping to the outbound roads is a detour (field test: Southern Bypass loop)', async () => {
    const seen: number[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      const coords = coordsOf(String(input));
      seen.push(coords.length - 2);
      if (coords.length === 2) return new Response(JSON.stringify(elsewhere(coords)));
      // Every way through checkpoints swings 4 km out and back: 10 km instead of 6.
      return new Response(JSON.stringify(routeBody([coords[0]!, [O.lng + 4000 / M, O.lat + 3000 / M], coords[coords.length - 1]!], 'Southern Bypass')));
    }) as typeof fetch;
    const plan = await planWayBack(outbound, 'drive');
    assert.deepEqual(seen, [0, 3, 1], 'tried the checkpoints, then gave up on them');
    assert.equal(plan?.checkpoints, 0);
    assert.deepEqual(plan?.streets, [{ from: 0, name: 'Other Street' }]);
  });

  it('offers the plain route as "Shortest" when keeping to the same roads costs distance', async () => {
    let n = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const coords = coordsOf(String(input));
      n += 1;
      // The plain route: straight, 6 km. Through checkpoints: 40 m east with a 500 m jog (about 6.6 km, within 15%).
      if (n === 1) return new Response(JSON.stringify(routeBody([coords[0]!, [O.lng + 1500 / M, O.lat + 3000 / M], coords[1]!], 'Bypass')));
      return new Response(JSON.stringify(routeBody(coords.map(([lng, lat], i) => [lng + (i === 2 ? 500 : 40) / M, lat] as [number, number]))));
    }) as typeof fetch;
    const plan = await planWayBack(outbound, 'drive');
    assert.ok(plan!.checkpoints > 0, 'kept to the same roads');
    assert.equal(plan!.shortest, undefined, 'the plain route here is longer, so not offered');

    n = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const coords = coordsOf(String(input));
      n += 1;
      if (n === 1) return new Response(JSON.stringify(routeBody([coords[0]!, [O.lng + 300 / M, O.lat + 3000 / M], coords[1]!], 'Bypass')));
      // Through checkpoints: out 1.2 km east and back: about 6.46 km against 6.03 km.
      return new Response(JSON.stringify(routeBody([coords[0]!, [O.lng + 1200 / M, O.lat + 3000 / M], coords[coords.length - 1]!])));
    }) as typeof fetch;
    const second = await planWayBack(outbound, 'drive');
    assert.ok(second!.checkpoints > 0);
    assert.deepEqual(second!.shortest?.streets, [{ from: 0, name: 'Bypass' }]);
  });

  it('uses the plain route when it already passes every checkpoint (field test: Expressway above Mombasa Road)', async () => {
    const urls: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      urls.push(String(input));
      return new Response(JSON.stringify(routeBody(coordsOf(String(input)), 'Mombasa Road')));
    }) as typeof fetch;
    const plan = await planWayBack(outbound, 'drive');
    assert.equal(urls.length, 1, 'no checkpoints forced');
    assert.equal(plan?.checkpoints, 0);
  });

  it('places no checkpoints across a GPS gap', async () => {
    const urls: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      urls.push(String(input));
      return new Response(JSON.stringify(routeBody(coordsOf(String(input)))));
    }) as typeof fetch;
    // Recorded: the first and last kilometre only; the 4 km between is a guess.
    const recorded = [outbound.slice(0, 21), outbound.slice(100)];
    const plan = await planWayBack(outbound, 'drive', recorded);
    assert.equal(plan?.checkpoints, 0, 'checkpoints at 1.5, 3 and 4.5 km are all inside the gap');
    assert.equal(urls.length, 1, 'only the plain route was asked for');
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

describe('requestReroute', () => {
  const join = { position: at(0, 1000), atM: 400, bearingDeg: 0 };

  it('tries the way the car faces, then any nearby road', async () => {
    const queries: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      queries.push(decodeURIComponent(url.split('?')[1]!));
      if (queries.length === 1) return new Response(JSON.stringify({ code: 'NoSegment', message: 'Could not find a matching segment' }), { status: 400 });
      return new Response(JSON.stringify(routeBody(coordsOf(url))));
    }) as typeof fetch;
    const route = await requestReroute('drive', at(100, 500), 180, join);
    assert.ok(route);
    assert.match(queries[0]!, /bearings=180,90;0,45/);
    assert.match(queries[1]!, /bearings=;0,45/);
  });

  it('refuses a tour of the city', async () => {
    globalThis.fetch = (async (input: string | URL | Request) => {
      const coords = coordsOf(String(input));
      return new Response(JSON.stringify(routeBody([coords[0]!, [O.lng + 0.1, O.lat + 0.1], coords[1]!])));
    }) as typeof fetch;
    assert.equal(await requestReroute('drive', at(100, 500), undefined, join), null);
  });
});
