import { useCallback, useEffect, useRef, useState } from 'react';
import { combinePatterns, dueCues, vibrationFor } from '../domain/announcer.ts';
import { locateOnRoute, type Progress } from '../domain/guidance.ts';
import { createSmoother } from '../domain/smoothing.ts';
import { createCourseTracker } from '../domain/course.ts';
import { buildRoute, type ReturnRoute, type RouteDirection } from '../domain/returnRoute.ts';
import type { Fix, Trip } from '../domain/types.ts';
import type { LocationError, LocationSource } from '../services/location/LocationSource.ts';
import { keepScreenOn, speak, vibrate } from '../services/device.ts';
import { spokenDistance } from '../domain/format.ts';

const VOICE_KEY = 'trailback.voice';
const VIBRATION_KEY = 'trailback.vibration';

/** Reads an on/off preference; both default to on. */
function readPreference(key: string): boolean {
  try {
    return localStorage.getItem(key) !== 'off';
  } catch {
    return true;
  }
}

function savePreference(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? 'on' : 'off');
  } catch {
    /* preference just won't persist */
  }
}

/** Guides the user back along a trip, from its last stop to its first. */
export function useReturnNavigation() {
  const [route, setRoute] = useState<ReturnRoute | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [lastFix, setLastFix] = useState<Fix | null>(null);
  const [error, setError] = useState<LocationError | null>(null);
  const [voiceOn, setVoiceOn] = useState(() => readPreference(VOICE_KEY));
  const [vibrationOn, setVibrationOn] = useState(() => readPreference(VIBRATION_KEY));
  const [startedAt, setStartedAt] = useState(0);

  const voiceRef = useRef(voiceOn);
  voiceRef.current = voiceOn;
  const vibrationRef = useRef(vibrationOn);
  vibrationRef.current = vibrationOn;
  const stopSourceRef = useRef<(() => void) | null>(null);
  const releaseWakeLockRef = useRef<(() => void) | null>(null);

  const teardown = useCallback(() => {
    stopSourceRef.current?.();
    stopSourceRef.current = null;
    releaseWakeLockRef.current?.();
    releaseWakeLockRef.current = null;
  }, []);

  useEffect(() => teardown, [teardown]);

  const start = useCallback(
    (trip: Trip, source: LocationSource, direction: RouteDirection = 'back') => {
      teardown();
      const next = buildRoute(trip, direction);
      const spoken = new Set<string>();
      let segment = 0;
      let wasOffRoute = false;
      let confirmedM = 0;
      let awayFromM: number | undefined;
      const smoother = createSmoother();
      const course = createCourseTracker();
      setRoute(next);
      setProgress(null);
      setError(null);
      setStartedAt(Date.now());

      if (voiceRef.current) {
        const lead = direction === 'forward' ? 'Taking you to' : 'Taking you back to';
        speak(`${lead} ${next.destination.name}. ${spokenDistance(next.totalM)} to go.`);
      }

      stopSourceRef.current = source.start({
        onFix: (raw) => {
          setError(null);
          // Smoothed position: a steadier dot and arrow, and fewer false off-route warnings.
          const fix = smoother.next(raw);
          if (!fix) return; // a GPS glitch
          setLastFix(fix);
          // Direction of travel, so an off-route user can be told "the path is on your left".
          const heading = course.next(fix);
          const p = locateOnRoute(next, fix, segment, wasOffRoute, heading?.deg, { speedMps: heading?.speedMps, confirmedM, awayFromM, gpsAccuracyM: raw.accuracy });
          segment = p.segmentIndex;
          wasOffRoute = p.isOffRoute;
          confirmedM = p.confirmedM;
          awayFromM = p.awayFromM;
          setProgress(p);
          const cues = dueCues(next, p, spoken);
          if (cues.length) {
            if (voiceRef.current) speak(cues.map((c) => c.text).join(' '));
            if (vibrationRef.current) vibrate(combinePatterns(cues.map(vibrationFor)));
          }
          if (p.hasArrived) teardown();
        },
        onError: setError,
      });
      releaseWakeLockRef.current = keepScreenOn();
    },
    [teardown],
  );

  const stop = useCallback(() => {
    teardown();
    setRoute(null);
    setProgress(null);
    setLastFix(null);
  }, [teardown]);

  const toggleVoice = useCallback(() => {
    setVoiceOn((on) => {
      savePreference(VOICE_KEY, !on);
      if (on) window.speechSynthesis?.cancel();
      // Speaking from the tap itself also unlocks speech on iPhone, where a page
      // may only start talking from a tap; later prompts then work from GPS updates.
      else speak('Voice on');
      return !on;
    });
  }, []);

  const toggleVibration = useCallback(() => {
    setVibrationOn((on) => {
      savePreference(VIBRATION_KEY, !on);
      if (!on) vibrate([60]); // a little confirmation that it works
      return !on;
    });
  }, []);

  return { route, progress, lastFix, error, voiceOn, vibrationOn, startedAt, start, stop, toggleVoice, toggleVibration };
}
