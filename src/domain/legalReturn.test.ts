import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { attempts, checkpoints, isOutdatedWayBack, isReasonableReturn, LEGAL_RETURN, returnRequest } from './legalReturn.ts';
import { findGapsByDistance, findRecordingGaps, splitAtGaps } from './gaps.ts';
import { parseNamedRouteResponse } from './mapMatching.ts';
import { buildRoute, buildReturnRoute, usesWayBack } from './returnRoute.ts';
import { locateOnRoute } from './guidance.ts';
import type { LatLng, TrackPoint, Trip, WayBack } from './types.ts';

const M = 111_320;
const O = { lat: -1.3, lng: 36.8 };
const at = (east: number, north: number): LatLng => ({ lat: O.lat + north / M, lng: O.lng + east / M });
const pt = (east: number, north: number, t: number): TrackPoint => ({ ...at(east, north), t, accuracy: 6 });

/** A 6 km drive due north, a point every 50 m. */
const northbound = Array.from({ length: 121 }, (_, i) => at(0, i * 50));

describe('checkpoints for the legal way back', () => {
  it('are spaced along the outbound route, clear of the ends, with the outbound direction', () => {
    const cps = checkpoints(northbound, 'drive');
    const northM = cps.map((c) => (c.lat - O.lat) * M);
    assert.equal(northM.length, 3);
    [1500, 3000, 4500].forEach((m, i) => assert.ok(Math.abs(northM[i]! - m) < 10, `checkpoint ${i} at ${northM[i]} m`));
    assert.ok(cps.every((c) => Math.abs(c.bearingDeg - 0) < 1 || Math.abs(c.bearingDeg - 360) < 1));
    assert.equal(checkpoints(northbound, 'ride').length, 5, 'closer together for bikes');
  });

  it('never exceed the maximum on long trips', () => {
    const long = Array.from({ length: 2001 }, (_, i) => at(0, i * 100)); // 200 km
    assert.ok(checkpoints(long, 'drive').length <= LEGAL_RETURN.maxCheckpoints);
  });

  it('ask the router to go from B to A through them, facing the other way, within reach of the other carriageway', () => {
    const cps = checkpoints(northbound, 'drive');
    const { coordinates, query } = returnRequest(northbound[120]!, northbound[0]!, cps, 'drive');
    const points = coordinates.split(';');
    assert.equal(points.length, 5);
    assert.equal(points[0], `${O.lng.toFixed(6)},${northbound[120]!.lat.toFixed(6)}`, 'starts at B');
    const params = new URLSearchParams(query);
    assert.equal(params.get('bearings'), ';180,60;180,60;180,60;', 'southbound at every checkpoint, free at the ends');
    assert.equal(params.get('radiuses'), '60;100;100;100;60');
    assert.equal(params.get('steps'), 'true');
  });

  it('retry with fewer checkpoints, then none', () => {
    assert.deepEqual(attempts(4), [[0, 1, 2, 3], [1, 3], [3], []]);
    assert.deepEqual(attempts(1), [[0], []]);
    assert.deepEqual(attempts(0), [[]]);
  });

  it('reject a way back that is a long detour compared with the plain route', () => {
    assert.equal(isReasonableReturn(6500, 6000), true);
    assert.equal(isReasonableReturn(12000, 6000), false);
    assert.equal(isReasonableReturn(44_534, 29_850), false, 'field test: Southern Bypass loop');
  });

  it('know a way back planned with older rules', () => {
    assert.equal(isOutdatedWayBack({}), true, 'plans from v0.11.0 have no rules number');
    assert.equal(isOutdatedWayBack({ rules: LEGAL_RETURN.rules }), false);
  });

  it('place checkpoints only near recorded stretches', () => {
    const line = Array.from({ length: 121 }, (_, i) => ({ lat: -1.3 + (i * 50) / 111_195, lng: 36.9 }));
    assert.equal(checkpoints(line, 'drive').length, 3);
    assert.equal(checkpoints(line, 'drive', [line.slice(0, 40)]).length, 1, 'only the one at 1.5 km is on the recorded first 2 km');
  });
});

