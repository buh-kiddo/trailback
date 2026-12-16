import type { Fix } from '../../domain/types.ts';

export type LocationErrorKind = 'unsupported' | 'insecure-context' | 'permission-denied' | 'unavailable' | 'timeout';

export interface LocationError {
  kind: LocationErrorKind;
  message: string;
}

export interface LocationHandlers {
  onFix: (fix: Fix) => void;
  onError: (error: LocationError) => void;
  /** Called by finite sources (the simulator) when they run out of points. */
  onEnd?: () => void;
}

/**
 * Anything that produces position fixes. The app never calls
 * `navigator.geolocation` directly, so the browser source can be swapped for a
 * simulator (demo mode, tests) or a native background-location plugin later.
 */
export interface LocationSource {
  /** Starts producing fixes. Returns a function that stops the source. */
  start(handlers: LocationHandlers): () => void;
}
