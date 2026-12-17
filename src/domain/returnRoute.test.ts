import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildReturnRoute, describeTurn } from './returnRoute.ts';
import { locateOnRoute, instructionFor } from './guidance.ts';
import { combinePatterns, dueCues, duePrompts, vibrationFor } from './announcer.ts';
import { formatDistance } from './format.ts';
import { addFix, finishRecording, markStop, startRecording } from './recorder.ts';
import { sampleTrack } from './sampleRoute.ts';
import type { Fix, LatLng, Trip } from './types.ts';

const M_PER_DEG = 111_320;
const ORIGIN = { lat: -1.2864, lng: 36.8172 };
const offset = (east: number, north: number): LatLng => ({
  lat: ORIGIN.lat + north / M_PER_DEG,
  lng: ORIGIN.lng + east / M_PER_DEG,
});
const asFix = (p: LatLng, seconds: number): Fix => ({ ...p, accuracy: 5, timestamp: seconds * 1000 });

/**
 * Outbound L-shaped trip: A → 200 m east → B → 200 m north → C.
 * On the way back (C → B → A) you head south, then turn RIGHT to head west.
 */
function lShapedTrip(): Trip {
  let rec = startRecording(0);
  let s = 0;
  for (let e = 0; e <= 200; e += 10) rec = addFix(rec, asFix(offset(e, 0), (s += 2))).recording;
  rec = markStop(rec, 'Shop', s * 1000);
  for (let n = 10; n <= 200; n += 10) rec = addFix(rec, asFix(offset(200, n), (s += 2))).recording;
  return finishRecording(rec, 'L walk', s * 1000, 'trip-l');
}

describe('buildReturnRoute', () => {
  const route = buildReturnRoute(lShapedTrip());

  it('reverses the track and keeps its length', () => {
    assert.ok(Math.abs(route.totalM - 400) < 2, `total was ${route.totalM}`);
    assert.ok(Math.abs(route.path[0]!.lat - offset(200, 200).lat) < 1e-5, 'starts where the trip ended');
  });

  it('places intermediate stops in return order and targets stop A', () => {
    assert.deepEqual(route.stops.map((s) => s.name), ['Shop']);
    assert.ok(Math.abs(route.stops[0]!.at - 200) < 10);
    assert.equal(route.destination.label, 'A');
  });

  it('detects the single right turn at the corner', () => {
    assert.equal(route.turns.length, 1);
    assert.equal(route.turns[0]!.side, 'right');
    assert.equal(route.turns[0]!.kind, 'turn');
    assert.ok(Math.abs(route.turns[0]!.at - 200) < 20);
  });
});

describe('describeTurn', () => {
  it('grades turns by angle', () => {
    assert.equal(describeTurn(0, -40).instruction, 'Keep left');
    assert.equal(describeTurn(0, 90).instruction, 'Turn right');
    assert.equal(describeTurn(0, -120).instruction, 'Turn sharp left');
    assert.equal(describeTurn(0, 170).instruction, 'Make a U-turn');
  });
});

