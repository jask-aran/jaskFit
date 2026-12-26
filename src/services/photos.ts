import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { uid } from "../domain/id";
import { identifier } from "../domain/parse";
import { member, method } from "./host";
import { shrink } from "./barcode";

// Durable local blobs are separate from the JSON log and its storage quota.
// Existing hosted asset ids and old blob: references retain their meaning.
const PREFIX = "local-photo:";
const TABLE = "photos";

function openPhotos(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error("Photo storage is unavailable on this device"));
    const request = indexedDB.open("jaskfit-progress", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(TABLE);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}
async function localPhoto(id: string, blob?: Blob): Promise<Blob | undefined> {
  const db = await openPhotos();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(TABLE, blob ? "readwrite" : "readonly");
      const store = tx.objectStore(TABLE);
      const req = blob ? store.add(blob, id) : store.get(id);
      tx.oncomplete = () => resolve(req.result instanceof Blob ? req.result : undefined);
      tx.onabort = () => reject(tx.error ?? new Error("Photo storage was interrupted"));
    });
  } finally { db.close(); }
}

export async function savePhoto(blob: Blob): Promise<string> {
  if (!blob.size || !blob.type.startsWith("image/")) throw new Error("Choose a photo");
  const assets = await window.claude?.use("assets");
  if (assets) {
    const response = await method(assets, "upload")(blob);
    return identifier(member(response, "id"));
  }
  const id = PREFIX + uid();
  // A camera app's photo can be 50 megapixels and 20 MB; this is still finer than the screen, so there's room to zoom.
  await localPhoto(id, blob.size > 2e6 ? await shrink(blob, 3200).catch(() => blob) : blob);
  return id;
}

/** A photo out of a backup, under the id the log knows it by. One that's already here stays as it is, and gives false. */
export async function keepPhoto(id: string, blob: Blob) {
  if (!id.startsWith(PREFIX) || await localPhoto(id)) return false;
  await localPhoto(id, blob); return true;
}
export async function dropPhotos(ids: string[]) {
  if (!ids.length) return;
  const db = await openPhotos();
  try { await new Promise<void>((resolve, reject) => { const tx = db.transaction(TABLE, "readwrite"); for (const id of ids) tx.objectStore(TABLE).delete(id); tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error); }); } finally { db.close(); }
}

export type Photo = string | Blob;
export async function resolvePhoto(photo: Photo): Promise<Photo | undefined> {
  if (typeof photo !== "string" || photo.startsWith("blob:")) return photo;
  if (photo.startsWith(PREFIX)) return localPhoto(photo);
  return "/_blob/" + encodeURIComponent(identifier(photo));
}

// Create and revoke only URLs we own. If a lookup finishes after navigation
// its bytes must never replace the new day's photo.
/** undefined while it's looked for; null when it isn't on this phone, since photos aren't synced. */
export function createPhotoUrl(source: () => Photo | undefined) {
  const [url, setUrl] = createSignal<string | null>();
  const current = createMemo(source);
  createEffect(() => {
    const photo = current();
    setUrl(undefined);
    if (!photo) return;
    let disposed = false;
    let owned: string | undefined;
    onCleanup(() => {
      disposed = true;
      if (owned) URL.revokeObjectURL(owned);
    });
    void resolvePhoto(photo).then(value => {
      if (disposed) return;
      if (!value) setUrl(null);
      else if (typeof value === "string") setUrl(value);
      else {
        owned = URL.createObjectURL(value);
        setUrl(owned);
      }
    }).catch(() => { if (!disposed) setUrl(null); });
  });
  return url;
}
