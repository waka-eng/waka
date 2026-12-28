/**
 * "IN THE COHORT", FROM AN OPENED INSPIRATION (2026-12-28). The choice stood
 * only where a save is made, so one saved without it could never be put there
 * later. The same quiet word at the same end of the day's line. Off until
 * pressed, for this one inspiration; the placement is the save page's own
 * (`cohort-placement`). Once in, it is lit and names the way out: on something
 * saved long ago, a lit "In the cohort" and an unlit one read alike. Drawn only once the server has said where it stands.
 */
import { useEffect, useState } from "react";

import { readPlacement } from "../lib/api/cohorts";
import { ApiError } from "../lib/api/http";
import type { CohortSeat } from "../lib/cohort-membership";
import { placementWaits, placeSaveInCohort, takeSaveOutOfCohort } from "../lib/cohort-placement";
import { t, type MessageKey, type SupportedLocale } from "../lib/i18n";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { momentAt } from "../lib/week-moment";

export function SaveInCohort({ id, savedMs, scope, seat, locale, onFailed }: {
  id: string; savedMs: number; scope: ProfileStorageScope; seat: CohortSeat; locale: SupportedLocale;
  /** What the bar says when the press did not do it; empty when it did. */
  onFailed: (said: string) => void;
}): JSX.Element | null {
  const [placed, setPlaced] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const { accountId, profileId } = scope;
  useEffect(() => {
    if (placementWaits({ accountId, profileId }, id, seat.id)) { setPlaced(true); return; }
    const asked = new AbortController();
    readPlacement(id, seat.id, asked.signal).then((is) => { if (!asked.signal.aborted) setPlaced(is); }, () => undefined);
    return () => asked.abort();
  }, [id, seat.id, accountId, profileId]);
  if (placed === null) return null;
  const press = async () => {
    const say = (key: MessageKey) => onFailed(t(locale, key));
    setBusy(true); onFailed("");
    let sent = false;
    try {
      if (placed) { await takeSaveOutOfCohort(scope, id, seat.id); setPlaced(false); }
      else {
        await placeSaveInCohort(scope, id, seat.id, momentAt(seat.moments, savedMs)?.id ?? null);
        sent = true;
        /* A refusal is dropped without a word there: what is said here is
           what the server holds, or that it still waits for the network. */
        const is = placementWaits(scope, id, seat.id) || await readPlacement(id, seat.id);
        setPlaced(is);
        if (!is) say("cohortPutFailed");
      }
    } catch (error) {
      /* Sent, and nobody could say how it ended: shown as in, so it can be
         taken out. Never "only you" when it may not be. */
      if (sent && !(error instanceof ApiError)) setPlaced(true);
      else say(placed ? "cohortTakeOutFailed" : "cohortPutFailed");
    }
    setBusy(false);
  };
  return <button type="button" className="waka-compose-cohort" data-act="in-cohort" data-in={placed || undefined} disabled={busy} onClick={() => void press()}>{t(locale, placed ? "cohortTakeOut" : "weekInCohort")}</button>;
}
