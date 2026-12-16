import type { Recording } from '../../domain/recorder.ts';
import type { Trip } from '../../domain/types.ts';

/** The subset of the Web Storage API we use; lets tests pass an in-memory map. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Persistence for trips and the in-progress recording draft.
 * All callers go through this interface, so the backing store (localStorage
 * today, IndexedDB or a native database later) can change without touching the UI.
 */
export interface TripRepository {
  list(): Trip[];
  save(trip: Trip): void;
  remove(id: string): void;
  /** Merges trips from a backup, skipping ids that already exist. Returns how many were added. */
  importTrips(candidates: unknown): number;
  saveDraft(recording: Recording): void;
  loadDraft(): Recording | null;
  clearDraft(): void;
}

export class StorageError extends Error {}

const TRIPS_KEY = 'trailback.trips.v1';
const DRAFT_KEY = 'trailback.draft.v1';

export function createTripRepository(store: KeyValueStore): TripRepository {
  const read = <T>(key: string, fallback: T): T => {
    try {
      const raw = store.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  };
  const write = (key: string, value: unknown) => {
    try {
      store.setItem(key, JSON.stringify(value));
    } catch (cause) {
      throw new StorageError('Could not save on this device — storage may be full or blocked.', { cause });
    }
  };

  const list = (): Trip[] => read<unknown[]>(TRIPS_KEY, []).filter(isTrip).sort((a, b) => b.startedAt - a.startedAt);

  return {
    list,
    save(trip) {
      write(TRIPS_KEY, [trip, ...list().filter((t) => t.id !== trip.id)]);
    },
    remove(id) {
      write(TRIPS_KEY, list().filter((t) => t.id !== id));
    },
    importTrips(candidates) {
      if (!Array.isArray(candidates)) return 0;
      const existing = list();
      const ids = new Set(existing.map((t) => t.id));
      const added = candidates.filter(isTrip).filter((t) => !ids.has(t.id));
      if (added.length) write(TRIPS_KEY, [...existing, ...added]);
      return added.length;
    },
    saveDraft(recording) {
      write(DRAFT_KEY, recording);
    },
    loadDraft() {
      const draft = read<Recording | null>(DRAFT_KEY, null);
      return draft && Array.isArray(draft.points) && Array.isArray(draft.stops) ? draft : null;
    },
    clearDraft() {
      try {
        store.removeItem(DRAFT_KEY);
      } catch {
        /* nothing to clear */
      }
    },
  };
}

/** Runtime check for data read from storage or a backup file. */
export function isTrip(value: unknown): value is Trip {
  if (typeof value !== 'object' || value === null) return false;
  const t = value as Partial<Trip>;
  return (
    t.schemaVersion === 1 &&
    typeof t.id === 'string' &&
    typeof t.name === 'string' &&
    typeof t.startedAt === 'number' &&
    Array.isArray(t.points) &&
    t.points.length >= 2 &&
    Array.isArray(t.stops)
  );
}
