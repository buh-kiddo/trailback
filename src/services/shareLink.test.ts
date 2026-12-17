import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createShareLink, sharedDataIn, unpackSharedData } from './shareLink.ts';
import { tripFromSharedPayload } from '../domain/sharedTrip.ts';
import type { Trip } from '../domain/types.ts';

const APP = 'https://buh-kiddo.github.io/trailback/';

/** A long winding drive: 40 km, a point every 10 m, bending all the time. */
function longDrive(): Trip {
  const points = [];
  for (let i = 0; i <= 4000; i++) {
    const t = i / 4000;
    points.push({ lat: -1.28 + t * 0.3 + 0.004 * Math.sin(i / 25), lng: 36.8 + t * 0.15 + 0.004 * Math.cos(i / 31), t: i * 1000, accuracy: 5 });
  }
  return {
    schemaVersion: 1, id: 'd', name: 'Drive to Naivasha', startedAt: 0, endedAt: 1, distanceM: 40_000, points,
    stops: [
      { id: 'a', label: 'A', name: 'Home', lat: points[0]!.lat, lng: points[0]!.lng, t: 0, pointIndex: 0 },
      { id: 'b', label: 'B', name: 'Lake', note: 'Gate on the left', lat: points[4000]!.lat, lng: points[4000]!.lng, t: 1, pointIndex: 4000 },
    ],
  };
}

describe('share links', () => {
  it('pack a long trip into a link short enough for messaging apps, and unpack it', async () => {
    const link = await createShareLink(longDrive(), APP);
    assert.ok(link.startsWith('https://buh-kiddo.github.io/trailback/#trip=z'), link.slice(0, 60));
    assert.ok(link.length <= 6000, `link is ${link.length} characters`);
    const data = sharedDataIn(`Follow my trip: ${link} see you!`);
    assert.ok(data);
    const trip = tripFromSharedPayload(await unpackSharedData(data), 'r', 0);
    assert.equal(trip.name, 'Drive to Naivasha');
    assert.equal(trip.stops[1]?.note, 'Gate on the left');
    assert.ok(trip.points.length > 100, `the winding path keeps its shape (${trip.points.length} points)`);
  });

  it('reports a damaged link', async () => {
    const link = await createShareLink(longDrive(), APP);
    const cut = sharedDataIn(link)!.slice(0, 200);
    await assert.rejects(() => unpackSharedData(cut), /cut short/);
    assert.equal(sharedDataIn('https://example.com/no-trip-here'), null);
  });
});
