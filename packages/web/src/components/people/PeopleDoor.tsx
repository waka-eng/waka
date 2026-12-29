/** WAKA's one offer to look for people, in its bubble at home. Said once: either answer ends it, and Settings keeps the page. Nothing is turned on here. */
import { useState } from "react";

import { setFinding } from "../../lib/api/people";
import type { SupportedLocale } from "../../lib/locales";
import { peopleSay } from "../../lib/people-words";

export function PeopleDoor({ locale, onLook, onAnswered }: { locale: SupportedLocale; onLook: () => void; onAnswered: () => void }): JSX.Element {
  const say = peopleSay(locale);
  const [busy, setBusy] = useState(false);
  const answer = (look: boolean) => {
    setBusy(true);
    /* Off, and answered. If that does not arrive it is offered another day, which is all it costs. */
    void setFinding({ on: false, revision: 0 }).catch(() => undefined).finally(() => { onAnswered(); if (look) onLook(); });
  };
  return (
    <div className="jar-char-bubble waka-intro-bubble" data-jar-chrome="1" data-jar-interactive="1" data-people-offer>
      <span className="jar-char-bubble-body">
        <span className="jar-char-bubble-reading">{say("offer")}</span>
        <span className="waka-intro-fine">{say("offerFine")}</span>
        <span className="jar-char-bubble-acts">
          <button type="button" className="jar-char-bubble-act" data-people-act="look" disabled={busy} onClick={() => answer(true)}>{say("offerYes")}</button>
          <button type="button" className="jar-char-bubble-act" data-people-act="no" disabled={busy} onClick={() => answer(false)}>{say("offerNo")}</button>
        </span>
      </span>
    </div>
  );
}
