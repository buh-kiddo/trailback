import { useEffect, useRef, useState } from 'react';
import { createCourseTracker, type Course } from '../domain/course.ts';
import { angleDelta } from '../domain/geo.ts';
import type { Fix } from '../domain/types.ts';
import { watchCompass } from '../services/compass.ts';

/** Above this speed (m/s, a brisk jog) the GPS direction of travel beats the compass. */
const PREFER_COURSE_ABOVE_MPS = 2.5;
/** A compass reading older than this (ms) is ignored. */
const COMPASS_FRESH_MS = 3000;
/** Smoothing for the jittery compass: share of each new reading taken in (0–1). */
const COMPASS_SMOOTHING = 0.25;
/** Ignore changes smaller than this (degrees), so the map doesn't wobble. */
const MIN_CHANGE_DEG = 4;

/**
 * Which way the user is facing or going, for turning the map ("compass mode")
 * and pointing the cone on the position dot.
 *
 * Moving fast (riding, driving): the direction of travel from GPS, because a
 * phone in a pocket or a car mount doesn't face the way you go. Walking or
 * standing: the phone's compass when it has one, else the direction of travel.
 * Returns undefined while neither is known.
 */
export function useHeading(fix: Fix | null, compassOn: boolean): number | undefined {
  const tracker = useRef(createCourseTracker());
  const course = useRef<Course | undefined>(undefined);
  const compass = useRef<{ deg: number; at: number } | null>(null);
  const [heading, setHeading] = useState<number | undefined>(undefined);

  const publish = (deg: number | undefined) =>
    setHeading((current) => {
      if (deg === undefined || current === undefined) return deg;
      return Math.abs(angleDelta(current, deg)) < MIN_CHANGE_DEG ? current : deg;
    });

  const choose = (): number | undefined => {
    const c = course.current;
    const k = compass.current;
    const compassFresh = k && Date.now() - k.at < COMPASS_FRESH_MS;
    if (c && (c.speedMps >= PREFER_COURSE_ABOVE_MPS || !compassFresh)) return c.deg;
    return compassFresh ? k.deg : c?.deg;
  };

  useEffect(() => {
    if (!fix) {
      tracker.current.reset();
      course.current = undefined;
      return;
    }
    course.current = tracker.current.next(fix);
    publish(choose());
    // choose/publish only read refs and a state setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fix]);

  useEffect(() => {
    if (!compassOn) {
      compass.current = null;
      return;
    }
    let lastPublish = 0;
    return watchCompass((deg) => {
      const previous = compass.current?.deg;
      const smoothed = previous === undefined ? deg : (previous + angleDelta(previous, deg) * COMPASS_SMOOTHING + 360) % 360;
      compass.current = { deg: smoothed, at: Date.now() };
      const now = Date.now();
      if (now - lastPublish < 120) return; // at most about 8 updates a second
      lastPublish = now;
      publish(choose());
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compassOn]);

  return heading;
}
