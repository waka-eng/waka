/**
 * PICTURES SHARED FROM THE PHONE, WAITING FOR HOME TO SHOW THEM.
 *
 * `public/share-worker.js` puts them down; home takes them up once and shows
 * them, and from then on they are held by the page alone, as shared words are.
 * So a picture is on the device, outside a draft or a save the person made,
 * only for the moment between the two.
 *
 * WHO THEY BELONG TO. The worker cannot know who is signed in, so `/share`
 * decides (`ShareArrival`): signed in, the share is marked with that account
 * and no other takes it; signed out, the pictures are deleted there and then.
 * Signing out empties this store too (`draft-eviction`).
 *
 * HOW LONG: a share's own ten minutes (`SHARED_MAX_AGE_MS`), long enough for a
 * tunnel between the press and the page, short enough that nothing is met
 * later as a surprise. The original is still in the person's gallery.
 */
export const SHARED_MAX_AGE_MS = 10 * 60 * 1000;
export const SHARED_PICTURES_DATABASE = 'waka-shared-pictures';
export const SHARED_PICTURES_STORE = 'waiting';

interface Arrival { id: string; at: number; pictures: File[] }

function change<T>(work: (store: IDBObjectStore, done: (value: T) => void) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(SHARED_PICTURES_DATABASE, 1);
    opening.onupgradeneeded = () => { opening.result.createObjectStore(SHARED_PICTURES_STORE, { keyPath: 'id' }); };
    opening.onerror = () => reject(opening.error ?? new Error('Shared pictures unavailable'));
    opening.onsuccess = () => {
      const db = opening.result, tx = db.transaction(SHARED_PICTURES_STORE, 'readwrite');
      let result: T;
      tx.oncomplete = () => { db.close(); resolve(result); };
      tx.onabort = () => { db.close(); reject(tx.error ?? new Error('Shared pictures unavailable')); };
      work(tx.objectStore(SHARED_PICTURES_STORE), (value) => { result = value; });
    };
  });
}
const fresh = (at: unknown) => typeof at === 'number' && Date.now() - at <= SHARED_MAX_AGE_MS;

/** Take up what waits under `id`: read and removed in one step. Null when it is gone or old. */
export async function takeSharedPictures(id: string): Promise<File[] | null> {
  try {
    return await change<File[] | null>((store, done) => {
      done(null);
      const read = store.get(id);
      read.onsuccess = () => {
        const found = read.result as Arrival | undefined;
        store.delete(id);
        if (found && fresh(found.at) && Array.isArray(found.pictures) && found.pictures.length) done(found.pictures);
      };
    });
  } catch { return null; }
}

/** Nothing shared waits here any more. */
export async function dropSharedPictures(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  await change<void>((store) => { store.clear(); }).catch(() => undefined);
}

/** What was never picked up goes once it is old. */
export async function dropOldSharedPictures(): Promise<void> {
  await change<void>((store) => {
    const all = store.openCursor();
    all.onsuccess = () => {
      const row = all.result;
      if (!row) return;
      if (!fresh((row.value as Arrival).at)) row.delete();
      row.continue();
    };
  }).catch(() => undefined);
}
