/**
 * SAVES THAT WAIT ARRIVE BY THEMSELVES, IN ORDER, ONCE EACH.
 *
 * Built for the cohort's week (goal `the-week-comes-home`, E1); since
 * 2026-12-28 it is where every save from home's note waits when it cannot go
 * straight through, so one save waiting never stops the next being written.
 * (The storage key keeps its first name, so what an older build left waiting
 * still arrives.)
 *
 * A save is written on the device FIRST and only then leaves the note:
 *   - its words, its request id and where it goes in the cohort are one entry
 *     of an index in `localStorage`, scoped to the account and profile;
 *   - its pictures, recordings and files are a row of the draft store
 *     (`inspiration-draft-store`), marked `queued` so no composer adopts it
 *     and signing out does not clear it: it is work the person DID submit,
 *     the same rule `pendingSave:` has always had (`draft-eviction`).
 * Words alone need no draft row, so they wait where IndexedDB is blocked too.
 *
 * `flushWeekOutbox` sends oldest first. What each answer means (`verdictOf`):
 *   - THE NETWORK, a busy server, a session that ran out: it waits, and
 *     everything behind it waits too, so the order holds. One save that keeps
 *     failing while others could go (a picture too heavy for this wifi, a
 *     server error on this one) is stepped past after `STEP_PAST` tries, or at
 *     once when the hour's uploads are spent: it still waits, and it blocks
 *     nothing.
 *   - MAY HAVE REACHED THE SERVER (`sent`): asked by its request id before
 *     anything is sent again. The body is frozen with it, and the server keeps
 *     one save per id, so a lost answer can never make two.
 *   - REFUSED for good (too large, not allowed): it leaves the line and is
 *     kept, marked, until the person opens it (`reopenRefused`).
 *   - the cohort refuses the placement: the save stays, private.
 */
import { createInspiration, fetchInspiration, fetchInspirationSaveRequest, type ApiInspiration, type CreateInspirationRequest } from "./api";
import { addInspirationReflection } from "./api/inspirations";
import { ApiError } from "./api/http";
import { forgetTalks } from "./talk-notes";
import { forgetCohortPlacements, placeSaveInCohort } from "./cohort-placement";
import { DraftProblem } from "./draft-problem";
import { uploadInspirationMedia } from "./inspiration-media-upload";
import { forgetStoresOf } from "./device-stores";
import { helpIn, orHeard, type Help } from "./help-heard";
import { loadInspirationDraft, newInspirationDraft, settleInspirationMediaDraft, writeInspirationDraft,
  type InspirationDraftMedia } from "./inspiration-draft-store";
import { inspirationInputMedia } from "./inspiration-input";
import { talkOwed } from "./talk-owed";
import { anotherAccountHere } from "./whose-session";
import { forgetDevice, profileStorageKey, type ProfileStorageScope } from "./profile-storage";

export interface WeekPlacement { groupId: string; momentId: string | null }
type Door = CreateInspirationRequest["arrivedVia"];
export interface WaitingThought {
  question: string;
  answer: string;
  requestId: string;
}

export interface WaitingSave {
  text: string; media: InspirationDraftMedia[]; arrivedVia?: Door; /** the talk whose page it was taken from */ fromMoment?: string;
  /** A save that was already being sent goes on under its own id, with the
      exact words it was sent with: it may have reached the server. */
  sent?: { requestId: string; input: CreateInspirationRequest };
  /** Known server inspiration id when only a follow-up thought still needs delivery. */
  inspirationId?: string;
  /** Optional thought written alongside a broadcasted inspiration so it survives leaving offline. */
  thought?: WaitingThought;
  /** One of many brought in at once: `behind` while more follow it, `last` for the one that speaks for them. */
  among?: "behind" | "last";
  /** Already refused by the server: kept to be opened, never sent. */
  refused?: true;
}
interface OutboxEntry {
  requestId: string; placement: WeekPlacement | null; createdAt: number;
  /** The draft row holding its files (and its words, from an older build). */
  draftId?: string;
  /** The exact body, once it is known; never changed after it was sent. */
  input?: CreateInspirationRequest; arrivedVia?: Door; fromMoment?: string;
  sent?: true; tries?: number; among?: WaitingSave["among"]; refused?: true; inspirationId?: string;
  thought?: WaitingThought;
  /** What was written beside its files, whose draft is not read in a moment (`outboxHelp`). */ words?: string;
}

