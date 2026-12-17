import { useCallback, useEffect, useRef, useState } from 'react';
import { duePrompts } from '../domain/announcer.ts';
import { locateOnRoute, type Progress } from '../domain/guidance.ts';
import { createSmoother } from '../domain/smoothing.ts';
import { buildReturnRoute, type ReturnRoute } from '../domain/returnRoute.ts';
import type { Fix, Trip } from '../domain/types.ts';
import type { LocationError, LocationSource } from '../services/location/LocationSource.ts';
import { requestWakeLock, speak } from '../services/device.ts';
import { spokenDistance } from '../domain/format.ts';

const VOICE_KEY = 'trailback.voice';

function readVoicePreference(): boolean {
  try {
    return localStorage.getItem(VOICE_KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Guides the user back along a trip, from its last stop to its first. */
export function useReturnNavigation() {
  const [route, setRoute] = useState<ReturnRoute | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [lastFix, setLastFix] = useState<Fix | null>(null);
  const [error, setError] = useState<LocationError | null>(null);
  const [voiceOn, setVoiceOn] = useState(readVoicePreference);
  const [startedAt, setStartedAt] = useState(0);

  const voiceRef = useRef(voiceOn);
  voiceRef.current = voiceOn;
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
    (trip: Trip, source: LocationSource) => {
      teardown();
      const next = buildReturnRoute(trip);
      const spoken = new Set<string>();
      let segment = 0;
      let wasOffRoute = false;
      const smoother = createSmoother();
      setRoute(next);
      setProgress(null);
      setError(null);
      setStartedAt(Date.now());

      if (voiceRef.current) {
        speak(`Taking you back to ${next.destination.name}. ${spokenDistance(next.totalM)} to go.`);
      }

      stopSourceRef.current = source.start({
        onFix: (raw) => {
          setError(null);
          // Smoothed position: a steadier dot and arrow, and fewer false off-route warnings.
          const fix = smoother.next(raw);
          if (!fix) return; // a GPS glitch
          setLastFix(fix);
          const p = locateOnRoute(next, fix, segment, wasOffRoute);
          segment = p.segmentIndex;
          wasOffRoute = p.isOffRoute;
          setProgress(p);
          const prompts = duePrompts(next, p, spoken);
          if (prompts.length && voiceRef.current) speak(prompts.join(' '));
          if (p.hasArrived) teardown();
        },
        onError: setError,
      });
      void requestWakeLock().then((release) => {
        releaseWakeLockRef.current = release;
      });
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
      try {
        localStorage.setItem(VOICE_KEY, on ? 'off' : 'on');
      } catch {
        /* preference just won't persist */
      }
      if (on) window.speechSynthesis?.cancel();
      return !on;
    });
  }, []);

  return { route, progress, lastFix, error, voiceOn, startedAt, start, stop, toggleVoice };
}
