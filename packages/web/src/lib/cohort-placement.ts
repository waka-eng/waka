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
 *
 * EVERY PRESS THAT SAYS "IT WILL SEND ITSELF" IS KEPT THE SAME WAY (2026-12-29).
 * "Make it private" was held by the page alone: they left it and the save
 * stayed public for good, and a second press took the first one's place. So
 * what a person takes back or answers waits here too: a save or a principle
 * taken out, a yes or no to a pod, an answer about somebody they met. One line
 * for each thing (`keyOf`), and the newest press on it is the only one: an
 * older one still on its way is let end first, then the newest goes. Each
 * says whose it is, and the server refuses it under any other session.
 * What takes something back is never dropped in silence: refused, it stays
 * here and says so until it is pressed again. Signing out leaves it, as it
 * leaves a save already pressed; it goes when they are back.
 */
import { useEffect, useRef, useState } from "react";

import { useAgainByItself } from "./again-by-itself";
import { answerMeeting, placeInCohort, sayNoToPod, sayYesToPod, takeOutOfCohort, takePrincipleOutOfCohort, type ApiMeetingAnswer } from "./api/cohorts";
import { ApiError } from "./api/http";
import { profileStorageKey, type ProfileStorageScope } from "./profile-storage";

type Said =
  | { what: "save"; id: string; in: boolean; momentId?: string | null }
  | { what: "principle"; id: string }
  | { what: "pod"; id: ""; in: boolean; city?: string | null }
  | { what: "meeting"; id: string; answer: ApiMeetingAnswer };
export type KeptPress = Said & { groupId: string };
/** `n`: which press it was. `tried`: it could not go yet. `refused`: it never will by itself. */
type Kept = KeptPress & { n?: string; tried?: true; refused?: true };
export const keyOf = ({ what, groupId, id }: { what: KeptPress["what"]; groupId: string; id: string }): string => `${what}:${groupId}:${id}`;
/** It takes back something others can see, or a yes that stands for them. */
const takesBack = (press: KeptPress) => press.what === "principle" || ((press.what === "save" || press.what === "pod") && !press.in) || (press.what === "meeting" && press.answer === "not_now");
const SEND = (press: KeptPress, as: string): Promise<unknown> =>
  press.what === "save" ? (press.in ? placeInCohort(press.id, press.groupId, press.momentId ?? null, undefined, as) : takeOutOfCohort(press.id, press.groupId, as))
    : press.what === "principle" ? takePrincipleOutOfCohort(press.groupId, press.id, as)
      : press.what === "pod" ? (press.in ? sayYesToPod(press.groupId, press.city ?? null, as) : sayNoToPod(press.groupId, as))
        : answerMeeting(press.groupId, press.id, press.answer, as);

/** The draft a save was pressed from, as the save's own journal names it. */
export interface PressedDraft { id: string; revision: number }
interface Choice { draftId: string; revision: number; groupId: string; momentId: string | null }
/** Choices whose save never came (thrown away, refused) are not kept for ever. */
const CHOICES = 20;

/** `cohortPlacements`: where an older build kept saves going in. Read, and moved at the next write. */
type Drawer = "cohortPresses" | "cohortPlacements" | "cohortChoices";
function read<T extends { groupId: string }>(scope: ProfileStorageScope, drawer: Drawer): T[] {
  try {
    const name = profileStorageKey(scope, drawer);
    const rows = name ? JSON.parse(localStorage.getItem(name) ?? "[]") as T[] : [];
    return Array.isArray(rows) ? rows.filter((row) => typeof row?.groupId === "string") : [];
  } catch { return []; }
}
/** False when the device would not keep it. */
function write(scope: ProfileStorageScope, drawer: Drawer, rows: Array<Kept | Choice>): boolean {
  const name = profileStorageKey(scope, drawer);
  if (!name) return false;
  try { if (rows.length) localStorage.setItem(name, JSON.stringify(rows)); else localStorage.removeItem(name); return true; } catch { return false; }
}
function kept(scope: ProfileStorageScope): Kept[] {
  const rows = read<Kept>(scope, "cohortPresses").filter((row) => typeof row.id === "string" && typeof row.what === "string"), keys = new Set(rows.map(keyOf));
  const older = read<{ inspirationId: string; groupId: string; momentId: string | null }>(scope, "cohortPlacements").filter((row) => typeof row.inspirationId === "string")
    .map(({ inspirationId, groupId, momentId }): Kept => ({ what: "save", id: inspirationId, in: true, groupId, momentId }));
  return [...older.filter((row) => !keys.has(keyOf(row))), ...rows];
}
function keep(scope: ProfileStorageScope, rows: Kept[]): boolean {
  return write(scope, "cohortPresses", rows) && write(scope, "cohortPlacements", []);
}
const find = (scope: ProfileStorageScope, key: string) => kept(scope).find((row) => keyOf(row) === key);
const without = (scope: ProfileStorageScope, key: string) => kept(scope).filter((row) => keyOf(row) !== key);
/** Changed only while it is still the press it was read as. */
const mark = (scope: ProfileStorageScope, row: Kept, now: Pick<Kept, "tried" | "refused">) =>
  keep(scope, kept(scope).map((one) => (keyOf(one) === keyOf(row) && one.n === row.n ? { ...one, ...now } : one)));

