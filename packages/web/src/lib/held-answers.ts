/**
 * ═══ THE THREE ANSWERS, HELD ON THIS DEVICE UNTIL THERE IS AN ACCOUNT ════
 *
 * Founder, 2026-11-30: onboarding comes first, and the sign up is its last
 * beat. A person answers the three questions before any account exists, so
 * the answers have to live somewhere until "Want me to remember this?" is
 * answered. They live HERE, in this browser's IndexedDB, and nowhere else:
 * nothing is sent to the server before an account exists (guest accounts
 * stay off on deployed stages), and no model reads them before then.
 *
 * A SHARED DEVICE IS THE CASE THIS FILE IS SHAPED BY (code review of
 * 1a6e3a45). The answers belong to whoever gave them, so:
 *
 *   - they go up ONLY to an account made or signed into from the remember
 *     beat of the same visit: the CLAIM below, kept in this tab's
 *     sessionStorage (which survives the same tab's trip to Google or Apple
 *     and back, and nothing else) and good for an hour;
 *   - they expire after a day, and are purged when read past it;
 *   - signing out, or any account arriving WITHOUT a claim, clears them
 *     (`HeldAnswersGuard`, `draft-eviction.ts`);
 *   - a visitor who finds answers waiting is asked whether to continue them
 *     or start fresh, never dropped into someone else's.
 *
 * THE BYTES ARE STORED INLINE (an ArrayBuffer and its type), never as a
 * stored Blob: WKWebView can restore a Blob's metadata and lose its body after
 * a relaunch (`inspiration-draft-store.ts` says the same for drafts).
 *
 * EACH ANSWER CARRIES ITS OWN REQUEST ID from the moment it is held, so the
 * upload after sign up is idempotent per account (`inspiration_save_requests`
 * is keyed by profile and request id).
 */

/** How long held answers wait for an account. */
export const HELD_FOR_MS = 24 * 60 * 60 * 1000;
/** How long a claim, made on the remember beat, may wait for its account. */
export const CLAIM_FOR_MS = 60 * 60 * 1000;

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
  /** Set once the server confirmed this answer for this profile. */
  saved?: { profileId: string; inspirationId: string };
  /** When it was held; past `HELD_FOR_MS` it is purged. */
  heldAt: number;
}
interface StoredMedia extends Omit<HeldMedia, 'blob'> { bytes: ArrayBuffer; contentType: string }
interface StoredAnswer extends Omit<HeldAnswer, 'media'> { media: StoredMedia[] }

const DATABASE = 'waka-held-answers';
const STORE = 'answers';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('Held answers need IndexedDB')); return; }
    const opening = indexedDB.open(DATABASE, 1);
    opening.onupgradeneeded = () => { opening.result.createObjectStore(STORE, { keyPath: 'index' }); };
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

function valid(row: unknown, now: number): row is StoredAnswer {
  const value = row as StoredAnswer | undefined;
  return Boolean(value && Number.isSafeInteger(value.index) && value.index >= 0 && value.index <= 2 && typeof value.requestId === 'string'
    && typeof value.text === 'string' && typeof value.prompt === 'string' && Array.isArray(value.media)
    && Number.isFinite(value.heldAt) && now - value.heldAt < HELD_FOR_MS && value.heldAt <= now + 60_000
    /* by tag, not instanceof: a structured clone may come from another realm */
    && value.media.every((item) => Object.prototype.toString.call(item.bytes) === '[object ArrayBuffer]' && typeof item.contentType === 'string'
      && (item.type === 'image' || item.type === 'audio')));
}
function restore(value: StoredAnswer): HeldAnswer {
  return { ...value, media: value.media.map(({ bytes, contentType, ...rest }) => ({ ...rest, blob: new Blob([bytes], { type: contentType }) })) };
}

/** Every held answer still within its day, in question order. Anything
    expired or unreadable is deleted as it is found. */
