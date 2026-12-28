/**
 * THE PERSON'S SEAT IN A COHORT, FOR A PAGE (2026-12-28). Null for anyone
 * outside one, and for everyone while `WAKA_COHORTS` is off: a page that
 * reads null draws nothing about cohorts. The seat this device has seen is
 * there from the first paint; the server's answer follows and replaces it.
 */
import { useEffect, useState } from "react";

import { cohortSeat, seatSeen, type CohortSeat } from "./cohort-membership";
import type { ProfileStorageScope } from "./profile-storage";

export function useCohortSeat(scope: ProfileStorageScope | null): { seat: CohortSeat | null; asked: boolean; forget: () => void } {
  const accountId = scope?.accountId, profileId = scope?.profileId;
  const [state, setState] = useState<{ owner: string; seat: CohortSeat | null; asked: boolean }>({ owner: "", seat: null, asked: false });
  const owner = accountId && profileId ? `${accountId}:${profileId}` : "";
  useEffect(() => {
    if (!accountId || !profileId) return;
    const own = { accountId, profileId };
    let live = true;
    setState({ owner, seat: seatSeen(own), asked: false });
    void cohortSeat(own).then((seat) => { if (live) setState({ owner, seat, asked: true }); });
    return () => { live = false; };
  }, [accountId, profileId, owner]);
  const here = state.owner === owner && owner !== "";
  return { seat: here ? state.seat : null, asked: here && state.asked, forget: () => setState({ owner, seat: null, asked: true }) };
}
