/**
 * The speaker's yes, asked for where their words are about to be shown (goal
 * `broadcast-lists`, "Lines from a talk"). The yes for a recording covers less,
 * so this one is asked each time, in a sentence the organizer can send as it
 * is, in Korean or English. The server refuses without it too.
 */
import { useState } from "react";

import { t, type SupportedLocale } from "../lib/i18n";
import { speakerSentence } from "../lib/speaker-yes";

export function SpeakerYes({ agreed, disabled, locale, onAgree }: { agreed: boolean; disabled: boolean; locale: SupportedLocale; onAgree: (agreed: boolean) => void }): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [other, setOther] = useState(false);
  const [copied, setCopied] = useState(false);
  const shown: SupportedLocale = other ? (locale === "ko-KR" ? "en-US" : "ko-KR") : locale;
  const sentence = t(shown, "speakerYesSentence");

  const copy = async () => {
    try { await navigator.clipboard.writeText(sentence); setCopied(true); } catch { setCopied(false); }
  };

  /* Nothing to ask yet: the server publishes none of it, and a yes could not be to anything. */
  if (!speakerSentence.settled) return <p className="waka-bc-error" data-speaker-yes="open">{say("speakerYesOpen")}</p>;

  return (
    <div className="waka-speaker-yes" data-speaker-yes>
      <p className="waka-cohort-saver">{say("speakerYesAsk")}</p>
      <blockquote className="waka-speaker-yes-words" lang={shown === "ko-KR" ? "ko" : "en"}>{sentence}</blockquote>
      <div className="waka-bc-acts">
        <button type="button" className="waka-console-button" data-act="copy-sentence" onClick={() => void copy()}>
          {say(copied ? "speakerYesCopied" : "speakerYesCopy")}
        </button>
        <button type="button" className="waka-console-button" data-act="other-language" aria-pressed={other} onClick={() => { setOther((v) => !v); setCopied(false); }}>
          {say("speakerYesOther")}
        </button>
      </div>
      <label className="waka-console-yes">
        <input type="checkbox" data-act="speaker-yes-lines" checked={agreed} disabled={disabled} onChange={(event) => onAgree(event.target.checked)} />
        <span>{say("speakerYesGiven")}</span>
      </label>
    </div>
  );
}
