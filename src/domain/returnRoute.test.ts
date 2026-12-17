import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assembleRoute, buildReturnRoute, describeTurn } from './returnRoute.ts';
import { createGuideSession } from './guideSession.ts';
import { locateOnRoute, instructionFor } from './guidance.ts';
import { combinePatterns, dueCues, duePrompts, vibrationFor } from './announcer.ts';
import { formatDistance } from './format.ts';
import { addFix, finishRecording, markStop, startRecording, type Recording } from './recorder.ts';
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
  return { ...finishRecording(rec, 'L walk', s * 1000, 'trip-l'), travelMode: 'walk' };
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
    assert.match(duePrompts(route, at(8), spoken).join(' '), /Turn right now/);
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
    const now = dueCues(route, at(8), spoken)[0]!;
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

describe('travel modes', () => {
  /** The same L-shaped trip, made long enough (1 km legs) for driving distances. */
  function longL(mode: 'walk' | 'drive'): Trip {
    let rec = startRecording(0);
    let s = 0;
    for (let e = 0; e <= 1000; e += 20) rec = addFix(rec, asFix(offset(e, 0), (s += 2))).recording;
    for (let n = 20; n <= 1000; n += 20) rec = addFix(rec, asFix(offset(1000, n), (s += 2))).recording;
    return { ...finishRecording(rec, 'L', s * 1000, 'l'), travelMode: mode };
  }
  const warningsAt = (mode: 'walk' | 'drive') => {
    const route = buildReturnRoute(longL(mode));
    const spoken = new Set<string>();
    const heard: number[] = [];
    // Drive south along the first leg of the way back towards the corner at (1000, 0).
    for (let n = 1000; n >= 0; n -= 10) {
      const p = locateOnRoute(route, asFix(offset(1000, n), 0), 0);
      if (dueCues(route, p, spoken).some((c) => c.kind === 'turn-early')) heard.push(n);
    }
    return heard;
  };

  it('warns about turns much earlier when driving', () => {
    assert.equal(buildReturnRoute(longL('drive')).mode, 'drive');
    const [walk] = warningsAt('walk');
    const [drive] = warningsAt('drive');
    assert.ok(walk !== undefined && walk <= 120, `walking warned ${walk} m before`);
    assert.ok(drive !== undefined && drive >= 380, `driving warned ${drive} m before`);
  });

  it('allows a wider corridor before "off route" when driving', () => {
    const fix = asFix(offset(1045, 500), 0); // 45 m beside the road
    assert.equal(locateOnRoute(buildReturnRoute(longL('walk')), fix, 0).isOffRoute, true);
    assert.equal(locateOnRoute(buildReturnRoute(longL('drive')), fix, 0).isOffRoute, false);
  });

  it('saves the mode chosen while recording', () => {
    let rec: Recording = { ...startRecording(0), mode: 'drive' };
    rec = addFix(rec, asFix(offset(0, 0), 1)).recording;
    rec = addFix(rec, asFix(offset(0, 50), 4)).recording;
    assert.equal(finishRecording(rec, 'x', 5000, 'x').travelMode, 'drive');
  });
});