export async function readHeldAnswers(): Promise<HeldAnswer[]> {
  try {
    const now = Date.now();
    const rows = await transaction<StoredAnswer[]>('readwrite', (store, done) => {
      const kept: StoredAnswer[] = [];
      const request = store.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) { done(kept); return; }
        if (valid(cursor.value, now)) kept.push(cursor.value); else cursor.delete();
        cursor.continue();
      };
    });
    return rows.map(restore).sort((a, b) => a.index - b.index);
  } catch {
    return [];
  }
}

/** Hold one answer, replacing any earlier answer to the same question. */
export async function holdAnswer(answer: HeldAnswer): Promise<void> {
  /* bytes are read BEFORE the transaction opens, so it cannot expire mid-read */
  const media: StoredMedia[] = await Promise.all(answer.media.map(async ({ blob, ...rest }) =>
    ({ ...rest, bytes: await blob.arrayBuffer(), contentType: blob.type })));
  await transaction<void>('readwrite', (store, done) => { store.put({ ...answer, media } satisfies StoredAnswer); done(undefined); });
}

/** Record progress on one answer in ONE readwrite transaction, on the
    stored row as it is (no rehydrating its bytes): an uploaded object's
    receipt, or the server's confirmation. */
export async function patchHeldAnswer(index: number, patch: { uploaded?: { at: number; receipt: NonNullable<HeldMedia['uploaded']> }; saved?: HeldAnswer['saved'] }): Promise<void> {
  await transaction<void>('readwrite', (store, done) => {
    const request = store.get(index);
    request.onsuccess = () => {
      const row = request.result as StoredAnswer | undefined;
      if (!row) { done(undefined); return; }
      const media = patch.uploaded ? row.media.map((item, at) => (at === patch.uploaded!.at ? { ...item, uploaded: patch.uploaded!.receipt } : item)) : row.media;
      store.put({ ...row, media, ...(patch.saved ? { saved: patch.saved } : {}) } satisfies StoredAnswer);
      done(undefined);
    };
  });
}

/** Forget the answers confirmed for this profile, and only those. */
export async function clearHeldAnswersSavedTo(profileId: string): Promise<void> {
  await transaction<void>('readwrite', (store, done) => {
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) { done(undefined); return; }
      if ((cursor.value as StoredAnswer).saved?.profileId === profileId) cursor.delete();
      cursor.continue();
    };
  });
}

/** Forget every held answer and any claim on them. */
export async function clearHeldAnswers(): Promise<void> {
  forgetHeldClaim();
  try { await transaction<void>('readwrite', (store, done) => { store.clear(); done(undefined); }); } catch { /* nothing held */ }
}

/* ═══ THE CLAIM: "REMEMBER THESE", ASKED FOR IN THIS TAB ════════════════════
   Made the moment a person starts an account action on the remember beat
   (Apple, Google, email, Sign in instead). sessionStorage, so it lives in
   this tab only, survives the tab's own redirect through Google or Apple,
   and is gone when the tab closes; an hour at most either way. Only an
   account that arrives while it is fresh may receive the answers. */
const CLAIM_KEY = 'waka.held.claim';
export interface HeldClaim { nonce: string; createdAt: number }
export function startHeldClaim(): void {
  try { window.sessionStorage.setItem(CLAIM_KEY, JSON.stringify({ nonce: crypto.randomUUID(), createdAt: Date.now() } satisfies HeldClaim)); } catch { /* no claim: nothing will be uploaded */ }
}
export function freshHeldClaim(now = Date.now()): HeldClaim | null {
  try {
    const raw = window.sessionStorage.getItem(CLAIM_KEY);
    const claim = raw ? JSON.parse(raw) as HeldClaim : null;
    if (!claim || typeof claim.nonce !== 'string' || !Number.isFinite(claim.createdAt)) return null;
    if (now - claim.createdAt > CLAIM_FOR_MS || claim.createdAt > now + 60_000) { forgetHeldClaim(); return null; }
    return claim;
  } catch { return null; }
}
export function forgetHeldClaim(): void { try { window.sessionStorage.removeItem(CLAIM_KEY); } catch { /* nothing to forget */ } }
