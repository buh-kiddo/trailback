import { dueCues, type Cue } from './announcer.ts';
import { createCourseTracker } from './course.ts';
import { locateOnRoute, type Progress } from './guidance.ts';
import type { ReturnRoute } from './returnRoute.ts';
import { createSmoother } from './smoothing.ts';
import type { Fix, Trip } from './types.ts';
import type { FieldLogFile } from './fieldLog.ts';
import { tripFromPath } from './sharedTrip.ts';
import { needsLegalReturn } from './legalReturn.ts';

/** What one GPS reading produced. */
export interface GuideStep {
  /** The smoothed position shown on the map. */
  fix: Fix;
  progress: Progress;
  /** Prompts due now (to speak and vibrate). */
  cues: Cue[];
  /** The user just left the route (true) or rejoined it (false); undefined if unchanged. */
  offRouteChanged?: boolean;
  /** Direction of travel (degrees), once moving steadily. */
  headingDeg?: number;
}

/**
 * One guided trip, one GPS reading at a time: smoothing, direction of travel,
 * position on the route and the prompts that are due. Pure apart from its own
 * state, so the app (useReturnNavigation) and replays of field-test logs run
 * exactly the same code.
 */
export function createGuideSession(route: ReturnRoute) {
  const smoother = createSmoother();
  const course = createCourseTracker();
  const spoken = new Set<string>();
  let segment = 0;
  let wasOffRoute = false;
  let confirmedM = 0;
  let awayFromM: number | undefined;

  return {
    route,
    /** Returns null for a reading dropped as a GPS glitch. */
    next(raw: Fix): GuideStep | null {
      const fix = smoother.next(raw);
      if (!fix) return null;
      const heading = course.next(fix);
      const progress = locateOnRoute(route, fix, segment, wasOffRoute, heading?.deg, {
        speedMps: heading?.speedMps,
        confirmedM,
        awayFromM,
        gpsAccuracyM: raw.accuracy,
      });
      const changed = progress.isOffRoute !== wasOffRoute ? progress.isOffRoute : undefined;
      segment = progress.segmentIndex;
      wasOffRoute = progress.isOffRoute;
      confirmedM = progress.confirmedM;
      awayFromM = progress.awayFromM;
      const cues = dueCues(route, progress, spoken);
      return {
        fix,
        progress,
        cues,
        ...(changed !== undefined ? { offRouteChanged: changed } : {}),
        ...(heading ? { headingDeg: heading.deg } : {}),
      };
    },
  };
}

export type GuideSession = ReturnType<typeof createGuideSession>;

/** A replayed prompt or route change, for comparing with a field-test log. */
export interface ReplayEvent {
  t: number;
  kind: 'cue' | 'off-route' | 'on-route' | 'arrived';
  text: string;
  atM: number;
}

/** Runs logged readings through the guidance code and lists what it would say and when. */
export function replayGuidance(route: ReturnRoute, fixes: readonly Fix[]): ReplayEvent[] {
  const session = createGuideSession(route);
  const events: ReplayEvent[] = [];
  for (const raw of fixes) {
    const step = session.next(raw);
    if (!step) continue;
    const atM = Math.round(step.progress.alongM);
    if (step.offRouteChanged !== undefined) {
      events.push({ t: raw.timestamp, kind: step.offRouteChanged ? 'off-route' : 'on-route', text: `${Math.round(step.progress.offsetM)} m from the route`, atM });
    }
    for (const cue of step.cues) events.push({ t: raw.timestamp, kind: cue.kind === 'arrived' ? 'arrived' : 'cue', text: cue.text, atM });
    if (step.progress.hasArrived) break;
  }
  return events;
}

/**
 * The trip described in an exported field-test log, ready for buildRoute: its
 * line, stops and mode, and the way back by road if one was planned.
 */
export function tripFromFieldLog(file: FieldLogFile): Trip {
  const trip = tripFromPath({
    id: file.tripId,
    name: file.trip.name,
    now: file.exportedAt,
    path: file.trip.path,
    stops: file.trip.stops,
    ...(file.trip.mode ? { mode: file.trip.mode } : {}),
  });
  delete trip.receivedAt;
  if (file.trip.wayBack && file.trip.mode && needsLegalReturn(file.trip.mode)) {
    trip.wayBack = { path: file.trip.wayBack, mode: file.trip.mode, provider: 'field log', plannedAt: file.exportedAt, checkpoints: 0 };
  }
  return trip;
}
