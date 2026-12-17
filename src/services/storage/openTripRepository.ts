import type { Recording } from '../../domain/recorder.ts';
import type { Trip } from '../../domain/types.ts';
import { createCachedTripRepository, type TripBackend } from './cachedTripRepository.ts';
import { STORES, transact } from './idb.ts';
import {
  browserStorage,
  createTripRepository,
  DRAFT_KEY,
  isTrip,
  TRIPS_KEY,
  type KeyValueStore,
  type TripRepository,
} from './tripRepository.ts';

const DRAFT_ID = 'draft';

/** TripBackend on IndexedDB: one record per trip, so saving one trip doesn't rewrite them all. */
const indexedDbBackend: TripBackend = {
  async putTrips(trips) {
    await transact(STORES.trips, 'readwrite', (store) => {
      for (const t of trips) store.put(t, t.id);
    });
  },
  async deleteTrip(id) {
    await transact(STORES.trips, 'readwrite', (store) => store.delete(id));
  },
  async putDraft(draft) {
    await transact(STORES.state, 'readwrite', (store) => {
      if (draft) store.put(draft, DRAFT_ID);
      else store.delete(DRAFT_ID);
    });
  },
};

async function readAll(): Promise<{ trips: Trip[]; draft: Recording | null }> {
  const [rawTrips, rawDraft] = await Promise.all([
    transact(STORES.trips, 'readonly', (store) => store.getAll() as IDBRequest<unknown[]>),
    transact(STORES.state, 'readonly', (store) => store.get(DRAFT_ID) as IDBRequest<unknown>),
  ]);
  const draft = rawDraft as Recording | undefined;
  return {
    trips: (rawTrips ?? []).filter(isTrip),
    draft: draft && Array.isArray(draft.points) && Array.isArray(draft.stops) ? draft : null,
  };
}

/**
 * Opens trip storage at start-up.
 *
 * Normally IndexedDB (ADR 0012). The first time, trips and any unfinished
 * recording saved by earlier versions in localStorage are copied across;
 * only once that copy has been committed are they removed from localStorage,
 * freeing its limited space. If IndexedDB can't be used, the app keeps
 * working on localStorage as before.
 */
export async function openTripRepository(legacy: KeyValueStore = browserStorage()): Promise<TripRepository> {
  let stored: { trips: Trip[]; draft: Recording | null };
  try {
    stored = await readAll();
  } catch {
    return createTripRepository(legacy);
  }

  const old = createTripRepository(legacy);
  const oldTrips = old.list();
  const oldDraft = old.loadDraft();
  if (oldTrips.length || oldDraft) {
    try {
      const known = new Set(stored.trips.map((t) => t.id));
      const missing = oldTrips.filter((t) => !known.has(t.id));
      if (missing.length) await indexedDbBackend.putTrips(missing);
      if (oldDraft && !stored.draft) await indexedDbBackend.putDraft(oldDraft);
      stored = { trips: [...stored.trips, ...missing], draft: stored.draft ?? oldDraft };
      legacy.removeItem(TRIPS_KEY);
      legacy.removeItem(DRAFT_KEY);
    } catch {
      // Couldn't copy: leave everything where it was and carry on with localStorage.
      return old;
    }
  }

  // Ask the browser not to clear our storage when the phone runs low on space.
  void navigator.storage?.persist?.().catch(() => false);
  return createCachedTripRepository(stored, indexedDbBackend);
}
