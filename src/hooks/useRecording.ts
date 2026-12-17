import { useCallback, useEffect, useRef, useState } from 'react';
import { addFix, finishRecording, markStop, startRecording, type Recording } from '../domain/recorder.ts';
import { createSmoother } from '../domain/smoothing.ts';
import { createStopDetector, DWELL, type DwellSuggestion } from '../domain/stopDetector.ts';
import { MODE_PROFILE } from '../domain/modes.ts';
import { applyEdit, findGpsNoise, NO_EDIT } from '../domain/tripEdit.ts';
import type { Fix, StopDetails, TravelMode, Trip } from '../domain/types.ts';
import type { LocationError, LocationSource } from '../services/location/LocationSource.ts';
import type { TripRepository } from '../services/storage/tripRepository.ts';
import { buzz, newId, keepScreenOn } from '../services/device.ts';
import { createSessionLogger, FIELD_LOG, type SessionLogger } from '../domain/fieldLog.ts';
import { deleteFieldLog, saveFieldSession } from '../services/storage/fieldLogStore.ts';
import { appDescription } from '../services/platform.ts';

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
  /** The phone's own accuracy for the last reading (m), before smoothing tightens it. */
  const [gpsAccuracyM, setGpsAccuracyM] = useState<number | null>(null);
  const [error, setError] = useState<LocationError | null>(null);
  /** "You've been here 3 minutes: mark it as a stop?" */
  const [suggestion, setSuggestion] = useState<DwellSuggestion | null>(null);
  /** Counts field-test log saves when a recording is saved, so the trip menu can offer the export. */
  const [logsSaved, setLogsSaved] = useState(0);
  const recordingRef = useRef<Recording | null>(null);
  const stopSourceRef = useRef<(() => void) | null>(null);
  const releaseWakeLockRef = useRef<(() => void) | null>(null);
  /**
   * The id the trip will be saved under, chosen at the start so the field-test
   * log can be saved while recording, and its log.
   */
  const logRef = useRef<{ tripId: string; logger: SessionLogger } | null>(null);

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
      const tripId = newId();
      const logger = createSessionLogger('record', appDescription());
      logRef.current = { tripId, logger };
      setError(null);
      setLastFix(null);
      let fixCount = 0;
      const smoother = createSmoother();
      const detector = createStopDetector();
      setSuggestion(null);

      stopSourceRef.current = source.start({
        onFix: (raw) => {
          setError(null);
          setGpsAccuracyM(raw.accuracy);
          logger.fix(raw);
          if (logger.fixCount % FIELD_LOG.saveEvery === 0) void saveFieldSession(tripId, logger.session()).catch(() => undefined);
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
        onError: (e) => {
          logger.event('error', e.message);
          setError(e);
        },
        onEnd: options.onSourceEnd,
      });
      releaseWakeLockRef.current = keepScreenOn();
    },
    [repo, teardown, update],
  );

  /** Marks where the user is now as a stop. Returns false if there is no GPS point yet. */
  const addStop = useCallback(
    (details?: StopDetails): boolean => {
      const current = recordingRef.current;
      if (!current || current.points.length === 0) return false;
      const next = markStop(current, details, Date.now());
      update(next);
      const stop = next.stops[next.stops.length - 1];
      if (stop) logRef.current?.logger.event('stop', `Stop ${stop.label}${details?.name ? `: ${details.name}` : ''}`);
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
      logRef.current?.logger.event('mode', mode ?? 'automatic');
      update(next);
    },
    [update],
  );

  /** Stops recording and saves the trip. Throws if fewer than two points were recorded. */
  const finish = useCallback(
    (name: string): Trip => {
      const current = recordingRef.current;
      if (!current) throw new Error('Not recording');
      const log = logRef.current;
      const recorded = finishRecording(current, name, Date.now(), log?.tripId ?? newId());
      const trip = withoutGpsNoise(recorded);
      repo.save(trip);
      repo.clearDraft();
      teardown();
      logRef.current = null;
      if (log) {
        void saveFieldSession(trip.id, log.logger.session())
          .then(() => setLogsSaved((n) => n + 1))
          .catch(() => undefined);
      }
      setSuggestion(null);
      update(null);
      return trip;
    },
    [repo, teardown, update],
  );

  const discard = useCallback(() => {
    teardown();
    const log = logRef.current;
    logRef.current = null;
    if (log) void deleteFieldLog(log.tripId).catch(() => undefined);
    setSuggestion(null);
    repo.clearDraft();
    update(null);
  }, [repo, teardown, update]);

  return { recording, lastFix, gpsAccuracyM, error, suggestion, logsSaved, start, addStop, dismissSuggestion, setMode, finish, discard };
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
