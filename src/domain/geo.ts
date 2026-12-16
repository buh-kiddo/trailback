import type { LatLng } from './types.ts';

const EARTH_RADIUS_M = 6_371_000;
const DEG = Math.PI / 180;

/** Great-circle distance in metres (haversine formula). */
export function distanceM(a: LatLng, b: LatLng): number {
  const dLat = (b.lat - a.lat) * DEG;
  const dLng = (b.lng - a.lng) * DEG;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial bearing from `a` to `b`, in degrees clockwise from north (0–360). */
export function bearingDeg(a: LatLng, b: LatLng): number {
  const y = Math.sin((b.lng - a.lng) * DEG) * Math.cos(b.lat * DEG);
  const x =
    Math.cos(a.lat * DEG) * Math.sin(b.lat * DEG) -
    Math.sin(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.cos((b.lng - a.lng) * DEG);
  return (Math.atan2(y, x) / DEG + 360) % 360;
}

/** Signed difference `to - from` folded into the range (-180, 180]. Positive = clockwise (right). */
export function angleDelta(from: number, to: number): number {
  const d = (((to - from) % 360) + 540) % 360 - 180;
  return d === -180 ? 180 : d;
}

/** Linear interpolation between two coordinates. Accurate enough for the short segments we use. */
export function interpolate(a: LatLng, b: LatLng, fraction: number): LatLng {
  return { lat: a.lat + (b.lat - a.lat) * fraction, lng: a.lng + (b.lng - a.lng) * fraction };
}

export interface SegmentProjection {
  /** Distance in metres from the point to the closest spot on the segment. */
  distanceM: number;
  /** Position of that closest spot along the segment, 0 (at a) to 1 (at b). */
  fraction: number;
}

/**
 * Closest approach of point `p` to segment a–b.
 * Uses a local flat-earth (equirectangular) projection centred on `p`, which is
 * accurate to well under a metre for segments of a few hundred metres.
 */
export function projectOntoSegment(p: LatLng, a: LatLng, b: LatLng): SegmentProjection {
  const mPerDegLat = EARTH_RADIUS_M * DEG;
  const mPerDegLng = mPerDegLat * Math.cos(p.lat * DEG);
  const ax = (a.lng - p.lng) * mPerDegLng;
  const ay = (a.lat - p.lat) * mPerDegLat;
  const dx = (b.lng - a.lng) * mPerDegLng;
  const dy = (b.lat - a.lat) * mPerDegLat;
  const lengthSq = dx * dx + dy * dy;
  const raw = lengthSq === 0 ? 0 : -(ax * dx + ay * dy) / lengthSq;
  const fraction = Math.max(0, Math.min(1, raw));
  return { distanceM: Math.hypot(ax + fraction * dx, ay + fraction * dy), fraction };
}

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

/** "north", "south-west", ... for a bearing in degrees. */
export function compassName(bearing: number): string {
  const index = Math.round((((bearing % 360) + 360) % 360) / 45) % 8;
  return COMPASS[index] ?? 'north';
}
