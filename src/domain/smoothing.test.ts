import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSmoother } from './smoothing.ts';
import { distanceM } from './geo.ts';
import type { Fix, LatLng } from './types.ts';

const M = 111_320;
const ORIGIN = { lat: -1.2864, lng: 36.8172 };
const at = (east: number, north: number): LatLng => ({ lat: ORIGIN.lat + north / M, lng: ORIGIN.lng + east / M });

/** Deterministic pseudo-random noise in [-1, 1]. */
function noise(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
}

/** Walk east at 1.4 m/s, one fix per second, with ±`jitterM` GPS error. */
function noisyWalk(seconds: number, jitterM: number, accuracy = 10) {
  const r = noise(42);
  const truth: LatLng[] = [];
  const fixes: Fix[] = [];
  for (let t = 0; t <= seconds; t++) {
    const p = at(1.4 * t, 0);
    truth.push(p);
    const n = at(1.4 * t + r() * jitterM, r() * jitterM);
    fixes.push({ ...n, accuracy, timestamp: t * 1000 });
  }
  return { truth, fixes };
}

const rms = (a: readonly LatLng[], b: readonly LatLng[]) =>
  Math.sqrt(a.reduce((sum, p, i) => sum + distanceM(p, b[i]!) ** 2, 0) / a.length);

describe('createSmoother', () => {
  it('passes the first fix through unchanged', () => {
    const s = createSmoother();
    const first = { ...at(0, 0), accuracy: 8, timestamp: 0 };
    assert.deepEqual(s.next(first), first);
  });

  it('removes much of the wobble from a walk', () => {
    const { truth, fixes } = noisyWalk(120, 10);
    const s = createSmoother();
    const smoothed = fixes.map((f) => s.next(f)!);
    const raw = rms(fixes, truth);
    const filtered = rms(smoothed, truth);
    assert.ok(filtered < raw * 0.75, `smoothed error ${filtered.toFixed(1)} m vs raw ${raw.toFixed(1)} m`);
  });

  it('keeps up when driving, staying within a few metres of the road', () => {
    const s = createSmoother();
    let worst = 0;
    for (let t = 0; t <= 60; t++) {
      const truth = at(15 * t, 0); // 54 km/h
      const out = s.next({ ...truth, accuracy: 6, timestamp: t * 1000 })!;
      if (t > 3) worst = Math.max(worst, distanceM(out, truth));
    }
    assert.ok(worst < 8, `worst lag ${worst.toFixed(1)} m`);
  });

  it('improves on raw GPS when driving, too', () => {
    const r = noise(7);
    const s = createSmoother();
    let raw = 0;
    let smooth = 0;
    for (let t = 0; t <= 120; t++) {
      const truth = at(15 * t, 0);
      const fix = { ...at(15 * t + r() * 6, r() * 6), accuracy: 6, timestamp: t * 1000 };
      const out = s.next(fix)!;
      if (t > 5) {
        raw += distanceM(fix, truth) ** 2;
        smooth += distanceM(out, truth) ** 2;
      }
    }
    assert.ok(smooth < raw, `smoothed ${Math.sqrt(smooth / 115).toFixed(1)} m vs raw ${Math.sqrt(raw / 115).toFixed(1)} m`);
  });

  it('settles quickly when a car stops, instead of drifting on', () => {
    const s = createSmoother();
    for (let t = 0; t <= 30; t++) s.next({ ...at(15 * t, 0), accuracy: 6, timestamp: t * 1000 });
    const stop = at(450, 0);
    let out: Fix | null = null;
    for (let t = 31; t <= 40; t++) out = s.next({ ...stop, accuracy: 6, timestamp: t * 1000 });
    assert.ok(distanceM(out!, stop) < 3, `${distanceM(out!, stop).toFixed(1)} m from where the car stopped`);
  });

  it('follows a turn rather than cutting the corner badly', () => {
    const s = createSmoother();
    let out: Fix | null = null;
    for (let t = 0; t <= 20; t++) out = s.next({ ...at(1.4 * t, 0), accuracy: 8, timestamp: t * 1000 });
    for (let t = 1; t <= 10; t++) out = s.next({ ...at(28, 1.4 * t), accuracy: 8, timestamp: (20 + t) * 1000 });
    assert.ok(distanceM(out!, at(28, 14)) < 6, 'ends up on the new street');
  });

  it('discards a single impossible jump, then accepts a real relocation', () => {
    const s = createSmoother();
    for (let t = 0; t <= 5; t++) s.next({ ...at(t, 0), accuracy: 5, timestamp: t * 1000 });
    assert.equal(s.next({ ...at(2000, 0), accuracy: 5, timestamp: 6000 }), null, 'glitch dropped');
    assert.ok(s.next({ ...at(6, 0), accuracy: 5, timestamp: 7000 }), 'normal fix accepted again');
    // Three implausible fixes in a row: the estimate itself is wrong, so start afresh there.
    s.next({ ...at(5000, 0), accuracy: 5, timestamp: 8000 });
    s.next({ ...at(5001, 0), accuracy: 5, timestamp: 9000 });
    const restarted = s.next({ ...at(5002, 0), accuracy: 5, timestamp: 10_000 })!;
    assert.ok(distanceM(restarted, at(5002, 0)) < 1);
  });

  it('starts afresh after a long gap', () => {
    const s = createSmoother();
    s.next({ ...at(0, 0), accuracy: 5, timestamp: 0 });
    const later = s.next({ ...at(300, 0), accuracy: 5, timestamp: 120_000 })!;
    assert.ok(distanceM(later, at(300, 0)) < 0.5);
  });

  it('never reports better than 3 m accuracy', () => {
    const s = createSmoother();
    let out: Fix | null = null;
    for (let t = 0; t < 30; t++) out = s.next({ ...at(0, 0), accuracy: 4, timestamp: t * 1000 });
    assert.ok(out!.accuracy >= 3);
  });
});
