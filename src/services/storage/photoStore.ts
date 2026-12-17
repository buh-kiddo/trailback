/**
 * Stop photos, kept in IndexedDB rather than with the trips.
 *
 * Trips live in localStorage (about 5 MB per site, see ADR 0003); a handful of
 * photos would fill that. IndexedDB stores binary images efficiently and has far
 * more room. Photos are resized before saving (longest side 1280 px, JPEG), so
 * each is typically 100–250 KB. Trips refer to photos by id.
 */

const DB_NAME = 'trailback';
const STORE = 'photos';
const MAX_SIDE_PX = 1280;
const JPEG_QUALITY = 0.78;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser cannot store photos.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open photo storage.'));
  });
  return dbPromise;
}

function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = action(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = () => reject(tx.error ?? new Error('Photo storage failed.'));
        tx.onabort = () => reject(tx.error ?? new Error('Photo storage was interrupted (storage may be full).'));
      }),
  );
}

/** Resizes and saves a photo; resolves with its id. */
export async function savePhoto(file: Blob): Promise<string> {
  const image = await shrink(file);
  const id = `photo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  await run('readwrite', (store) => store.put(image, id));
  return id;
}

export async function getPhoto(id: string): Promise<Blob | undefined> {
  return run('readonly', (store) => store.get(id) as IDBRequest<Blob | undefined>);
}

export async function deletePhotos(ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  await run('readwrite', (store) => {
    let last: IDBRequest<undefined> = store.delete(ids[0]!);
    for (const id of ids.slice(1)) last = store.delete(id);
    return last;
  });
}

/** Scales an image down so its longest side is at most 1280 px, re-encoded as JPEG. */
async function shrink(file: Blob): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file); // honours the photo's rotation (EXIF) in current browsers
  } catch {
    throw new Error('That file is not a picture this phone can read.');
  }
  const scale = Math.min(1, MAX_SIDE_PX / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
  return blob ?? file;
}
