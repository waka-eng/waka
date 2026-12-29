/**
 * "IN THE COHORT TOO", CHOSEN WHERE A SAVE IS MADE (2026-12-28). The week had
 * its own composer with this choice in it; the choice now stands on the one
 * note screen, and a save made there is put in the cohort after it exists.
 *
 * Private is the resting state: nothing here runs unless the person pressed
 * the choice for that save. TWO STEPS, BOTH ON THE DEVICE, so a hall with no
 * network, a reload or a save resent later loses nothing:
 *   1. At the press, the choice is written against the draft and revision
 *      being saved (`chooseCohortForSave`). It belongs to that save alone: a
 *      private save still waiting cannot pick up the next one's choice.
 *   2. When that save exists, however it got there, its choice becomes a
 *      placement (`placeChosenSave`), sent now and again until it lands:
 *      `flushCohortPlacements` (`WeekOutboxFlush`, on opening, when the
 *      network returns, when the page is shown again).
 * A refusal the network will not change (they left; the flag went off) drops
 * the placement and the save stays private. Leaving drops all that waits.
 */
import { placeInCohort, takeOutOfCohort } from "./api/cohorts";
import { ApiError } from "./api/http";
import { profileStorageKey, type ProfileStorageScope } from "./profile-storage";

interface Waiting { inspirationId: string; groupId: string; momentId: string | null }
/** The draft a save was pressed from, as the save's own journal names it. */
export interface PressedDraft { id: string; revision: number }
interface Choice { draftId: string; revision: number; groupId: string; momentId: string | null }
/** Choices whose save never came (thrown away, refused) are not kept for ever. */
const CHOICES = 20;

type Drawer = "cohortPlacements" | "cohortChoices";
function read<T extends { groupId: string }>(scope: ProfileStorageScope, drawer: Drawer): T[] {
  try {
    const name = profileStorageKey(scope, drawer);
    const rows = name ? JSON.parse(localStorage.getItem(name) ?? "[]") as T[] : [];
    return Array.isArray(rows) ? rows.filter((row) => typeof row?.groupId === "string") : [];
  } catch { return []; }
}
/** False when the device would not keep it. */
function write(scope: ProfileStorageScope, drawer: Drawer, rows: Array<Waiting | Choice>): boolean {
  const name = profileStorageKey(scope, drawer);
  if (!name) return false;
  try { if (rows.length) localStorage.setItem(name, JSON.stringify(rows)); else localStorage.removeItem(name); return true; } catch { return false; }
}
const waiting = (scope: ProfileStorageScope) => read<Waiting>(scope, "cohortPlacements").filter((row) => typeof row.inspirationId === "string");

export function cohortPlacementsWaiting(scope: ProfileStorageScope): number {
  return waiting(scope).length;
}

/* A session that ran out (401) is not the cohort's refusal: it waits for the sign-in. */
const refused = (error: unknown) => error instanceof ApiError && error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status);

/** One sender at a time for a profile: opening, the network and a new save can all ask at once. */
const sending = new Map<string, Promise<void>>();

/** Send what waits, oldest first; stop at the first the network may yet change. */
export function flushCohortPlacements(scope: ProfileStorageScope): Promise<void> {
  const owner = `${scope.accountId}:${scope.profileId}`;
  const running = sending.get(owner);
  if (running) return running;
  const run = (async () => {
    /* Read again after each: one added while another was going is sent too. */
    for (let row = waiting(scope)[0]; row; row = waiting(scope)[0]) {
      const { inspirationId, groupId, momentId } = row;
      try { await placeInCohort(inspirationId, groupId, momentId); }
      catch (error) { if (!refused(error)) return; }
      if (!write(scope, "cohortPlacements", waiting(scope).filter((one) => one.inspirationId !== inspirationId || one.groupId !== groupId))) return;
    }
  })().finally(() => { sending.delete(owner); });
  sending.set(owner, run);
  return run;
}

/** This save goes in the cohort too: kept on the device, then sent. Keyed by
    `(inspirationId, groupId)` so placing in cohort B never drops a pending
    placement in cohort A. */
export async function placeSaveInCohort(scope: ProfileStorageScope, inspirationId: string, groupId: string, momentId: string | null): Promise<void> {
  const kept = write(scope, "cohortPlacements", [...waiting(scope).filter((row) => row.inspirationId !== inspirationId || row.groupId !== groupId), { inspirationId, groupId, momentId }]);
  if (kept) return flushCohortPlacements(scope);
  /* A device too full to keep it: sent now or not at all. */
  await placeInCohort(inspirationId, groupId, momentId);
}

/** Chosen, and not yet sent. */
export const placementWaits = (scope: ProfileStorageScope, inspirationId: string, groupId: string): boolean =>
  waiting(scope).some((row) => row.inspirationId === inspirationId && row.groupId === groupId);

/** Out of the cohort. One still waiting must not go in after it: it is dropped
    first, and one already on its way is let land before it is taken out. */
export async function takeSaveOutOfCohort(scope: ProfileStorageScope, inspirationId: string, groupId: string): Promise<void> {
  write(scope, "cohortPlacements", waiting(scope).filter((row) => row.inspirationId !== inspirationId || row.groupId !== groupId));
  await sending.get(`${scope.accountId}:${scope.profileId}`);
  await takeOutOfCohort(inspirationId, groupId);
}

/** At the press: the choice for the save of this draft, or (null) that it is private. */
export function chooseCohortForSave(scope: ProfileStorageScope, draft: PressedDraft, place: { groupId: string; momentId: string | null } | null): void {
  const others = read<Choice>(scope, "cohortChoices").filter((row) => row.draftId !== draft.id || row.revision !== draft.revision);
  write(scope, "cohortChoices", place ? [...others, { draftId: draft.id, revision: draft.revision, ...place }].slice(-CHOICES) : others);
}

/** This draft's save will wait (`week-outbox`): its choice waits with it, and is no longer kept here. */
export function takeCohortChoice(scope: ProfileStorageScope, draft: PressedDraft | undefined): { groupId: string; momentId: string | null } | null {
  const choice = draft && read<Choice>(scope, "cohortChoices").find((row) => row.draftId === draft.id && row.revision === draft.revision);
  if (!choice) return null;
  chooseCohortForSave(scope, draft, null);
  return { groupId: choice.groupId, momentId: choice.momentId };
}

/** The save of this draft exists: placed if its own press chose it, else nothing. */
export async function placeChosenSave(scope: ProfileStorageScope, draft: PressedDraft | undefined, inspirationId: string): Promise<void> {
  if (!draft) return;
  const choice = read<Choice>(scope, "cohortChoices").find((row) => row.draftId === draft.id && row.revision === draft.revision);
  if (!choice) return;
  const placed = placeSaveInCohort(scope, inspirationId, choice.groupId, choice.momentId);
  chooseCohortForSave(scope, draft, null);
  await placed;
}

/** They left this cohort: nothing that was waiting to go in it goes. */
export function forgetCohortPlacements(scope: ProfileStorageScope, groupId: string): void {
  write(scope, "cohortPlacements", waiting(scope).filter((row) => row.groupId !== groupId));
  write(scope, "cohortChoices", read<Choice>(scope, "cohortChoices").filter((row) => row.groupId !== groupId));
}
