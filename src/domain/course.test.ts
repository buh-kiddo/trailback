import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createCourseTracker, sideOf } from './course.ts';
import type { Fix } from './types.ts';

const M_PER_DEG = 111_320;
/** A fix `north` and `east` metres from a point in Nairobi, `t` seconds in. */
const at = (north: number, east: number, t: number, accuracy = 5): Fix => ({
  lat: -1.28 + north / M_PER_DEG,
  lng: 36.82 + east / M_PER_DEG,
  accuracy,
  timestamp: t * 1000,
});

describe('createCourseTracker', () => {
  it('reports the direction once the user has moved far enough', () => {
    const tracker = createCourseTracker();
    assert.equal(tracker.next(at(0, 0, 0)), undefined);
    assert.equal(tracker.next(at(0, 4, 3)), undefined, '4 m is within GPS wobble');
    const course = tracker.next(at(0, 10, 7));
    assert.ok(course);
    assert.ok(Math.abs(course.deg - 90) < 1, `expected east, got ${course.deg}`);
    assert.ok(course.speedMps > 1 && course.speedMps < 2);
  });

  it('needs more movement when GPS is poor', () => {
    const tracker = createCourseTracker();
    tracker.next(at(0, 0, 0, 40));
    assert.equal(tracker.next(at(15, 0, 10, 40)), undefined, '15 m with ±40 m accuracy is not trusted');
    assert.ok(tracker.next(at(30, 0, 20, 40)));
  });

  it('forgets the direction after standing still', () => {
    const tracker = createCourseTracker();
    tracker.next(at(0, 0, 0));
    assert.ok(tracker.next(at(20, 0, 15)));
    assert.ok(tracker.next(at(21, 0, 25)), 'still remembered after 10 s');
    assert.equal(tracker.next(at(21, 1, 40)), undefined);
  });
});

describe('sideOf', () => {
  it('names where a target lies relative to the direction of travel', () => {
    assert.equal(sideOf(0, 10), 'ahead');
    assert.equal(sideOf(0, 90), 'right');
    assert.equal(sideOf(0, 270), 'left');
    assert.equal(sideOf(350, 170), 'behind');
    assert.equal(sideOf(90, 30), 'left');
  });
});