describe('turn timing (field report: "told me to turn 20 m early", "showed 30 m at the corner")', () => {
  const route = buildReturnRoute(lShapedTrip()); // way back: 200 m south, then right (west) at the corner (200, 0)
  const fixAt = (east: number, north: number) => asFix(offset(east, north), 0);

  it('keeps the turn on screen at the corner, instead of jumping to what comes after', () => {
    const p = locateOnRoute(route, fixAt(200, 2), 0);
    assert.equal(p.nextTurn?.side, 'right', 'still the right turn when 2 m from the corner');
    assert.match(instructionFor(p, route, formatDistance).primary, /^Turn right now/);
  });

  it('coming back from a side street to the corner: the turn is still there and is announced', () => {
    // On the path at 60 m before the corner, then off to the east, then back diagonally to the corner.
    let state = locateOnRoute(route, fixAt(200, 60), 0);
    const spoken = new Set<string>();
    dueCues(route, state, spoken);
    const walk = [[240, 50], [260, 40], [260, 20], [240, 8], [215, 2], [201, -3]] as const;
    let cues: string[] = [];
    for (const [e, n] of walk) {
      state = locateOnRoute(route, fixAt(e, n), state.segmentIndex, state.isOffRoute, 225, { confirmedM: state.confirmedM });
      cues = cues.concat(dueCues(route, state, spoken).map((c) => c.text));
    }
    assert.equal(state.isOffRoute, false);
    assert.equal(state.nextTurn?.side, 'right', 'arriving at the corner from the inside does not count as having turned');
    assert.ok(cues.some((c) => /Turn right now/.test(c)), `cues: ${cues.join(' | ')}`);
    // Walking on along the new street, the turn is done.
    for (const e of [190, 180, 170]) state = locateOnRoute(route, fixAt(e, 0), state.segmentIndex, false, 270, { confirmedM: state.confirmedM });
    assert.equal(state.nextTurn, undefined);
  });

  it('allows for GPS lag when walking along the path, but not when off it or across it', () => {
    const fix = fixAt(200, 30);
    const still = locateOnRoute(route, fix, 0);
    const walking = locateOnRoute(route, fix, 0, false, 180, { speedMps: 1.4 });
    assert.ok(Math.abs(walking.alongM - still.alongM - 1.4 * 3.5) < 0.5, `lead ${walking.alongM - still.alongM}`);
    const crossing = locateOnRoute(route, fix, 0, false, 90, { speedMps: 1.4 });
    assert.equal(crossing.alongM, still.alongM, 'no lead when not moving along the path');
  });

  it('says "now" about 10 m before the corner when walking', () => {
    const spoken = new Set<string>();
    let saidAt: number | undefined;
    for (let n = 120; n >= -5 && saidAt === undefined; n -= 1) {
      const p = locateOnRoute(route, fixAt(200, n), 0);
      if (dueCues(route, p, spoken).some((c) => c.kind === 'turn-now')) saidAt = n;
    }
    assert.ok(saidAt !== undefined && saidAt <= 11 && saidAt >= 8, `said at ${saidAt} m`);
  });
});

describe('going back along the path', () => {
  it('brings a turn back when the user returns to a corner the app thought was behind them', () => {
    const route = buildReturnRoute(lShapedTrip());
    const fixAt = (east: number, north: number) => asFix(offset(east, north), 0);
    // Past the corner, walking west along the new street: the right turn is done.
    let p = locateOnRoute(route, fixAt(200, 0), 0, false, 270);
    for (const e of [185, 170, 160]) p = locateOnRoute(route, fixAt(e, 0), p.segmentIndex, false, 270, { confirmedM: p.confirmedM });
    assert.equal(p.nextTurn, undefined);
    // Walk back east, and north up the first street again.
    for (const [e, n] of [[180, 0], [200, 0], [200, 15], [200, 30]] as const) {
      p = locateOnRoute(route, fixAt(e, n), p.segmentIndex, false, 70, { confirmedM: p.confirmedM });
    }
    assert.equal(p.nextTurn?.side, 'right', 'the right turn is ahead again');
  });
});

describe('field test 3: leaving the path and rejoining ahead', () => {
  // The L-shaped way back: 200 m south, then right (west) at the corner (200, 0).
  const route = buildReturnRoute(lShapedTrip());
  const fixAt = (east: number, north: number, accuracy = 5) => ({ ...offset(east, north), accuracy, timestamp: 0 });
  type State = ReturnType<typeof locateOnRoute>;
  const step = (s: State | null, east: number, north: number, course: number, gpsAccuracyM = 5): State =>
    locateOnRoute(route, fixAt(east, north), s?.segmentIndex ?? 0, s?.isOffRoute ?? false, course, {
      speedMps: 1.4,
      confirmedM: s?.confirmedM,
      awayFromM: s?.awayFromM,
      gpsAccuracyM,
    });

  it('notices within about 20 m when the user walks straight past the corner', () => {
    let s: State | null = null;
    for (let n = 60; n >= 0; n -= 5) s = step(s, 200, n, 180);
    let noticedAfter: number | undefined;
    for (let past = 5; past <= 40 && noticedAfter === undefined; past += 5) {
      s = step(s, 200, -past, 180);
      if (s.isOffRoute) noticedAfter = past;
    }
    assert.ok(noticedAfter !== undefined && noticedAfter <= 20, `noticed after ${noticedAfter} m (the corridor alone needs 35 m)`);
  });

  it('waits for more evidence when the phone reports poor accuracy', () => {
    let s: State | null = null;
    for (let n = 60; n >= 0; n -= 5) s = step(s, 200, n, 180, 25);
    for (const past of [5, 10, 15, 20]) s = step(s, 200, -past, 180, 25);
    assert.equal(s!.isOffRoute, false, 'with ±25 m GPS, 20 m beyond the corner is not yet proof');
  });

  it('does not call it off route when walking along the path with sideways GPS wobble', () => {
    let s: State | null = null;
    for (let n = 200; n >= 10; n -= 5) {
      s = step(s, 200 + (n % 20 === 0 ? 12 : -8), n, 180);
      assert.equal(s.isOffRoute, false, `at ${n} m`);
    }
  });

  it('rejoining well past the corner skips the missed turn instead of repeating it', () => {
    let s: State | null = null;
    for (let n = 60; n >= 0; n -= 5) s = step(s, 200, n, 180);
    // Straight on past the corner, then cut across west to rejoin the westbound street 60 m along.
    for (const [e, n] of [[200, -10], [200, -25], [200, -40], [180, -40], [160, -30], [145, -15], [140, -3]] as const) {
      s = step(s, e, n, 250);
    }
    assert.equal(s!.isOffRoute, false);
    assert.equal(s!.nextTurn, undefined, 'the right turn at the corner is behind, not repeated');
    assert.doesNotMatch(instructionFor(s!, route, formatDistance).primary, /Turn right/);
  });
});