export function cohortPlacementsWaiting(scope: ProfileStorageScope): number {
  return kept(scope).filter((row) => !row.refused).length;
}
/** The page of these presses tries them too, beside `WeekOutboxFlush`: once for a page, never for each part of it. */
export function useSendsKeptPresses(scope: ProfileStorageScope | null | undefined): void {
  useAgainByItself(Boolean(scope && cohortPlacementsWaiting(scope)), () => (scope ? flushCohortPlacements(scope) : undefined));
}
/** Taken back, and others can still see it: it has not gone, or was refused. */
export const othersStillSee = (scope: ProfileStorageScope): boolean => kept(scope).some((row) => row.what === "principle" || (row.what === "save" && !row.in));
/** The session is about to end: what waits is tried once more, for a moment. True when others still see something. */
export async function lastTryBeforeLeaving(scope: ProfileStorageScope): Promise<boolean> {
  if (navigator.onLine !== false) await Promise.race([flushCohortPlacements(scope).catch(() => undefined), new Promise((done) => { setTimeout(done, 2_000); })]);
  return othersStillSee(scope);
}
/** What the person last pressed for this, while it has not gone. */
export const pressKept = (scope: ProfileStorageScope, key: string): Readonly<Kept> | null => find(scope, key) ?? null;

export interface PressNews { scope: ProfileStorageScope; press: KeptPress; now: "kept" | "waits" | "landed" | "refused"; result?: unknown }
const listeners = new Set<(news: PressNews) => void>();
const hear = (news: PressNews) => { for (const heard of [...listeners]) heard(news); };
/* THE OTHER TABS ARE TOLD TOO (2026-12-29): made private in one, another went
   on saying public. One sends it; every page that shows it says what is so. */
let tabs: BroadcastChannel | null | undefined;
function otherTabs(): BroadcastChannel | null {
  if (tabs === undefined) try {
    tabs = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("waka-presses");
    if (tabs) tabs.onmessage = (event: MessageEvent<PressNews>) => { if (event.data?.press && event.data.scope) hear(event.data); };
  } catch { tabs = null; }
  return tabs ?? null;
}
const tell = (news: PressNews) => { hear(news); try { otherTabs()?.postMessage(news); } catch { /* they read it again when they are shown */ } };
export function watchPresses(heard: (news: PressNews) => void): () => void { otherTabs(); listeners.add(heard); return () => { listeners.delete(heard); }; }

/* A session that ran out (401) is not the cohort's refusal: it waits for the
   sign-in. Nor is another person's session: it waits for theirs. */
const refused = (error: unknown) => error instanceof ApiError && error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status) && error.code !== "another_account";

const ownerOf = (scope: ProfileStorageScope) => `${scope.accountId}:${scope.profileId}`;
/** One sender at a time for one thing: opening, the network and a new press can all ask at once. */
const sending = new Map<string, Promise<void>>();
/** A press about the same thing that is not kept (`insteadOfKept`), on its way. */
const direct = new Map<string, Promise<unknown>>();

function sendKept(scope: ProfileStorageScope, key: string): Promise<void> {
  const name = `${ownerOf(scope)}:${key}`, running = sending.get(name);
  if (running) return running;
  const work = async () => {
    await direct.get(name)?.catch(() => undefined);
    /* Read again after each: one pressed while another was going is sent too. */
    for (let row = find(scope, key); row && !row.refused; row = find(scope, key)) {
      let result: unknown, error: unknown, landed = false;
      try { result = await SEND(row, scope.profileId); landed = true; } catch (reason) { error = reason; }
      const press = row, newest = find(scope, key)?.n === press.n;
      if (!newest) { if (find(scope, key)) continue; return; }
      if (landed) { if (keep(scope, without(scope, key))) { tell({ scope, press, now: "landed", result }); } return; }
      if (refused(error)) { if (takesBack(press)) mark(scope, press, { refused: true }); else keep(scope, without(scope, key)); tell({ scope, press, now: "refused" }); return; }
      mark(scope, press, { tried: true }); tell({ scope, press, now: "waits" });
      return;
    }
  };
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  const run = (async () => { await (locks ? locks.request(`waka-press:${name}`, work) : work()); })().finally(() => { if (sending.get(name) === run) sending.delete(name); });
  sending.set(name, run);
  return run;
}