function key(scope: ProfileStorageScope): string {
  const name = profileStorageKey(scope, "weekOutbox");
  if (!name) throw new Error("The outbox needs an owner");
  return name;
}
function read(scope: ProfileStorageScope): OutboxEntry[] {
  try {
    const rows = JSON.parse(localStorage.getItem(key(scope)) ?? "[]") as OutboxEntry[];
    return Array.isArray(rows) ? rows.filter((row) => typeof row?.requestId === "string" && (typeof row.draftId === "string" || typeof row.input?.text === "string")) : [];
  } catch { return []; }
}
/** One change to the index at a time, across tabs too where the browser has
    locks, and read back: a save the device did not keep must not be told it was. */
async function change(scope: ProfileStorageScope, next: (rows: OutboxEntry[]) => OutboxEntry[]): Promise<void> {
  const name = key(scope);
  const apply = () => {
    const rows = next(read(scope));
    if (!rows.length) localStorage.removeItem(name);
    else {
      const raw = JSON.stringify(rows);
      localStorage.setItem(name, raw);
      if (localStorage.getItem(name) !== raw) throw new Error("The device did not keep this save");
    }
  };
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (locks) await locks.request(`waka-outbox:${name}`, apply); else apply();
  tell({ scope, kind: "changed" });
}

/* ═══ WHO IS WATCHING ═══ Home draws the waiting light and lands what
   arrives; the app's shell sends (`WeekOutboxFlush`). */
export type OutboxNews = { scope: ProfileStorageScope } & ({ kind: "changed" | "added" } | { kind: "landed"; made: ApiInspiration; among?: WaitingSave["among"] } | { kind: "rested"; newest: ApiInspiration; among?: WaitingSave["among"] });
const watching = new Set<(news: OutboxNews) => void>();
export function watchOutbox(watcher: (news: OutboxNews) => void): () => void {
  watching.add(watcher);
  return () => { watching.delete(watcher); };
}
function tell(news: OutboxNews): void { for (const watcher of [...watching]) watcher(news); }

/* ═══ "NOT SENT" IS SAID ONLY ONCE A TRY HAS FAILED (2026-12-30) ═══ Back online it was
   said for the second and a half in which everything was on its way. A try with no network
   is no try, and a network that comes or goes begins it anew. */
const failing = new Set<string>();
/** The last try with a network did not get through, and nothing has since. */
export const outboxFailing = (scope: ProfileStorageScope): boolean => failing.has(key(scope));
export function outboxBeginsAnew(scope: ProfileStorageScope): void { if (failing.delete(key(scope))) tell({ scope, kind: "changed" }); }
/** One that set out by itself, before it was in this line, counts as well. */
export function outboxTryFailed(scope: ProfileStorageScope): void {
  if (navigator.onLine === false || failing.has(key(scope))) return;
  failing.add(key(scope)); tell({ scope, kind: "changed" });
}

/** How many saves are still waiting to be sent (never shown as a number). `own`: leaving out many brought in at once. */
export function weekOutboxWaiting(scope: ProfileStorageScope, own = false): number {
  return read(scope).filter((row) => !row.refused && !(own && row.among)).length;
}
/** Whether what waits, of their own just now, says that they need somebody (`help-heard`): heard here, before anything is sent. */
const heardIn = new Map<string, Help | null>();
export function outboxHelp(scope: ProfileStorageScope): Help | null {
  let help: Help | null = null;
  for (const row of read(scope)) for (const text of row.refused || row.among ? [] : [row.input?.text ?? row.words, row.thought?.answer]) {
    if (!text) continue;
    if (!heardIn.has(text)) { if (heardIn.size > 50) heardIn.clear(); heardIn.set(text, helpIn(text)); }
    help = orHeard(help, heardIn.get(text)!);
  }
  return help;
}
/** Broadcasted item ids whose save is currently queued in the outbox (excluding refused). */
export function listItemsWaiting(scope: ProfileStorageScope): Set<string> {
  const ids = new Set<string>();
  for (const row of read(scope)) {
    if (row.refused) continue;
    const itemId = row.input?.fromList?.itemId;
    if (typeof itemId === "string" && itemId) ids.add(itemId);
  }
  return ids;
}
/** Everyone on this account something waits for, them first: an agent's memory
    has a line of its own, and nobody signs in as an agent to send it. */
