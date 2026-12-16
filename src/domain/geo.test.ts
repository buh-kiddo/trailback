import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { angleDelta, bearingDeg, compassName, distanceM, projectOntoSegment } from './geo.ts';

const near = (actual: number, expected: number, tolerance: number) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${actual} to be within ${tolerance} of ${expected}`);

describe('distanceM', () => {
  it('measures one degree of latitude as about 111 km', () => {
    near(distanceM({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }), 111_195, 50);
  });

  it('is zero for the same point', () => {
    assert.equal(distanceM({ lat: -1.28, lng: 36.82 }, { lat: -1.28, lng: 36.82 }), 0);
  });
});

describe('bearingDeg', () => {
  it('gives the four cardinal directions', () => {
    const o = { lat: 0, lng: 0 };
    near(bearingDeg(o, { lat: 1, lng: 0 }), 0, 0.01);
    near(bearingDeg(o, { lat: 0, lng: 1 }), 90, 0.01);
    near(bearingDeg(o, { lat: -1, lng: 0 }), 180, 0.01);
    near(bearingDeg(o, { lat: 0, lng: -1 }), 270, 0.01);
  });
});

describe('angleDelta', () => {
  it('is positive for a right turn and negative for a left turn', () => {
    assert.equal(angleDelta(0, 90), 90);
    assert.equal(angleDelta(0, 270), -90);
  });

  it('wraps across north', () => {
    assert.equal(angleDelta(350, 10), 20);
    assert.equal(angleDelta(10, 350), -20);
  });
});

describe('projectOntoSegment', () => {
  const a = { lat: 0, lng: 0 };
  const b = { lat: 0, lng: 0.001 }; // ≈ 111 m east

  it('finds the perpendicular foot in the middle of a segment', () => {
    const p = projectOntoSegment({ lat: 0.0001, lng: 0.0005 }, a, b);
    near(p.fraction, 0.5, 0.01);
    near(p.distanceM, 11.1, 0.2);
  });

  it('clamps to the end points', () => {
    assert.equal(projectOntoSegment({ lat: 0, lng: -0.001 }, a, b).fraction, 0);
    assert.equal(projectOntoSegment({ lat: 0, lng: 0.002 }, a, b).fraction, 1);
  });
});

describe('compassName', () => {
  it('names the nearest of eight directions', () => {
    assert.equal(compassName(0), 'north');
    assert.equal(compassName(44), 'north-east');
    assert.equal(compassName(359), 'north');
    assert.equal(compassName(225), 'south-west');
  });
});