/** Send what waits. */
export async function flushCohortPlacements(scope: ProfileStorageScope): Promise<void> {
  await Promise.all(kept(scope).filter((row) => !row.refused).map((row) => sendKept(scope, keyOf(row))));
}

/** Pressed: kept on the device in place of any earlier press on the same thing, then sent. Rejects only on a device too full to keep it, where it could not go now. */
export async function keepPress(scope: ProfileStorageScope, press: KeptPress): Promise<void> {
  const key = keyOf(press), name = `${ownerOf(scope)}:${key}`, going = sending.get(name);
  const row: Kept = { ...press, n: crypto.randomUUID(), ...(going || direct.has(name) ? { tried: true as const } : {}) };
  if (keep(scope, [...without(scope, key), row])) {
    tell({ scope, press, now: "kept" });
    await going?.catch(() => undefined);
    return sendKept(scope, key);
  }
  /* A device too full to keep it: sent now or not at all, after the older one, which must not go again. */
  keep(scope, without(scope, key)); await going?.catch(() => undefined);
  try { const result = await SEND(press, scope.profileId); tell({ scope, press, now: "landed", result }); }
  catch (error) { tell({ scope, press, now: "refused" }); throw error; }
}

/** A press the page sends itself, about something that may have one waiting here: that one is dropped, and one on its way is let end first. */
export function insteadOfKept<T>(scope: ProfileStorageScope, key: string, work: () => Promise<T>): Promise<T> {
  const name = `${ownerOf(scope)}:${key}`, going = sending.get(name);
  keep(scope, without(scope, key));
  const run = (async () => { await going?.catch(() => undefined); return work(); })();
  direct.set(name, run);
  void run.catch(() => undefined).finally(() => { if (direct.get(name) === run) direct.delete(name); });
  return run;
}

/**
 * What a page says about presses that have not gone, by `keyOf`: waiting, or
 * to be pressed again. Drawn anew as each is kept, waits, lands or is refused,
 * whoever sent it; `heard` is told too.
 */
export function useKeptPresses(scope: ProfileStorageScope | null | undefined, heard?: (news: PressNews) => void): (key: string) => "worldSendsItself" | "worldPressAgain" | null {
  const [, draw] = useState(0), dropped = useRef(new Set<string>()), told = useRef(heard); told.current = heard;
  const accountId = scope?.accountId, profileId = scope?.profileId;
  useEffect(() => {
    dropped.current.clear();
    return watchPresses((news) => {
      if (news.scope.accountId !== accountId || news.scope.profileId !== profileId) return;
      const key = keyOf(news.press);
      if (news.now === "refused") dropped.current.add(key); else dropped.current.delete(key);
      told.current?.(news); draw((n) => n + 1);
    });
  }, [accountId, profileId]);
  return (key) => {
    const row = scope ? pressKept(scope, key) : null;
    return row?.refused || (!row && dropped.current.has(key)) ? "worldPressAgain" : row?.tried ? "worldSendsItself" : null;
  };
}

/** This save goes in the cohort too: kept on the device, then sent. */
export const placeSaveInCohort = (scope: ProfileStorageScope, inspirationId: string, groupId: string, momentId: string | null): Promise<void> =>
  keepPress(scope, { what: "save", id: inspirationId, in: true, groupId, momentId });

/** Out of the cohort: kept on the device, then sent. Until it has landed the save is still public. */
export const takeSaveOutOfCohort = (scope: ProfileStorageScope, inspirationId: string, groupId: string): Promise<void> =>
  keepPress(scope, { what: "save", id: inspirationId, in: false, groupId });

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

/** They left this cohort: nothing that was waiting for it goes. The server has taken out what they had in it. With no cohort named, the account is gone and all of it goes. */
export function forgetCohortPlacements(scope: ProfileStorageScope, groupId?: string): void {
  const stays = (row: { groupId: string }) => groupId !== undefined && row.groupId !== groupId;
  keep(scope, kept(scope).filter(stays));
  write(scope, "cohortChoices", read<Choice>(scope, "cohortChoices").filter(stays));
}
