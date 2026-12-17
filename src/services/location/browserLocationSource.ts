import type { LocationError, LocationSource } from './LocationSource.ts';

const OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  maximumAge: 0,
  timeout: 20_000,
};

/** Live GPS through the browser Geolocation API. */
export const browserLocationSource: LocationSource = {
  start({ onFix, onError }) {
    if (!window.isSecureContext) {
      onError({
        kind: 'insecure-context',
        message: 'Phones only share location with pages opened over https://. Open the app from its https link.',
      });
      return () => {};
    }
    if (!('geolocation' in navigator)) {
      onError({ kind: 'unsupported', message: 'This browser does not provide location to web pages.' });
      return () => {};
    }

    const id = navigator.geolocation.watchPosition(
      (pos) =>
        onFix({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          timestamp: pos.timestamp || Date.now(),
          // null when unknown (and heading is NaN when standing still).
          ...(pos.coords.speed !== null ? { speed: pos.coords.speed } : {}),
          ...(pos.coords.heading !== null && !Number.isNaN(pos.coords.heading) ? { heading: pos.coords.heading } : {}),
        }),
      (err) => onError(toLocationError(err)),
      OPTIONS,
    );
    return () => navigator.geolocation.clearWatch(id);
  },
};

function toLocationError(err: GeolocationPositionError): LocationError {
  switch (err.code) {
    case err.PERMISSION_DENIED:
      return {
        kind: 'permission-denied',
        message: 'Location is blocked for this site. Allow it in your browser settings and try again.',
      };
    case err.TIMEOUT:
      return { kind: 'timeout', message: 'Still searching for GPS. Move somewhere with a clearer view of the sky.' };
    default:
      return { kind: 'unavailable', message: 'Location is not available right now.' };
  }
}