export function outboxOwners(first: ProfileStorageScope): ProfileStorageScope[] {
  const mine = `waka.profile:${encodeURIComponent(first.accountId)}:`, end = ":weekOutbox", owners = [first];
  try {
    for (const name of Object.keys(localStorage)) {
      const profileId = name.startsWith(mine) && name.endsWith(end) ? decodeURIComponent(name.slice(mine.length, -end.length)) : "";
      if (profileId && profileId !== first.profileId) owners.push({ accountId: first.accountId, profileId });
    }
  } catch { /* nothing readable waits */ }
  return owners.filter((owner) => weekOutboxWaiting(owner) > 0);
}
/** The oldest save the server refused, until it is opened. */
export function refusedSave(scope: ProfileStorageScope): string | null {
  return read(scope).find((row) => row.refused)?.requestId ?? null;
}

/**
 * WHAT A NOTE IS SENT AS, said once for the note's own Save and for one that
 * waited. A link typed in the words goes up as a link, so its page is read
 * (audit 2026-12-23 finding 8). A FILE DOES NOT NAME A KIND: there is no
 * 'file' kind on the server, and a PDF with words is still a note, so files
 * are left out of the count and a file beside a photo is 'mixed'.
 */
export function inspirationBody(text: string, media: InspirationDraftMedia[], arrivedVia?: Door, fromMoment?: string): CreateInspirationRequest {
  const words = text.trim();
  const attachments = inspirationInputMedia(words, media).map((item): NonNullable<CreateInspirationRequest["attachments"]>[number] => {
    // An unnamed upload is sent unnamed; its label is the reader's to say.
    const name = item.name && !item.id.startsWith("text-link:") ? { name: item.name } : {};
    if (item.type === "link" && item.url) return { type: "link", url: item.url, ...name };
    if (!item.uploaded || item.type === "link") throw new DraftProblem("worldComposerNotUploaded");
    return { type: item.type, ...item.uploaded, ...name };
  });
  const kinded = attachments.filter((item) => item.type !== "file");
  const only = attachments.length === 1 && !words ? attachments[0]!.type : null;
  return { text: words, kind: only && only !== "file" ? only : kinded.length ? "mixed" : "note", source: "app",
    ...(arrivedVia ? { arrivedVia } : {}), ...(fromMoment ? { fromMoment } : {}), ...(attachments.length ? { attachments } : {}) };
}

/**
 * Keep one press on the device; it is sent by `flushWeekOutbox`. Every
 * piece's files are written before any joins the line, so a press that fails
 * half way queues nothing, throws, and the note keeps its words.
 */
export async function enqueueWeekSaves(scope: ProfileStorageScope, pieces: WaitingSave[], placement: WeekPlacement | null): Promise<void> {
  const entries: OutboxEntry[] = [];
  for (const piece of pieces) {
    const entry: OutboxEntry = { requestId: piece.sent?.requestId ?? crypto.randomUUID(), placement, createdAt: Date.now(),
      ...(piece.arrivedVia ? { arrivedVia: piece.arrivedVia } : {}), ...(piece.fromMoment ? { fromMoment: piece.fromMoment } : {}), ...(piece.sent ? { input: piece.sent.input, sent: true as const } : {}), ...(piece.inspirationId ? { inspirationId: piece.inspirationId } : {}), ...(piece.thought ? { thought: piece.thought } : {}), ...(piece.refused ? { refused: true as const } : {}), ...(piece.among ? { among: piece.among } : {}) };
    if (piece.media.some((item) => item.blob)) {
      const draft = { ...newInspirationDraft(piece.text), media: piece.media.map(({ uploadError: _, ...item }) => item), revision: 1, queued: true as const };
      try { await writeInspirationDraft(scope, draft, 0); entry.draftId = draft.id; if (piece.text.trim()) entry.words = piece.text; }
      /* Its files are already with the server and the device has no space for
         a second copy: the save can still go. */
      catch (error) { if (!entry.input) throw error; }
    } else entry.input ??= { ...inspirationBody(piece.text, piece.media, piece.arrivedVia, piece.fromMoment), ...(piece.among === "behind" ? { oneOfMany: true as const } : {}) };
    entries.push(entry);
  }
  await change(scope, (rows) => [...rows.filter((row) => !entries.some((one) => one.requestId === row.requestId)), ...entries]);
  tell({ scope, kind: "added" });
}

