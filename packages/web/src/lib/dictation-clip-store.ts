import { accountStoragePrefix, profileStorageKey, type ProfileStorageScope } from './profile-storage';

export interface StoredDictationClip {
  id: string;
  surface: string;
  blob: Blob;
  mimeType: string;
  createdAt: number;
}

type Row = {
  owner: string;
  id: string;
  surface: string;
  bytes: ArrayBuffer;
  mimeType: string;
  createdAt: number;
};

const DATABASE = 'waka-dictation-clips';

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

async function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    try { return await blob.arrayBuffer(); } catch { /* fall through to FileReader */ }
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

async function transaction<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore, done: (value: T) => void) => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let db: IDBDatabase | undefined, tx: IDBTransaction | undefined, result: T, expired = false;
    const timer = setTimeout(() => {
      expired = true; tx?.abort(); db?.close();
      reject(new Error('Dictation storage unavailable'));
    }, 2000);
    const fail = (error: unknown) => { clearTimeout(timer); db?.close(); reject(error); };
    const opening = indexedDB.open(DATABASE, 1);
    opening.onupgradeneeded = () => {
      opening.result.createObjectStore('clips', { keyPath: ['owner', 'id'] }).createIndex('owner', 'owner');
    };
    opening.onerror = () => fail(opening.error);
    opening.onblocked = () => { expired = true; fail(new Error('Dictation storage blocked')); };
    opening.onsuccess = () => {
      db = opening.result;
      if (expired) { db.close(); return; }
      tx = db.transaction('clips', mode);
      tx.oncomplete = () => { clearTimeout(timer); db?.close(); resolve(result); };
      tx.onabort = () => fail(tx?.error ?? new Error('Dictation storage failed'));
      tx.onerror = () => { /* abort rejects */ };
      try { run(tx.objectStore('clips'), value => { result = value; }); }
      catch (error) { tx.abort(); fail(error); }
    };
  });
}

function owner(scope: ProfileStorageScope): string {
  const key = profileStorageKey(scope, 'dictationClips');
  if (!key) throw new Error('Dictation clip needs an owner');
  return key;
}

/** Persist spoken audio BEFORE calling /api/audio/transcribe so network loss,
    server refusal, or tab eviction never loses what a person said. */
export async function putDictationClip(scope: ProfileStorageScope, clip: StoredDictationClip): Promise<boolean> {
  if (!hasIndexedDb()) return false;
  const owned = owner(scope);
  const bytes = await blobToArrayBuffer(clip.blob);
  const mimeType = clip.mimeType || clip.blob.type || 'audio/webm';
  await transaction<void>('readwrite', store => {
    store.put({
      owner: owned,
      id: clip.id,
      surface: clip.surface,
      bytes,
      mimeType,
      createdAt: clip.createdAt,
    } satisfies Row);
  });
  return true;
}

/** Load waiting dictation clips for a profile (optionally filtered to one surface), oldest first. */
export async function loadDictationClips(scope: ProfileStorageScope, surface?: string): Promise<StoredDictationClip[]> {
  if (!hasIndexedDb()) return [];
  const owned = owner(scope);
  return transaction('readonly', (store, done) => {
    const request = store.index('owner').getAll(owned);
    request.onsuccess = () => {
      const rows = (request.result as Row[])
        .filter(row => row.owner === owned && (!surface || row.surface === surface))
        .sort((a, b) => a.createdAt - b.createdAt);
      done(rows.map(row => ({
        id: row.id,
        surface: row.surface,
        mimeType: row.mimeType,
        createdAt: row.createdAt,
        blob: new Blob([row.bytes], { type: row.mimeType }),
      })));
    };
  });
}

export async function removeDictationClip(scope: ProfileStorageScope, id: string): Promise<void> {
  if (!hasIndexedDb()) return;
  await transaction<void>('readwrite', store => { store.delete([owner(scope), id]); });
}

/** The account is gone: its waiting dictation clips too, its agents' among them. */
export async function forgetDictationClipsOf(accountId: string): Promise<void> {
  if (!hasIndexedDb()) return;
  const mine = accountStoragePrefix(accountId);
  await transaction<void>('readwrite', store => {
    const each = store.openCursor();
    each.onsuccess = () => {
      const row = each.result;
      if (!row) return;
      if ((row.value as Row).owner.startsWith(mine)) row.delete();
      row.continue();
    };
  });
}
