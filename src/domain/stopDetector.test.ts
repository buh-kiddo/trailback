import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createStopDetector } from './stopDetector.ts';
import type { Fix, LatLng } from './types.ts';

const M = 111_320;
const at = (east: number): LatLng => ({ lat: -1.2864, lng: 36.8172 + east / M });
const fix = (east: number, seconds: number): Fix => ({ ...at(east), accuracy: 8, timestamp: seconds * 1000 });

/** Feeds one fix every 5 s; returns the first suggestion and when it came. */
function run(positions: (s: number) => number, untilS: number, stops: LatLng[] = []) {
  const d = createStopDetector();
  const found: { s: number; minutes: number }[] = [];
  for (let s = 0; s <= untilS; s += 5) {
    const suggestion = d.next(fix(positions(s), s), stops);
    if (suggestion) found.push({ s, minutes: suggestion.minutes });
  }
  return found;
}

describe('createStopDetector', () => {
  it('suggests a stop after 3 minutes in one place', () => {
    // Walk 2 minutes, then stand still (with ±10 m GPS wobble) for 5 minutes.
    const found = run((s) => (s < 120 ? s * 1.4 : 168 + ((s % 3) - 1) * 10), 420);
    assert.equal(found.length, 1);
    assert.ok(found[0]!.s >= 300 && found[0]!.s <= 310, `suggested at ${found[0]!.s}s`);
    assert.equal(found[0]!.minutes, 3);
  });

  it('does not suggest while walking slowly', () => {
    assert.deepEqual(run((s) => s * 0.5, 900), []);
  });

  it('does not suggest at a place already marked as a stop', () => {
    assert.deepEqual(run(() => 0, 600, [at(20)]), []);
  });

  it('suggests once per place, and again only after leaving and pausing elsewhere', () => {
    const found = run((s) => (s < 400 ? 0 : s < 460 ? (s - 400) * 3 : 500), 900);
    assert.equal(found.length, 2);
  });

  it('waits longer when the travel mode asks (driving: a traffic jam is not a stop)', () => {
    const d = createStopDetector();
    let suggestedAt: number | null = null;
    for (let s = 0; s <= 600 && suggestedAt === null; s += 5) {
      if (d.next(fix(0, s), [], 6)) suggestedAt = s;
    }
    assert.ok(suggestedAt !== null && suggestedAt >= 360, `suggested at ${suggestedAt}s, expected after 6 minutes`);
  });
});
