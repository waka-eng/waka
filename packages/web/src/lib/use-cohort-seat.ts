/**
 * THE PERSON'S SEAT IN A COHORT, FOR A PAGE (2026-12-28). Null for anyone
 * outside one, and for everyone while `WAKA_COHORTS` is off: a page that
 * reads null draws nothing about cohorts. The seat this device has seen is
 * there from the first paint; the server's answer follows and replaces it, and
 * is asked for again as the page is come back to (`seat-again`).
 */
import { useEffect, useRef, useState } from "react";

import { cohortSeat, seatSeen, type CohortSeat } from "./cohort-membership";
import type { ProfileStorageScope } from "./profile-storage";
import { readSeatAgain, sameSeat } from "./seat-again";

export function useCohortSeat(scope: ProfileStorageScope | null): { seat: CohortSeat | null; asked: boolean; forget: () => void } {
  const accountId = scope?.accountId, profileId = scope?.profileId;
  const [state, setState] = useState<{ owner: string; seat: CohortSeat | null; asked: boolean }>({ owner: "", seat: null, asked: false });
  const left = useRef(false);
  const owner = accountId && profileId ? `${accountId}:${profileId}` : "";
  useEffect(() => {
    if (!accountId || !profileId) return;
    const own = { accountId, profileId };
    let live = true;
    left.current = false;
    setState({ owner, seat: seatSeen(own), asked: false });
    void cohortSeat(own).then((seat) => { if (live && !left.current) setState({ owner, seat, asked: true }); });
    const stop = readSeatAgain(own, (seat) => { if (!left.current) setState((was) => (was.owner === owner && was.asked && sameSeat(was.seat, seat) ? was : { owner, seat, asked: true })); });
    return () => { live = false; stop(); };
  }, [accountId, profileId, owner]);
  const here = state.owner === owner && owner !== "";
  return { seat: here ? state.seat : null, asked: here && state.asked, forget: () => { left.current = true; setState({ owner, seat: null, asked: true }); } };
}