describe('choosing the shortest way back', () => {
  it('follows wayBack.shortest only when the user chose it', () => {
    const trip: Trip = {
      ...lShapedTrip(),
      travelMode: 'drive',
      wayBack: {
        path: [offset(200, 200), offset(200, 0), offset(0, 0)],
        mode: 'drive',
        provider: 'test',
        plannedAt: 0,
        checkpoints: 2,
        shortest: { path: [offset(200, 200), offset(0, 0)], streets: [{ from: 0, name: 'Diagonal Road' }] },
      },
    };
    assert.ok(Math.abs(buildReturnRoute(trip).totalM - 400) < 3, 'same roads by default');
    const shortest = buildReturnRoute({ ...trip, wayBackShortest: true });
    assert.ok(Math.abs(shortest.totalM - 283) < 3, `shortest: ${shortest.totalM}`);
    assert.equal(shortest.streets[0]?.name, 'Diagonal Road');
  });
});

describe('field test 4: cutting a sharp corner without leaving the path', () => {
  // Way back: 100 m south to corner B, then a sharp right, 100 m north-west.
  const line = [
    ...Array.from({ length: 11 }, (_, i) => offset(0, 100 - i * 10)),
    ...Array.from({ length: 10 }, (_, i) => offset(-(i + 1) * 7.07, (i + 1) * 7.07)),
  ];
  const route = assembleRoute({ tripId: 'cut', direction: 'back', mode: 'walk', byRoad: false, line, stops: [], destination: undefined });
  const corner = route.turns.find((t) => t.side === 'right')!;
  const walk = (points: LatLng[], start = 0) => {
    const session = createGuideSession(route);
    return points.map((p, i) => session.next({ ...p, accuracy: 6, timestamp: (start + i) * 1000 }));
  };

  it('has the sharp right at B', () => {
    assert.equal(corner.kind, 'sharp');
    assert.ok(Math.abs(corner.at - 100) < 10);
  });

  it('drops the turn once the user has cut across and left the corner behind', () => {
    // South along the first leg to 40 m before B, then west-south-west (250°) across the open space,
    // reaching the second leg about 40 m past the corner and crossing it at a steep angle.
    const rad = (250 * Math.PI) / 180;
    const points = [
      ...Array.from({ length: 43 }, (_, i) => offset(0, 100 - i * 1.4)),
      ...Array.from({ length: 26 }, (_, i) => offset(Math.sin(rad) * (i + 1) * 1.4, 40 + Math.cos(rad) * (i + 1) * 1.4)),
    ];
    const steps = walk(points);
    const end = steps.at(-1)!;
    assert.equal(end.progress.isOffRoute, false, 'stayed within the corridor');
    assert.ok(end.progress.alongM > corner.at + 25, `past the corner: ${end.progress.alongM}`);
    assert.notEqual(end.progress.nextTurn?.at, corner.at, 'no more "Turn sharp right"');
  });

  it('keeps the turn while the user is still heading for the corner (a hairpin)', () => {
    const steps = walk(Array.from({ length: 55 }, (_, i) => offset(0, 100 - i * 1.4)));
    assert.equal(steps.at(-1)!.progress.nextTurn?.at, corner.at);
  });
});
