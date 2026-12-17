import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { decodePolyline, encodePolyline } from './polyline.ts';
import { simplify } from './route.ts';

describe('encodePolyline / decodePolyline', () => {
  it('matches the published reference example', () => {
    // From the format's documentation: (38.5, -120.2), (40.7, -120.95), (43.252, -126.453)
    const points = [
      { lat: 38.5, lng: -120.2 },
      { lat: 40.7, lng: -120.95 },
      { lat: 43.252, lng: -126.453 },
    ];
    assert.equal(encodePolyline(points), '_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    assert.deepEqual(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@'), points);
  });

  it('round-trips Nairobi coordinates to about a metre', () => {
    const points = [
      { lat: -1.286389, lng: 36.817223 },
      { lat: -1.28512, lng: 36.81944 },
    ];
    const back = decodePolyline(encodePolyline(points));
    back.forEach((p, i) => {
      assert.ok(Math.abs(p.lat - points[i]!.lat) < 1e-5);
      assert.ok(Math.abs(p.lng - points[i]!.lng) < 1e-5);
    });
  });

  it('rejects damaged text', () => {
    assert.throws(() => decodePolyline('_p~iF~ps|U_'));
    assert.throws(() => decodePolyline('abc def'));
  });
});

describe('simplify', () => {
  const M = 111_320;
  it('reduces a straight line to its ends and keeps a corner', () => {
    const line = [];
    for (let n = 0; n <= 200; n += 5) line.push({ lat: n / M, lng: 0 });
    for (let e = 5; e <= 200; e += 5) line.push({ lat: 200 / M, lng: e / M });
    const out = simplify(line, 3);
    assert.equal(out.length, 3);
    assert.ok(Math.abs(out[1]!.lat * M - 200) < 0.01 && out[1]!.lng === 0, 'the corner is kept');
  });

  it('keeps wiggles larger than the tolerance', () => {
    const zigzag = [0, 1, 2, 3, 4].map((i) => ({ lat: (i * 20) / M, lng: (i % 2 ? 10 : 0) / M }));
    assert.equal(simplify(zigzag, 3).length, 5);
    assert.equal(simplify(zigzag, 12).length, 2);
  });
});
