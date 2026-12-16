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
}