describe('locateOnRoute', () => {
  const route = buildReturnRoute(lShapedTrip());

  it('tracks progress along the path', () => {
    const p = locateOnRoute(route, asFix(offset(200, 100), 0), 0);
    assert.ok(Math.abs(p.alongM - 100) < 5);
    assert.ok(Math.abs(p.remainingM - 300) < 5);
    assert.equal(p.isOffRoute, false);
    assert.equal(p.nextTurn?.side, 'right');
  });

  it('flags the user as off route and points back to the path, a little ahead', () => {
    // 100 m east of the southbound leg (C → B), level with its midpoint.
    const p = locateOnRoute(route, asFix(offset(300, 100), 0), 0);
    assert.equal(p.isOffRoute, true);
    assert.ok(p.rejoin);
    assert.ok(p.headingDeg > 240 && p.headingDeg < 271, `heading ${p.headingDeg} should be west, tilted a little south (forward)`);
    assert.ok(p.rejoin.point.lat < offset(200, 100).lat, 'rejoin point is further along (south of level)');
    assert.ok(p.rejoin.distanceM < 106, `only slightly further than the nearest point: ${p.rejoin.distanceM}`);
    assert.equal(p.rejoin.side, undefined, 'no side without a direction of travel');
    assert.equal(instructionFor(p, route, formatDistance).secondary, 'Head west to rejoin the path');
  });

  it('says which side the path is on, given the direction of travel', () => {
    const fix = asFix(offset(300, 100), 0);
    const goingNorth = locateOnRoute(route, fix, 0, false, 0);
    assert.equal(goingNorth.rejoin?.side, 'left');
    assert.match(instructionFor(goingNorth, route, formatDistance).secondary, /^The path is on your left · head west$/);
    assert.equal(locateOnRoute(route, fix, 0, false, 90).rejoin?.side, 'behind');
    assert.equal(locateOnRoute(route, fix, 0, false, 260).rejoin?.side, 'ahead');
    const spoken = dueCues(route, goingNorth, new Set());
    assert.equal(spoken[0]?.text, 'You are off the route. The path is 100 metres to your left.');
  });

  it('never moves the rejoin point past the next stop', () => {
    // East of the corner B, where the stop "Shop" is: the point must not be beyond it.
    const p = locateOnRoute(route, asFix(offset(260, 30), 0), 10);
    assert.ok(p.rejoin);
    assert.ok(p.rejoin.point.lat >= offset(200, 0).lat - 1e-6, 'stays on the C → B leg, before the stop');
  });

  it('does not flicker between on and off route at the corridor edge', () => {
    // 30 m east of the northbound leg: inside the 35 m corridor.
    const edge = asFix(offset(230, 100), 0);
    assert.equal(locateOnRoute(route, edge, 0, false).isOffRoute, false, 'still on route when arriving from the path');
    assert.equal(locateOnRoute(route, edge, 0, true).isOffRoute, true, 'must come closer than 70% of the corridor to rejoin');
    assert.equal(locateOnRoute(route, asFix(offset(215, 100), 0), 0, true).isOffRoute, false, 'rejoined at 15 m');
  });

  it('reports arrival at stop A', () => {
    const p = locateOnRoute(route, asFix(offset(5, 0), 0), route.path.length - 3);
    assert.equal(p.hasArrived, true);
    assert.equal(instructionFor(p, route, formatDistance).primary, "You're back at A");
  });
});

describe('duePrompts', () => {
  it('announces a turn once, early and then "now"', () => {
    const route = buildReturnRoute(lShapedTrip());
    const spoken = new Set<string>();
    const at = (north: number) => locateOnRoute(route, asFix(offset(200, north), 0), 0);
    assert.match(duePrompts(route, at(100), spoken).join(' '), /In 100 metres, turn right/);
    assert.deepEqual(duePrompts(route, at(95), spoken), [], 'not repeated');
    assert.match(duePrompts(route, at(15), spoken).join(' '), /Turn right now/);
  });
});

describe('vibration cues', () => {
  it('lets the user tell left from right by feel', () => {
    const route = buildReturnRoute(lShapedTrip());
    const spoken = new Set<string>();
    const at = (north: number) => locateOnRoute(route, asFix(offset(200, north), 0), 0);
    const early = dueCues(route, at(100), spoken);
    assert.equal(early[0]?.kind, 'turn-early');
    assert.deepEqual(vibrationFor(early[0]!), [70], 'a light heads-up');
    const now = dueCues(route, at(15), spoken)[0]!;
    if (now.kind !== 'turn-now') throw new Error(`expected a turn-now cue, got ${now.kind}`);
    const pulses = (pattern: number[]) => pattern.filter((_, i) => i % 2 === 0).length;
    assert.equal(pulses(vibrationFor(now)), 3, 'right turn = 3 pulses');
    assert.equal(pulses(vibrationFor({ ...now, turn: { ...now.turn, side: 'left' } })), 2, 'left turn = 2 pulses');
  });

  it('separates several cues with a pause', () => {
    assert.deepEqual(combinePatterns([[50], [70]]), [50, 400, 70]);
  });
});

describe('demo track', () => {
  it('produces a walk with stops B, C and D that can be navigated back', () => {
    let seed = 1;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const demo = sampleTrack(7, 0.00003, random);
    assert.equal(demo.stopIndices.length, 3);

    let rec = startRecording(0);
    demo.points.forEach((p, i) => {
      rec = addFix(rec, asFix(p, i * 5)).recording;
      if (demo.stopIndices.includes(i)) rec = markStop(rec, undefined, i * 5000);
    });
    const trip = finishRecording(rec, 'Demo', 1, 'demo');
    assert.deepEqual(trip.stops.map((s) => s.label), ['A', 'B', 'C', 'D']);

    const route = buildReturnRoute(trip);
    assert.deepEqual(route.stops.map((s) => s.label), ['C', 'B']);
    assert.ok(route.turns.length >= 2, 'the demo walk has corners');
  });
});
