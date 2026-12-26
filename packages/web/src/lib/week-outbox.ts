/**
 * A SAVE MADE OFFLINE ARRIVES BY ITSELF (goal `the-week-comes-home`, E1).
 *
 * In a lecture hall the network comes and goes. A save is written to the
 * durable draft store FIRST (`inspiration-draft-store`, the same rows a
 * signed-out machine's logout clears), with a small index entry beside it:
 * the save's own request id, so sending it twice keeps it once, and where it
 * goes in the cohort. `flushWeekOutbox` sends what is waiting, oldest first,
 * whenever it is called: on opening, when the network returns, when the page
 * is shown again, and from the app's shell on any page (`WeekOutboxFlush`),
 * so a student who has left `/week` still has their saves arrive. It stops
 * at the first failure the network may yet change and keeps the rest, so
 * nothing is lost and nothing is reordered. The student never acts.
 *
 * A refusal the network will not change does not block the queue:
 *   - the cohort refuses the placement (they left; the flag went off): the
 *     save stays, private, and the placement is dropped;
 *   - the server refuses the save itself: it leaves the queue and its draft
 *     goes back to being an ordinary draft, which the home composer opens,
 *     so the words are still theirs to send.
 * Queued drafts are marked `queued`, so no composer adopts one while it waits;
 * a picture already uploaded is recorded on its draft and not sent again.
 */
import { createInspiration, type ApiInspiration, type CreateInspirationRequest } from "./api";
import { ApiError } from "./api/http";
import { placeInCohort } from "./api/cohorts";
import { uploadInspirationMedia } from "./inspiration-media-upload";
import { loadInspirationDraft, newInspirationDraft, settleInspirationMediaDraft, writeInspirationDraft,
  type InspirationDraftMedia } from "./inspiration-draft-store";
import { inspirationLinks } from "./inspiration-input";
import { KEEP_FILE_LIMIT } from "./keep-ready";
import { profileStorageKey, type ProfileStorageScope } from "./profile-storage";

export interface WeekPlacement { groupId: string; momentId: string | null }
interface OutboxEntry { draftId: string; revision: number; requestId: string; placement: WeekPlacement | null; createdAt: number; inspirationId?: string }

function key(scope: ProfileStorageScope): string {
  const name = profileStorageKey(scope, "weekOutbox");
  if (!name) throw new Error("The outbox needs an owner");
  return name;
}
function read(scope: ProfileStorageScope): OutboxEntry[] {
  try {
    const rows = JSON.parse(localStorage.getItem(key(scope)) ?? "[]") as OutboxEntry[];
    return Array.isArray(rows) ? rows.filter((row) => typeof row?.draftId === "string" && typeof row.requestId === "string") : [];
  } catch { return []; }
}
function write(scope: ProfileStorageScope, rows: OutboxEntry[]): void {
  if (rows.length) localStorage.setItem(key(scope), JSON.stringify(rows));
  else localStorage.removeItem(key(scope));
}

/** How many saves are still waiting to be sent. */
export function weekOutboxWaiting(scope: ProfileStorageScope): number {
  return read(scope).length;
}

/**
 * How one press becomes saves. Pictures with no words are each their own
 * save (ten screenshots, ten saves: the save is the signal, one per thing
 * that moved you). With words, one save holds them and up to
 * `KEEP_FILE_LIMIT` pictures; any past that are each their own save, so no
 * picture is ever refused.
 */
export function splitWeekPress(text: string, media: InspirationDraftMedia[]): Array<{ text: string; media: InspirationDraftMedia[] }> {
  if (!text.trim()) return media.length ? media.map((item) => ({ text: "", media: [item] })) : [{ text, media }];
  return [{ text, media: media.slice(0, KEEP_FILE_LIMIT) }, ...media.slice(KEEP_FILE_LIMIT).map((item) => ({ text: "", media: [item] }))];
}

/**
 * Keep one press on the device first; it is sent by `flushWeekOutbox`. Every
 * piece's draft is written before any joins the queue, so a press that fails
 * half way queues nothing and pressing again queues each piece once.
 */
export async function enqueueWeekSaves(scope: ProfileStorageScope, pieces: Array<{ text: string; media: InspirationDraftMedia[] }>, placement: WeekPlacement | null): Promise<void> {
  const entries: OutboxEntry[] = [];
  for (const piece of pieces) {
    const draft = { ...newInspirationDraft(piece.text), media: piece.media, revision: 1, queued: true as const };
    await writeInspirationDraft(scope, draft, 0);
    entries.push({ draftId: draft.id, revision: 1, requestId: crypto.randomUUID(), placement, createdAt: Date.now() });
  }
  write(scope, [...read(scope), ...entries]);
}

