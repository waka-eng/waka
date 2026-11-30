/**
 * ═══ THE THREE ANSWERS, HELD IN THIS TAB UNTIL THERE IS AN ACCOUNT ═══════
 *
 * Founder, 2026-11-30: onboarding comes first, and the sign up is its last
 * beat. A person answers the three questions before any account exists, so
 * the answers have to live somewhere until "Want me to remember this?" is
 * answered. They live HERE, in this browser's IndexedDB, and nowhere else:
 * nothing is sent to the server before an account exists, and no model
 * reads them before then.
 *
 * THEY BELONG TO THIS TAB, AND ONLY WHILE ITS ACCOUNT DOES NOT CHANGE
 * (coordinator's decision after the reviews of 66ab4335 and a2c62a27; a
 * shared device is the case this is shaped by):
 *
 *   - every row carries this tab's id (sessionStorage), and readers only
 *     ever see that tab's rows: any other tab's rows, and anything older than
 *     a day, are deleted on sight. Nothing persists across visits; within
 *     the tab, a reload mid-questions resumes;
 *   - ONE authority decides what an account change means
 *     (`HeldAnswersGuard`): whenever the signed-in account in this tab
 *     changes, the rows are cleared, UNLESS the change is the account action
 *     started on the remember beat in this tab: `pendingKeep`, set right
 *     before that action. Only with it does the upload run.
 *
 * THE BYTES ARE STORED INLINE (an ArrayBuffer and its type), never as a
 * stored Blob: WKWebView can restore a Blob's metadata and lose its body after
 * a relaunch (`inspiration-draft-store.ts` says the same for drafts).
 *
 * EACH ANSWER CARRIES ITS OWN REQUEST ID from the moment it is held, so the
 * upload after sign up is idempotent per account.
 */

/** How long held answers may wait at all. */
export const HELD_FOR_MS = 24 * 60 * 60 * 1000;
/** How long a pending keep may wait for its account before its upload starts. */
export const KEEP_FOR_MS = 60 * 60 * 1000;

export interface HeldMedia {
  type: 'image' | 'audio';
  name?: string;
  blob: Blob;
  /** The object already uploaded for this media, and for which profile. */
  uploaded?: { key: string; contentType: string; size: number; profileId: string };
}
export interface HeldAnswer {
  /** Which question: 0, 1 or 2. */
  index: number;
  requestId: string;
  text: string;
  /** The question, in the words it was asked in. */
  prompt: string;
  media: HeldMedia[];
  /** When it was held; past `HELD_FOR_MS` it is purged. */
  heldAt: number;
}
interface StoredMedia extends Omit<HeldMedia, 'blob'> { bytes: ArrayBuffer; contentType: string }
interface StoredAnswer extends Omit<HeldAnswer, 'media'> { key: string; tab: string; media: StoredMedia[] }

/* ═══ THIS TAB ══════════════════════════════════════════════════════════ */
const TAB_KEY = 'waka.held.tab';
/** Where sessionStorage is refused, the tab id lives as long as the page. */
let pageTab: string | null = null;
function tabId(): string {
  try {
    const known = window.sessionStorage.getItem(TAB_KEY);
    if (known) return known;
    const made = crypto.randomUUID();
    window.sessionStorage.setItem(TAB_KEY, made);
    return made;
  } catch {
    return pageTab ??= crypto.randomUUID();
  }
}

/* ═══ THE STORE ═════════════════════════════════════════════════════════ */
const DATABASE = 'waka-held-answers-v2';
const STORE = 'answers';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('Held answers need IndexedDB')); return; }
    /* the first shape held rows for the whole device; nothing in it is kept */
    try { indexedDB.deleteDatabase('waka-held-answers'); } catch { /* never there */ }
    const opening = indexedDB.open(DATABASE, 1);
    opening.onupgradeneeded = () => {
      const store = opening.result.createObjectStore(STORE, { keyPath: 'key' });
      store.createIndex('tab', 'tab');
      store.createIndex('heldAt', 'heldAt');
    };
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error ?? new Error('Held answers unavailable'));
    opening.onblocked = () => reject(new Error('Held answers are open in an older tab'));
  });
}
async function transaction<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore, done: (value: T) => void) => void): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    let result: T;
    const tx = db.transaction(STORE, mode);
    tx.oncomplete = () => { db.close(); resolve(result); };
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error('Held answers failed')); };
    tx.onerror = () => { /* abort owns the rejection */ };
    try { work(tx.objectStore(STORE), (value) => { result = value; }); }
    catch (reason) { tx.abort(); reject(reason instanceof Error ? reason : new Error('Held answers failed')); }
  });
}

/** Delete, by their small indexed fields only (never their bytes), every
    row of another tab and every row past its day; then go on. */
function purge(store: IDBObjectStore, tab: string, then: () => void): void {
  const cutoff = Date.now() - HELD_FOR_MS;
  const byTab = store.index('tab').openKeyCursor();
  byTab.onsuccess = () => {
    const cursor = byTab.result;
    if (cursor) { if (cursor.key !== tab) store.delete(cursor.primaryKey); cursor.continue(); return; }
    const byAge = store.index('heldAt').openKeyCursor();
    byAge.onsuccess = () => {
      const old = byAge.result;
      if (old) { if (typeof old.key !== 'number' || old.key < cutoff) store.delete(old.primaryKey); old.continue(); return; }
      then();
    };
  };
}

