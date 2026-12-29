/**
 * PUBLIC OR PRIVATE, FROM AN OPENED INSPIRATION (2026-12-28; multi-cohort in
 * goal `broadcast-lists`). Drawn only once the server answers for each cohort
 * seat, so an opened inspiration never falsely says "Private" for a second
 * cohort where the person made it public.
 */
import { useEffect, useState } from "react";

import { readPlacement } from "../lib/api/cohorts";
import { ApiError } from "../lib/api/http";
import type { CohortSeat } from "../lib/cohort-membership";
import { placementWaits, placeSaveInCohort, takeSaveOutOfCohort } from "../lib/cohort-placement";
import { t, type MessageKey, type SupportedLocale } from "../lib/i18n";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { textLang } from "../lib/text-lang";
import { momentAt } from "../lib/week-moment";
import { PublicChoice } from "./PublicChoice";

function PublicSaveSeat({
  id,
  savedMs,
  scope,
  seat,
  locale,
  showName,
  onFailed,
}: {
  id: string;
  savedMs: number;
  scope: ProfileStorageScope;
  seat: CohortSeat;
  locale: SupportedLocale;
  showName: boolean;
  onFailed: (said: string) => void;
}): JSX.Element | null {
  const [placed, setPlaced] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const { accountId, profileId } = scope;
  useEffect(() => {
    if (placementWaits({ accountId, profileId }, id, seat.id)) {
      setPlaced(true);
      return;
    }
    const asked = new AbortController();
    readPlacement(id, seat.id, asked.signal).then(
      (is) => {
        if (!asked.signal.aborted) setPlaced(is);
      },
      () => undefined,
    );
    return () => asked.abort();
  }, [id, seat.id, accountId, profileId]);
  if (placed === null) return null;
  const press = async () => {
    const say = (key: MessageKey) => onFailed(t(locale, key));
    setBusy(true);
    onFailed("");
    let sent = false;
    try {
      if (placed) {
        await takeSaveOutOfCohort(scope, id, seat.id);
        setPlaced(false);
      } else {
        await placeSaveInCohort(scope, id, seat.id, momentAt(seat.moments, savedMs)?.id ?? null);
        sent = true;
        const is = placementWaits(scope, id, seat.id) || (await readPlacement(id, seat.id));
        setPlaced(is);
        if (!is) say("cohortPutFailed");
      }
    } catch (error) {
      if (sent && !(error instanceof ApiError)) setPlaced(true);
      else say(placed ? "cohortTakeOutFailed" : "cohortPutFailed");
    }
    setBusy(false);
  };
  return (
    <span className="waka-public-save-seat" data-public-seat={seat.id}>
      {showName && seat.name ? (
        <span className="waka-public-save-name" lang={textLang(seat.name)}>
          {seat.name}
        </span>
      ) : null}
      <PublicChoice
        on={placed}
        onChange={() => void press()}
        scope={scope}
        locale={locale}
        disabled={busy}
        cohortId={seat.id}
        cohortName={seat.name || undefined}
      />
    </span>
  );
}

export function PublicSave({
  id,
  savedMs,
  scope,
  seat,
  seats,
  locale,
  onFailed,
}: {
  id: string;
  savedMs: number;
  scope: ProfileStorageScope;
  seat?: CohortSeat;
  seats?: CohortSeat[];
  locale: SupportedLocale;
  /** What the bar says when the press did not do it; empty when it did. */
  onFailed: (said: string) => void;
}): JSX.Element | null {
  const list = seats && seats.length > 0 ? seats : seat ? [seat] : [];
  if (!list.length) return null;
  if (list.length === 1) {
    return (
      <PublicSaveSeat
        id={id}
        savedMs={savedMs}
        scope={scope}
        seat={list[0]!}
        locale={locale}
        showName={false}
        onFailed={onFailed}
      />
    );
  }
  return (
    <div className="waka-public-save-list" data-public-seats>
      {list.map((one) => (
        <PublicSaveSeat
          key={one.id}
          id={id}
          savedMs={savedMs}
          scope={scope}
          seat={one}
          locale={locale}
          showName
          onFailed={onFailed}
        />
      ))}
    </div>
  );
}
