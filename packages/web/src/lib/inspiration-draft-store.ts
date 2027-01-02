import { accountStoragePrefix, profileStorageKey, type ProfileStorageScope } from './profile-storage';
import { isMobileBuild } from './platform';
import { dropLeadingBlankLine, forgetLegacyMarks, liftLegacyMarks, type Placement } from './compose-blocks';

export interface InspirationDraftMedia {
  id: string;
  /** 'file' since 2026-10-16: a document chosen through the note's ＋ → Add file. */
  type: 'image' | 'audio' | 'link' | 'file';
  /** Absent when the file came with none. "Photo", "File" and "Recording"
      are said when it is drawn (`attachmentLabel`), never stored or sent. */
  name?: string;
  url?: string;
  blob?: Blob;
  /** A flag: set means "did not upload", said as `worldComposerUploadFailed`. */
  uploadError?: string;
  /** Why this file cannot be kept, as a catalogue KEY said at render — a
      sentence stored here would stay in the language it was written in. */
  validationError?: string;
  uploaded?: { key: string; contentType: string; size: number; /** `smallPicture` of an image. */ small?: string };
}
export interface InspirationDraft {
  id: string;
  revision: number;
  text: string;
  linkText?: string;
  media: InspirationDraftMedia[];
  /** Where the writing page draws each picture, recording and file: an
      offset in `text` and the media after the line holding it. Device-only
      (it is never sent), and never inside `text` (see `lib/compose-blocks`). */
  placements?: Placement[];
  /** The writing page's one-time reading of an older draft has been done
      and written back (`readStored`): its marks lifted, a leading blank
      line dropped, media with no place made to lead. Never done twice. */
  pageSettled?: boolean;
  /** A replacement waits here until chosen; it is never uploaded as a second recording. */
  recordingCandidate?: InspirationDraftMedia | null;
  /** Already pressed Save and waiting in an outbox (`week-outbox`): only that
      outbox reads it by id; a composer opening "the newest draft" never adopts
      it, or one save would be sent twice, and signing out never clears it. */
  queued?: true;
  updatedAt: number;
}
interface StoredDraft extends InspirationDraft {
  key: string;
  owner: string;
  savedInspirationId?: string;
}
interface StoredMedia extends InspirationDraftMedia {
  bytes?: ArrayBuffer;
  contentType?: string;
}
// WKWebView can restore a large IndexedDB Blob's metadata and preview while
// leaving its upload body unreadable after relaunch. Store native draft bytes
// inline and recreate the Blob on read; web drafts retain their current format.
//
// A PRIVATE TAB ON AN IPHONE REFUSES A BLOB HERE ("Error preparing Blob/File
// data to be stored in object store") and takes the same bytes (found in a real
// WebKit, 2026-12-29: a photo or a recording could not be saved at all there).
// So once a store has refused one, this page keeps bytes. Not from the start:
// MEASURED in WebKit with six 3 MB photos, a write is 7ms with Blobs and
// 172ms with bytes, and every word typed under them is a write.
let blobsRefused = false;
async function storeMedia(item: InspirationDraftMedia): Promise<StoredMedia> {
  if (!(isMobileBuild || blobsRefused) || !item.blob) return item;
  const { blob, ...rest } = item;
  return { ...rest, bytes: await blob.arrayBuffer(), contentType: blob.type };
}
function restoreMedia(item: StoredMedia): InspirationDraftMedia {
  if (item.bytes === undefined) return item;
  if (!(item.bytes instanceof ArrayBuffer) || typeof item.contentType !== 'string') throw new Error('Unverifiable media draft');
  const { bytes, contentType, ...rest } = item;
  return { ...rest, blob: new Blob([bytes], { type: contentType }) };
}
export class InspirationDraftConflict extends Error {}
const DATABASE = 'waka-inspiration-drafts';
const STORE = 'drafts';
function ownerKey(scope: ProfileStorageScope) {
  const key = profileStorageKey(scope, 'inspirationDraft');
  if (!key) throw new Error('A draft needs an authenticated owner');
  return key;
}
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(DATABASE, 1);
    opening.onupgradeneeded = () => {
      const store = opening.result.createObjectStore(STORE, { keyPath: 'key' });
      store.createIndex('owner', 'owner');
    };
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error ?? new Error('Draft storage unavailable'));
    opening.onblocked = () => reject(new Error('Draft storage is open in an older tab'));
  });
}
async function transaction<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore, done: (value: T) => void, fail: (error: Error) => void) => void): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    let result: T, error: Error | null = null;
    const tx = db.transaction(STORE, mode);
    tx.oncomplete = () => { db.close(); resolve(result); };
    tx.onabort = () => { db.close(); reject(error ?? tx.error ?? new Error('Draft storage failed')); };
    tx.onerror = () => { /* abort owns the rejected result */ };
    try { work(tx.objectStore(STORE), value => { result = value; }, reason => { error = reason; tx.abort(); }); }
    catch (reason) { error = reason instanceof Error ? reason : new Error('Draft storage failed'); tx.abort(); }
  });
}
function readStored(value: unknown, owner: string): StoredDraft | null {
  if (value === undefined) return null;
  const row = value as StoredDraft;
  if (row.owner !== owner || typeof row.id !== 'string' || row.key !== `${owner}:${row.id}` || !Number.isSafeInteger(row.revision) ||
    typeof row.text !== 'string' || (row.linkText !== undefined && typeof row.linkText !== 'string') || !Array.isArray(row.media) || !Number.isFinite(row.updatedAt)) throw new Error('Unverifiable draft');
  const media = row.media.map(restoreMedia);
  if (row.placements !== undefined && (!Array.isArray(row.placements) || row.placements.some(placement =>
    !placement || !Number.isSafeInteger(placement.afterChar) || !Array.isArray(placement.ids) || placement.ids.some(id => typeof id !== 'string')))) throw new Error('Unverifiable draft placements');
  /* ═══ ONE READING OF AN OLDER DRAFT, RECORDED (code review, 2026-11-30) ═══
     A draft not yet read by the writing page is read once, here: marks a
     first-version page left in its words become placements (a mark naming
     media that did not survive is dropped), one leading blank line an older
     "Open as a page" left goes, and media with no place leads, before the
     first line. `pageSettled` records it; the loader writes it back at the
     same revision, so no save is disturbed and it is never done again. */
  let text = row.text, placements = row.placements ?? [];
  if (!row.pageSettled) {
    const lifted = liftLegacyMarks(row.text, new Set(media.map(item => item.id)));
    const opened = dropLeadingBlankLine(forgetLegacyMarks(lifted.text), [...placements, ...lifted.placements]);
    text = opened.text; placements = opened.placements;
    const placed = new Set(placements.flatMap(placement => placement.ids));
    const unplaced = media.filter(item => item.type !== 'link' && !placed.has(item.id)).map(item => item.id);
    if (unplaced.length) placements = [{ afterChar: -1, ids: unplaced }, ...placements];
  }
  const recordingCandidate = row.recordingCandidate ? restoreMedia(row.recordingCandidate) : row.recordingCandidate;
  if (recordingCandidate && (recordingCandidate.type !== 'audio' || typeof recordingCandidate.id !== 'string' ||
    (recordingCandidate.name !== undefined && typeof recordingCandidate.name !== 'string') || !(recordingCandidate.blob instanceof Blob))) throw new Error('Unverifiable recording draft');
  return { ...row, text, placements, media, recordingCandidate, pageSettled: true };
}
export function newInspirationDraft(text = ''): InspirationDraft {
  return { id: crypto.randomUUID(), revision: 0, text, media: [], pageSettled: true, updatedAt: Date.now() };
}
/** A queued or settled identity is a receipt, never a recovery surface. */
export async function inspirationDraftIsRetired(scope: ProfileStorageScope, id: string): Promise<boolean> {
  const owner = ownerKey(scope);
  return transaction('readonly', (store, done, fail) => {
    const read = store.get(`${owner}:${id}`);
    read.onsuccess = () => {
      try {
        const row = read.result as StoredDraft | undefined;
        if (row && (row.owner !== owner || row.id !== id || row.key !== `${owner}:${id}`)) throw new Error('Unverifiable draft');
        done(Boolean(row?.queued || row?.savedInspirationId));
      } catch (reason) { fail(reason instanceof Error ? reason : new Error('Unverifiable draft')); }
    };
  });
}
export async function loadInspirationDraft(scope: ProfileStorageScope, id?: string, editableOnly = false): Promise<InspirationDraft | null> {
  const owner = ownerKey(scope);
  /* Rows a first-version page left with U+FFFC marks in their words, as
     stored, with the words and placements they read as now. */
  const legacy: StoredDraft[] = [];
  const found = await transaction<InspirationDraft | null>('readonly', (store, done, fail) => {
    const request = id ? store.get(`${owner}:${id}`) : store.index('owner').getAll(owner);
    request.onsuccess = () => {
      try {
        const raw = (id ? [request.result] : request.result as unknown[]);
        const rows = raw.map(value => {
          const row = readStored(value, owner);
          if (row && !(value as StoredDraft).pageSettled) legacy.push({ ...(value as StoredDraft), text: row.text, placements: row.placements, pageSettled: true });
          return row;
        }).filter((row): row is StoredDraft => Boolean(row && !row.savedInspirationId && ((id && !editableOnly) || !row.queued) && (id || row.text.trim() || row.linkText?.trim() || row.media.length || row.recordingCandidate)));
        rows.sort((a, b) => b.updatedAt - a.updatedAt);
        const row = rows[0];
        done(row ? { id: row.id, revision: row.revision, text: row.text, linkText:row.linkText ?? '', media: row.media, placements: row.placements ?? [], pageSettled: true, updatedAt: row.updatedAt,
          ...(row.recordingCandidate ? { recordingCandidate: row.recordingCandidate } : {}) } : null);
      } catch (reason) { fail(reason instanceof Error ? reason : new Error('Unverifiable draft')); }
    };
  });
  /* ═══ MIGRATED AT THE SOURCE, ONCE (code review, 2026-11-30) ═══════════
     The lifted words are written back before anything else can read the
     row, so no later settle, restore or other tab ever meets a mark. Same
     revision: the words the person wrote did not change. A row changed
     since is left to the next load. */
  if (legacy.length) await transaction<void>('readwrite', (store, done) => {
    for (const row of legacy) {
      const check = store.get(row.key);
      check.onsuccess = () => {
        const now = check.result as StoredDraft | undefined;
        if (now && now.revision === row.revision && !now.pageSettled) store.put({ ...now, text: row.text, placements: row.placements, pageSettled: true });
      };
    }
    done(undefined);
  }).catch(() => undefined);
  return found;
}
/** Compare-and-swap prevents another tab's newer words/files being overwritten. */
export async function writeInspirationDraft(scope: ProfileStorageScope, draft: InspirationDraft, previousRevision: number): Promise<void> {
  try { await putInspirationDraft(scope, draft, previousRevision); }
  catch (reason) {
    const holdsBlob = Boolean(draft.recordingCandidate?.blob) || draft.media.some(item => item.blob);
    if (reason instanceof InspirationDraftConflict || isMobileBuild || blobsRefused || !holdsBlob) throw reason;
    blobsRefused = true;
    try { await putInspirationDraft(scope, draft, previousRevision); }
    catch (again) { blobsRefused = false; throw again; }
  }
}
async function putInspirationDraft(scope: ProfileStorageScope, draft: InspirationDraft, previousRevision: number): Promise<void> {
  const owner = ownerKey(scope);
  // Read bytes before opening the IDB transaction so it cannot expire mid-read.
  const media = await Promise.all(draft.media.map(storeMedia));
  const recordingCandidate = draft.recordingCandidate ? await storeMedia(draft.recordingCandidate) : draft.recordingCandidate;
  return transaction('readwrite', (store, done, fail) => {
    const request = store.get(`${owner}:${draft.id}`);
    request.onsuccess = () => {
      try {
        const prior = readStored(request.result, owner);
        if (prior?.savedInspirationId || (prior?.revision ?? 0) !== previousRevision || draft.revision !== previousRevision + 1) {
          fail(new InspirationDraftConflict('This draft changed in another tab. Your input is still here.')); return;
        }
        store.put({ ...draft, media, recordingCandidate, owner, key: `${owner}:${draft.id}` } satisfies StoredDraft);
        done(undefined);
      } catch (reason) { fail(reason instanceof Error ? reason : new Error('Draft storage failed')); }
    };
  });
}
/**
 * EVERYTHING THIS OWNER LEFT UNSENT, FOR LOGOUT.
 *
 * The save box keeps its words here and ALSO its pasted links, its photos and
 * its voice recordings — the only store in the product that holds a person's
 * actual media before they have decided to keep it. Signing out on a shared
 * machine left all of it for the next person; `lib/draft-eviction.ts` is the
 * one caller and its header carries the full reasoning.
 *
 * A SETTLED ROW IS A RECEIPT, NOT A DRAFT, so it stays. `settleInspirationMediaDraft`
 * empties a row's text and media when it stamps `savedInspirationId` on it, so
 * a row carrying that id holds no words — what it holds is the fact that this
 * draft was already submitted, which is how an old tab is stopped from
 * submitting it a second time. Deleting it would buy no privacy and cost that
 * guarantee, which is the same trade `pendingSave:` is kept for.
 *
 * Anything unreadable goes. A row this module's own verifier rejects is still
 * a row someone typed into, and there is no recovery backup here to move it to.
 *
 * Deleting a row that a save is in flight for costs nothing either: the
 * submitted payload lives in the `pendingSave:` intent, which survives logout,
 * and `settleInspirationMediaDraft` treats an absent row as already settled.
 *
 * A ROW MARKED `queued` STAYS (2026-12-28): Save was pressed on it and it is
 * waiting for the network, so it is what `pendingSave:` is, not a draft. It
 * holds the only copy of that save's pictures. Only deleting the account
 * takes it (`forgetDraftsOf`).
 */