/* ═══ WHAT AN ANSWER MEANS ═══ `line`: true of everything waiting (no
   network, signed out, too many requests), so the line stops here. `this`:
   true of this one, so the rest may pass it. `again`: the bucket no longer has
   this upload; its bytes are here and go up again. */
type Verdict = "line" | "this" | "spent" | "again" | "refused" | "gone";
function verdictOf(error: unknown): Verdict {
  const upload = error instanceof DraftProblem;
  const cause = upload ? (error as { cause?: unknown }).cause : error;
  if (upload && !cause) return "refused"; /* a file the note itself marked as impossible */
  if (!(cause instanceof ApiError)) return upload ? "this" : "line";
  const { status, code } = cause;
  if (status === 401) return "line";
  if (code === "attachment_upload_capacity") return "spent";
  if (code === "attachment_upload_missing" || code === "attachment_erased" || code === "attachment_already_attached" || code === "attachment_owner_mismatch" || code === "attachment_upload_mismatch") return "again";
  if (code === "saved_item_removed") return "gone";
  if (upload && (status === 0 || status === 408)) return "this"; /* words may get through where a picture cannot */
  if (status === 0 || status === 408 || status === 429) return "line";
  if (code === "object_store" || code === "save_in_progress" || status >= 500 || status === 200) return "this";
  /* A profile this session cannot see is answered as one that does not exist:
     the person signed in changed under this tab. Theirs waits for them. */
  if (status === 404) return "line";
  return "refused";
}
/** True when a save that failed so may still arrive: it waits, it is not lost. */
export const mayStillArrive = (error: unknown): boolean => !["refused", "gone"].includes(verdictOf(error));

const STEP_PAST = 3;
/** One request's longest wait. A hall's wifi can accept a request and never
    answer; without this one such request would hold the line for good. */
const ANSWER_MS = 10_000;
async function within<T>(signal: AbortSignal, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const own = new AbortController();
  const stop = () => own.abort(signal.reason);
  if (signal.aborted) stop(); else signal.addEventListener("abort", stop, { once: true });
  const timer = setTimeout(() => own.abort(new DOMException("No answer", "TimeoutError")), ANSWER_MS);
  try { return await work(own.signal); }
  finally { clearTimeout(timer); signal.removeEventListener("abort", stop); }
}

/* One send at a time per profile: a second call waits for the first, then
   sends only what is still waiting. Across tabs, the browser's lock. */
const sending = new Map<string, Promise<unknown>>();

/** Send what is waiting, oldest first. Returns what landed; throws while something still waits. */
export function flushWeekOutbox(scope: ProfileStorageScope, signal: AbortSignal = new AbortController().signal): Promise<ApiInspiration[]> {
  const name = key(scope);
  const send = () => sendWaiting(scope, signal);
  const run = (sending.get(name) ?? Promise.resolve()).catch(() => undefined)
    .then(async (): Promise<ApiInspiration[]> => (typeof navigator !== "undefined" && navigator.locks ? await navigator.locks.request(`waka-outbox-send:${name}`, { signal }, send) : send()));
  sending.set(name, run);
  return run;
}

