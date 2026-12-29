/**
 * ═══ PUBLIC OR PRIVATE (founder, 2026-12-28: "기수라는 단어가 이상해. public vs
 * private으로 가자") ═══════════════════════════════════════════════════════════
 *
 * One control, wherever a student decides who sees something of theirs: the
 * save page, a talk's note, an opened inspiration, their own on the week's
 * page. It SAYS WHAT IS TRUE NOW, in a word with its mark: a lock and
 * Private, two people and Public. A press changes it. Light follows the word
 * and never stands for it.
 *
 * "PUBLIC" COULD BE READ AS EVERYONE, so the first time someone turns it on
 * it says who that is, and asks; nothing is public until they answer. Said
 * once: after that a press is the change. It starts private every time.
 *
 * REPLACES "In the cohort", dim or lit, and "Take out of the cohort"
 * (2026-12-28, earlier): one named a group in a word nobody uses, the other
 * an act, and neither said what was so.
 */
import { useId, useState, type ReactNode } from "react";

import { formatMessage, t, type SupportedLocale } from "../lib/i18n";
import { readProfileText, writeProfileText, type ProfileStorageScope } from "../lib/profile-storage";

const Mark = ({ on }: { on: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {on ? <><circle cx="9" cy="8.5" r="3.2" /><path d="M3 19c.5-3.6 2.8-5.6 6-5.6s5.5 2 6 5.6" /><path d="M15.5 5.6a3.2 3.2 0 0 1 0 5.8M17.4 13.9c2 .7 3.2 2.5 3.6 5.1" /></>
      : <><rect x="5.5" y="10.5" width="13" height="9.5" rx="2.2" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /></>}
  </svg>
);

/** The word and its mark. `who`: who sees it now, for a screen reader. */
export function PublicWord({ on, locale, who, disabled, onPress, expanded, ...data }: {
  on: boolean; locale: SupportedLocale; who?: string; disabled?: boolean; expanded?: boolean; onPress: () => void; [data: `data-${string}`]: string | undefined;
}): JSX.Element {
  const word = t(locale, on ? "publicOn" : "publicOff");
  return (
    <button type="button" className="waka-public-choice" {...data} data-in={on ? "" : undefined} disabled={disabled} aria-expanded={expanded}
      aria-label={`${word}. ${who ?? t(locale, on ? "publicOnWho" : "publicOffWho")}`} onClick={onPress}>
      <Mark on={on} />{word}
    </button>
  );
}

/** Asked near the foot, its answers come up from under the bar. */
const intoView = (node: HTMLElement | null) => node?.scrollIntoView?.({ block: "nearest" });

export function PublicChoice({ on, onChange, scope, locale, disabled, cohortId, cohortName, children }: {
  on: boolean; onChange: (on: boolean) => void;
  /** Whose: that it was explained is remembered per cohort on this device. */
  scope: ProfileStorageScope | null; locale: SupportedLocale; disabled?: boolean;
  /** Which cohort this toggle shares with; explanation is keyed per cohort. */
  cohortId?: string;
  /** Display name of the cohort so the first-time confirmation names who sees it. */
  cohortName?: string;
  /** What stands before it on its line. */ children?: ReactNode;
}): JSX.Element {
  const [asking, setAsking] = useState(false);
  const words = useId();
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const askText = cohortName?.trim()
    ? formatMessage(locale, "publicAskNamed", { name: cohortName.trim() })
    : say("publicAsk");
  const press = () => {
    if (on) onChange(false);
    else if (asking) setAsking(false);
    else if (cohortId ? readProfileText(scope, `publicExplained:${cohortId}`) : readProfileText(scope, "publicExplained")) onChange(true);
    else setAsking(true);
  };
  return (
    <>
      {children}
      <PublicWord on={on} locale={locale} disabled={disabled} expanded={asking || undefined} data-act="in-cohort" onPress={press} />
      {asking && !on ? (
        <div className="waka-public-choice-ask" ref={intoView} role="group" aria-labelledby={words} data-public-ask>
          <p id={words} role="status">{askText}</p>
          <button
            type="button"
            className="waka-public-choice-button"
            data-act="public-yes"
            disabled={disabled}
            onClick={() => {
              if (cohortId) writeProfileText(scope, `publicExplained:${cohortId}`, "1");
              else writeProfileText(scope, "publicExplained", "1");
              setAsking(false);
              onChange(true);
            }}
          >
            {say("publicYes")}
          </button>
          <button type="button" className="waka-public-choice-button" data-act="public-no" onClick={() => setAsking(false)}>{say("publicNo")}</button>
        </div>
      ) : null}
    </>
  );
}
