import { angleDelta, bearingDeg, distanceM } from './geo.ts';
import type { Fix } from './types.ts';

/**
 * Direction of travel ("course") from successive positions.
 *
 * Phones report a heading with each GPS fix only some of the time, and it is
 * meaningless when walking slowly. Instead we take the bearing between the
 * last position we were sure about and the current one, once the user has
 * moved far enough that GPS wobble can't fake the direction.
 */
export const COURSE = {
  /** Minimum movement (m) before a new course is taken. */
  minMoveM: 8,
  /** Also require movement of at least this share of the GPS accuracy. */
  accuracyShare: 0.6,
  /** Forget the course after standing still this long (ms): the user may have turned round. */
  staleAfterMs: 20_000,
} as const;

export interface Course {
  /** Degrees clockwise from north. */
  deg: number;
  /** Average speed (m/s) over the movement that gave this course. */
  speedMps: number;
}

export interface CourseTracker {
  next(fix: Fix): Course | undefined;
  reset(): void;
}

export function createCourseTracker(): CourseTracker {
  let anchor: Fix | null = null;
  let course: Course | undefined;
  let movedAt = 0;

  return {
    next(fix) {
      if (!anchor) {
        anchor = fix;
        movedAt = fix.timestamp;
        return undefined;
      }
      const moved = distanceM(anchor, fix);
      if (moved >= Math.max(COURSE.minMoveM, fix.accuracy * COURSE.accuracyShare)) {
        const seconds = Math.max(1, (fix.timestamp - anchor.timestamp) / 1000);
        course = { deg: bearingDeg(anchor, fix), speedMps: moved / seconds };
        anchor = fix;
        movedAt = fix.timestamp;
      } else if (fix.timestamp - movedAt > COURSE.staleAfterMs) {
        course = undefined;
        anchor = fix; // start measuring afresh from where the user stands
        movedAt = fix.timestamp;
      }
      return course;
    },
    reset() {
      anchor = null;
      course = undefined;
    },
  };
}

/** Where something lies relative to the direction the user is going. */
export type Side = 'ahead' | 'left' | 'right' | 'behind';

export function sideOf(courseDeg: number, targetBearingDeg: number): Side {
  const d = angleDelta(courseDeg, targetBearingDeg);
  if (Math.abs(d) <= 35) return 'ahead';
  if (Math.abs(d) >= 145) return 'behind';
  return d > 0 ? 'right' : 'left';
}
