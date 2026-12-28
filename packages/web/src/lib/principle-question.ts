/**
 * "IS THIS YOU?" — WHICH SENTENCE IS ASKED, AND WHEN (founder, 2026-12-26).
 *
 * A sentence the system wrote about a person is a question until they answer
 * it (`proposed` on `ApiPrinciple`). The founder's rules for asking:
 *
 *   ONE AT A TIME. However many are waiting, one is asked. The rest are not
 *   shown anywhere until it is answered.
 *
 *   THE NEXT ONE WAITS FOR THE NEXT OPENING OF HOME. Answering does not
 *   bring up another question; the visit is done asking.
 *
 *   NEVER RIGHT AFTER A SAVE. The after-save moment owns the creature's
 *   bubble, and a visit in which the person saved is done asking too: the
 *   question is there the next time home is opened.
 *
 *   THE ONE THAT CHOSE SOMETHING IS ASKED FIRST (goal
 *   `principles-find-people`, phase 3). Among the sentences waiting, one
 *   that kept what it was chosen over (`chosenOver`, stored only when the
 *   person's own saves showed the passed-over option) comes before a
 *   one-sided one; rank orders the rest. Nothing is dropped: the others are
 *   asked on later visits.
 *
 *   AFTER A YES, ONE MORE PRESS, IF THEY LIKE. "I knew this" or "I hadn't
 *   seen this", about the sentence they just said yes to. It is said once,
 *   in the same bubble; it ends with a press anywhere else, or with the
 *   visit. The visit asks nothing else meanwhile.
 *
 *   AND THE YES LEADS SOMEWHERE (first-week audit, 2026-12-28: they said yes,
 *   were asked a survey question, and that was the end). After the second
 *   answer the same bubble says one more thing out of their own inspirations
 *   (`PrincipleQuestion`, `onward`).
 *
 * Home's bubble and the Principles place read the same answer from here, so
 * the two can never ask different things, and answering in one answers it in
 * the other. A "visit" is one opening of home: the app loading, or coming
 * back to it from the background.
 */
import type { ApiPrinciple } from "./api/principles";

interface Visit {
  /** The one sentence this visit asks, once chosen. */
  askedId: string | null;
  /** Answered, or a save was made: nothing more is asked this visit. */
  done: boolean;
  /** They said yes: the sentence and the verdict the second answer belongs to. */
  second: { row: ApiPrinciple; feedbackId: string; /** Said: what the yes leads on to stands now. */ onward?: true } | null;
}
/** The longest "over" a person can type: the server's bound on it
    (`PRINCIPLE_OVER_MAX_CHARS`), so the field stops where the save would. */
export const PRINCIPLE_OVER_MAX = 80;

const visits = new Map<string, Visit>();
const listeners = new Set<() => void>();
const key = (profileId: string | null | undefined) => profileId ?? "";
const visit = (profileId: string | null | undefined): Visit => {
  let found = visits.get(key(profileId));
  if (!found) { found = { askedId: null, done: false, second: null }; visits.set(key(profileId), found); }
  return found;
};
const tell = () => { for (const listener of listeners) listener(); };

/** Home was opened: a new visit, which may ask again. */
export function principleVisitOpened(): void {
  /* Nothing asked or answered yet: there is no earlier visit to end, and
     nobody to tell. */
  if (visits.size === 0) return;
  visits.clear();
  tell();
}

/** The person answered, or saved something: this visit asks nothing more. */
export function principleVisitDone(profileId: string | null | undefined): void {
  const current = visit(profileId);
  if (current.done) return;
  current.done = true;
  current.second = null;
  tell();
}

/** They said yes to `row`: the visit keeps it up for the second answer and asks nothing else. */
export function principleSaidYes(profileId: string | null | undefined, row: ApiPrinciple, feedbackId: string): void {
  const current = visit(profileId);
  if (current.done) return;
  current.second = { row, feedbackId };
  tell();
}

/** The second answer is in: the same bubble goes on to where the yes leads. */
export function principleGoesOn(profileId: string | null | undefined): void {
  const current = visit(profileId);
  if (!current.second) return;
  current.second = { ...current.second, onward: true };
  tell();
}
export const principleWentOn = (profileId: string | null | undefined, principleId: string): boolean => {
  const second = visits.get(key(profileId))?.second;
  return second?.row.id === principleId && second.onward === true;
};

/** The verdict a second answer about `principleId` belongs to, while one is still open. */
export function principleSecondAnswer(profileId: string | null | undefined, principleId: string): string | null {
  const second = visits.get(key(profileId))?.second;
  return second && second.row.id === principleId ? second.feedbackId : null;
}

/**
 * The one sentence to ask now, or null. The first waiting sentence (one that
 * kept a trade-off before a one-sided one, then by rank) is chosen when the
 * visit first has one, and stays the visit's question even if another
 * arrives meanwhile. After a yes it is that sentence still, for the second
 * answer, whatever the list now says.
 */
export function principleQuestion(rows: readonly ApiPrinciple[], profileId: string | null | undefined): ApiPrinciple | null {
  const current = visits.get(key(profileId));
  if (current?.done) return null;
  if (current?.second) return current.second.row;
  const waiting = rows.filter((row) => row.proposed).sort((a, b) => Number(!a.chosenOver) - Number(!b.chosenOver) || a.rank - b.rank);
  const asked = waiting.find((row) => row.id === current?.askedId) ?? waiting[0] ?? null;
  if (asked) visit(profileId).askedId = asked.id;
  return asked;
}

/** What the person holds: every list of principles shows these and only these. */
export function heldPrinciples<T extends { proposed?: boolean }>(rows: readonly T[]): T[] {
  return rows.filter((row) => !row.proposed);
}

/** Re-render when a visit opens or is done asking (`useSyncExternalStore`). */
export function subscribePrincipleVisit(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
let version = 0;
subscribePrincipleVisit(() => { version += 1; });
export const principleVisitVersion = (): number => version;
