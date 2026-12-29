/**
 * THE PERSON'S COHORT SEATS, FOR A PAGE (2026-12-28; expanded for multiple
 * cohorts in goal `broadcast-lists`, Phase 3). Empty for anyone outside a
 * cohort, and while `WAKA_COHORTS` is off. Seats this device has seen stand
 * from the first paint; the server's answer follows and replaces them.
 */
import { useCallback, useEffect, useState } from "react";

import { cohortSeats, forgetCohortSeat, seatsSeen, type CohortSeat } from "./cohort-membership";
import type { ProfileStorageScope } from "./profile-storage";

export function useCohortSeat(scope: ProfileStorageScope | null): {
  seat: CohortSeat | null;
  seats: CohortSeat[];
  asked: boolean;
  forget: (groupId?: string) => void;
} {
  const accountId = scope?.accountId, profileId = scope?.profileId;
  const [state, setState] = useState<{ owner: string; seats: CohortSeat[]; asked: boolean }>({ owner: "", seats: [], asked: false });
  const owner = accountId && profileId ? `${accountId}:${profileId}` : "";
  useEffect(() => {
    if (!accountId || !profileId) return;
    const own = { accountId, profileId };
    let live = true;
    setState({ owner, seats: seatsSeen(own), asked: false });
    void cohortSeats(own).then((seats) => { if (live) setState({ owner, seats, asked: true }); });
    return () => { live = false; };
  }, [accountId, profileId, owner]);
  const forget = useCallback((groupId?: string) => {
    if (!accountId || !profileId) return;
    if (groupId) {
      const remaining = forgetCohortSeat({ accountId, profileId }, groupId);
      setState({ owner, seats: remaining, asked: true });
    } else {
      setState({ owner, seats: [], asked: true });
    }
  }, [accountId, profileId, owner]);
  const here = state.owner === owner && owner !== "";
  const seats = here ? state.seats : [];
  return { seat: seats[0] ?? null, seats, asked: here && state.asked, forget };
}
