import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { compressStreets, expandStreets, reverseStreets, segmentNames } from './streets.ts';
import { parseNamedMatchResponse, stitchNamed } from './mapMatching.ts';
import { buildRoute, buildReturnRoute } from './returnRoute.ts';
import { dueCues } from './announcer.ts';
import { instructionFor, locateOnRoute } from './guidance.ts';
import { formatDistance } from './format.ts';
import type { LatLng, Trip } from './types.ts';

const M = 111_320;
const O = { lat: -1.2864, lng: 36.8172 };
const at = (east: number, north: number): LatLng => ({ lat: O.lat + north / M, lng: O.lng + east / M });
const coord = (p: LatLng) => [p.lng, p.lat];

describe('street runs', () => {
  it('compress, expand and reverse', () => {
    const names = ['', 'Moi Ave', 'Moi Ave', 'Moi Ave', 'Kenyatta Ave', 'Kenyatta Ave'];
    const runs = compressStreets(names);
    assert.deepEqual(runs, [{ from: 0, name: '' }, { from: 1, name: 'Moi Ave' }, { from: 4, name: 'Kenyatta Ave' }]);
    assert.deepEqual(expandStreets(runs, names.length), names);
    // Reversed, each segment keeps its road: the segment names simply come in the opposite order.
    const reversed = reverseStreets(runs, names.length);
    assert.deepEqual(segmentNames(reversed, names.length), segmentNames(runs, names.length).reverse());
    assert.deepEqual(expandStreets(reversed, names.length), ['Kenyatta Ave', 'Kenyatta Ave', 'Kenyatta Ave', 'Moi Ave', 'Moi Ave', 'Moi Ave']);
  });
});

/** An OSRM match response in the documented shape: legs → steps, each step one road with its own geometry. */
function osrmResponse() {
  const east = [0, 50, 100, 150, 200].map((e) => coord(at(e, 0)));
  const north = [0, 50, 100, 150, 200].map((n) => coord(at(200, n)));
  return {
    code: 'Ok',
    matchings: [
      {
        confidence: 0.9,
        geometry: { type: 'LineString', coordinates: [...east, ...north.slice(1)] },
        legs: [
          {
            steps: [
              { name: 'Moi Avenue', ref: '', geometry: { type: 'LineString', coordinates: east }, maneuver: { type: 'depart' } },
              { name: '', ref: 'A104', geometry: { type: 'LineString', coordinates: north }, maneuver: { type: 'turn', modifier: 'left' } },
              { name: '', geometry: { type: 'LineString', coordinates: [north[4], north[4]] }, maneuver: { type: 'arrive' } },
            ],
          },
        ],
      },
    ],
  };
}

describe('parseNamedMatchResponse', () => {
  it('names each point from its step, falling back to the road number', () => {
    const named = parseNamedMatchResponse(osrmResponse());
    assert.ok(named);
    assert.equal(named.path.length, 9, 'shared step ends are not duplicated');
    assert.deepEqual(compressStreets(named.names), [{ from: 0, name: 'Moi Avenue' }, { from: 5, name: 'A104' }]);
  });

  it('still works without steps (no names)', () => {
    const body = osrmResponse();
    delete (body.matchings[0] as { legs?: unknown }).legs;
    const named = parseNamedMatchResponse(body);
    assert.equal(named?.path.length, 9);
    assert.ok(named?.names.every((n) => n === ''));
  });

  it('keeps names aligned when chunks are stitched', () => {
    const a = { path: [at(0, 0), at(10, 0)], names: ['X', 'X'] };
    const b = { path: [at(10, 0), at(20, 0)], names: ['X', 'Y'] };
    assert.deepEqual(stitchNamed([a, b]).names, ['X', 'X', 'Y']);
  });
});

describe('turns with street names', () => {
  /** Outbound: east along Moi Avenue, then north up the A104; snapped with names. */
  function namedTrip(): Trip {
    const named = parseNamedMatchResponse(osrmResponse())!;
    const points = named.path.map((p, i) => ({ ...p, t: i * 30_000, accuracy: 5 }));
    const stop = (label: string, i: number) => ({ id: label, label, name: label, lat: points[i]!.lat, lng: points[i]!.lng, t: 0, pointIndex: i });
    return {
      schemaVersion: 1, id: 't', name: 'Named', startedAt: 0, endedAt: 1, distanceM: 400, points, travelMode: 'walk',
      stops: [stop('A', 0), stop('B', points.length - 1)],
      matched: { path: named.path, mode: 'walk', provider: 'test', matchedAt: 0, coverage: 1, streets: compressStreets(named.names) },
    };
  }

  it('the way back turns right onto Moi Avenue, and says so', () => {
    const route = buildReturnRoute(namedTrip());
    assert.equal(route.turns.length, 1);
    assert.equal(route.turns[0]!.side, 'right');
    assert.equal(route.turns[0]!.street, 'Moi Avenue');
    const p = locateOnRoute(route, { ...at(200, 150), accuracy: 5, timestamp: 0 }, 0);
    assert.equal(p.street, 'A104');
    assert.equal(instructionFor(p, route, formatDistance).primary, 'Turn right onto Moi Avenue in 150 m');
    const cue = dueCues(route, locateOnRoute(route, { ...at(200, 100), accuracy: 5, timestamp: 0 }, 0), new Set());
    assert.equal(cue[0]?.text, 'In 100 metres, turn right onto Moi Avenue.');
  });

  it('following forward turns left onto the A104', () => {
    const route = buildRoute(namedTrip(), 'forward');
    assert.equal(route.turns[0]?.side, 'left');
    assert.equal(route.turns[0]?.street, 'A104');
  });

  it('a trip without names guides as before', () => {
    const { matched, ...raw } = namedTrip();
    assert.ok(matched);
    const route = buildReturnRoute(raw);
    assert.equal(route.turns[0]?.street, undefined);
    assert.equal(route.streets.length, 0);
  });
});
