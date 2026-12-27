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
}
const visits = new Map<string, Visit>();
const listeners = new Set<() => void>();
const key = (profileId: string | null | undefined) => profileId ?? "";
const visit = (profileId: string | null | undefined): Visit => {
  let found = visits.get(key(profileId));
  if (!found) { found = { askedId: null, done: false }; visits.set(key(profileId), found); }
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
  tell();
}

/**
 * The one sentence to ask now, or null. The first waiting sentence (by rank)
 * is chosen when the visit first has one, and stays the visit's question even
 * if another arrives meanwhile.
 */
export function principleQuestion(rows: readonly ApiPrinciple[], profileId: string | null | undefined): ApiPrinciple | null {
  const current = visits.get(key(profileId));
  if (current?.done) return null;
  const waiting = rows.filter((row) => row.proposed).sort((a, b) => a.rank - b.rank);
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
