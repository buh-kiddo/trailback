import { useCallback, useEffect, useRef, useState } from 'react';
import type { Fix } from '../domain/types.ts';
import type { LocationError, LocationSource } from '../services/location/LocationSource.ts';

/**
 * Shows the user's position on the home screen without recording anything.
 * Tapping "Turn on GPS" also triggers the browser's permission prompt, so it is
 * granted before the user starts a trip.
 */
export function useLocationPreview(source: LocationSource) {
  const [active, setActive] = useState(false);
  const [fix, setFix] = useState<Fix | null>(null);
  const [error, setError] = useState<LocationError | null>(null);
  const stopRef = useRef<(() => void) | null>(null);

  const stop = useCallback(() => {
    stopRef.current?.();
    stopRef.current = null;
    setActive(false);
  }, []);

  useEffect(() => stop, [stop]);

  const start = useCallback(
    (onError?: (error: LocationError) => void) => {
      stopRef.current?.();
      setActive(true);
      setError(null);
      stopRef.current = source.start({
        onFix: (f) => {
          setFix(f);
          setError(null);
        },
        onError: (e) => {
          setError(e);
          // A blocked permission will not fix itself; stop asking.
          if (e.kind !== 'timeout') {
            stopRef.current?.();
            stopRef.current = null;
            setActive(false);
          }
          onError?.(e);
        },
      });
    },
    [source],
  );

  return { active, fix, error, start, stop };
}
