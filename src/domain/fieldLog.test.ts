import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSessionLogger,
  FIELD_LOG,
  FIELD_LOG_FORMAT,
  fieldLogFile,
  parseFieldLogFile,
  sessionSummary,
  toFix,
  withSession,
  type FieldSession,
} from './fieldLog.ts';
import { createGuideSession, replayGuidance, tripFromFieldLog } from './guideSession.ts';
import { buildRoute } from './returnRoute.ts';
import type { Fix, LatLng } from './types.ts';

// Relative shapes only: no real trip coordinates in the repository.
const M = 111_320;
const O = { lat: -1.2864, lng: 36.8172 };
const at = (east: number, north: number): LatLng => ({ lat: O.lat + north / M, lng: O.lng + east / M });

/** An L-shaped walk out: 200 m east, then 200 m north (stops A, B, C). */
const path: LatLng[] = [
  ...Array.from({ length: 21 }, (_, i) => at(i * 10, 0)),
  ...Array.from({ length: 20 }, (_, i) => at(200, (i + 1) * 10)),
];
const stops = [
  { label: 'A', name: 'Home', ...at(0, 0) },
  { label: 'B', name: 'Shop', ...at(200, 0) },
  { label: 'C', name: 'Park', ...at(200, 200) },
];

/** Walking the way back (C → B → A) at 1.4 m/s, one reading a second, with a little noise. */
function walkBack(): Fix[] {
  const fixes: Fix[] = [];
  let t = 1_000_000;
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 6;
  for (let d = 0; d <= 400; d += 1.4) {
    const p = d <= 200 ? at(200, 200 - d) : at(200 - (d - 200), 0);
    fixes.push({ lat: p.lat + noise() / M, lng: p.lng + noise() / M, accuracy: 6, timestamp: (t += 1000), speed: 1.4, heading: d <= 200 ? 180 : 270 });
  }
  return fixes;
}

function session(startedAt: number, fixes = 3): FieldSession {
  return { kind: 'guide', direction: 'back', startedAt, endedAt: startedAt + 60_000, app: 'test', fixes: Array.from({ length: fixes }, (_, i) => ({ t: startedAt + i, lat: 0, lng: 0, acc: 5 })), events: [] };
}

describe('field-test logger', () => {
  it('keeps raw readings, rounded, with the phone speed and heading', () => {
    const logger = createSessionLogger('record', '0.12.0 test');
    logger.fix({ lat: -1.28641234567, lng: 36.81721234567, accuracy: 7.456, timestamp: 5, speed: 1.23456, heading: 181.6 });
    logger.fix({ lat: 1, lng: 2, accuracy: 3, timestamp: 6 });
    logger.event('stop', 'Stop B: Shop');
    const s = logger.session();
    assert.deepEqual(s.fixes[0], { t: 5, lat: -1.286412, lng: 36.817212, acc: 7.5, spd: 1.23, hdg: 182 });
    assert.deepEqual(s.fixes[1], { t: 6, lat: 1, lng: 2, acc: 3 }, 'no speed or heading when not reported');
    assert.equal(s.events[0]!.text, 'Stop B: Shop');
    assert.equal(logger.fixCount, 2);
  });

  it('stops collecting at the session limit and says so', () => {
    const logger = createSessionLogger('guide', 'test', 'back');
    for (let i = 0; i < FIELD_LOG.maxFixesPerSession + 5; i++) logger.fix({ lat: 0, lng: 0, accuracy: 5, timestamp: i });
    const s = logger.session();
    assert.equal(s.fixes.length, FIELD_LOG.maxFixesPerSession);
    assert.equal(s.truncated, true);
  });

  it('replaces a session saved earlier while it ran, and keeps the most recent ones', () => {
    let log = withSession(undefined, 'trip', session(1, 30));
    log = withSession(log, 'trip', session(1, 60));
    assert.equal(log.sessions.length, 1, 'same session saved again');
    assert.equal(log.sessions[0]!.fixes.length, 60);
    for (let i = 2; i < 20; i++) log = withSession(log, 'trip', session(i));
    assert.equal(log.sessions.length, FIELD_LOG.maxSessions);
    assert.equal(log.sessions.at(-1)!.startedAt, 19);
  });

  it('exports a file that reads back, and refuses other files', () => {
    const log = withSession(undefined, 'trip-1', session(1));
    const text = fieldLogFile(log, { name: 'L walk', mode: 'walk', path, stops }, 99);
    const file = parseFieldLogFile(text);
    assert.equal(file.format, FIELD_LOG_FORMAT);
    assert.equal(file.trip.path.length, path.length);
    assert.equal(file.exportedAt, 99);
    assert.throws(() => parseFieldLogFile('{"hello":1}'), /not a Trailback field-test log/);
    assert.throws(() => parseFieldLogFile('<gpx/>'), /not JSON/);
    assert.match(sessionSummary(file.sessions[0]!), /^Way back, 1 min, 3 readings$/);
  });
});

describe('replaying a field-test log', () => {
  const fixes = walkBack();
  const logger = createSessionLogger('guide', 'test', 'back');
  const file = parseFieldLogFile(
    fieldLogFile(withSession(undefined, 'trip-l', (fixes.forEach((f) => logger.fix(f)), logger.session())), { name: 'L walk', mode: 'walk', path, stops }),
  );
  const trip = tripFromFieldLog(file);

  it('rebuilds the trip from the file', () => {
    assert.deepEqual(trip.stops.map((s) => s.label), ['A', 'B', 'C']);
    assert.equal(trip.travelMode, 'walk');
    assert.equal(trip.receivedAt, undefined);
  });

  it('says the same things as live guidance did, from the logged readings', () => {
    const route = buildRoute(trip, 'back');
    // "Live": the same session code the app runs, fed the original readings.
    const live = createGuideSession(route);
    const said = fixes.flatMap((f) => live.next(f)?.cues.map((c) => c.text) ?? []);
    const replayed = replayGuidance(route, file.sessions[0]!.fixes.map(toFix));
    assert.deepEqual(replayed.filter((e) => e.kind !== 'off-route' && e.kind !== 'on-route').map((e) => e.text), said);
    assert.ok(said.some((t) => /right/i.test(t)), `the turn at B is announced: ${said.join(' | ')}`);
    assert.equal(replayed.at(-1)!.kind, 'arrived');
  });
});
