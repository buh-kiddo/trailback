import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { reversedTrip, toSharedPayload, tripFromSharedPayload } from './sharedTrip.ts';
import { gpxToTrip, tripToGpx } from './gpx.ts';
import { buildRoute } from './returnRoute.ts';
import { addFix, finishRecording, markStop, startRecording } from './recorder.ts';
import type { Fix, LatLng, Trip } from './types.ts';

const M = 111_320;
const ORIGIN = { lat: -1.2864, lng: 36.8172 };
const offset = (east: number, north: number): LatLng => ({ lat: ORIGIN.lat + north / M, lng: ORIGIN.lng + east / M });
const asFix = (p: LatLng, s: number): Fix => ({ ...p, accuracy: 5, timestamp: s * 1000 });

/** A → 200 m east → B "Shop" (with a note) → 200 m north → C. */
function lTrip(): Trip {
  let rec = startRecording(0);
  let s = 0;
  for (let e = 0; e <= 200; e += 10) rec = addFix(rec, asFix(offset(e, 0), (s += 2))).recording;
  rec = markStop(rec, { name: 'Shop', note: 'Blue gate' }, s * 1000);
  for (let n = 10; n <= 200; n += 10) rec = addFix(rec, asFix(offset(200, n), (s += 2))).recording;
  return { ...finishRecording(rec, 'L walk', s * 1000, 'trip-l'), travelMode: 'walk' };
}

describe('share payload', () => {
  it('round-trips the path, stops, notes and mode, and marks the trip as received', () => {
    const original = lTrip();
    const payload = JSON.parse(JSON.stringify(toSharedPayload(original, 3)));
    assert.ok(payload.path.length < 40, `straight legs are simplified: ${payload.path}`);
    const received = tripFromSharedPayload(payload, 'new-id', 5000);
    assert.equal(received.id, 'new-id');
    assert.equal(received.name, 'L walk');
    assert.equal(received.travelMode, 'walk');
    assert.equal(received.receivedAt, 5000);
    assert.deepEqual(received.stops.map((s) => [s.label, s.name, s.note]), [
      ['A', 'A', undefined],
      ['B', 'Shop', 'Blue gate'],
      ['C', 'C', undefined],
    ]);
    assert.ok(Math.abs(received.distanceM - original.distanceM) < 5);
  });

  it('rejects things that are not a trip, and trims oversized text', () => {
    assert.throws(() => tripFromSharedPayload({ hello: 1 }, 'x', 0), /not a Trailback trip/);
    assert.throws(() => tripFromSharedPayload({ v: 1, name: 'x', path: '_p~iF~ps|U_', stops: [] }, 'x', 0), /cut short/);
    const payload = toSharedPayload(lTrip(), 3);
    payload.name = 'n'.repeat(500);
    payload.stops[1]!.note = 'x'.repeat(5000);
    const t = tripFromSharedPayload(payload, 'x', 0);
    assert.equal(t.name.length, 60);
    assert.equal(t.stops[1]!.note!.length, 200);
  });

  it('gives a trip without stops a start and an end', () => {
    const payload = { ...toSharedPayload(lTrip(), 3), stops: [] };
    assert.deepEqual(tripFromSharedPayload(payload, 'x', 0).stops.map((s) => s.label), ['A', 'B']);
  });
});

describe('following a trip forward', () => {
  it('starts at A and ends at the last stop, passing B on the way', () => {
    const trip = lTrip();
    const route = buildRoute(trip, 'forward');
    assert.equal(route.direction, 'forward');
    assert.equal(route.destination.label, 'C');
    assert.deepEqual(route.stops.map((s) => s.name), ['Shop']);
    assert.ok(Math.abs(route.path[0]!.lat - ORIGIN.lat) < 1e-5 && Math.abs(route.path[0]!.lng - ORIGIN.lng) < 1e-5, 'starts at A');
    assert.equal(route.turns[0]?.side, 'left', 'east then north is a left turn');
  });

  it('reversing twice gives the original trip', () => {
    const trip = lTrip();
    assert.deepEqual(reversedTrip(reversedTrip(trip)), trip);
  });
});

describe('gpxToTrip', () => {
  it('reads back a Trailback GPX file with labels and notes', () => {
    const trip = gpxToTrip(tripToGpx(lTrip()), 'g', 1, 'file');
    assert.equal(trip.name, 'L walk');
    assert.deepEqual(trip.stops.map((s) => `${s.label}:${s.name}:${s.note ?? ''}`), ['A:A:', 'B:Shop:Blue gate', 'C:C:']);
    assert.equal(trip.points[0]!.t, 2000, 'times are kept');
  });

  it('reads another app’s file: route points, a far-away waypoint ignored, escaped text', () => {
    const gpx = `<?xml version="1.0"?><gpx><metadata><name>Hike &amp; picnic</name></metadata>
      <wpt lat="${ORIGIN.lat}" lon="${ORIGIN.lng}"><name>Car park</name></wpt>
      <wpt lat="10" lon="10"><name>Somewhere else</name></wpt>
      <rte><rtept lon="${ORIGIN.lng}" lat="${ORIGIN.lat}"/><rtept lat="${offset(0, 300).lat}" lon="${ORIGIN.lng}"/></rte></gpx>`;
    const trip = gpxToTrip(gpx, 'g', 1, 'file');
    assert.equal(trip.name, 'Hike & picnic');
    assert.equal(trip.points.length, 2);
    assert.deepEqual(trip.stops.map((s) => `${s.label}:${s.name}`), ['A:Car park']);
    assert.equal(trip.receivedAt, 1);
  });

  it('refuses a file with no track', () => {
    assert.throws(() => gpxToTrip('<gpx><wpt lat="1" lon="1"/></gpx>', 'g', 1, 'f'), /no track/);
  });
});
