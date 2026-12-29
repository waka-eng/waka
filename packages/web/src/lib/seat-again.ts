/**
 * THE SCHEDULE IS READ AGAIN (2026-12-29). It was read once per visit. A page
 * is left open through a whole day, and organizers move talks: a save made
 * public in the afternoon went under the talk the morning's schedule named.
 *
 * Read as the page is shown again, as the network comes back, and when what
 * was read is old. Never on a press: the press is answered with what is known.
 * This only brings the answer. When a page draws the schedule, it is the page
 * that decides whether it may change what is under a finger (`pages/Week`).
 */
import { cohortSeat, forgetCohortMembership, type CohortSeat } from "./cohort-membership";
import type { ProfileStorageScope } from "./profile-storage";

/** A schedule read this long ago is read again while the page is looked at. */
export const SEAT_OLD_MS = 5 * 60_000;
const LOOK_MS = 60_000;
/** A read that has not answered by now may never; the next reason to ask is not made to wait for it. */
const UNANSWERED_MS = 8_000;

export function readSeatAgain(scope: ProfileStorageScope, answered: (seat: CohortSeat | null) => void): () => void {
  let last = Date.now(), turn = 0, waiting = false;
  const ask = (refreshMembership: boolean) => {
    if (document.visibilityState === "hidden" || (waiting && Date.now() - last < UNANSWERED_MS)) return;
    const mine = turn += 1;
    last = Date.now(); waiting = true;
    if (refreshMembership) forgetCohortMembership(scope.profileId);
    void cohortSeat(scope).then((seat) => { if (mine === turn) { waiting = false; answered(seat); } });
  };
  const onReturn = () => ask(true);
  const restored = (event: PageTransitionEvent) => { if (event.persisted) ask(true); };
  document.addEventListener("visibilitychange", onReturn);
  window.addEventListener("online", onReturn); window.addEventListener("pageshow", restored);
  const clock = window.setInterval(() => { if (Date.now() - last >= SEAT_OLD_MS) ask(false); }, LOOK_MS);
  return () => {
    turn = -1; window.clearInterval(clock); document.removeEventListener("visibilitychange", onReturn);
    window.removeEventListener("online", onReturn); window.removeEventListener("pageshow", restored);
  };
}

/** The same cohort with the same talks: nothing on the page has a reason to change. */
export const sameSeat = (a: CohortSeat | null, b: CohortSeat | null): boolean => JSON.stringify(a) === JSON.stringify(b);
