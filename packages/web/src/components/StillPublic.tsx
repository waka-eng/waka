/**
 * SIGNING OUT WHILE SOMETHING TAKEN BACK IS STILL PUBLIC (2026-12-29). "Make it
 * private" waits on this device for the network, and signing out leaves it
 * waiting until they are back: others go on seeing it, and nothing said so.
 * It is tried once more, for a moment; if it is still public, one sentence
 * says it and they stay or go on. With nothing of the kind waiting this is
 * not there: no other wait is worth standing in the way for.
 */
import { useRef, useState } from "react";

import { lastTryBeforeLeaving, othersStillSee } from "../lib/cohort-placement";
import { t, type SupportedLocale } from "../lib/i18n";
import type { ProfileStorageScope } from "../lib/profile-storage";

export function useLeaving(scope: ProfileStorageScope | null, locale: SupportedLocale) {
  const [go, setGo] = useState<(() => void) | null>(null);
  const trying = useRef(false);
  const leave = (next: () => void) => {
    if (!scope || !othersStillSee(scope)) { next(); return; }
    if (trying.current) return;
    trying.current = true;
    void lastTryBeforeLeaving(scope).then((still) => { if (still) setGo(() => next); else next(); }).finally(() => { trying.current = false; });
  };
  const asking = go ? (
    <div className="jar-navigation-notice" role="alertdialog" aria-label={t(locale, "signOutStillPublic")} data-jar-chrome="1" data-still-public
      onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); setGo(null); } }}>
      <p>{t(locale, "signOutStillPublic")}</p>
      <div className="jar-navigation-notice-acts">
        <button type="button" data-act="stay" autoFocus onClick={() => setGo(null)}>{t(locale, "worldCancel")}</button>
        <button type="button" data-act="sign-out" onClick={() => { setGo(null); go(); }}>{t(locale, "worldSignOutLower")}</button>
      </div>
    </div>
  ) : null;
  return { leave, asking };
}
