import { distanceM } from './geo.ts';
import { decodePolyline, encodePolyline } from './polyline.ts';
import { stopLabel } from './recorder.ts';
import { nearestPointIndex, simplify } from './route.ts';
import { reverseStreets } from './streets.ts';
import { cleanPath } from './tripEdit.ts';
import { tripPath, type LatLng, type Stop, type TravelMode, type Trip } from './types.ts';

/**
 * What travels inside a share link. Deliberately small: the path the trip
 * follows (simplified and polyline-encoded), the stops with their names and
 * notes, and the travel mode. Not included: timings, raw GPS, photos.
 */
export interface SharedTripPayload {
  v: 1;
  name: string;
  mode?: TravelMode;
  /** Encoded polyline of the path, start to end. */
  path: string;
  stops: { label: string; name: string; note?: string; lat: number; lng: number }[];
}

export const SHARE_LIMITS = { nameChars: 60, stopNameChars: 40, noteChars: 200, maxStops: 60, maxPoints: 20_000 } as const;

const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

export function toSharedPayload(trip: Trip, toleranceM: number): SharedTripPayload {
  return {
    v: 1,
    name: trip.name,
    ...(trip.travelMode ? { mode: trip.travelMode } : {}),
    path: encodePolyline(simplify(cleanPath(tripPath(trip)), toleranceM)),
    stops: trip.stops.map((s) => ({
      label: s.label,
      name: s.name,
      ...(s.note ? { note: s.note } : {}),
      lat: round5(s.lat),
      lng: round5(s.lng),
    })),
  };
}

/** A stop as described by a share link or a GPX file, before it is placed on the path. */
export interface IncomingStop extends LatLng {
  label?: string;
  name?: string;
  note?: string;
}

const MODES: readonly TravelMode[] = ['walk', 'ride', 'drive'];
const isCoordinate = (p: LatLng) =>
  Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
const text = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;

/**
 * Turns a path and stops from someone else into a saved trip. The input is
 * untrusted (it came from a link or a file), so everything is checked and
 * trimmed: coordinates must be valid, texts are cut to length, counts are
 * capped. Stops are placed in path order and relabelled A, B, C… unless they
 * carry labels. Without any stops, the start and end become A and B.
 */
export function tripFromPath(input: {
  id: string;
  name: string;
  now: number;
  path: readonly LatLng[];
  stops: readonly IncomingStop[];
  mode?: TravelMode;
  /** Times for the path points (ms), when known (GPX). */
  times?: readonly (number | undefined)[];
}): Trip {
  const path = input.path.filter(isCoordinate).slice(0, SHARE_LIMITS.maxPoints);
  if (path.length < 2) throw new Error('The shared trip has no usable path.');

  const points = path.map((p, i) => ({ lat: p.lat, lng: p.lng, t: input.times?.[i] ?? input.now + i, accuracy: 5 }));
  let distance = 0;
  for (let i = 1; i < path.length; i++) distance += distanceM(path[i - 1]!, path[i]!);

  const incoming: IncomingStop[] = input.stops.filter(isCoordinate).slice(0, SHARE_LIMITS.maxStops);
  if (incoming.length === 0) incoming.push(path[0]!, path[path.length - 1]!);
  const placed = incoming
    .map((s) => ({ ...s, index: nearestPointIndex(path, s) }))
    .sort((a, b) => a.index - b.index);
  const keepLabels = placed.every((s) => text(s.label, 4));
  const stops: Stop[] = placed.map((s, i) => {
    const label = keepLabels ? text(s.label, 4)! : stopLabel(i);
    const note = text(s.note, SHARE_LIMITS.noteChars);
    return {
      id: `${input.id}-s${i}`,
      label,
      name: text(s.name, SHARE_LIMITS.stopNameChars) ?? `Stop ${label}`,
      lat: s.lat,
      lng: s.lng,
      t: points[s.index]!.t,
      pointIndex: s.index,
      ...(note ? { note } : {}),
    };
  });

  return {
    schemaVersion: 1,
    id: input.id,
    name: text(input.name, SHARE_LIMITS.nameChars) ?? 'Shared trip',
    startedAt: input.now,
    endedAt: input.now,
    distanceM: Math.round(distance),
    points,
    stops,
    ...(input.mode && MODES.includes(input.mode) ? { travelMode: input.mode } : {}),
    receivedAt: input.now,
  };
}

/** Reads a decoded share-link payload. Throws with a readable message if it isn't one. */
export function tripFromSharedPayload(data: unknown, id: string, now: number): Trip {
  const d = data as Partial<SharedTripPayload> | null;
  if (!d || typeof d !== 'object' || d.v !== 1 || typeof d.path !== 'string' || !Array.isArray(d.stops)) {
    throw new Error('This link is not a Trailback trip, or it was cut short.');
  }
  let path: LatLng[];
  try {
    path = decodePolyline(d.path);
  } catch {
    throw new Error('This link was cut short. Ask for it to be sent again.');
  }
  // Read each stop as unknown data: only numbers for the position; tripFromPath checks the texts.
  const stops: IncomingStop[] = (d.stops as unknown[]).flatMap((raw) => {
    const s = raw as Partial<Record<'lat' | 'lng' | 'label' | 'name' | 'note', unknown>> | null;
    if (!s || typeof s !== 'object' || typeof s.lat !== 'number' || typeof s.lng !== 'number') return [];
    const asText = (v: unknown) => (typeof v === 'string' ? v : undefined);
    return [{ lat: s.lat, lng: s.lng, label: asText(s.label), name: asText(s.name), note: asText(s.note) }];
  });
  return tripFromPath({ id, now, name: typeof d.name === 'string' ? d.name : '', path, stops, ...(d.mode ? { mode: d.mode } : {}) });
}

/** The same trip, travelled the other way: used to follow a trip from its start (A → D). */
export function reversedTrip(trip: Trip): Trip {
  const last = trip.points.length - 1;
  // The way back by road belongs to the original direction only.
  const rest: Trip = { ...trip };
  delete rest.wayBack;
  return {
    ...rest,
    points: [...trip.points].reverse(),
    ...(trip.matched
      ? {
          matched: {
            ...trip.matched,
            path: [...trip.matched.path].reverse(),
            ...(trip.matched.streets ? { streets: reverseStreets(trip.matched.streets, trip.matched.path.length) } : {}),
          },
        }
      : {}),
    stops: [...trip.stops].reverse().map((s) => ({ ...s, pointIndex: last - s.pointIndex })),
  };
}
