/**
 * PICTURES SHARED FROM THE PHONE, WAITING FOR HOME TO SHOW THEM.
 *
 * `public/share-worker.js` puts them down; home shows them and marks them as
 * that person's, and they stay, as shared words do, until the share is saved
 * or put away (`shares-waiting`; 2026-12-29). Before that home held them in the
 * page alone, and a reload lost them.
 *
 * WHO THEY BELONG TO. The worker cannot know who is signed in, so `/share`
 * decides (`ShareArrival`): signed in, the share is marked with that account
 * and no other takes it; signed out, the pictures are deleted there and then.
 * Signing out empties this store too (`draft-eviction`).
 *
 * HOW LONG, WHILE THEY ARE NOBODY'S: ten minutes (`SHARED_MAX_AGE_MS`), long
 * enough for a tunnel between the press and the page. The worker counts and
 * clears only those.
 */
import { isMobileBuild, platformServices } from './platform';

export const SHARED_MAX_AGE_MS = 10 * 60 * 1000;
const SHARED_PICTURES_DATABASE = 'waka-shared-pictures';
const SHARED_PICTURES_STORE = 'waiting';

interface Arrival { id: string; at: number; pictures: File[]; /** the profile whose home it reached */ held?: string }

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

/** In the app no worker puts them down: they come out of the app's own folder (`lib/shared-in`). */
export const putSharedPictures = (id: string, pictures: File[]): Promise<void> => change<void>((store) => { store.put({ id, at: Date.now(), pictures } satisfies Arrival); });

/** Read what waits under `id`, and mark it as theirs: it stays until it is let go. Null when it is gone, old or another person's. */
export async function holdSharedPictures(id: string, profileId: string): Promise<File[] | null> {
  try {
    return await change<File[] | null>((store, done) => {
      done(null);
      const read = store.get(id);
      read.onsuccess = () => {
        const found = read.result as Arrival | undefined;
        if (!found || (found.held ? found.held !== profileId : !fresh(found.at)) || !Array.isArray(found.pictures) || !found.pictures.length) return;
        if (!found.held) store.put({ ...found, held: profileId });
        done(found.pictures);
      };
    });
  } catch { return null; }
}

/** Nothing shared waits here any more. */
export async function dropSharedPictures(): Promise<void> {
  /* and what the page has not taken yet, words too, in the app's own folder */
  const inbox = isMobileBuild ? platformServices().then((services) => services.shared.forget()).catch(() => undefined) : undefined;
  await Promise.all([inbox, emptyTheStore()]);
}
async function emptyTheStore(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  await change<void>((store) => { store.clear(); }).catch(() => undefined);
}

const dropWhere = async (goes: (row: Arrival) => boolean): Promise<void> => {
  if (typeof indexedDB === 'undefined') return;
  await change<void>((store) => {
    const all = store.openCursor();
    all.onsuccess = () => {
      const row = all.result;
      if (!row) return;
      if (goes(row.value as Arrival)) row.delete();
      row.continue();
    };
  }).catch(() => undefined);
};
/** One share's pictures wait no more: it was saved, or put away. */
export const letSharedPicturesGo = (id: string): Promise<void> => dropWhere((row) => row.id === id);
/** What never reached anybody goes once it is old. */
export const dropOldSharedPictures = (): Promise<void> => dropWhere((row) => !row.held && !fresh(row.at));
/** A picture of theirs that no waiting share names any more. */
export const keepOnlySharedPictures = (profileId: string, ids: readonly string[]): Promise<void> => dropWhere((row) => row.held === profileId && !ids.includes(row.id));
