import type { Recording } from '../../domain/recorder.ts';
import type { Trip } from '../../domain/types.ts';
import { isTrip, type TripRepository } from './tripRepository.ts';

/** Where trips really live. Asynchronous, like IndexedDB. */
export interface TripBackend {
  putTrips(trips: readonly Trip[]): Promise<void>;
  deleteTrip(id: string): Promise<void>;
  /** Saves the recording draft, or with null deletes it. */
  putDraft(draft: Recording | null): Promise<void>;
}

export interface CachedTripRepository extends TripRepository {
  /** Resolves when every save so far has reached the backend (for tests and before closing). */
  flush(): Promise<void>;
}

const SAVE_FAILED = 'Could not save on this phone. Storage may be full: free some space, or delete old trips.';

/**
 * A TripRepository that answers from memory and saves to an asynchronous
 * backend in the background.
 *
 * The UI was built against a synchronous repository (localStorage), and
 * reading trips should stay instant. So all trips are loaded once at start-up;
 * after that, reads come from memory and every change is queued to the backend
 * in order. Draft saves (one per GPS point while recording) are coalesced: if
 * several arrive while a write is in flight, only the newest is written.
 * Failed writes are reported through `onError`.
 */
export function createCachedTripRepository(
  initial: { trips: readonly Trip[]; draft: Recording | null },
  backend: TripBackend,
): CachedTripRepository {
  const trips = new Map(initial.trips.map((t) => [t.id, t]));
  let draft = initial.draft;
  let draftQueued = false;
  let queue: Promise<void> = Promise.resolve();
  const listeners = new Set<(message: string) => void>();

  const enqueue = (write: () => Promise<void>) => {
    queue = queue.then(write).catch(() => {
      for (const listener of listeners) listener(SAVE_FAILED);
    });
  };
  const queueDraft = () => {
    if (draftQueued) return; // the queued write will pick up the newest draft
    draftQueued = true;
    enqueue(() => {
      draftQueued = false;
      return backend.putDraft(draft);
    });
  };
  const list = () => [...trips.values()].sort((a, b) => b.startedAt - a.startedAt);

  return {
    list,
    save(trip) {
      trips.set(trip.id, trip);
      enqueue(() => backend.putTrips([trip]));
    },
    remove(id) {
      trips.delete(id);
      enqueue(() => backend.deleteTrip(id));
    },
    importTrips(candidates) {
      if (!Array.isArray(candidates)) return 0;
      const added = candidates.filter(isTrip).filter((t) => !trips.has(t.id));
      for (const t of added) trips.set(t.id, t);
      if (added.length) enqueue(() => backend.putTrips(added));
      return added.length;
    },
    saveDraft(recording) {
      draft = recording;
      queueDraft();
    },
    loadDraft() {
      return draft;
    },
    clearDraft() {
      draft = null;
      queueDraft();
    },
    onError(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    flush() {
      return queue;
    },
  };
}
