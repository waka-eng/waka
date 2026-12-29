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

import { listMyCohorts, type ApiSameWayPerson, type ApiSharedPrinciples, putPrincipleInCohort, readSharedPrinciples } from "./api/cohorts";
import { inACohort } from "./cohort-membership";
import { insteadOfKept, keepPress, keyOf, useKeptPresses, useSendsKeptPresses } from "./cohort-placement";
import type { SupportedLocale } from "./locales";
import type { ProfileStorageScope } from "./profile-storage";

export interface PrincipleCohort {
  available: boolean;
  isIn(principleId: string): boolean;
  /** The few classmates who chose the same way as this shared principle of mine (phase 6). Empty when nobody, or when it is not in. */
  sameWay(principleId: string): readonly ApiSameWayPerson[];
  /** Rejects when it did not go in: the page says so, and sends it again where it can. */
  putIn(principleId: string, statementRevision: string, locale: SupportedLocale): Promise<void>;
  /** Kept on the device and sent from any page: until it has gone the sentence is still in, and `said` says so. */
  takeOut(principleId: string): Promise<void>;
  said(principleId: string): "worldSendsItself" | "worldPressAgain" | null;
}

const NOBODY: readonly ApiSameWayPerson[] = [];
const mineOf = (read: ApiSharedPrinciples) => new Map(read.mine.map((row) => [row.principleId, row.sameWay ?? NOBODY] as const));

export function usePrincipleCohort(scope: ProfileStorageScope | null | undefined, key: string, active: boolean): PrincipleCohort {
  const profileId = scope?.profileId;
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
  const waits = useKeptPresses(scope, ({ press, now }) => {
    if (now === "landed" && press.what === "principle") setState((was) => (was?.groupId === press.groupId ? { ...was, mine: new Map([...was.mine].filter(([id]) => id !== press.id)) } : was));
  });
  useSendsKeptPresses(scope);
  const groupId = state?.groupId;
  const putIn = useCallback(async (principleId: string, statementRevision: string, locale: SupportedLocale) => {
    if (!groupId || !scope) throw new Error("no cohort");
    await insteadOfKept(scope, keyOf({ what: "principle", groupId, id: principleId }), () => putPrincipleInCohort(groupId, principleId, statementRevision, locale));
    setState((now) => (now ? { groupId: now.groupId, mine: new Map([...now.mine, [principleId, []]]) } : now));
    /* who chose the same way is the server's to say: asked once it is in; a miss leaves the names off, never the share */
    try { const read = await readSharedPrinciples(groupId); if (read) setState((now) => (now?.groupId === groupId ? { groupId, mine: new Map([[principleId, NOBODY] as const, ...mineOf(read)]) } : now)); } catch { /* names only */ }
  }, [groupId, scope]);
  /* One that was refused is said only while the sentence stands there. */
  const said = (id: string) => {
    const now = groupId ? waits(keyOf({ what: "principle", groupId, id })) : null;
    return now === "worldPressAgain" && !state?.mine.has(id) ? null : now;
  };
  const takeOut = useCallback(async (principleId: string) => {
    if (!groupId || !scope) throw new Error("no cohort");
    await keepPress(scope, { what: "principle", groupId, id: principleId });
  }, [groupId, scope]);
  return { available: state !== null, isIn: (id) => state?.mine.has(id) ?? false, said, sameWay: (id) => state?.mine.get(id) ?? NOBODY, putIn, takeOut };
}
