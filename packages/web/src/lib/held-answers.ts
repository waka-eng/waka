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
 * THE BYTES ARE STORED INLINE (an ArrayBuffer and its type), never as a
 * stored Blob: WKWebView can restore a Blob's metadata and lose its body after
 * a relaunch (`inspiration-draft-store.ts` says the same for drafts), and a
 * held answer has to survive a reload and a trip to Google and back.
 *
 * EACH ANSWER CARRIES ITS OWN REQUEST ID from the moment it is held, so the
 * upload after sign up is idempotent per account (`inspiration_save_requests`
 * is keyed by profile and request id): a reload, a second tab or a returning
 * redirect replays the same save instead of making a second one. The local
 * copy is cleared only after the server has confirmed every answer.
 */
import type { CreateInspirationRequest } from './api';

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

function restore(row: unknown): HeldAnswer | null {
  const value = row as StoredAnswer | undefined;
  if (!value || !Number.isSafeInteger(value.index) || value.index < 0 || value.index > 2 || typeof value.requestId !== 'string'
    || typeof value.text !== 'string' || typeof value.prompt !== 'string' || !Array.isArray(value.media)) return null;
  const media: HeldMedia[] = [];
  for (const item of value.media) {
    /* by tag, not instanceof: a structured clone may come from another realm */
    if (Object.prototype.toString.call(item.bytes) !== '[object ArrayBuffer]' || typeof item.contentType !== 'string' || (item.type !== 'image' && item.type !== 'audio')) return null;
    const { bytes, contentType, ...rest } = item;
    media.push({ ...rest, blob: new Blob([bytes], { type: contentType }) });
  }
  return { ...value, media };
}

/** Every held answer, in question order. Unreadable rows are left out. */
export async function readHeldAnswers(): Promise<HeldAnswer[]> {
  try {
    const rows = await transaction<unknown[]>('readonly', (store, done) => {
      const request = store.getAll();
      request.onsuccess = () => done(request.result as unknown[]);
    });
    return rows.map(restore).filter((row): row is HeldAnswer => Boolean(row)).sort((a, b) => a.index - b.index);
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

/** Record progress on one answer (an uploaded object, a confirmed save). */
export async function updateHeldAnswer(index: number, patch: Partial<Pick<HeldAnswer, 'saved'>> & { media?: HeldMedia[] }): Promise<void> {
  const current = (await readHeldAnswers()).find((row) => row.index === index);
  if (!current) return;
  await holdAnswer({ ...current, ...patch });
}

/** Forget every held answer: only after the server confirmed them all. */
export async function clearHeldAnswers(): Promise<void> {
  try { await transaction<void>('readwrite', (store, done) => { store.clear(); done(undefined); }); } catch { /* nothing held */ }
  forgetHeldClaim();
}

/* ═══ "REMEMBER THESE", ASKED FOR AND NOT YET DONE ═════════════════════════
   Set the moment a person presses a way on "Want me to remember this?", read
   synchronously by the route guard: an account that already exists (Google
   that already had a WAKA, "Sign in instead") is let back onto /onboarding
   just long enough to receive the answers, instead of being sent home with
   them still on the device. */
const CLAIM_KEY = 'waka.held.claim';
export function markHeldClaim(): void { try { window.localStorage.setItem(CLAIM_KEY, '1'); } catch { /* the upload still runs for a new account */ } }
export function heldClaimPending(): boolean { try { return window.localStorage.getItem(CLAIM_KEY) === '1'; } catch { return false; } }
export function forgetHeldClaim(): void { try { window.localStorage.removeItem(CLAIM_KEY); } catch { /* nothing to forget */ } }

/** What an answer is, as the create API names it. */
export function heldKind(text: string, media: Array<{ type: 'image' | 'audio' }>): CreateInspirationRequest['kind'] {
  if (!media.length) return 'note';
  return media.length === 1 && !text.trim() ? media[0]!.type : 'mixed';
}
