import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applyEdit, cleanPath, findSpikes, findWander, NO_EDIT } from './tripEdit.ts';
import { buildRoute } from './returnRoute.ts';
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

describe('GPS wander', () => {
  /** Walks a sequence of [metres, bearing°] steps from a fixed test point. */
  const walkSteps = (steps: readonly (readonly [number, number])[]): TrackPoint[] => {
    let e = 0;
    let n = 0;
    const points = [pt(0, 0, 0)];
    steps.forEach(([m, deg], i) => {
      e += m * Math.sin((deg * Math.PI) / 180);
      n += m * Math.cos((deg * Math.PI) / 180);
      points.push(pt(e, n, i + 1));
    });
    return points;
  };
  /**
   * The shape of a real test recording (step lengths and directions only):
   * GPS zig-zagging 10–20 m back and forth while standing at the start, then a ~420 m walk.
   */
  const realShape = walkSteps([
    [12, 326], [17, 176], [16, 321], [16, 146], [15, 193],
    [50, 238], [42, 307], [10, 270], [11, 209], [5, 256], [59, 307], [89, 285], [28, 304],
    [13, 290], [13, 239], [14, 212], [23, 194], [38, 202], [9, 173], [9, 111],
  ]);

  it('finds the zig-zag at the start of a real recording, and nothing else', () => {
    assert.deepEqual(findWander(realShape), [1, 2, 3, 4]);
  });

  it('removes the false U-turn from the directions and the extra distance', () => {
    const trip: Trip = {
      schemaVersion: 1, id: 'real', name: 'Test', startedAt: 0, endedAt: 1, distanceM: 489, points: realShape, travelMode: 'walk',
      stops: [
        { id: 'a', label: 'A', name: 'A', ...realShape[0]!, t: 0, pointIndex: 0 },
        { id: 'b', label: 'B', name: 'Quest', ...realShape[realShape.length - 1]!, t: 20, pointIndex: realShape.length - 1 },
      ],
    };
    for (const direction of ['back', 'forward'] as const) {
      const route = buildRoute(trip, direction);
      assert.ok(!route.turns.some((t) => t.kind === 'u-turn'), `${direction}: ${route.turns.map((t) => t.instruction).join(', ')}`);
      assert.ok(route.totalM < 450, `${direction}: ${Math.round(route.totalM)} m, the zig-zag no longer counts`);
    }
    const saved = applyEdit(trip, { ...NO_EDIT, removeSpikes: true }).trip;
    assert.equal(saved.points.length, realShape.length - 4);
    assert.deepEqual(saved.stops.map((s) => s.name), ['A', 'Quest']);
  });

  it('leaves steady walking, slow dense walking and a real loop round a block alone', () => {
    const steady = Array.from({ length: 30 }, (_, i) => pt(i * 12, 0, i));
    const slow = Array.from({ length: 60 }, (_, i) => pt(i * 4, 0, i));
    const block = walkSteps([...Array(5).fill([20, 90]), ...Array(5).fill([20, 0]), ...Array(5).fill([20, 270]), ...Array(5).fill([20, 180])]);
    assert.deepEqual(findWander(steady), []);
    assert.deepEqual(findWander(slow), []);
    assert.deepEqual(findWander(block), []);
  });

  it('also cleans wander while standing at a stop mid-trip', () => {
    const points = [
      ...Array.from({ length: 10 }, (_, i) => pt(i * 12, 0, i)), // walk to 108 m east
      pt(120, 14, 10), pt(110, -6, 11), pt(124, 10, 12), pt(112, -4, 13), // standing at a shop, GPS drifting
      ...Array.from({ length: 10 }, (_, i) => pt(130 + i * 12, 0, 14 + i)), // walk on
    ];
    assert.deepEqual(cleanPath(points).length, points.length - findWander(points).length);
    assert.ok(findWander(points).length >= 3, `dropped ${findWander(points)}`);
  });
});
