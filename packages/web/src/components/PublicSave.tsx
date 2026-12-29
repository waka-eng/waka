/**
 * PUBLIC OR PRIVATE, FROM AN OPENED INSPIRATION (2026-12-28). The choice stood
 * only where a save is made, so one saved private could never be made public
 * later. The same control at the same end of the day's line; the placement is
 * the save page's own (`cohort-placement`). Drawn only once the server has
 * said which it is.
 */
import { useEffect, useState } from "react";

import { readPlacement } from "../lib/api/cohorts";
import type { CohortSeat } from "../lib/cohort-membership";
import { keyOf, placeSaveInCohort, pressKept, takeSaveOutOfCohort, useKeptPresses } from "../lib/cohort-placement";
import { t, type MessageKey, type SupportedLocale } from "../lib/i18n";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { momentAt } from "../lib/week-moment";
import { PublicChoice } from "./PublicChoice";

export function PublicSave({ id, savedMs, scope, seat, locale, onFailed }: {
  id: string; savedMs: number; scope: ProfileStorageScope; seat: CohortSeat; locale: SupportedLocale;
  /** What the bar says when the press did not do it; empty when it did. */
  onFailed: (said: string) => void;
}): JSX.Element | null {
  const [placed, setPlaced] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const { accountId, profileId } = scope;
  const key = keyOf({ what: "save", groupId: seat.id, id });
  const tell = (words: MessageKey | null) => onFailed(words ? t(locale, words) : "");
  const waits = useKeptPresses(scope, ({ press, now }) => {
    if (press.what !== "save" || keyOf(press) !== key) return;
    if (now === "landed") { setPlaced(press.in); tell(null); }
    if (now === "refused") { setPlaced(!press.in); tell(press.in ? "cohortPutFailed" : "cohortTakeOutFailed"); }
    if (now === "waits") tell("worldSendsItself");
  });
  useEffect(() => {
    /* Pressed before, and not gone yet: going in, it is shown public so it can
       be taken back; made private, it still is public, and says why. */
    if (pressKept({ accountId, profileId }, key)) { setPlaced(true); const said = waits(key); if (said) tell(said); return; }
    const asked = new AbortController();
    readPlacement(id, seat.id, asked.signal).then((is) => { if (!asked.signal.aborted) setPlaced(is); }, () => undefined);
    return () => asked.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- asked once for each save opened
  }, [id, key, seat.id, accountId, profileId]);
  if (placed === null) return null;
  const press = async () => {
    setBusy(true); tell(null);
    /* On its way: what became of it is told above. */
    await (placed ? takeSaveOutOfCohort(scope, id, seat.id) : placeSaveInCohort(scope, id, seat.id, momentAt(seat.moments, savedMs)?.id ?? null)).catch(() => undefined);
    if (pressKept(scope, key)) setPlaced(true);
    setBusy(false);
  };
  return <PublicChoice on={placed} onChange={() => void press()} scope={scope} locale={locale} disabled={busy} />;
}