async function sendWaiting(scope: ProfileStorageScope, signal: AbortSignal): Promise<ApiInspiration[]> {
  const landed: ApiInspiration[] = [];
  let among: WaitingSave["among"];
  let passed: unknown = null;
  const update = (requestId: string, now: Partial<OutboxEntry>) => change(scope, (rows) => rows.map((row) => (row.requestId === requestId ? { ...row, ...now } : row)));
  const forget = async (requestId: string) => { await change(scope, (rows) => rows.filter((row) => row.requestId !== requestId)); if (!weekOutboxWaiting(scope)) failing.delete(key(scope)); };
  try {
    /* What has been stepped past goes last from then on: a picture that takes
       two minutes to fail must not stand in front of each new sentence. Nor
       may a hundred old notes brought in: their own new words go first. */
    const all = read(scope), line = [...all.filter((row) => !row.among), ...all.filter((row) => row.among)], stuck = (row: OutboxEntry) => (row.tries ?? 0) >= STEP_PAST;
    for (const { requestId } of [...line.filter((row) => !stuck(row)), ...line.filter(stuck)]) {
      if (signal.aborted) throw signal.reason;
      const entry = read(scope).find((row) => row.requestId === requestId);
      if (!entry || entry.refused) continue;
      try {
        await sendOne(scope, entry, signal, (now) => update(requestId, now), (made) => { landed.push(made); failing.delete(key(scope)); among = entry.among; tell({ scope, kind: "landed", made, among }); });
        await forget(requestId);
      } catch (error) {
        /* The person left, or the app is closing: nothing was learned. */
        if (signal.aborted) throw error;
        const verdict = verdictOf(error);
        if (verdict === "line" || verdict === "this" || verdict === "spent") outboxTryFailed(scope);
        if (verdict === "line") throw error;
        if (verdict === "refused") { await update(requestId, { refused: true }); continue; }
        if (verdict === "gone") { await settleFiles(scope, entry, "removed"); await forget(requestId); continue; }
        if (verdict === "again" && !(await forgetReceipts(scope, entry))) { await update(requestId, { refused: true }); continue; }
        const tries = verdict === "spent" ? STEP_PAST : (entry.tries ?? 0) + 1;
        await update(requestId, { tries, ...(verdict === "again" ? { input: undefined } : {}) });
        if (tries >= STEP_PAST) { passed ??= error; continue; }
        throw error;
      }
    }
    if (passed) throw passed;
    return landed;
  } finally {
    if (landed.length) tell({ scope, kind: "rested", newest: landed.at(-1)!, among });
  }
}

/** Its bytes are not needed any more: the row is emptied. */
async function settleFiles(scope: ProfileStorageScope, entry: OutboxEntry, inspirationId: string): Promise<void> {
  const draft = entry.draftId ? await loadInspirationDraft(scope, entry.draftId).catch(() => null) : null;
  if (draft) await settleInspirationMediaDraft(scope, draft.id, draft.revision, inspirationId);
}
/** The bucket lost these uploads: they go up again from the bytes here. False when there are none. */
async function forgetReceipts(scope: ProfileStorageScope, entry: OutboxEntry): Promise<boolean> {
  const draft = entry.draftId ? await loadInspirationDraft(scope, entry.draftId) : null;
  if (!draft?.media.some((item) => item.blob && item.uploaded)) return false;
  await writeInspirationDraft(scope, { ...draft, queued: true, revision: draft.revision + 1,
    media: draft.media.map((item) => (item.blob ? { ...item, uploaded: undefined } : item)) }, draft.revision);
  return true;
}

