/**
 * A SAVE MADE OFFLINE ARRIVES BY ITSELF (goal `the-week-comes-home`, E1).
 *
 * In a lecture hall the network comes and goes. A save is written to the
 * durable draft store FIRST (`inspiration-draft-store`, the same rows a
 * signed-out machine's logout clears), with a small index entry beside it:
 * the save's own request id, so sending it twice keeps it once, and where it
 * goes in the cohort. `flushWeekOutbox` sends what is waiting, oldest first,
 * whenever it is called: on opening, when the network returns, when the page
 * is shown again. It stops at the first failure and keeps the rest, so
 * nothing is lost and nothing is reordered. The student never acts.
 */
import { createInspiration, type ApiInspiration, type CreateInspirationRequest } from "./api";
import { placeInCohort } from "./api/cohorts";
import { uploadInspirationMedia } from "./inspiration-media-upload";
import { loadInspirationDraft, newInspirationDraft, settleInspirationMediaDraft, writeInspirationDraft,
  type InspirationDraftMedia } from "./inspiration-draft-store";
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

/** Keep the save on the device first; it is sent by `flushWeekOutbox`. */
export async function enqueueWeekSave(scope: ProfileStorageScope, input: { text: string; media: InspirationDraftMedia[]; placement: WeekPlacement | null }): Promise<void> {
  const draft = { ...newInspirationDraft(input.text), media: input.media, revision: 1 };
  await writeInspirationDraft(scope, draft, 0);
  write(scope, [...read(scope), { draftId: draft.id, revision: 1, requestId: crypto.randomUUID(), placement: input.placement, createdAt: Date.now() }]);
}

function kindOf(text: string, media: InspirationDraftMedia[]): CreateInspirationRequest["kind"] {
  if (!media.length) return "note";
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
  for (const entry of read(scope)) {
    const draft = await loadInspirationDraft(scope, entry.draftId);
    let inspiration: ApiInspiration | null = null;
    if (draft && !entry.inspirationId) {
      const sent = await uploadInspirationMedia({
        media: draft.media, profileId: scope.profileId, signal, assertCurrent: () => {}, uploading: () => {},
        persist: async () => {},
      });
      const attachments = sent.flatMap((item) => item.uploaded && (item.type === "image" || item.type === "audio")
        ? [{ type: item.type, ...item.uploaded, ...(item.name ? { name: item.name } : {}) }] : []);
      inspiration = await createInspiration({ text: draft.text.trim(), kind: kindOf(draft.text, draft.media), source: "app",
        ...(attachments.length ? { attachments } : {}) }, { profile: scope.profileId, requestId: entry.requestId, signal });
      /* Recorded before the placement, so a placement that fails is retried
         against this save and never makes a second one. */
      write(scope, read(scope).map((row) => row.draftId === entry.draftId ? { ...row, inspirationId: inspiration!.id } : row));
      await settleInspirationMediaDraft(scope, entry.draftId, entry.revision, inspiration.id);
    }
    const inspirationId = inspiration?.id ?? entry.inspirationId;
    if (inspirationId && entry.placement) await placeInCohort(inspirationId, entry.placement.groupId, entry.placement.momentId, signal);
    write(scope, read(scope).filter((row) => row.draftId !== entry.draftId));
    if (inspiration) landed.push(inspiration);
  }
  return landed;
}
