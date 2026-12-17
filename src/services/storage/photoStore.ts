/**
 * Stop photos, kept in IndexedDB rather than with the trips.
 *
 * IndexedDB stores binary images efficiently and has plenty of room
 * (ADR 0011). Photos are resized before saving (longest side 1280 px, JPEG),
 * so each is typically 100–250 KB. Trips refer to photos by id.
 */

import { STORES, transact } from './idb.ts';

const MAX_SIDE_PX = 1280;
const JPEG_QUALITY = 0.78;

/** Resizes and saves a photo; resolves with its id. */
export async function savePhoto(file: Blob): Promise<string> {
  const image = await shrink(file);
  const id = `photo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  await transact(STORES.photos, 'readwrite', (store) => store.put(image, id));
  return id;
}

export async function getPhoto(id: string): Promise<Blob | undefined> {
  return (await transact(STORES.photos, 'readonly', (store) => store.get(id) as IDBRequest<Blob | undefined>)) ?? undefined;
}

export async function deletePhotos(ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  await transact(STORES.photos, 'readwrite', (store) => {
    for (const id of ids) store.delete(id);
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
