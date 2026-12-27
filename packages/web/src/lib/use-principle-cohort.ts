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

import { listMyCohorts, type ApiSameWayPerson, type ApiSharedPrinciples, putPrincipleInCohort, readSharedPrinciples, takePrincipleOutOfCohort } from "./api/cohorts";
import { inACohort } from "./cohort-membership";
import type { SupportedLocale } from "./locales";

export interface PrincipleCohort {
  available: boolean;
  isIn(principleId: string): boolean;
  /** The few classmates who chose the same way as this shared principle of mine (phase 6). Empty when nobody, or when it is not in. */
  sameWay(principleId: string): readonly ApiSameWayPerson[];
  /** Resolves true when it went in; false when it did not (the page says so). */
  putIn(principleId: string, statementRevision: string, locale: SupportedLocale): Promise<boolean>;
  takeOut(principleId: string): Promise<boolean>;
}

const NOBODY: readonly ApiSameWayPerson[] = [];
const mineOf = (read: ApiSharedPrinciples) => new Map(read.mine.map((row) => [row.principleId, row.sameWay ?? NOBODY] as const));

export function usePrincipleCohort(profileId: string | null | undefined, key: string, active: boolean): PrincipleCohort {
  const [state, setState] = useState<{ groupId: string; mine: ReadonlyMap<string, readonly ApiSameWayPerson[]> } | null>(null);
  useEffect(() => {
    /* Asked only once a principle is open, and only of somebody in a cohort
       (`inACohort` is the page's one cached question). */
    if (!profileId || !active) { setState(null); return; }
    let live = true;
    void (async () => {
      try {
        const cohort = await inACohort(profileId) ? (await listMyCohorts()).find((row) => row.role !== "owner") : undefined;
        const read = cohort ? await readSharedPrinciples(cohort.id) : null;
        if (live) setState(cohort && read ? { groupId: cohort.id, mine: mineOf(read) } : null);
      } catch { if (live) setState(null); }
    })();
    return () => { live = false; };
  }, [profileId, key, active]);
  const groupId = state?.groupId;
  const putIn = useCallback(async (principleId: string, statementRevision: string, locale: SupportedLocale) => {
    if (!groupId) return false;
    try { await putPrincipleInCohort(groupId, principleId, statementRevision, locale); } catch { return false; }
    setState((now) => (now ? { groupId: now.groupId, mine: new Map([...now.mine, [principleId, []]]) } : now));
    /* who chose the same way is the server's to say: asked once it is in; a miss leaves the names off, never the share */
    try { const read = await readSharedPrinciples(groupId); if (read) setState((now) => (now?.groupId === groupId ? { groupId, mine: new Map([[principleId, NOBODY] as const, ...mineOf(read)]) } : now)); } catch { /* names only */ }
    return true;
  }, [groupId]);
  const takeOut = useCallback(async (principleId: string) => {
    if (!groupId) return false;
    try { await takePrincipleOutOfCohort(groupId, principleId); } catch { return false; }
    setState((now) => (now ? { groupId: now.groupId, mine: new Map([...now.mine].filter(([id]) => id !== principleId)) } : now));
    return true;
  }, [groupId]);
  return { available: state !== null, isIn: (id) => state?.mine.has(id) ?? false, sameWay: (id) => state?.mine.get(id) ?? NOBODY, putIn, takeOut };
}