/** A refusal that sending again will not change (not the network, not busy). */
function refused(error: unknown): boolean {
  return error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
}

function kindOf(text: string, media: InspirationDraftMedia[], attachments: NonNullable<CreateInspirationRequest["attachments"]> = []): CreateInspirationRequest["kind"] {
  /* a typed link is an attachment beside its words: 'mixed', as Home says */
  if (!media.length) return attachments.length ? "mixed" : "note";
  if (!text.trim() && media.every((item) => item.type === "image")) return "image";
  if (!text.trim() && media.every((item) => item.type === "audio")) return "audio";
  return "mixed";
}

/* One send at a time per profile: a second call waits for the first, then
   sends only what is still waiting. */
const sending = new Map<string, Promise<unknown>>();

/** Send what is waiting, oldest first; stop at the first failure. Returns what landed. */
export function flushWeekOutbox(scope: ProfileStorageScope, signal: AbortSignal = new AbortController().signal): Promise<ApiInspiration[]> {
  const name = key(scope);
  const run = (sending.get(name) ?? Promise.resolve()).catch(() => undefined).then(() => sendWaiting(scope, signal));
  sending.set(name, run);
  return run;
}

async function sendWaiting(scope: ProfileStorageScope, signal: AbortSignal): Promise<ApiInspiration[]> {
  const landed: ApiInspiration[] = [];
  const entryOf = (draftId: string) => read(scope).find((row) => row.draftId === draftId);
  const update = (draftId: string, change: Partial<OutboxEntry>) => write(scope, read(scope).map((row) => row.draftId === draftId ? { ...row, ...change } : row));
  const forget = (draftId: string) => write(scope, read(scope).filter((row) => row.draftId !== draftId));
  for (const entry of read(scope)) {
    const draft = await loadInspirationDraft(scope, entry.draftId);
    let inspiration: ApiInspiration | null = null;
    if (draft && !entry.inspirationId) {
      try {
        const sent = await uploadInspirationMedia({
          media: draft.media, profileId: scope.profileId, signal, assertCurrent: () => {}, uploading: () => {},
          /* A picture that went up is written on its draft, so a retry does not send it again. */
          persist: async (id, change) => {
            if (!change.uploaded) return;
            const now = await loadInspirationDraft(scope, entry.draftId);
            if (!now) return;
            const next = { ...now, media: now.media.map((item) => item.id === id ? { ...item, ...change } : item), revision: now.revision + 1, queued: true as const };
            await writeInspirationDraft(scope, next, now.revision);
            update(entry.draftId, { revision: next.revision });
          },
        });
        const attachments: NonNullable<CreateInspirationRequest["attachments"]> = sent.flatMap((item) => item.uploaded && (item.type === "image" || item.type === "audio")
          ? [{ type: item.type, ...item.uploaded, ...(item.name ? { name: item.name } : {}) }] : []);
        /* A LINK TYPED ON THE WEEK IS FETCHED, as on Home (audit 2026-12-23
           finding 8): sent bare, the reader saw only a URL and two students
           who kept the same page never matched. */
        for (const { url } of inspirationLinks(draft.text)) {
          if (url && !attachments.some((item) => item.type === "link" && item.url === url)) attachments.push({ type: "link", url });
        }
        inspiration = await createInspiration({ text: draft.text.trim(), kind: kindOf(draft.text, draft.media, attachments), source: "app",
          ...(attachments.length ? { attachments } : {}) }, { profile: scope.profileId, requestId: entry.requestId, signal });
      } catch (error) {
        if (!refused(error)) throw error;
        /* Refused for good: out of the queue, back to an ordinary draft. */
        const now = await loadInspirationDraft(scope, entry.draftId);
        if (now) await writeInspirationDraft(scope, { ...now, queued: undefined, revision: now.revision + 1 }, now.revision).catch(() => undefined);
        forget(entry.draftId);
        continue;
      }
      /* Recorded before the placement, so a placement that fails is retried
         against this save and never makes a second one. */
      update(entry.draftId, { inspirationId: inspiration.id });
      await settleInspirationMediaDraft(scope, entry.draftId, entryOf(entry.draftId)?.revision ?? entry.revision, inspiration.id);
    }
    const inspirationId = inspiration?.id ?? entry.inspirationId;
    if (inspirationId && entry.placement) {
      try { await placeInCohort(inspirationId, entry.placement.groupId, entry.placement.momentId, signal); }
      catch (error) { if (!refused(error)) throw error; /* the save stays, private */ }
    }
    forget(entry.draftId);
    if (inspiration) landed.push(inspiration);
  }
  return landed;
}
