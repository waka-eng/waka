/**
 * THE PERSON'S COHORT SEATS, FOR A PAGE (2026-12-28; expanded for multiple
 * cohorts in goal `broadcast-lists`, Phase 3). Empty for anyone outside a
 * cohort, and while `WAKA_COHORTS` is off. Seats this device has seen stand
 * from the first paint; the server's answer follows and replaces them, and
 * is asked for again as the page is come back to (`seat-again`).
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { cohortSeats, forgetCohortSeat, seatsSeen, type CohortSeat } from "./cohort-membership";
import type { ProfileStorageScope } from "./profile-storage";
import { readSeatAgain, sameSeat } from "./seat-again";

const sameSeats = (a: CohortSeat[], b: CohortSeat[]): boolean =>
  a.length === b.length && a.every((seat, i) => sameSeat(seat, b[i] ?? null));

export function useCohortSeat(scope: ProfileStorageScope | null): {
  seat: CohortSeat | null;
  seats: CohortSeat[];
  asked: boolean;
  forget: (groupId?: string) => void;
  /** Read the schedule again now: something they said changed whose each moment is. */
  again: () => void;
} {
  const accountId = scope?.accountId, profileId = scope?.profileId;
  const [state, setState] = useState<{ owner: string; seats: CohortSeat[]; asked: boolean }>({ owner: "", seats: [], asked: false });
  const left = useRef(false);
  const owner = accountId && profileId ? `${accountId}:${profileId}` : "";
  useEffect(() => {
    if (!accountId || !profileId) return;
    const own = { accountId, profileId };
    let live = true;
    left.current = false;
    setState({ owner, seats: seatsSeen(own), asked: false });
    void cohortSeats(own).then((seats) => {
      if (live && !left.current) setState({ owner, seats, asked: true });
    });
    const stop = readSeatAgain(own, () => {
      if (left.current) return;
      const latest = seatsSeen(own);
      setState((was) => (was.owner === owner && was.asked && sameSeats(was.seats, latest) ? was : { owner, seats: latest, asked: true }));
    });
    return () => { live = false; stop(); };
  }, [accountId, profileId, owner]);
  const forget = useCallback((groupId?: string) => {
    if (!accountId || !profileId) return;
    if (groupId) {
      const remaining = forgetCohortSeat({ accountId, profileId }, groupId);
      setState({ owner, seats: remaining, asked: true });
    } else {
      left.current = true;
      setState({ owner, seats: [], asked: true });
    }
  }, [accountId, profileId, owner]);
  const again = useCallback(() => {
    if (!accountId || !profileId) return;
    void cohortSeats({ accountId, profileId }).then((seats) => { if (!left.current) setState((was) => (was.owner === owner ? { owner, seats, asked: true } : was)); });
  }, [accountId, profileId, owner]);
  const here = state.owner === owner && owner !== "";
  const seats = here ? state.seats : [];
  return { seat: seats[0] ?? null, seats, asked: here && state.asked, forget, again };
}