export async function clearInspirationDrafts(scope: ProfileStorageScope): Promise<void> {
  const owner = ownerKey(scope);
  return transaction('readwrite', (store, done) => {
    /* A bare key, not an `IDBKeyRange`: the range object is a separate global
       and not every environment this module is exercised in exposes one. */
    const request = store.index('owner').openCursor(owner);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) { done(undefined); return; }
      const row = cursor.value as Partial<StoredDraft> | undefined;
      if ((typeof row?.savedInspirationId !== 'string' || !row.savedInspirationId) && !row?.queued) cursor.delete();
      cursor.continue();
    };
  });
}

/** The account is gone: every row of every profile of it, waiting or saved. */
export function forgetDraftsOf(accountId: string): Promise<void> {
  const mine = accountStoragePrefix(accountId);
  return transaction('readwrite', (store) => {
    const each = store.openCursor();
    each.onsuccess = () => { const row = each.result; if (!row) return; if ((row.value as Partial<StoredDraft>).owner?.startsWith(mine)) row.delete(); row.continue(); };
  });
}

/** Remove the submitted bytes only if the exact draft revision was saved.
 * Keep a small tombstone so an old tab cannot submit that cleared draft again.
 * `orOlder`: this phone could not write the later words down, and they were saved. */
export async function settleInspirationMediaDraft(scope: ProfileStorageScope, id: string, revision: number, inspirationId: string, orOlder = false): Promise<boolean> {
  const owner = ownerKey(scope);
  return transaction('readwrite', (store, done, fail) => {
    const request = store.get(`${owner}:${id}`);
    request.onsuccess = () => {
      try {
        const prior = readStored(request.result, owner);
        if (!prior || prior.savedInspirationId) { done(true); return; }
        if (orOlder ? prior.revision > revision : prior.revision !== revision) { done(false); return; }
        store.put({ ...prior, text: '', linkText:'', media: [], recordingCandidate: null, savedInspirationId: inspirationId, revision: revision + 1, updatedAt: Date.now() } satisfies StoredDraft);
        done(true);
      } catch (reason) { fail(reason instanceof Error ? reason : new Error('Draft settlement failed')); }
    };
  });
}
