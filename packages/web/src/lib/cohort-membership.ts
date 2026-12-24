/**
 * Is this profile in a cohort? Asked once per profile per page, because the
 * who-else row (task D3) asks nothing of anyone outside one. While
 * `WAKA_COHORTS` is off the door answers 404 and the answer is no, so the
 * flag off costs one quiet request and reaches nothing. Joining a cohort
 * forgets the answer (`forgetCohortMembership`), so the page need not reload.
 */
import { listMyCohorts } from "./api/cohorts";

const asked = new Map<string, Promise<boolean>>();

export function inACohort(profileId: string): Promise<boolean> {
  let answer = asked.get(profileId);
  if (!answer) {
    answer = listMyCohorts().then((cohorts) => cohorts.length > 0, () => {
      asked.delete(profileId);
      return false;
    });
    asked.set(profileId, answer);
  }
  return answer;
}

/** After joining a cohort: the next question is asked afresh. */
export function forgetCohortMembership(): void {
  asked.clear();
}
