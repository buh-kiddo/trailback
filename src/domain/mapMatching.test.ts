import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  assessMatch,
  buildMatchQuery,
  chunkWithOverlap,
  inferTravelMode,
  parseMatchResponse,
  stitchPaths,
  thinTrack,
} from './mapMatching.ts';
import { tripPath, type TrackPoint, type Trip } from './types.ts';

const M = 111_320;
/** Points every `stepM` metres heading east at `speed` m/s. */
const track = (count: number, stepM: number, speed: number, accuracy = 6): TrackPoint[] =>
  Array.from({ length: count }, (_, i) => ({
    lat: -1.2864,
    lng: 36.8172 + (i * stepM) / M,
    t: 1_700_000_000_000 + ((i * stepM) / speed) * 1000,
    accuracy,
  }));

describe('inferTravelMode', () => {
  it('recognises walking, cycling and driving speeds', () => {
    assert.equal(inferTravelMode(track(30, 10, 1.4)), 'walk');
    assert.equal(inferTravelMode(track(30, 10, 5)), 'ride');
    assert.equal(inferTravelMode(track(30, 30, 14)), 'drive');
  });

  it('defaults to walking when there is too little movement to tell', () => {
    assert.equal(inferTravelMode(track(2, 10, 20)), 'walk');
  });
});

describe('thinTrack', () => {
  it('keeps ends and drops points closer than the spacing', () => {
    const raw = track(101, 4, 1.4); // 400 m of points 4 m apart
    const thin = thinTrack(raw, 12);
    assert.equal(thin[0], raw[0]);
    assert.equal(thin[thin.length - 1], raw[raw.length - 1]);
    assert.ok(thin.length < raw.length / 2.5, `${thin.length} points kept`);
    for (let i = 1; i < thin.length - 1; i++) {
      const gap = (thin[i]!.lng - thin[i - 1]!.lng) * M;
      assert.ok(gap >= 11.99 && gap <= 16.01, `gap ${gap}`);
    }
  });
});

describe('chunkWithOverlap', () => {
  it('shares boundary items so no gap appears between requests', () => {
    const chunks = chunkWithOverlap([1, 2, 3, 4, 5, 6, 7], 3);
    assert.deepEqual(chunks, [[1, 2, 3], [3, 4, 5], [5, 6, 7]]);
  });

  it('returns a single chunk when small enough', () => {
    assert.deepEqual(chunkWithOverlap([1, 2], 90), [[1, 2]]);
  });
});

describe('buildMatchQuery', () => {
  it('writes lng,lat pairs, rising timestamps and clamped radiuses', () => {
    const pts: TrackPoint[] = [
      { lat: 1, lng: 2, t: 5000, accuracy: 3 },
      { lat: 1.0001, lng: 2.0001, t: 5000, accuracy: 80 },
    ];
    const { coordinates, query } = buildMatchQuery(pts);
    assert.equal(coordinates, '2.000000,1.000000;2.000100,1.000100');
    const params = new URLSearchParams(query);
    assert.equal(params.get('timestamps'), '5;6');
    assert.equal(params.get('radiuses'), '10;35');
    assert.equal(params.get('geometries'), 'geojson');
  });
});

describe('parseMatchResponse', () => {
  it('joins all sub-matchings', () => {
    const path = parseMatchResponse({
      code: 'Ok',
      matchings: [
        { geometry: { coordinates: [[36.81, -1.28], [36.82, -1.28]] } },
        { geometry: { coordinates: [[36.83, -1.28], [36.84, -1.28]] } },
      ],
    });
    assert.equal(path?.length, 4);
    assert.deepEqual(path?.[0], { lat: -1.28, lng: 36.81 });
  });

  it('returns null for errors and junk', () => {
    assert.equal(parseMatchResponse({ code: 'NoMatch' }), null);
    assert.equal(parseMatchResponse('nope'), null);
  });
});

describe('stitchPaths and assessMatch', () => {
  it('removes the duplicate joint and accepts a path of similar length', () => {
    const a = [{ lat: 0, lng: 0 }, { lat: 0, lng: 0.001 }];
    const b = [{ lat: 0, lng: 0.001 }, { lat: 0, lng: 0.002 }];
    const stitched = stitchPaths([a, b]);
    assert.equal(stitched.length, 3);
    assert.equal(assessMatch(stitched, stitched).accepted, true);
    assert.equal(assessMatch(stitched, a).accepted, false, 'half the length is rejected');
  });
});

describe('tripPath', () => {
  const base: Trip = {
    schemaVersion: 1,
    id: 't',
    name: 't',
    startedAt: 0,
    endedAt: 1,
    distanceM: 1,
    points: track(3, 10, 1.4),
    stops: [],
  };
  const matched = { path: [{ lat: 9, lng: 9 }, { lat: 9, lng: 9.001 }], mode: 'walk' as const, provider: 'x', matchedAt: 1, coverage: 1 };

  it('uses the snapped path when present, unless the user chose raw GPS', () => {
    assert.equal(tripPath(base), base.points);
    assert.equal(tripPath({ ...base, matched }), matched.path);
    assert.equal(tripPath({ ...base, matched, useRawPath: true }), base.points);
  });
});
