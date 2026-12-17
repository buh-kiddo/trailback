import { useCallback, useEffect, useRef, useState } from 'react';
import { combinePatterns, vibrationFor } from '../domain/announcer.ts';
import { type Progress } from '../domain/guidance.ts';
import { createGuideSession } from '../domain/guideSession.ts';
import { createSessionLogger, FIELD_LOG, type SessionLogger } from '../domain/fieldLog.ts';
import { buildRoute, type ReturnRoute, type RouteDirection } from '../domain/returnRoute.ts';
import { canReroute, joinPoint, reroutedRoute, rerouteDue } from '../domain/reroute.ts';
import { requestReroute } from '../services/matching/osrmRouter.ts';
import type { Fix, Trip } from '../domain/types.ts';
import type { LocationError, LocationSource } from '../services/location/LocationSource.ts';
import { keepScreenOn, vibrate } from '../services/device.ts';
import { say as speak, silence } from '../services/speech.ts';
import { spokenDistance } from '../domain/format.ts';
import { saveFieldSession } from '../services/storage/fieldLogStore.ts';
import { appDescription } from '../services/platform.ts';

export type RerouteStatus = 'idle' | 'searching' | 'none' | 'offline';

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
  /** The phone's own accuracy for the last reading (m), before smoothing tightens it. */
  const [gpsAccuracyM, setGpsAccuracyM] = useState<number | null>(null);
  const [error, setError] = useState<LocationError | null>(null);
  const [voiceOn, setVoiceOn] = useState(() => readPreference(VOICE_KEY));
  const [vibrationOn, setVibrationOn] = useState(() => readPreference(VIBRATION_KEY));
  const [startedAt, setStartedAt] = useState(0);
  /** Re-routing (Drive/Ride): looking for a route back, or the last attempt failed. */
  const [rerouting, setRerouting] = useState<RerouteStatus>('idle');
  /** Counts field-test log saves at the end of guidance, so the trip menu can offer the export. */
  const [logsSaved, setLogsSaved] = useState(0);

  const voiceRef = useRef(voiceOn);
  voiceRef.current = voiceOn;
  const vibrationRef = useRef(vibrationOn);
  vibrationRef.current = vibrationOn;
  const stopSourceRef = useRef<(() => void) | null>(null);
  const releaseWakeLockRef = useRef<(() => void) | null>(null);
  /** The field-test log of the current guidance, saved with its trip when guidance ends. */
  const logRef = useRef<{ tripId: string; logger: SessionLogger } | null>(null);
  /** Counts guidance starts and stops, so a late re-route answer for an old guidance is ignored. */
  const generationRef = useRef(0);

  const teardown = useCallback(() => {
    generationRef.current += 1;
    stopSourceRef.current?.();
    stopSourceRef.current = null;
    releaseWakeLockRef.current?.();
    releaseWakeLockRef.current = null;
    const log = logRef.current;
    logRef.current = null;
    if (log) {
      void saveFieldSession(log.tripId, log.logger.session())
        .then(() => setLogsSaved((n) => n + 1))
        .catch(() => undefined);
    }
  }, []);

  useEffect(() => teardown, [teardown]);

  const start = useCallback(
    (trip: Trip, source: LocationSource, direction: RouteDirection = 'back') => {
      teardown();
      const generation = ++generationRef.current;
      const first = buildRoute(trip, direction);
      let session = createGuideSession(first);
      const logger = createSessionLogger('guide', appDescription(), direction);
      logRef.current = { tripId: trip.id, logger };
      // Re-routing (Drive/Ride): when the user went off route, the last request, how many so far.
      const reroute = { offSince: undefined as number | undefined, lastAt: 0, count: 0, busy: false };
      setRoute(first);
      setProgress(null);
      setError(null);
      setStartedAt(Date.now());
      setRerouting('idle');

      if (voiceRef.current) {
        const lead = direction === 'forward' ? 'Taking you to' : 'Taking you back to';
        speak(`${lead} ${first.destination.name}. ${spokenDistance(first.totalM)} to go.`);
      }

      /** Asks for a way back onto the route from `from`, and follows it if one comes back in time. */
      const askForReroute = (from: Fix, headingDeg: number | undefined, reachedM: number) => {
        const current = session;
        const mode = current.route.mode;
        if (!canReroute(mode)) return;
        reroute.busy = true;
        setRerouting('searching');
        reroute.lastAt = from.timestamp;
        reroute.count += 1;
        const join = joinPoint(current.route, reachedM);
        logger.event('reroute', 'Asking for a route back', reachedM);
        void requestReroute(mode, from, headingDeg, join)
          .then((detour) => {
            // Ignore a late answer: guidance stopped, restarted, or already back on route.
            if (generation !== generationRef.current || session !== current || reroute.offSince === undefined) return;
            if (!detour) {
              logger.event('reroute', 'No route found');
              setRerouting('none');
              return;
            }
            const next = reroutedRoute(current.route, detour, join);
            session = createGuideSession(next);
            reroute.offSince = undefined;
            setRerouting('idle');
            setRoute(next);
            logger.event('reroute', `New route, ${Math.round(next.totalM)} m to go`);
            if (voiceRef.current) speak('New route.');
            if (vibrationRef.current) vibrate([60, 80, 60]);
          })
          .catch(() => {
            logger.event('reroute', 'No signal for a new route');
            if (generation === generationRef.current) setRerouting('offline');
          })
          .finally(() => {
            reroute.busy = false;
          });
      };

      stopSourceRef.current = source.start({
        onFix: (raw) => {
          setError(null);
          setGpsAccuracyM(raw.accuracy);
          logger.fix(raw);
          if (logger.fixCount % FIELD_LOG.saveEvery === 0) void saveFieldSession(trip.id, logger.session()).catch(() => undefined);
          const step = session.next(raw);
          if (!step) return; // a GPS glitch
          const p = step.progress;
          setLastFix(step.fix);
          setProgress(p);
          if (step.offRouteChanged !== undefined) {
            logger.event(step.offRouteChanged ? 'off-route' : 'on-route', `${Math.round(p.offsetM)} m from the route`, p.alongM, raw.timestamp);
          }
          reroute.offSince = p.isOffRoute ? (reroute.offSince ?? raw.timestamp) : undefined;
          if (step.offRouteChanged === false) setRerouting('idle');
          if (rerouteDue({ mode: session.route.mode, offSince: reroute.offSince, lastAt: reroute.lastAt, count: reroute.count, now: raw.timestamp, busy: reroute.busy, offsetM: p.offsetM, accuracyM: raw.accuracy })) {
            askForReroute(step.fix, step.headingDeg, p.confirmedM);
          }
          if (step.cues.length) {
            for (const cue of step.cues) logger.event('cue', cue.text, p.alongM, raw.timestamp);
            if (voiceRef.current) speak(step.cues.map((c) => c.text).join(' '));
            if (vibrationRef.current) vibrate(combinePatterns(step.cues.map(vibrationFor)));
          }
          if (p.hasArrived) teardown();
        },
        onError: (e) => {
          logger.event('error', e.message);
          setError(e);
        },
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
    setGpsAccuracyM(null);
  }, [teardown]);

  const toggleVoice = useCallback(() => {
    setVoiceOn((on) => {
      savePreference(VOICE_KEY, !on);
      if (on) silence();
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

  return { route, progress, lastFix, gpsAccuracyM, error, voiceOn, vibrationOn, startedAt, rerouting, logsSaved, start, stop, toggleVoice, toggleVibration };
}
