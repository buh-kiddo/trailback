/**
 * The app's IndexedDB database, shared by the trip and photo stores.
 *
 * Version history (each upgrade only adds stores, never drops data):
 * - 1 (v0.6): `photos` — stop photos, keyed by photo id.
 * - 2 (v0.7): `trips` — saved trips, keyed by trip id; `state` — the
 *   in-progress recording draft under the key "draft".
 * - 3 (v0.12): `logs` — field-test logs (raw GPS readings and events), keyed by trip id.
 */

const DB_NAME = 'trailback';
const DB_VERSION = 3;

export const STORES = { photos: 'photos', trips: 'trips', state: 'state', logs: 'logs' } as const;
export type StoreName = (typeof STORES)[keyof typeof STORES];

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDatabase(): Promise<IDBDatabase> {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser has no IndexedDB.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of Object.values(STORES)) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // If a newer version of the app opens the database in another tab, step aside.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error('Could not open storage.'));
    request.onblocked = () => reject(new Error('Storage is busy in another Trailback tab. Close it and reload.'));
  });
  // Let a later call try again if this one failed.
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

/**
 * Runs `action` in one transaction and resolves once the transaction has
 * committed (not merely when the request succeeded), so the data is on disk.
 */
export function transact<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  return openDatabase().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const request = action(tx.objectStore(store));
        tx.oncomplete = () => resolve(request ? request.result : undefined);
        tx.onerror = () => reject(tx.error ?? new Error('Storage failed.'));
        tx.onabort = () => reject(tx.error ?? new Error('Storage was interrupted (the phone may be full).'));
      }),
  );
}
