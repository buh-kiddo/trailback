import type { Fix, LatLng, Stop, TravelMode } from './types.ts';

/**
 * Field-test logs (ADR 0018).
 *
 * A trip's saved line is smoothed, thinned and snapped, so it can't show what
 * the phone actually reported or what the app said and when. For field tests
 * every raw GPS reading is kept, together with what happened (turn prompts,
 * leaving and rejoining the route, re-routes). Exported as a file, a log can be
 * replayed through the real guidance code (`replayGuidance` in guideSession.ts).
 *
 * Logs stay on the phone (IndexedDB) until the user exports them. They hold
 * real locations, so they are never added to the code repository.
 */

export const FIELD_LOG_FORMAT = 'trailback-field-log/1';

export const FIELD_LOG = {
  /** Save a running session after this many new readings. */
  saveEvery: 30,
  /** At most this many readings per session (4 hours at one a second). */
  maxFixesPerSession: 14_400,
  /** Sessions kept per trip (the most recent). */
  maxSessions: 12,
} as const;

/** One GPS reading as the phone reported it, before any smoothing. */
export interface LoggedFix {
  /** Epoch ms. */
  t: number;
  lat: number;
  lng: number;
  /** Accuracy radius (m). */
  acc: number;
  /** Speed (m/s) and heading (degrees) when the phone reports them. */
  spd?: number;
  hdg?: number;
}

export type LoggedEventKind = 'cue' | 'off-route' | 'on-route' | 'reroute' | 'stop' | 'mode' | 'error' | 'note';

/** Something that happened: what was said, leaving the route, a stop marked. */
export interface LoggedEvent {
  t: number;
  kind: LoggedEventKind;
  text: string;
  /** Distance along the route (m), for guidance events. */
  atM?: number;
}

export interface FieldSession {
  kind: 'record' | 'guide';
  /** For guidance: the way back, or forward again. */
  direction?: 'back' | 'forward';
  startedAt: number;
  endedAt: number;
  /** App version and platform, e.g. "0.12.0 web (iPhone)". */
  app: string;
  fixes: LoggedFix[];
  events: LoggedEvent[];
  /** True if readings were dropped because the session hit `maxFixesPerSession`. */
  truncated?: boolean;
}

export interface FieldLog {
  format: typeof FIELD_LOG_FORMAT;
  tripId: string;
  sessions: FieldSession[];
}

const round = (value: number, digits: number) => {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
};

/** Collects one session's readings and events in memory. */
export function createSessionLogger(kind: FieldSession['kind'], app: string, direction?: FieldSession['direction']) {
  const startedAt = Date.now();
  const fixes: LoggedFix[] = [];
  const events: LoggedEvent[] = [];
  let truncated = false;
  return {
    fix(raw: Fix): void {
      if (fixes.length >= FIELD_LOG.maxFixesPerSession) {
        truncated = true;
        return;
      }
      const entry: LoggedFix = { t: raw.timestamp, lat: round(raw.lat, 6), lng: round(raw.lng, 6), acc: round(raw.accuracy, 1) };
      if (raw.speed !== undefined && Number.isFinite(raw.speed)) entry.spd = round(raw.speed, 2);
      if (raw.heading !== undefined && Number.isFinite(raw.heading)) entry.hdg = Math.round(raw.heading);
      fixes.push(entry);
    },
    event(kind: LoggedEventKind, text: string, atM?: number, t: number = Date.now()): void {
      if (events.length >= FIELD_LOG.maxFixesPerSession) return;
      // A GPS error repeats with every failed reading: note it once until something else happens.
      const last = events[events.length - 1];
      if (kind === 'error' && last?.kind === 'error' && last.text === text) return;
      events.push({ t, kind, text, ...(atM !== undefined ? { atM: Math.round(atM) } : {}) });
    },
    /** Readings so far. */
    get fixCount(): number {
      return fixes.length;
    },
    session(): FieldSession {
      return {
        kind,
        ...(direction ? { direction } : {}),
        startedAt,
        endedAt: Date.now(),
        app,
        fixes: [...fixes],
        events: [...events],
        ...(truncated ? { truncated } : {}),
      };
    },
  };
}

export type SessionLogger = ReturnType<typeof createSessionLogger>;

/**
 * Adds a session to a trip's log, keeping the most recent `maxSessions`. A
 * session already in the log (same kind and start) is replaced: sessions are
 * saved every so often while they run, so a closed tab loses little.
 */
export function withSession(log: FieldLog | undefined, tripId: string, session: FieldSession): FieldLog {
  const others = (log?.sessions ?? []).filter((s) => !(s.kind === session.kind && s.startedAt === session.startedAt));
  const sessions = [...others, session].slice(-FIELD_LOG.maxSessions);
  return { format: FIELD_LOG_FORMAT, tripId, sessions };
}

/** What the exported file carries about the trip, so it can be replayed without the trip itself. */
export interface FieldLogTrip {
  name: string;
  mode?: TravelMode;
  /** The trip's line as guided (snapped where available), A to B. */
  path: LatLng[];
  stops: Pick<Stop, 'label' | 'name' | 'lat' | 'lng'>[];
  /** The way back by road, B to A, if one was planned. */
  wayBack?: LatLng[];
}

export interface FieldLogFile extends FieldLog {
  exportedAt: number;
  trip: FieldLogTrip;
}

/** The exported file's text. */
export function fieldLogFile(log: FieldLog, trip: FieldLogTrip, now: number = Date.now()): string {
  const point = (p: LatLng) => ({ lat: round(p.lat, 6), lng: round(p.lng, 6) });
  const file: FieldLogFile = {
    ...log,
    exportedAt: now,
    trip: {
      ...trip,
      path: trip.path.map(point),
      stops: trip.stops.map((s) => ({ label: s.label, name: s.name, ...point(s) })),
      ...(trip.wayBack ? { wayBack: trip.wayBack.map(point) } : {}),
    },
  };
  return JSON.stringify(file);
}

/** Reads an exported file; throws a readable error if it isn't one. */
export function parseFieldLogFile(text: string): FieldLogFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This is not a Trailback field-test log (not JSON).');
  }
  const file = data as Partial<FieldLogFile>;
  if (file.format !== FIELD_LOG_FORMAT || !Array.isArray(file.sessions) || !file.trip) {
    throw new Error('This is not a Trailback field-test log.');
  }
  return file as FieldLogFile;
}

/** A logged reading as a Fix again, for replaying. */
export function toFix(entry: LoggedFix): Fix {
  return {
    lat: entry.lat,
    lng: entry.lng,
    accuracy: entry.acc,
    timestamp: entry.t,
    ...(entry.spd !== undefined ? { speed: entry.spd } : {}),
    ...(entry.hdg !== undefined ? { heading: entry.hdg } : {}),
  };
}

/** One line per session for the trip menu, e.g. "Way back · 17 Dec 17:39 · 412 readings". */
export function sessionSummary(session: FieldSession): string {
  const what = session.kind === 'record' ? 'Recording' : session.direction === 'forward' ? 'Guided forward' : 'Way back';
  const minutes = Math.max(1, Math.round((session.endedAt - session.startedAt) / 60_000));
  return `${what}, ${minutes} min, ${session.fixes.length} readings`;
}
