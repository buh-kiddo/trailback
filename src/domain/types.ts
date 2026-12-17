import type { StreetRun } from './streets.ts';

/** A geographic coordinate in decimal degrees (WGS-84). */
export interface LatLng {
  lat: number;
  lng: number;
}

/** A raw reading from a location source (GPS or simulator). */
export interface Fix extends LatLng {
  /** Horizontal accuracy radius in metres (68% confidence, as reported by the device). */
  accuracy: number;
  /** Epoch milliseconds. */
  timestamp: number;
  /** Speed (m/s) and heading (degrees from north) when the phone reports them; used only in field-test logs. */
  speed?: number;
  heading?: number;
}

/** A point kept in a recorded track. */
export interface TrackPoint extends LatLng {
  t: number;
  accuracy: number;
}

/** A named place the user marked while recording (A, B, C, ...). */
export interface Stop extends LatLng {
  id: string;
  /** Short map label, e.g. "A". */
  label: string;
  /** Name the user gave, e.g. "Office". Defaults to the label. */
  name: string;
  t: number;
  /** Index into `Trip.points` of the point the stop was attached to. */
  pointIndex: number;
  /** Added in v0.6: a reminder for the way back, e.g. "Blue gate, turn after the kiosk". */
  note?: string;
  /** Added in v0.6: id of a photo in the photo store (photos are kept out of the trip data). */
  photoId?: string;
}

/** What the user can describe about a stop. */
export interface StopDetails {
  name?: string;
  note?: string;
  photoId?: string;
}

/** How the trip was travelled. Picks the road network used to snap the track. */
export type TravelMode = 'walk' | 'ride' | 'drive';

/** The recorded track matched onto real roads and paths ("snapped"). */
export interface MatchedRoute {
  path: LatLng[];
  mode: TravelMode;
  /** Service that did the matching, for attribution. */
  provider: string;
  matchedAt: number;
  /** Share of the track (0–1) that could be matched; the rest keeps the raw GPS line. */
  coverage: number;
  /** Added in v0.9: street names along `path` (missing on trips snapped by earlier versions). */
  streets?: StreetRun[];
  /** Added in v0.11: how many GPS gaps were joined by road (a routed path) instead of a straight line. */
  filledGaps?: number;
}

/**
 * Added in v0.11: the legal way back for Drive and Ride, planned by a routing
 * service from the last stop to the first (see domain/legalReturn.ts). Stored
 * with the trip, so it also works offline.
 */
export interface WayBack {
  /** From the last stop to the first, in travel order. */
  path: LatLng[];
  streets?: StreetRun[];
  mode: TravelMode;
  provider: string;
  plannedAt: number;
  /** Checkpoints on the outbound roads the plan kept to (0 = plain best route). */
  checkpoints: number;
  /** Planning rules it was made with (`LEGAL_RETURN.rules`); missing = 1. Older plans can be redone. */
  rules?: number;
  /**
   * The plain shortest route from B to A, when it is meaningfully shorter than
   * `path` (which keeps to the roads used on the way out). The user picks one.
   */
  shortest?: { path: LatLng[]; streets?: StreetRun[] };
}

/** A finished, saved recording. */
export interface Trip {
  schemaVersion: 1;
  id: string;
  name: string;
  startedAt: number;
  endedAt: number;
  distanceM: number;
  points: TrackPoint[];
  stops: Stop[];
  /** Added in v0.3. Optional so trips saved by earlier versions still load. */
  travelMode?: TravelMode;
  matched?: MatchedRoute;
  /** The user chose to follow the raw GPS line even though a snapped one exists. */
  useRawPath?: boolean;
  /** Added in v0.8: set when the trip came from someone else (a share link or a GPX file), with when it arrived. */
  receivedAt?: number;
  /** Added in v0.11: the legal way back by road, for Drive and Ride. */
  wayBack?: WayBack;
  /** The user chose to retrace the recorded line exactly even though a way back by road exists. */
  retraceExactly?: boolean;
  /** Added in v0.12: the user chose the shortest way back (`wayBack.shortest`) over the same roads. */
  wayBackShortest?: boolean;
}

/** The line the app draws and guides along: the snapped route when there is one, else the raw GPS track. */
export function tripPath(trip: Trip): LatLng[] {
  if (trip.matched && !trip.useRawPath && trip.matched.path.length > 1) return trip.matched.path;
  return trip.points;
}
