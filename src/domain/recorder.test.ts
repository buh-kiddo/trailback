import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addFix, evaluateFix, finishRecording, markStop, startRecording, stopLabel } from './recorder.ts';
import type { Fix } from './types.ts';

/** A fix `metresEast` east of a fixed origin, `seconds` after t0. */
const fix = (metresEast: number, seconds: number, accuracy = 5): Fix => ({
  lat: -1.2864,
  lng: 36.8172 + metresEast / 111_320,
  accuracy,
  timestamp: 1_700_000_000_000 + seconds * 1000,
});

describe('evaluateFix', () => {
  it('rejects inaccurate fixes', () => {
    assert.equal(evaluateFix(undefined, fix(0, 0, 80)), 'inaccurate');
  });

  it('ignores jitter while standing still', () => {
    const { recording } = addFix(startRecording(0), fix(0, 0));
    assert.equal(evaluateFix(recording.points[0], fix(2, 1)), 'too-close');
  });

  it('rejects jumps faster than any vehicle', () => {
    const { recording } = addFix(startRecording(0), fix(0, 0));
    assert.equal(evaluateFix(recording.points[0], fix(2000, 2)), 'implausible-jump');
  });
});

describe('recording a trip', () => {
  it('makes the first fix stop A and accumulates distance', () => {
    let rec = startRecording(0);
    for (const [m, s] of [[0, 0], [10, 5], [20, 10], [30, 15]] as const) rec = addFix(rec, fix(m, s)).recording;
    assert.equal(rec.points.length, 4);
    assert.equal(rec.stops[0]?.label, 'A');
    assert.ok(Math.abs(rec.distanceM - 30) < 0.5);
  });

  it('labels user stops B, C, ... and keeps their names', () => {
    let rec = addFix(startRecording(0), fix(0, 0)).recording;
    rec = addFix(rec, fix(50, 30)).recording;
    rec = markStop(rec, '  Office ', 30_000);
    assert.equal(rec.stops[1]?.label, 'B');
    assert.equal(rec.stops[1]?.name, 'Office');
  });

  it('adds the finishing point as a stop when the user did not mark it', () => {
    let rec = startRecording(0);
    for (const [m, s] of [[0, 0], [100, 30], [200, 60]] as const) rec = addFix(rec, fix(m, s)).recording;
    const trip = finishRecording(rec, 'Errands', 60_000, 'trip-1');
    assert.deepEqual(trip.stops.map((s) => s.label), ['A', 'B']);
    assert.equal(trip.name, 'Errands');
  });

  it('refuses to save a trip with fewer than two points', () => {
    const rec = addFix(startRecording(0), fix(0, 0)).recording;
    assert.throws(() => finishRecording(rec, 'x', 0, 'id'));
  });
});

describe('stopLabel', () => {
  it('runs A–Z then continues with a round number', () => {
    assert.equal(stopLabel(0), 'A');
    assert.equal(stopLabel(25), 'Z');
    assert.equal(stopLabel(26), 'A2');
  });
});

describe('stop details', () => {
  it('keeps a note and photo with the stop, trimmed, and omits empty ones', () => {
    let rec = addFix(startRecording(0), fix(0, 0)).recording;
    rec = addFix(rec, fix(50, 30)).recording;
    rec = markStop(rec, { name: 'Gate', note: '  blue gate after the kiosk ', photoId: 'p1' }, 30_000);
    assert.deepEqual([rec.stops[1]?.name, rec.stops[1]?.note, rec.stops[1]?.photoId], ['Gate', 'blue gate after the kiosk', 'p1']);
    rec = addFix(rec, fix(100, 60)).recording;
    rec = markStop(rec, { note: '   ' }, 60_000);
    assert.equal('note' in rec.stops[2]!, false);
    assert.equal(rec.stops[2]?.name, 'C');
  });
});
