import { useCallback, useEffect, useState } from 'react';
import { tripFromSharedPayload } from '../domain/sharedTrip.ts';
import type { Trip } from '../domain/types.ts';
import { newId } from '../services/device.ts';
import { sharedDataIn, unpackSharedData } from '../services/shareLink.ts';

/**
 * Trips arriving by share link: opened from a link (the address's #trip=…)
 * or pasted. `incoming` holds one until the app offers it to the user.
 */
export function useIncomingTrips(notify: (message: string) => void) {
  const [incoming, setIncoming] = useState<Trip | null>(null);

  /** Reads a share link (or a message containing one) and offers the trip. */
  const receiveShared = useCallback(
    async (text: string) => {
      const data = sharedDataIn(text);
      if (!data) return false;
      try {
        setIncoming(tripFromSharedPayload(await unpackSharedData(data), newId(), Date.now()));
      } catch (e) {
        notify(e instanceof Error ? e.message : 'That link could not be read.');
      }
      return true;
    },
    [notify],
  );

  // Opened from a share link: read the trip, then take it out of the address bar so a reload doesn't offer it again.
  useEffect(() => {
    const check = () => {
      if (!sharedDataIn(location.hash)) return;
      void receiveShared(location.hash);
      history.replaceState(null, '', location.pathname + location.search);
    };
    check();
    window.addEventListener('hashchange', check);
    return () => window.removeEventListener('hashchange', check);
  }, [receiveShared]);

  return { incoming, setIncoming, receiveShared };
}