function restore(value: StoredAnswer): HeldAnswer | null {
  if (!Number.isSafeInteger(value.index) || value.index < 0 || value.index > 2 || typeof value.requestId !== 'string'
    || typeof value.text !== 'string' || typeof value.prompt !== 'string' || !Array.isArray(value.media)) return null;
  const media: HeldMedia[] = [];
  for (const item of value.media) {
    /* by tag, not instanceof: a structured clone may come from another realm */
    if (Object.prototype.toString.call(item.bytes) !== '[object ArrayBuffer]' || typeof item.contentType !== 'string'
      || (item.type !== 'image' && item.type !== 'audio')) return null;
    const { bytes, contentType, ...rest } = item;
    media.push({ ...rest, blob: new Blob([bytes], { type: contentType }) });
  }
  const { key: _key, tab: _tab, media: _media, ...answer } = value;
  return { ...answer, media };
}

/** This tab's held answers, in question order (their bytes included: the upload needs them). */
export async function readHeldAnswers(): Promise<HeldAnswer[]> {
  try {
    const tab = tabId();
    const rows = await transaction<StoredAnswer[]>('readwrite', (store, done) => {
      purge(store, tab, () => {
        const request = store.index('tab').getAll(tab);
        request.onsuccess = () => done(request.result as StoredAnswer[]);
      });
    });
    return rows.map(restore).filter((row): row is HeldAnswer => Boolean(row)).sort((a, b) => a.index - b.index);
  } catch {
    return [];
  }
}

/** How many answers this tab holds, without reading any of them. */
export async function countHeldAnswers(): Promise<number> {
  try {
    const tab = tabId();
    return await transaction<number>('readwrite', (store, done) => {
      purge(store, tab, () => {
        const counting = store.index('tab').count(tab);
        counting.onsuccess = () => done(counting.result);
      });
    });
  } catch {
    return 0;
  }
}

/** Hold one answer, replacing this tab's earlier answer to the same question. */
export async function holdAnswer(answer: HeldAnswer): Promise<void> {
  /* bytes are read BEFORE the transaction opens, so it cannot expire mid-read */
  const media: StoredMedia[] = await Promise.all(answer.media.map(async ({ blob, ...rest }) =>
    ({ ...rest, bytes: await blob.arrayBuffer(), contentType: blob.type })));
  const tab = tabId();
  await transaction<void>('readwrite', (store, done) => {
    purge(store, tab, () => { store.put({ ...answer, media, tab, key: `${tab}:${answer.index}` } satisfies StoredAnswer); done(undefined); });
  });
}

/** Record progress on one answer in ONE readwrite transaction: an uploaded
    object's receipt, or a request id the answer now goes on under. */
export async function patchHeldAnswer(index: number, patch: { uploaded?: { at: number; receipt: NonNullable<HeldMedia['uploaded']> }; requestId?: string }): Promise<void> {
  const tab = tabId();
  await transaction<void>('readwrite', (store, done) => {
    const request = store.get(`${tab}:${index}`);
    request.onsuccess = () => {
      const row = request.result as StoredAnswer | undefined;
      if (!row) { done(undefined); return; }
      const media = patch.uploaded ? row.media.map((item, at) => (at === patch.uploaded!.at ? { ...item, uploaded: patch.uploaded!.receipt } : item)) : row.media;
      store.put({ ...row, media, ...(patch.requestId ? { requestId: patch.requestId } : {}) } satisfies StoredAnswer);
      done(undefined);
    };
  });
}

/** Forget this tab's held answers, and any keep pending on them. */
export async function clearHeldAnswers(): Promise<void> {
  endPendingKeep();
  try {
    const tab = tabId();
    await transaction<void>('readwrite', (store, done) => {
      const keys = store.index('tab').openKeyCursor(tab);
      keys.onsuccess = () => {
        const cursor = keys.result;
        if (!cursor) { done(undefined); return; }
        store.delete(cursor.primaryKey);
        cursor.continue();
      };
    });
  } catch { /* nothing held */ }
}

/* ═══ THE PENDING KEEP ═══════════════════════════════════════════════════
   Set right before an account action starts on the remember beat (Apple,
   Google, email, Sign in instead). sessionStorage: this tab only, and it
   survives the tab's own trip to Google or Apple and back. Good for an hour
   while the upload has not started, and until it is done once it has.
   Ended by the upload finishing, Not now, Start without these, and any
   other account change (`HeldAnswersGuard`). */
const KEEP_KEY = 'waka.held.keep';
interface PendingKeep { createdAt: number; started?: boolean }
export function startPendingKeep(): void {
  try { window.sessionStorage.setItem(KEEP_KEY, JSON.stringify({ createdAt: Date.now() } satisfies PendingKeep)); } catch { /* no keep: nothing will be uploaded */ }
}
export function pendingKeep(now = Date.now()): boolean {
  try {
    const raw = window.sessionStorage.getItem(KEEP_KEY);
    const keep = raw ? JSON.parse(raw) as PendingKeep : null;
    if (!keep || !Number.isFinite(keep.createdAt)) return false;
    if (keep.started) return true;
    if (now - keep.createdAt > KEEP_FOR_MS || keep.createdAt > now + 60_000) { endPendingKeep(); return false; }
    return true;
  } catch { return false; }
}
/** The upload began: from here the keep lasts until it is done or let go. */
export function markKeepStarted(): void {
  try {
    const raw = window.sessionStorage.getItem(KEEP_KEY);
    if (raw) window.sessionStorage.setItem(KEEP_KEY, JSON.stringify({ ...(JSON.parse(raw) as PendingKeep), started: true }));
  } catch { /* the hour still holds */ }
}
export function endPendingKeep(): void { try { window.sessionStorage.removeItem(KEEP_KEY); } catch { /* nothing pending */ } }