async function sendOne(scope: ProfileStorageScope, entry: OutboxEntry, signal: AbortSignal, update: (now: Partial<OutboxEntry>) => Promise<void>, landed: (made: ApiInspiration) => void): Promise<void> {
  const owner = { profile: scope.profileId };
  /* A mark that a full device will not take is not a reason to stop: the
     same id and the same body are sent again, and the server keeps one. */
  const mark = (now: Partial<OutboxEntry>) => update(now).catch(() => undefined);
  let made: ApiInspiration | null = null, id = entry.inspirationId;
  if (!id && entry.sent) {
    try { id = (await within(signal, (own) => fetchInspirationSaveRequest(entry.requestId, owner, own))).inspirationId; }
    catch (error) { if (!(error instanceof ApiError && error.status === 404 && error.code === "save_not_found")) throw error; }
    if (id) {
      /* Its answer was lost, and with it whether that server knew of the talk. */
      if (entry.input?.fromMoment) talkOwed(scope.profileId, entry.requestId, entry.input);
      try { made = await within(signal, (own) => fetchInspiration(id!, owner, own)); }
      catch (error) { throw error instanceof ApiError && error.status === 404 && !(await anotherAccountHere(scope.accountId)) ? new ApiError({ status: 410, code: "saved_item_removed", message: "That saved item was removed.", unsaid: true }) : error; }
    }
  }
  if (!id) {
    let input = entry.input;
    if (!input) {
      const draft = entry.draftId ? await loadInspirationDraft(scope, entry.draftId) : null;
      if (!draft) return; /* emptied by an older build's own landing */
      const media = await uploadInspirationMedia({
        media: draft.media, profileId: scope.profileId, signal, assertCurrent: () => { if (signal.aborted) throw signal.reason; }, uploading: () => {},
        /* A picture that went up is written on its row, so a retry does not send it again. */
        persist: async (mediaId, now) => {
          if (!now.uploaded) return;
          const row = await loadInspirationDraft(scope, draft.id);
          if (row) await writeInspirationDraft(scope, { ...row, media: row.media.map((item) => (item.id === mediaId ? { ...item, ...now } : item)), revision: row.revision + 1, queued: true }, row.revision);
        },
      });
      input = inspirationBody(draft.text, media, entry.arrivedVia, entry.fromMoment);
    }
    const body = input;
    await mark({ input: body, sent: true });
    made = await within(signal, (own) => createInspiration(body, { ...owner, requestId: entry.requestId, signal: own }));
    id = made.id;
  }
  /* Recorded before the placement and thought, so a later failure never makes a
     second save. */
  if (!entry.inspirationId) { await mark({ inspirationId: id }); await settleFiles(scope, entry, id); }
  if (made) landed(made);
  if (entry.thought) {
    try {
      await within(signal, (own) =>
        addInspirationReflection(
          id!,
          { question: entry.thought!.question, answer: entry.thought!.answer },
          { ...owner, requestId: entry.thought!.requestId, signal: own },
        ),
      );
      await mark({ thought: undefined });
    } catch (error) {
      if (signal.aborted) throw error;
      const verdict = verdictOf(error);
      const deletedParent =
        error instanceof ApiError && error.status === 404 && !(await anotherAccountHere(scope.accountId));
      if (verdict === "refused" || verdict === "gone" || deletedParent) {
        /* A permanently rejected thought (or one whose parent save was deleted)
           must not block the outbox line behind it. */
        await mark({ thought: undefined });
      } else {
        throw error;
      }
    }
  }
  /* It waits with every other press about where a save stands, one for each
     save: kept here too, this older one could go after a later "make it
     private" (2026-12-29). Refused, the save stays, private. It is written
     down at once and not waited for: one that never answers must not hold back
     the saves behind this one. */
  if (entry.placement) void placeSaveInCohort(scope, id, entry.placement.groupId, entry.placement.momentId).catch(() => undefined);
}

/**
 * OPEN WHAT WAS REFUSED: it becomes the newest ordinary draft, so the note
 * opens on it with its words and files, theirs to change and save again.
 * Returns its words for a device that can keep no draft row.
 */
export async function reopenRefused(scope: ProfileStorageScope, requestId: string): Promise<string | null> {
  const entry = read(scope).find((row) => row.requestId === requestId);
  if (!entry) return null;
  const row = entry.draftId ? await loadInspirationDraft(scope, entry.draftId) : null;
  const baseText = row?.text || entry.input?.text || "";
  const thoughtText = entry.thought?.answer?.trim() ?? "";
  const text = thoughtText && !baseText.includes(thoughtText)
    ? (baseText ? `${baseText}\n\n${thoughtText}` : thoughtText)
    : baseText;
  try {
    if (row) await writeInspirationDraft(scope, { ...row, text, queued: undefined, revision: row.revision + 1, updatedAt: Date.now() }, row.revision);
    else await writeInspirationDraft(scope, { ...newInspirationDraft(text), revision: 1 }, 0);
  } catch (error) { if (row) throw error; }
  await change(scope, (rows) => rows.filter((one) => one.requestId !== requestId));
  return text;
}

/** The account is gone: so is everything of it that was waiting here. */
export async function forgetWaitingSaves(scope: ProfileStorageScope): Promise<void> {
  forgetCohortPlacements(scope);
  forgetTalks(scope);
  await change(scope, () => []).catch(() => undefined);
  forgetDevice(scope);
  await forgetStoresOf(scope.accountId);
}

/**
 * MANY BROUGHT IN AT ONCE (2026-12-29): each its own save, all of them on the
 * device before any leaves it, the last speaking for the rest. In no cohort:
 * these are years of notes to themselves.
 */
export function enqueueBrought(scope: ProfileStorageScope, texts: string[]): Promise<void> {
  return enqueueWeekSaves(scope, texts.map((text, at) => ({ text, media: [], arrivedVia: "import" as const, among: at < texts.length - 1 ? "behind" as const : "last" as const })), null);
}
