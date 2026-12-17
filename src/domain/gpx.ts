import { tripFromPath, type IncomingStop } from './sharedTrip.ts';
import type { LatLng, Trip } from './types.ts';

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

const unescapeXml = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d{1,7});/g, (_, n: string) => (Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : ''))
    .replace(/&amp;/g, '&');

const attr = (tag: string, name: string): number => {
  const m = new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`).exec(tag);
  return m ? Number(m[1]) : NaN;
};
const child = (body: string, name: string): string | undefined => {
  const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(body);
  return m ? unescapeXml(m[1]!).trim() : undefined;
};

/**
 * Reads a GPX file (from Trailback or another app: Strava, OsmAnd, Google
 * Earth…) into a trip. Track points make the path (route points if there is no
 * track); waypoints near the path become stops. Trailback's own waypoint names
 * ("B: Shop") keep their labels.
 */
export function gpxToTrip(gpx: string, id: string, now: number, fallbackName: string): Trip {
  const path: LatLng[] = [];
  const times: (number | undefined)[] = [];
  const read = (tagName: string) => {
    const re = new RegExp(`<${tagName}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${tagName}>)`, 'g');
    for (const m of gpx.matchAll(re)) {
      const p = { lat: attr(m[1]!, 'lat'), lng: attr(m[1]!, 'lon') };
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
      path.push(p);
      const time = m[2] ? Date.parse(child(m[2], 'time') ?? '') : NaN;
      times.push(Number.isFinite(time) ? time : undefined);
    }
  };
  read('trkpt');
  if (path.length < 2) read('rtept');
  if (path.length < 2) throw new Error('This GPX file has no track to follow.');

  const stops: IncomingStop[] = [];
  for (const m of gpx.matchAll(/<wpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/wpt>)/g)) {
    const lat = attr(m[1]!, 'lat');
    const lng = attr(m[1]!, 'lon');
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const rawName = m[2] ? child(m[2], 'name') : undefined;
    const own = rawName ? /^([A-Z]\d{0,2}): (.+)$/.exec(rawName) : null;
    stops.push({
      lat,
      lng,
      ...(own ? { label: own[1]!, name: own[2]! } : rawName ? { name: rawName } : {}),
      ...(m[2] && child(m[2], 'desc') ? { note: child(m[2], 'desc')! } : {}),
    });
  }
  // Waypoints far from the track (other places saved in the same file) are not stops on it.
  const near = stops.filter((s) => path.some((p) => Math.abs(p.lat - s.lat) < 0.002 && Math.abs(p.lng - s.lng) < 0.002));

  const section = (tag: string) => {
    const m = new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}>`).exec(gpx);
    return m ? m[0] : '';
  };
  // The track's own name, else the file's (in <metadata>), else the file name. Not a waypoint's name.
  const trackHead = section('trk').split(/<trkseg/)[0] ?? '';
  const name = child(trackHead, 'name') ?? child(section('metadata'), 'name') ?? fallbackName;
  return tripFromPath({ id, now, name, path, stops: near, times });
}
