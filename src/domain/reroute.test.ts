import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { joinPoint, reroutedRoute, rerouteDue, rerouteRequest, REROUTE } from './reroute.ts';
import { assembleRoute } from './returnRoute.ts';
import { createGuideSession } from './guideSession.ts';
import { distanceM } from './geo.ts';
import type { LatLng } from './types.ts';

// Relative shapes only.
const M = 111_320;
const O = { lat: -1.3, lng: 36.85 };
const at = (east: number, north: number): LatLng => ({ lat: O.lat + north / M, lng: O.lng + east / M });

/** A 3 km drive south along one road, past stop B at 2 km, to A. */
const route = assembleRoute({
  tripId: 't',
  direction: 'back',
  mode: 'drive',
  byRoad: true,
  line: Array.from({ length: 31 }, (_, i) => at(0, 3000 - i * 100)),
  stops: [{ label: 'B', name: 'Garage', position: at(0, 1000) }],
  destination: { label: 'A', name: 'Home', position: at(0, 0) },
  streetSource: { path: [at(0, 3000), at(0, 0)], names: ['Mombasa Road'] },
});

describe('when to re-route', () => {
  const base = { mode: 'drive' as const, offSince: 0, lastAt: 0, count: 0, busy: false, offsetM: 80, accuracyM: 10 };
  it('waits a few seconds off route, then asks', () => {
    assert.equal(rerouteDue({ ...base, now: REROUTE.afterOffMs.drive - 1 }), false);
    assert.equal(rerouteDue({ ...base, offSince: 100_000, lastAt: 0, now: 100_000 + REROUTE.afterOffMs.drive }), true);
  });
  it('never on foot, never while a request runs, and not too often', () => {
    const later = { ...base, offSince: 100_000, now: 200_000 };
    assert.equal(rerouteDue({ ...later, mode: 'walk' }), false);
    assert.equal(rerouteDue({ ...later, busy: true }), false);
    assert.equal(rerouteDue({ ...later, lastAt: 200_000 - REROUTE.minGapMs + 1 }), false);
    assert.equal(rerouteDue({ ...later, count: REROUTE.maxPerTrip }), false);
    assert.equal(rerouteDue({ ...later, offSince: undefined }), false);
    assert.equal(rerouteDue({ ...later, offsetM: 40, accuracyM: 30 }), false, 'within poor GPS’s error: wait');
  });
});

describe('re-route request', () => {
  it('rejoins ahead of the furthest point reached, heading the route’s way', () => {
    const join = joinPoint(route, 500);
    assert.equal(join.atM, 500 + REROUTE.aheadM.drive);
    assert.ok(distanceM(join.position, at(0, 3000 - 900)) < 3, "900 m along (flat vs round-earth metres differ by 0.1%)");
    assert.ok(Math.abs(join.bearingDeg - 180) < 1, 'southbound');
    assert.equal(joinPoint(route, 2900).atM, route.totalM, 'never past the end');
  });

  it('asks to start the way the car faces and to arrive on the right carriageway', () => {
    const { query } = rerouteRequest(at(300, 2500), 90, joinPoint(route, 500));
    const params = new URLSearchParams(query);
    assert.equal(params.get('bearings'), `90,${REROUTE.startBearingRange};180,${REROUTE.joinBearingRange}`);
    assert.equal(params.get('radiuses'), `50;${REROUTE.joinRadiusM}`);
    assert.equal(rerouteRequest(at(0, 0), undefined, joinPoint(route, 0)).query.includes('bearings=%3B'), true, 'start free when the heading is unknown');
  });
});

describe('the re-routed route', () => {
  // Missed the road: now 300 m east at 2.5 km north. The detour goes west back to the road at 2.1 km.
  const join = joinPoint(route, 500);
  const detour = {
    path: [at(300, 2500), at(300, 2100), at(0, 2100)],
    names: ['Side Street', 'Link Road', 'Link Road'],
  };
  const next = reroutedRoute(route, detour, join);

  it('follows the detour, then the rest of the way, to the same destination', () => {
    assert.ok(distanceM(next.path[0]!, at(300, 2500)) < 1, 'starts where the user is');
    assert.equal(next.destination.name, 'Home');
    assert.ok(Math.abs(next.totalM - (400 + 300 + 2100)) < 10, `total ${next.totalM}`);
    assert.deepEqual(next.stops.map((s) => s.label), ['B']);
    assert.equal(next.byRoad, true);
  });

  it('names the turns on the detour and back onto the road', () => {
    const streets = next.turns.map((t) => `${t.instruction}${t.street ? ` onto ${t.street}` : ''}`);
    assert.deepEqual(streets, ['Turn right onto Link Road', 'Turn left onto Mombasa Road']);
  });

  it('guides from the start of the detour, on route', () => {
    const session = createGuideSession(next);
    const step = session.next({ ...at(300, 2495), accuracy: 5, timestamp: 1 });
    assert.equal(step?.progress.isOffRoute, false);
  });
});
