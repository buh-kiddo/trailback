import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ETA, formatEta, movingSpeed, tripSpeed } from './eta.ts';
import type { TrackPoint, Trip } from './types.ts';

const M = 111_320;
/** A drive at `mps` for `seconds`, one point a second, with a 10-minute stop halfway. */
function drive(mps: number, seconds: number): TrackPoint[] {
  const points: TrackPoint[] = [];
  let t = 0;
  let north = 0;
  for (let i = 0; i <= seconds; i++) {
    if (i === Math.floor(seconds / 2)) {
      for (let k = 0; k < 60; k++) points.push({ lat: -1.3 + north / M, lng: 36.8, t: (t += 10_000), accuracy: 8 });
    }
    points.push({ lat: -1.3 + north / M, lng: 36.8, t: (t += 1000), accuracy: 8 });
    north += mps;
  }
  return points;
}
const tripOf = (points: TrackPoint[], extra: Partial<Trip> = {}): Trip => ({
  schemaVersion: 1, id: 't', name: 't', startedAt: 0, endedAt: 0, distanceM: 0, points, stops: [], ...extra,
});

describe('arrival time', () => {
  it('uses the trip’s own moving speed, not counting the stop', () => {
    const speed = movingSpeed(drive(10, 600))!;
    assert.ok(Math.abs(speed - 10) < 0.2, `speed ${speed}`);
  });

  it('falls back to a typical speed for short or shared trips, and keeps odd ones in range', () => {
    assert.equal(tripSpeed(tripOf(drive(10, 60)), 'drive'), ETA.typicalMps.drive, 'one minute is too little to tell');
    assert.equal(tripSpeed(tripOf(drive(10, 600), { receivedAt: 1 }), 'drive'), ETA.typicalMps.drive, 'shared trips have no real times');
    assert.equal(tripSpeed(tripOf(drive(40, 600)), 'walk'), ETA.typicalMps.walk * ETA.clamp[1], 'a "walk" at 144 km/h is capped');
  });

  it('says it in round minutes', () => {
    assert.equal(formatEta(20, 1.3), 'under a minute');
    assert.equal(formatEta(29_850, 8), 'about 1 h 2 min');
    assert.equal(formatEta(1000, 1.3), 'about 13 min');
  });
});
