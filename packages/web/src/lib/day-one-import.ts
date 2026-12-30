/**
 * ═══ BRING THEM IN ON DAY ONE (insight goal; founder, 2026-11-27, flow A) ═══
 *
 * A new person's first reading should come on day one, not day ten. Most
 * people already have a pile of saved things in other apps, so the creature
 * asks once: Photos, Files, Not now. Whatever they pick comes in as SEPARATE
 * saves, one per photo or file, through the same three steps every upload
 * takes (presign, PUT straight to the bucket, then the save itself) and the
 * same `createInspiration` the notepad's Save ends in. Nothing here invents a
 * way to read them: once they are saves, the hunch and the reading come the
 * usual way.
 *
 * WHAT THIS FILE OWNS: whether to ask, which picked files may come in, and
 * the queue that brings them. The bubble, the lights and the landing on the
 * field are `Home.tsx`'s, because that is where the field lives.
 *
 * NEVER A DEAD END. A file the sniffer refuses (a TIFF, an empty file) is
 * left out before anything is uploaded. One that fails on the way is tried
 * once more, quietly, under the SAME save identity, so a save that did land
 * behind a lost response is not made twice; a second failure leaves it out,
 * and a refusal that would only be refused again leaves it out at once (see
 * "WHICH FAILURES STOP" below). The account's hourly upload budget ending part
 * way through stops the queue, and the rest are left out too. The person is
 * told plainly that some, or none, came in, and what they can do about it.
 */
import { ApiError, createInspiration, presignAttachment, uploadToPresignedUrl, type ApiInspiration, type CreateInspirationRequest } from './api';
import type { WaitingSave } from './week-outbox';
import { attachmentFileContentType, inspectAttachmentFile } from './api/file-accept';
import { cleanedForUpload } from './clean-upload';
import { smallPicture } from './small-picture';
import { aiChatText } from './ai-chat-share';
import { inspirationLinks } from './inspiration-input';
import { KEEP_FILE_LIMIT } from './keep-ready';
import { inspectInspirationPhoto } from './inspiration-photo';
import { MANY_NOTES_LIMIT, looksPrivate, morePeople, readBrought, type BroughtNote } from './many-notes';
import { readProfileText, writeProfileText, type ProfileStorageScope } from './profile-storage';
import { isZip, wordsInZip } from './zip-words';

/** Which of the ask's two doors the files came through. */
export type ImportDoor = 'photos' | 'files';

/**
 * "A NEW PERSON": FEWER THAN THIS MANY SAVES. Onboarding keeps up to three
 * answers as saves, so a person fresh from it already has three; the ask is
 * still theirs then, and a couple more saves of their own do not make the
 * pile in their other apps any smaller.
 */
export const FEW_SAVES = 6;

/**
 * AT MOST THIS MANY AT ONCE, and this many bytes: the account's hourly upload
 * budget (`ATTACHMENT_UPLOAD_HOUR_LIMITS` in
 * `packages/api/src/lib/attachment-uploads.ts`, 20 uploads and six 25 MiB
 * attachments' worth of bytes). Picking more than the budget would only queue
 * uploads the server is bound to refuse, so the rest are left out up front.
 */
export const IMPORT_MAX_ITEMS = 20;
const IMPORT_MAX_BYTES = 25 * 1024 * 1024 * 6;
/** Notes to self upload nothing; this only keeps one pick from becoming a flood. */
const IMPORT_MAX_NOTES = 100;

/** Modest: a phone on a café's network, not a desktop on fibre. */
const IMPORT_CONCURRENCY = 3;

/* ═══ THE ASK IS ONCE, PER PROFILE ════════════════════════════════════════
   Any answer settles it: Photos and Files because the door was used, Not now
   because it was declined. After that the bar's photo button is the same
   door, and the bubble goes back to what it says. Remembered on the device
   per profile, like the weekly card's offer. */
const ASKED = 'import:asked';
export function importAnswered(scope: ProfileStorageScope | null): boolean {
  return readProfileText(scope, ASKED) !== '';
}
export function rememberImportAnswer(scope: ProfileStorageScope | null, answer: ImportDoor | 'not_now'): void {
  writeProfileText(scope, ASKED, answer);
}

/** One picked file, checked and typed, ready for the three steps. */
interface Upload { blob: File; type: 'image' | 'file'; contentType: string; name?: string }
/** A note to self: its words are the save, with nothing to upload. */
interface Words { type: 'words'; text: string; blob: File }
type Ready = Upload | Words;

