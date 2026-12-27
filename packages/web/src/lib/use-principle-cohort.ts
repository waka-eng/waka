/**
 * WHICH OF MY PRINCIPLES STAND IN MY COHORT, and the two presses that change
 * it (goal `principles-find-people`, phase 5).
 *
 * `available` is false, and nothing is offered, unless the person is a
 * student in a cohort AND the server has the door (both flags on): with
 * either off the read answers "not there" and this costs two quiet requests
 * and shows nothing. The organizer's seat is never offered it.
 *
 * Read again whenever `key` changes: the page passes its principles' words
 * and revisions, because a rewrite takes the sentence out of the cohort on
 * the server and the page must not go on saying it is in.
 */
import { useCallback, useEffect, useState } from "react";

import { listMyCohorts, putPrincipleInCohort, readSharedPrinciples, takePrincipleOutOfCohort } from "./api/cohorts";
import { inACohort } from "./cohort-membership";
import type { SupportedLocale } from "./locales";

export interface PrincipleCohort {
  available: boolean;
  isIn(principleId: string): boolean;
  /** Resolves true when it went in; false when it did not (the page says so). */
  putIn(principleId: string, statementRevision: string, locale: SupportedLocale): Promise<boolean>;
  takeOut(principleId: string): Promise<boolean>;
}

export function usePrincipleCohort(profileId: string | null | undefined, key: string, active: boolean): PrincipleCohort {
  const [state, setState] = useState<{ groupId: string; mine: ReadonlySet<string> } | null>(null);
  useEffect(() => {
    /* Asked only once a principle is open, and only of somebody in a cohort
       (`inACohort` is the page's one cached question). */
    if (!profileId || !active) { setState(null); return; }
    let live = true;
    void (async () => {
      try {
        const cohort = await inACohort(profileId) ? (await listMyCohorts()).find((row) => row.role !== "owner") : undefined;
        const read = cohort ? await readSharedPrinciples(cohort.id) : null;
        if (live) setState(cohort && read ? { groupId: cohort.id, mine: new Set(read.mine.map((row) => row.principleId)) } : null);
      } catch { if (live) setState(null); }
    })();
    return () => { live = false; };
  }, [profileId, key, active]);
  const groupId = state?.groupId;
  const putIn = useCallback(async (principleId: string, statementRevision: string, locale: SupportedLocale) => {
    if (!groupId) return false;
    try { await putPrincipleInCohort(groupId, principleId, statementRevision, locale); } catch { return false; }
    setState((now) => (now ? { groupId: now.groupId, mine: new Set([...now.mine, principleId]) } : now));
    return true;
  }, [groupId]);
  const takeOut = useCallback(async (principleId: string) => {
    if (!groupId) return false;
    try { await takePrincipleOutOfCohort(groupId, principleId); } catch { return false; }
    setState((now) => (now ? { groupId: now.groupId, mine: new Set([...now.mine].filter((id) => id !== principleId)) } : now));
    return true;
  }, [groupId]);
  return { available: state !== null, isIn: (id) => state?.mine.has(id) ?? false, putIn, takeOut };
}
