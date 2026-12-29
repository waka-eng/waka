/**
 * Is this profile in a cohort, and which? Asked once per profile per page,
 * because the who-else row (task D3) asks nothing of anyone outside one.
 * While `WAKA_COHORTS` is off the door answers 404 and the answer is no, so
 * the flag off costs one quiet request and reaches nothing. Joining or
 * leaving a cohort forgets the answer (`forgetCohortMembership`), so the page
 * need not reload.
 *
 * THE SEAT (2026-12-28). Home is home for a cohort member too, so home asks
 * the same question the week asks: which cohort, and its talks (the talk on
 * the clock is where a save put in the cohort goes). One answer serves both:
 * `cohortSeat` is the cohort and its schedule, kept on the device as the
 * week keeps it (`weekSeat`), so a hall with no network still knows its seat.
 */
import { listCohortMoments, listMyCohorts, type ApiCohortMoment } from "./api/cohorts";
import { ApiError } from "./api/http";
import { readProfileText, writeProfileText, type ProfileStorageScope } from "./profile-storage";

export interface CohortSeat { id: string; timezone: string; moments: ApiCohortMoment[] }

const asked = new Map<string, Promise<{ id: string; timezone?: string | null }[]>>();

function mine(profileId: string): Promise<{ id: string; timezone?: string | null }[]> {
  let answer = asked.get(profileId);
  if (!answer) {
    answer = listMyCohorts();
    answer.catch(() => { asked.delete(profileId); });
    asked.set(profileId, answer);
  }
  return answer;
}

export function inACohort(profileId: string): Promise<boolean> {
  return mine(profileId).then((cohorts) => cohorts.length > 0, () => false);
}

/** After joining or leaving a cohort: the next question is asked afresh. */
export function forgetCohortMembership(): void {
  asked.clear();
}

/** The seat this device last saw, without asking anyone. */
export function seatSeen(scope: ProfileStorageScope): CohortSeat | null {
  try {
    const last = JSON.parse(readProfileText(scope, "weekSeat") || "null") as { id?: string; timezone?: string | null; moments?: ApiCohortMoment[] } | null;
    return last?.id ? { id: last.id, timezone: last.timezone || "Asia/Seoul", moments: Array.isArray(last.moments) ? last.moments : [] } : null;
  } catch { return null; }
}

/** The device forgets its seat (they left, or the server says there is none). */
export function forgetSeat(scope: ProfileStorageScope): void {
  writeProfileText(scope, "weekSeat", "");
}

/**
 * The seat, asked of the server. A real answer of "none" (no cohort, or the
 * flag off) forgets the seat on the device; a dead network answers with the
 * seat the device last saw, so nobody is sent away for a hall's wifi.
 */
export async function cohortSeat(scope: ProfileStorageScope): Promise<CohortSeat | null> {
  try {
    const about = mine(scope.profileId), [cohort] = await about;
    if (!cohort) { forgetSeat(scope); return null; }
    const moments = await listCohortMoments(cohort.id).catch(() => seatSeen(scope)?.moments ?? []);
    /* They left, or joined another, while this was on its way: it is no answer about now. */
    if (asked.get(scope.profileId) !== about) return seatSeen(scope);
    const seat = { id: cohort.id, timezone: cohort.timezone || "Asia/Seoul", moments };
    writeProfileText(scope, "weekSeat", JSON.stringify(seat));
    return seat;
  } catch (error) {
    /* "Later" (408, 429) is not an answer about the seat: a hall that asked at
       once lost its week on the phones that were told to wait (2026-12-29). */
    if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) { forgetSeat(scope); return null; }
    return seatSeen(scope);
  }
}
