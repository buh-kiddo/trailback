import { useCallback, useEffect, useRef, useState } from 'react';
import { addFix, finishRecording, markStop, startRecording, type Recording } from '../domain/recorder.ts';
import { createSmoother } from '../domain/smoothing.ts';
import { createStopDetector, DWELL, type DwellSuggestion } from '../domain/stopDetector.ts';
import { MODE_PROFILE } from '../domain/modes.ts';
import { applyEdit, findGpsNoise, NO_EDIT } from '../domain/tripEdit.ts';
import type { Fix, StopDetails, TravelMode, Trip } from '../domain/types.ts';
import type { LocationError, LocationSource } from '../services/location/LocationSource.ts';
import type { TripRepository } from '../services/storage/tripRepository.ts';
import { buzz, newId, requestWakeLock } from '../services/device.ts';

/** Save the draft every this many accepted points, so a crash loses little. */
const DRAFT_EVERY_N_POINTS = 5;

export interface StartRecordingOptions {
  /** Demo mode: mark a stop automatically when the n-th fix arrives. */
  autoStopAtFix?: readonly number[];
  /** Called when a finite source (the simulator) runs out of points. */
  onSourceEnd?: () => void;
}

/**
 * Connects a location source to the pure recorder functions and keeps the
 * result in React state. A ref mirrors the state so GPS callbacks always see
 * the latest recording rather than the one from when they were created.
 */
export function useRecording(repo: TripRepository) {
  const [recording, setRecording] = useState<Recording | null>(null);
  const [lastFix, setLastFix] = useState<Fix | null>(null);
  const [error, setError] = useState<LocationError | null>(null);
  /** "You've been here 3 minutes: mark it as a stop?" */
  const [suggestion, setSuggestion] = useState<DwellSuggestion | null>(null);
  const recordingRef = useRef<Recording | null>(null);
  const stopSourceRef = useRef<(() => void) | null>(null);
  const releaseWakeLockRef = useRef<(() => void) | null>(null);

  const update = useCallback((next: Recording | null) => {
    recordingRef.current = next;
    setRecording(next);
  }, []);

  const teardown = useCallback(() => {
    stopSourceRef.current?.();
    stopSourceRef.current = null;
    releaseWakeLockRef.current?.();
    releaseWakeLockRef.current = null;
  }, []);

  useEffect(() => teardown, [teardown]);

  const start = useCallback(
    (source: LocationSource, options: StartRecordingOptions = {}) => {
      teardown();
      update(startRecording(Date.now()));
      setError(null);
      setLastFix(null);
      let fixCount = 0;
      const smoother = createSmoother();
      const detector = createStopDetector();
      setSuggestion(null);

      stopSourceRef.current = source.start({
        onFix: (raw) => {
          setError(null);
          const fixIndex = fixCount;
          fixCount += 1;
          // Record the smoothed position: less zig-zag, so the line (and road matching) is cleaner.
          const fix = smoother.next(raw);
          const current = recordingRef.current;
          if (!fix || !current) return; // a GPS glitch, or not recording
          setLastFix(fix);
          // Driving waits longer before suggesting a stop, so a traffic jam doesn't count.
          const dwellMinutes = current.mode ? MODE_PROFILE[current.mode].dwellMinutes : DWELL.minMinutes;
          const dwell = detector.next(fix, current.stops, dwellMinutes);
          if (dwell) {
            setSuggestion(dwell);
            buzz(120);
          }
          const result = addFix(current, fix);
          let next = result.recording;
          if (options.autoStopAtFix?.includes(fixIndex)) next = markStop(next, undefined, fix.timestamp);
          if (next === current) return;
          update(next);
          if (result.decision === 'accepted' && next.points.length % DRAFT_EVERY_N_POINTS === 0) {
            try {
              repo.saveDraft(next);
            } catch {
              /* a failed draft save must never interrupt recording */
            }
          }
        },
        onError: setError,
        onEnd: options.onSourceEnd,
      });
      void requestWakeLock().then((release) => {
        releaseWakeLockRef.current = release;
      });
    },
    [repo, teardown, update],
  );

  /** Marks where the user is now as a stop. Returns false if there is no GPS point yet. */
  const addStop = useCallback(
    (details?: StopDetails): boolean => {
      const current = recordingRef.current;
      if (!current || current.points.length === 0) return false;
      update(markStop(current, details, Date.now()));
      setSuggestion(null);
      buzz();
      return true;
    },
    [update],
  );

  const dismissSuggestion = useCallback(() => setSuggestion(null), []);

  /** Walk, ride or drive; undefined = decide from the speed when saving. Can change mid-recording. */
  const setMode = useCallback(
    (mode: TravelMode | undefined) => {
      const current = recordingRef.current;
      if (!current) return;
      const next: Recording = { ...current, mode };
      if (!mode) delete next.mode;
      update(next);
    },
    [update],
  );

  /** Stops recording and saves the trip. Throws if fewer than two points were recorded. */
  const finish = useCallback(
    (name: string): Trip => {
      const current = recordingRef.current;
      if (!current) throw new Error('Not recording');
      const recorded = finishRecording(current, name, Date.now(), newId());
      const trip = withoutGpsNoise(recorded);
      repo.save(trip);
      repo.clearDraft();
      teardown();
      setSuggestion(null);
      update(null);
      return trip;
    },
    [repo, teardown, update],
  );

  const discard = useCallback(() => {
    teardown();
    setSuggestion(null);
    repo.clearDraft();
    update(null);
  }, [repo, teardown, update]);

  return { recording, lastFix, error, suggestion, start, addStop, dismissSuggestion, setMode, finish, discard };
}

/**
 * Removes GPS spikes and wander (the zig-zag recorded while standing at the
 * start or a stop) from a new trip. If anything goes wrong, the trip is kept as recorded.
 */
function withoutGpsNoise(trip: Trip): Trip {
  if (findGpsNoise(trip.points).length === 0) return trip;
  try {
    return applyEdit(trip, { ...NO_EDIT, removeSpikes: true }).trip;
  } catch {
    return trip;
  }
}