/**
 * NOTES TO SELF COME IN AS THEIR WORDS (principles-as-context goal, Phase 5).
 * Apple Notes and Google Keep export one note per plain-text file, so a .txt
 * or .md picked through Files is a note the person wrote: its text becomes
 * the save's words, which the save's reaction and its stance can read as the
 * person's own voice. A file is one note; picking many makes many saves. One
 * longer than a save holds (the API's 8,192 characters), or empty, comes in
 * as a file, as before.
 */
const NOTE_TEXT_MAX = 8_192;
const NOTE_TYPES = new Set(['text/plain', 'text/markdown']);
async function noteWords(file: File, contentType: string): Promise<string | null> {
  if (!NOTE_TYPES.has(contentType) || file.size > NOTE_TEXT_MAX * 4) return null;
  const text = (await wordsIn(file)).replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').trim();
  return text && text.length <= NOTE_TEXT_MAX ? text : null;
}

/**
 * THE SAME CHECKS THE NOTEPAD MAKES (`addInspirationFiles` in `Home.tsx`):
 * a photo is sniffed by its bytes, a file is read against the server's list
 * and the 25 MiB cap, and a photo chosen through Files is still a photo.
 * Null is "left out": the save would be refused, so it is never uploaded.
 */
async function readyForImport(file: File, door: ImportDoor): Promise<Ready | null> {
  const name = file.name ? { name: file.name.slice(0, 255) } : {};
  try {
    if (door === 'files') {
      const verdict = inspectAttachmentFile(file);
      if (verdict.kind === 'file') {
        const words = await noteWords(file, verdict.contentType);
        if (words) return { type: 'words', text: words, blob: file };
        const blob = file.type === verdict.contentType ? file : new File([file], file.name, { type: verdict.contentType, lastModified: file.lastModified });
        return { blob, type: 'file', contentType: verdict.contentType, ...name };
      }
    }
    const photo = await inspectInspirationPhoto(file);
    return { blob: photo, type: 'image', contentType: photo.type, ...name };
  } catch {
    return null;
  }
}

/* ═══ A FILE OF NOTES, OPENED HERE FIRST (2026-12-29) ═══ A text file may hold
   years of notes to oneself, or a chat with somebody. It is read on the device
   before anything is sent: what is several is shown to be chosen from, a chat
   with somebody else's words in it stays out, and the rest go on as before.
   Two or more files of one note each are shown the same way: thirty notes are
   one act of bringing in, with one thought after it and not thirty. */
export interface SiftedFiles { rest: File[]; notes: BroughtNote[]; sure: boolean; notAll?: true; whole?: string; others: boolean; nothing: boolean;
  /** A zip that could not be read (`lib/zip-words`). */ unread?: true;
  /** Something in a zip was not words, and stayed out. */ wordsOnly?: true }
