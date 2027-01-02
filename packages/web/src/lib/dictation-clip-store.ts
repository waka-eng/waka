import { inspirationDraftIsRetired } from './inspiration-draft-store';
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
  deleted?: true;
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
    const check = store.get([owned, clip.id]);
    check.onsuccess = () => {
      // Recording ids are immutable. A late onstop must not undo another
      // tab's move to a standalone recovery draft.
      if (check.result) return;
      store.put({ owner: owned, id: clip.id, surface: clip.surface, bytes, mimeType, createdAt: clip.createdAt } satisfies Row);
    };
  });
  return true;
}

/** New notepad clips name the draft they were recorded in. Earlier builds used
    one surface for every draft. That audio has no provable owner draft: recover
    it in a separate, otherwise empty draft rather than attach it to today's. */
export function notepadClipDraftId(clip: Pick<StoredDictationClip, 'id' | 'surface'>): string | null {
  if (clip.surface === 'notepad') return `recovered-recording:${clip.id}`;
  return clip.surface.startsWith('notepad:') ? clip.surface.slice('notepad:'.length) || null : null;
}

/** Compare-and-swap so a stale tab cannot recreate deleted audio or move a
 *  clip already recovered by another tab. Only metadata changes. */
async function moveToRecovery(scope: ProfileStorageScope, clip: StoredDictationClip, target: string): Promise<StoredDictationClip | null> {
  const owned = owner(scope);
  return transaction('readwrite', (store, done) => {
    const check = store.get([owned, clip.id]);
    check.onsuccess = () => {
      const row = check.result as Row | undefined;
      if (!row || row.owner !== owned || row.deleted) { done(null); return; }
      if (row.surface === clip.surface) {
        row.surface = target;
        store.put(row);
      }
      done({ ...clip, surface: row.surface });
    };
  });
}

export async function loadNotepadDictationClips(scope: ProfileStorageScope): Promise<StoredDictationClip[]> {
  const clips = (await loadDictationClips(scope)).filter(clip => notepadClipDraftId(clip) !== null);
  const recovered = await Promise.all(clips.map(async clip => {
    const draftId = notepadClipDraftId(clip)!;
    if (!await inspirationDraftIsRetired(scope, draftId).catch(() => false)) return clip;
    // The old draft was already queued or saved in another tab. Its recording
    // can still be recovered but must not reopen the old text or its share.
    const first = `recovered-recording:${clip.id}`;
    const target = draftId !== first && !await inspirationDraftIsRetired(scope, first).catch(() => true) ? first : `${first}:${crypto.randomUUID()}`;
    return moveToRecovery(scope, clip, `notepad:${target}`);
  }));
  return recovered.filter((clip): clip is StoredDictationClip => Boolean(clip && notepadClipDraftId(clip)));
}

/** Load waiting dictation clips for a profile (optionally filtered to one surface), oldest first. */
export async function loadDictationClips(scope: ProfileStorageScope, surface?: string): Promise<StoredDictationClip[]> {
  if (!hasIndexedDb()) return [];
  const owned = owner(scope);
  return transaction('readonly', (store, done) => {
    const request = store.index('owner').getAll(owned);
    request.onsuccess = () => {
      const rows = (request.result as Row[])
        .filter(row => row.owner === owned && !row.deleted && (!surface || row.surface === surface))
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

/** Recheck durable identity before retry/attachment; another tab may have
 *  discarded it or moved it to an isolated recovery draft. A missing row is
 *  an in-memory clip on a device that could not persist it. */
export async function dictationClipStillOwned(scope: ProfileStorageScope, id: string, surface: string): Promise<boolean> {
  if (!hasIndexedDb()) return true;
  return transaction('readonly', (store, done) => {
    const check = store.get([owner(scope), id]);
    check.onsuccess = () => {
      const row = check.result as Row | undefined;
      done(!row || (!row.deleted && row.surface === surface));
    };
  });
}

export async function removeDictationClip(scope: ProfileStorageScope, id: string, expectedSurface?: string): Promise<void> {
  if (!hasIndexedDb()) return;
  const key = [owner(scope), id];
  await transaction<void>('readwrite', store => {
    const check = store.get(key);
    check.onsuccess = () => {
      const row = check.result as Row | undefined;
      if (!row || row.deleted || (expectedSurface !== undefined && row.surface !== expectedSurface)) return;
      // Retire the random recording id so a delayed stop event in another
      // tab cannot resurrect discarded audio. The receipt contains no bytes.
      store.put({ ...row, bytes: new ArrayBuffer(0), deleted: true } satisfies Row);
    };
  });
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
