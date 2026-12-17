import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applyEdit, findSpikes, NO_EDIT } from './tripEdit.ts';
import type { LatLng, Stop, TrackPoint, Trip } from './types.ts';

const M = 111_320;
const at = (east: number, north: number): LatLng => ({ lat: -1.2864 + north / M, lng: 36.8172 + east / M });
const pt = (east: number, north: number, i: number): TrackPoint => ({ ...at(east, north), t: i * 1000, accuracy: 5 });

/** A 500 m walk east, a point every 10 m, stops A (0), B "Kiosk" at 250 m (with a photo), C at the end. */
function walk(): Trip {
  const points = Array.from({ length: 51 }, (_, i) => pt(i * 10, 0, i));
  const stop = (label: string, i: number, extra: Partial<Stop> = {}): Stop => ({
    id: label, label, name: label, lat: points[i]!.lat, lng: points[i]!.lng, t: i * 1000, pointIndex: i, ...extra,
  });
  return {
    schemaVersion: 1, id: 'w', name: 'Walk', startedAt: 0, endedAt: 50_000, distanceM: 500, points,
    stops: [stop('A', 0), stop('B', 25, { name: 'Kiosk', photoId: 'p1' }), stop('C', 50)],
    matched: { path: [at(0, 0), at(500, 0)], mode: 'walk', provider: 'x', matchedAt: 0, coverage: 1 },
  };
}

describe('findSpikes', () => {
  it('finds single and double spikes but not a real dead-end U-turn', () => {
    const points = Array.from({ length: 30 }, (_, i) => pt(i * 10, 0, i));
    points[5] = pt(50, 120, 5); // one point flies 120 m north and back
    points[15] = pt(150, -90, 15); // two points fly south...
    points[16] = pt(160, -95, 16); // ...together
    assert.deepEqual(findSpikes(points), [5, 15, 16]);

    const uTurn = [0, 10, 20, 30, 40, 50, 40, 30, 20].map((e, i) => pt(e, 0, i));
    assert.deepEqual(findSpikes(uTurn), []);
  });
});

describe('applyEdit', () => {
  it('changes nothing for an empty edit, and keeps the snapped route', () => {
    const { trip, pathChanged, droppedStops } = applyEdit(walk(), NO_EDIT);
    assert.equal(pathChanged, false);
    assert.equal(droppedStops.length, 0);
    assert.ok(trip.matched);
  });

  it('trims the ends, adds a new start, re-letters stops and drops the snapped route', () => {
    const { trip, pathChanged, droppedStops } = applyEdit(walk(), { ...NO_EDIT, trimStartM: 100, trimEndM: 50 });
    assert.equal(pathChanged, true);
    assert.equal(trip.matched, undefined);
    assert.ok(Math.abs(trip.distanceM - 350) <= 10, `length ${trip.distanceM}`);
    assert.deepEqual(trip.stops.map((s) => `${s.label}:${s.name}`), ['A:A', 'B:Kiosk', 'C:C']);
    assert.equal(trip.stops[1]!.pointIndex, 15, 'Kiosk moved to its new index');
    assert.deepEqual(droppedStops.map((s) => s.label).sort(), ['A', 'C']);
    assert.equal(trip.startedAt, trip.points[0]!.t);
  });

  it('removes a stop on request and reports it, so its photo can go too', () => {
    const { trip, droppedStops } = applyEdit(walk(), { ...NO_EDIT, removedStopIds: ['B'] });
    assert.deepEqual(trip.stops.map((s) => s.label), ['A', 'B']);
    assert.equal(droppedStops[0]?.photoId, 'p1');
  });

  it('removes spikes and recomputes the length', () => {
    const spiky = walk();
    spiky.points[10] = pt(100, 200, 10);
    const before = applyEdit(spiky, NO_EDIT).trip.distanceM;
    const { trip } = applyEdit(spiky, { ...NO_EDIT, removeSpikes: true });
    assert.equal(trip.points.length, 50);
    assert.ok(before > 800 && Math.abs(trip.distanceM - 500) < 2, `${before} → ${trip.distanceM}`);
    assert.equal(trip.stops[1]!.pointIndex, 24, 'stops after the spike shift down by one');
  });

  it('refuses to trim away almost everything', () => {
    assert.throws(() => applyEdit(walk(), { ...NO_EDIT, trimStartM: 300, trimEndM: 190 }), /at least 30 m/);
  });
});
