import type { Trip } from './types.ts';

const escapeXml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);

/** Serialises a trip as GPX 1.1, readable by Google Earth, Strava, OsmAnd and most GPS tools. */
export function tripToGpx(trip: Trip): string {
  const waypoints = trip.stops
    .map((s) => {
      const desc = s.note ? `<desc>${escapeXml(s.note)}</desc>` : '';
      return `  <wpt lat="${s.lat}" lon="${s.lng}"><name>${escapeXml(`${s.label}: ${s.name}`)}</name>${desc}</wpt>`;
    })
    .join('\n');
  const points = trip.points
    .map((p) => `      <trkpt lat="${p.lat}" lon="${p.lng}"><time>${new Date(p.t).toISOString()}</time></trkpt>`)
    .join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Trailback" xmlns="http://www.topografix.com/GPX/1/1">',
    waypoints,
    `  <trk><name>${escapeXml(trip.name)}</name><trkseg>`,
    points,
    '  </trkseg></trk>',
    '</gpx>',
    '',
  ].join('\n');
}