async function wordsIn(file: File): Promise<string> {
  const bytes = await file.arrayBuffer(), head = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  if (head[0] === 0xff && head[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  const text = new TextDecoder().decode(bytes);
  /* An old Korean text file. */
  return text.includes('\uFFFD') ? new TextDecoder('euc-kr').decode(bytes) : text;
}
/** What a zip holds is chosen from like any other, but never goes on without
    being shown: nothing in it was picked by name. And one chat with somebody
    in it keeps all of it out, because a chat may be saved in parts. */
export async function siftNotes(files: File[], myName?: string | null): Promise<SiftedFiles> {
  const rest: File[] = [], notes: BroughtNote[] = [], singles: Array<{ file: File; text: string }> = [];
  let sure = true, notAll = false, others = false, nothing = false, unread = false, wordsOnly = false, whole: string | undefined;
  const opened: Array<{ file: File; zipped: boolean }> = [];
  for (const file of files) {
    if (!isZip(file)) { opened.push({ file, zipped: false }); continue; }
    const inside = await wordsInZip(file).catch(() => null);
    if (!inside) { unread = true; continue; }
    if (!inside.texts.length) { nothing = true; continue; }
    const texts = await Promise.all(inside.texts.map(wordsIn));
    if (morePeople(texts) || texts.some(text => readBrought(text, myName).kind === 'others')) { others = true; continue; }
    wordsOnly ||= inside.more;
    opened.push(...inside.texts.map(text => ({ file: text, zipped: true })));
  }
  for (const { file, zipped } of opened.sort((a, b) => a.file.lastModified - b.file.lastModified)) {
    const type = attachmentFileContentType(file);
    if (!file.size || !type || !NOTE_TYPES.has(type) && type !== 'text/csv') { if (!zipped) rest.push(file); continue; }
    const text = await wordsIn(file).catch(() => ''), found = readBrought(text, myName);
    if (found.kind === 'others') others = true;
    else if (found.kind === 'many') {
      if (!found.notes.length) nothing = true;
      notes.push(...found.notes); sure &&= found.sure; notAll ||= Boolean(found.notAll);
      if (!found.chat && opened.length === 1) whole = text.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').trim();
    } else {
      const own = type === 'text/csv' ? null : await noteWords(file, type).catch(() => null);
      if (own) {
        const words = aiChatText(own) ?? own;
        if (!zipped) singles.push({ file, text: words });
        notes.push({ text: words, ...(looksPrivate(words) ? { aside: true as const } : {}) });
      } else if (!zipped) rest.push(file);
      else if (type === 'text/csv') wordsOnly = true; else if (text.trim()) notAll = true;
    }
  }
  const zips = { ...(unread ? { unread: true as const } : {}), ...(wordsOnly ? { wordsOnly: true as const } : {}) };
  /* One note in one file is what it always was. */
  if (notes.length === 1 && singles.length === 1) return { rest: files.filter(file => rest.includes(file) || file === singles[0]!.file), notes: [], sure: true, others, nothing, ...zips };
  /* Words were there, and none of them could be shown: a very long one, or a table. */
  if (!notes.length && !others && !nothing && opened.some(one => one.zipped)) zips.unread = true;
  return { rest: files.filter(file => rest.includes(file)), notes: notes.slice(-MANY_NOTES_LIMIT), sure, ...(notAll || notes.length > MANY_NOTES_LIMIT ? { notAll: true as const } : {}), ...(whole ? { whole } : {}), others, nothing, ...zips };
}

/* ═══ WHICH FAILURES STOP, WHICH ARE TRIED AGAIN, WHICH ARE LEFT OUT ══════
   (code review, 2026-11-27.) A failure is read by WHERE it happened, because
   the same status means different things at the API and at the bucket:
     - THE API refusing the session (401, 403) or the account's hourly upload
       budget (429 `attachment_upload_capacity`) stops the whole queue: nothing
       after it can land either.
     - THE BUCKET refusing a PUT (a 403 from an expired or mismatched signed
       URL), a lost response (status 0), a timeout, a 408, another 429 or a
       5xx is tried once more. The upload is tried again with a fresh ticket,
       which is what the notepad's own retry does (`uploadInspirationMedia`:
       "retry gets a fresh ticket; completed earlier files remain").
     - Anything else the API says no to (400 or 413 validation, 409
       `save_request_conflict`) would say no again, so the item is left out
       at once. */
type Stage = 'api' | 'bucket';
class QueueStop extends Error { constructor(readonly capacity: boolean) { super('import_stopped'); } }
function stopsTheQueue(reason: unknown, stage: Stage): QueueStop | null {
  if (!(reason instanceof ApiError) || stage !== 'api') return null;
  if (reason.code === 'attachment_upload_capacity') return new QueueStop(true);
  return reason.status === 401 || reason.status === 403 ? new QueueStop(false) : null;
}
function triedAgain(reason: unknown, stage: Stage): boolean {
  if (!(reason instanceof ApiError)) return true;
  const { status } = reason;
  if (stage === 'bucket' && status === 403) return true;
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

/** HOW LONG TO WAIT BEFORE THE ONE RETRY of a failure that may pass (a busy
    server, a dropped connection): 1.5s and up to a second more, so three
    workers that failed together do not all come back at once. A bucket 403
    needs no wait, only a fresh ticket. */
function pauseBefore(reason: unknown, stage: Stage): number {
  if (reason instanceof ApiError && stage === 'bucket' && reason.status === 403) return 0;
  return 1_500 + Math.round(Math.random() * 1_000);
}
function waitOut(ms: number, signal: AbortSignal): Promise<void> {
  if (!ms || signal.aborted) return Promise.resolve();
  return new Promise(done => {
    const timer = setTimeout(finish, ms);
    function finish() { clearTimeout(timer); signal.removeEventListener('abort', finish); done(); }
    signal.addEventListener('abort', finish, { once: true });
  });
}

/** The deadline on one try, presign to save, as `uploadInspirationMedia` sets
    on each transfer: a stalled PUT fails, and the run always finishes. */
const TRANSFER_DEADLINE_MS = 120_000;

/* WHAT THE NETWORK WOULD NOT TAKE WAITS (2026-12-28). It was counted as left
   out and had to be chosen again, which in a hall with weak wifi was most of
   a day's screenshots. After its two tries it is handed on, under the same
   request id once it was sent, to the line every other waiting save is in
   (`week-outbox`), and it arrives by itself. Refusals are still left out. */
type Unsent = (save: WaitingSave) => Promise<void>;
async function handOn(onUnsent: Unsent | undefined, save: WaitingSave): Promise<'waits' | null> {
  if (!onUnsent) return null;
  try { await onUnsent(save); return 'waits'; } catch { return null; /* the device had no space for it: left out, and said */ }
}

/**
 * ONE SAVE FOR ONE ITEM, tried twice at most. The upload is not repeated once
 * it reached the bucket (a second presign would spend a second place in the
 * hourly budget for bytes already there), and the save keeps one request id
 * across both tries, so the server replays rather than saving it twice.
 */
async function bringOne(item: Ready, profileId: string, signal: AbortSignal, onUnsent?: Unsent, fromMoment?: string): Promise<ApiInspiration | 'waits' | null> {
  const requestId = crypto.randomUUID();
  if (item.type === 'words') return bringWords(item, profileId, requestId, signal, onUnsent);
  let uploaded: { key: string; contentType: string; size: number; small?: string } | null = null;
  let pause = 0, body: CreateInspirationRequest | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (signal.aborted) return null;
    const transfer = new AbortController();
    const abort = () => transfer.abort(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    const deadline = setTimeout(() => transfer.abort(new DOMException('Upload timed out', 'TimeoutError')), TRANSFER_DEADLINE_MS);
    let stage: Stage = 'api';
    try {
      if (!uploaded) {
        /* A picture goes without its place and device; the size signed is the size sent. */
        const blob = await cleanedForUpload(item.blob);
        const signed = await presignAttachment({ filename: item.name || 'attachment', contentType: item.contentType, size: blob.size }, transfer.signal, { profile: profileId });
        stage = 'bucket';
        await uploadToPresignedUrl(signed.uploadUrl, blob, signed.headers, transfer.signal);
        if (transfer.signal.aborted) throw transfer.signal.reason;
        const small = item.type === 'image' ? await smallPicture(blob) : null;
        uploaded = { key: signed.key, contentType: item.contentType, size: blob.size, ...(small ? { small } : {}) };
        stage = 'api';
      }
      /* A FILE DOES NOT NAME A KIND (as in `keepIt`): a photo alone is an
         'image', a file alone is a 'note'. */
      body = {
        text: '', kind: item.type === 'image' ? 'image' : 'note', source: 'app', arrivedVia: 'import', ...(fromMoment ? { fromMoment } : {}),
        attachments: [{ type: item.type, ...uploaded, ...(item.name ? { name: item.name } : {}) }],
      };
      return await createInspiration(body, { profile: profileId, requestId, signal: transfer.signal });
    } catch (reason) {
      const stop = stopsTheQueue(reason, stage);
      if (stop) throw stop;
      if (signal.aborted || !triedAgain(reason, stage)) return null;
      if (attempt === 1 || navigator.onLine === false) {
        return handOn(onUnsent, { text: '', arrivedVia: 'import', ...(fromMoment ? { fromMoment } : {}), ...(body ? { sent: { requestId, input: body } } : {}),
          media: [{ id: crypto.randomUUID(), type: item.type, blob: item.blob, ...(item.name ? { name: item.name } : {}), ...(uploaded ? { uploaded } : {}) }] });
      }
      pause = attempt === 0 ? pauseBefore(reason, stage) : 0;
    } finally {
      clearTimeout(deadline);
      signal.removeEventListener('abort', abort);
    }
    await waitOut(pause, signal);
  }
  return null;
}

/** A note's words: one save, no upload, the same one retry under the same
    request id, and the same reading of what stops the queue. */
async function bringWords(item: Words, profileId: string, requestId: string, signal: AbortSignal, onUnsent?: Unsent): Promise<ApiInspiration | 'waits' | null> {
  const body: CreateInspirationRequest = { text: aiChatText(item.text) ?? item.text, kind: 'note', source: 'app', arrivedVia: 'import' };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (signal.aborted) return null;
    try {
      /* An exported AI chat picked as a note keeps the AI's lines as quotes,
         as a paste or a share does, so they are never read as the person's words. */
      return await createInspiration(body, { profile: profileId, requestId, signal });
    } catch (reason) {
      const stop = stopsTheQueue(reason, 'api');
      if (stop) throw stop;
      if (signal.aborted || !triedAgain(reason, 'api')) return null;
      if (attempt === 1 || navigator.onLine === false) return handOn(onUnsent, { text: body.text, media: [], sent: { requestId, input: body } });
      await waitOut(pauseBefore(reason, 'api'), signal);
    }
  }
  return null;
}

/**
 * WHAT WAS PASTED IN SETTINGS IS ONE SAVE (founder, 2026-12-28: "Some of
 * these are dead ends, such as like bring from a different app"). A link in
 * it is attached as the notepad attaches one, so a copied post is read and
 * not only its address; a copied AI chat keeps the AI's lines as quotes.
 * `requestId` is the caller's, one per text, so pressing Save again after a
 * lost answer is the same save. It rejects when it did not land.
 */
export function bringInWords(words: string, options: { profile: string; requestId: string }): Promise<ApiInspiration> {
  const text = aiChatText(words) ?? words.trim();
  const attachments = inspirationLinks(text).flatMap(link => link.url ? [{ type: 'link' as const, url: link.url }] : []).slice(0, KEEP_FILE_LIMIT);
  return createInspiration({ text, kind: attachments.length ? 'mixed' : 'note', source: 'app', arrivedVia: 'import', ...(attachments.length ? { attachments } : {}) }, options);
}

/** How a run ended. `capacity` is the hourly upload budget running out;
    what waits for the network is neither landed nor left out. */
export interface ImportOutcome { landed: number; leftOut: number; capacity: boolean }

/**
 * THE QUEUE. Checks every pick, keeps what fits the hourly budget, and brings
 * them in a few at a time. `onLanded` is called as each save lands, in the
 * order they land, which is what lets the field light up one by one rather
 * than all at the end. It never rejects for one item's sake. The API does not
 * say how much of the hour's budget earlier uploads used, so a pick that fits
 * the cap can still meet the 429 part way; the queue stops there and the rest
 * are counted as left out.
 */
export async function bringInImports(input: {
  files: File[]; door: ImportDoor; profileId: string; signal: AbortSignal;
  /** With the file it was picked as. */
  onLanded: (saved: ApiInspiration, from: File) => void;
  /** Takes what the network would not (see `handOn`). */
  onUnsent?: Unsent;
  /** The talk whose page they were chosen on. */
  fromMoment?: string;
}): Promise<ImportOutcome> {
  const checked = await Promise.all(input.files.map(file => readyForImport(file, input.door)));
  const queue: Array<{ item: Ready; from: File }> = [];
  let bytes = 0, uploads = 0, notes = 0;
  for (const [at, item] of checked.entries()) {
    if (!item) continue;
    const from = input.files[at]!;
    /* A note uploads nothing, so it spends none of the hour's upload budget. */
    if (item.type === 'words') { if (notes < IMPORT_MAX_NOTES) { queue.push({ item, from }); notes += 1; } continue; }
    if (uploads >= IMPORT_MAX_ITEMS || bytes + item.blob.size > IMPORT_MAX_BYTES) continue;
    queue.push({ item, from }); uploads += 1; bytes += item.blob.size;
  }
  let landed = 0, waits = 0, next = 0, stopped = false, capacity = false;
  const worker = async () => {
    while (!stopped && !input.signal.aborted && next < queue.length) {
      const { item, from } = queue[next++]!;
      try {
        const saved = await bringOne(item, input.profileId, input.signal, input.onUnsent, input.fromMoment);
        if (saved === 'waits') waits += 1;
        else if (saved && !input.signal.aborted) { landed += 1; input.onLanded(saved, from); }
      } catch (reason) {
        stopped = true;
        if (reason instanceof QueueStop && reason.capacity) capacity = true;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(IMPORT_CONCURRENCY, queue.length) }, worker));
  return { landed, leftOut: input.files.length - landed - waits, capacity };
}