describe('GPS gaps', () => {
  it('a recording gap is a long jump that also took a long time', () => {
    const points = [pt(0, 0, 0), pt(0, 20, 2000), pt(0, 3720, 300_000), pt(0, 3740, 302_000), pt(0, 4100, 305_000)];
    assert.deepEqual(findRecordingGaps(points).map((g) => g.index), [1], 'the 360 m in 3 s is driving, not a gap');
    assert.deepEqual(findGapsByDistance(points).map((g) => g.index), [1, 3]);
    assert.deepEqual(splitAtGaps(points).map((r) => r.length), [2, 2, 1]);
  });
});

describe('parseNamedRouteResponse', () => {
  it('reads the best route with road names (documented OSRM route shape)', () => {
    const body = {
      code: 'Ok',
      routes: [
        {
          distance: 200,
          geometry: { type: 'LineString', coordinates: [[O.lng, O.lat], [O.lng, at(0, 200).lat]] },
          legs: [{ steps: [{ name: 'Thika Road', ref: 'A2', geometry: { coordinates: [[O.lng, O.lat], [O.lng, at(0, 100).lat], [O.lng, at(0, 200).lat]] } }] }],
        },
      ],
      waypoints: [],
    };
    const named = parseNamedRouteResponse(body);
    assert.equal(named?.path.length, 3);
    assert.ok(named?.names.every((n) => n === 'Thika Road'));
    assert.equal(parseNamedRouteResponse({ code: 'NoRoute', routes: [] }), null);
  });
});

describe('the way back on a divided highway', () => {
  /**
   * Outbound: 3 km north on the northbound carriageway (x = 0), stops A, B at 1.2 km, C at the end.
   * The planned way back runs south on the southbound carriageway, 40 m east, joined by U-turn ramps.
   */
  function highwayTrip(): Trip {
    const points = Array.from({ length: 61 }, (_, i) => pt(0, i * 50, i * 3000));
    const stop = (label: string, i: number) => ({ id: label, label, name: label, lat: points[i]!.lat, lng: points[i]!.lng, t: points[i]!.t, pointIndex: i });
    const southbound = [at(0, 3000), at(40, 3000), ...Array.from({ length: 61 }, (_, i) => at(40, 3000 - i * 50)), at(0, 0)];
    const wayBack: WayBack = { path: southbound, mode: 'drive', provider: 'test', plannedAt: 0, checkpoints: 1, streets: [{ from: 0, name: 'Thika Road' }] };
    return { schemaVersion: 1, id: 'h', name: 'Highway', startedAt: 0, endedAt: 1, distanceM: 3000, points, travelMode: 'drive', stops: [stop('A', 0), stop('B', 24), stop('C', 60)], wayBack };
  }

  it('drives back on the other carriageway, without calling it off route', () => {
    const route = buildReturnRoute(highwayTrip());
    assert.equal(route.byRoad, true);
    assert.equal(route.streets[0]?.name, 'Thika Road');
    const p = locateOnRoute(route, { ...at(40, 1500), accuracy: 8, timestamp: 0 }, 0);
    assert.equal(p.isOffRoute, false, 'on the southbound side');
    assert.ok(Math.abs(p.alongM - 1540) < 30, `progress ${p.alongM}`);
    assert.deepEqual(route.stops.map((s) => s.label), ['B'], 'stops are placed on the way back');
    assert.equal(route.destination.label, 'A');
  });

  it('retraces the exact line when asked, on foot, or when following forward', () => {
    const trip = highwayTrip();
    assert.equal(buildReturnRoute({ ...trip, retraceExactly: true }).byRoad, false);
    assert.equal(buildReturnRoute({ ...trip, travelMode: 'walk' }).byRoad, false);
    assert.equal(usesWayBack({ ...trip, travelMode: 'walk' }), false);
    const forward = buildRoute(trip, 'forward');
    assert.equal(forward.byRoad, false);
    assert.equal(forward.destination.label, 'C');
  });
});
