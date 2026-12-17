# 0011. Stop photos in IndexedDB, separate from trips

- **Status:** Accepted (extends [0003](0003-local-storage-behind-a-repository.md))
- **Date:** 2026-12-17

## Context

Stops can now have a photo, so the user recognises the place on the way back. Trips are kept as JSON in localStorage ([0003](0003-local-storage-behind-a-repository.md)), which holds about 5 MB per site. Even a few phone photos stored there as text would fill it and stop trips from saving.

## Decision

- Store photos as binary images in **IndexedDB** (database `trailback`, store `photos`), which has far more room and stores images efficiently. Code: `src/services/storage/photoStore.ts`.
- **Resize before saving:** longest side 1280 px, JPEG quality 0.78, typically 100–250 KB per photo. `createImageBitmap` applies the camera's rotation.
- A stop keeps only a `photoId`; trips stay small and fast to load.
- Photos are deleted with their trip, when a stop's photo is replaced or removed, and when a recording is discarded.
- The photo picker is a standard `<input type="file" accept="image/*">`: the phone offers the camera or the gallery, in the browser and in the Android app, with no extra plugin.

## Consequences

- Plenty of room for photos without risking trip storage.
- **Backups (JSON) include notes but not photos.** Including them would make backup files large; a future backup format (a .zip with the images) can add them.
- Moving trip storage itself to IndexedDB (roadmap item 7) would put everything in one place; until then, the two stores are linked only by photo ids.
