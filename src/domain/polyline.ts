import type { LatLng } from './types.ts';

/**
 * The "encoded polyline" format (as used by Google Maps and OSRM): each
 * coordinate is stored as the difference from the previous one, at 5 decimal
 * places (about 1 m), packed into printable characters. A typical point takes
 * 4–8 characters instead of ~20 in JSON.
 */

function encodeNumber(value: number): string {
  let v = value < 0 ? ~(value << 1) : value << 1;
  let out = '';
  while (v >= 0x20) {
    out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
    v >>= 5;
  }
  return out + String.fromCharCode(v + 63);
}

export function encodePolyline(points: readonly LatLng[]): string {
  let lat = 0;
  let lng = 0;
  let out = '';
  for (const p of points) {
    const nextLat = Math.round(p.lat * 1e5);
    const nextLng = Math.round(p.lng * 1e5);
    out += encodeNumber(nextLat - lat) + encodeNumber(nextLng - lng);
    lat = nextLat;
    lng = nextLng;
  }
  return out;
}

/** Decodes a polyline. Throws on malformed input rather than returning nonsense. */
export function decodePolyline(text: string): LatLng[] {
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const next = (): number => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      if (index >= text.length) throw new Error('Polyline ends in the middle of a number');
      byte = text.charCodeAt(index++) - 63;
      if (byte < 0 || byte > 63) throw new Error('Polyline contains an invalid character');
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && shift < 35);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < text.length) {
    lat += next();
    lng += next();
    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}
