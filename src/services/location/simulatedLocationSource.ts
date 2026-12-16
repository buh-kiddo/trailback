import type { LatLng } from '../../domain/types.ts';
import type { LocationSource } from './LocationSource.ts';

/**
 * Replays a list of coordinates as if they came from GPS, one every `intervalMs`.
 * Used by demo mode to show recording and the way back without travelling.
 */
export function createSimulatedLocationSource(path: readonly LatLng[], intervalMs = 120): LocationSource {
  return {
    start({ onFix, onEnd }) {
      let index = 0;
      // Simulated timestamps advance ~4 s per point so speeds look like a brisk walk.
      const t0 = Date.now();
      const timer = window.setInterval(() => {
        const p = path[index];
        if (!p) {
          window.clearInterval(timer);
          onEnd?.();
          return;
        }
        onFix({ lat: p.lat, lng: p.lng, accuracy: 5, timestamp: t0 + index * 4000 });
        index += 1;
      }, intervalMs);
      return () => window.clearInterval(timer);
    },
  };
}
