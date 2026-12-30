/**
 * The speaker's yes, asked for where their words are about to be shown (goal
 * `broadcast-lists`, "Lines from a talk"). The yes for a recording covers less,
 * so this one is asked each time, in a sentence the organizer can send as it
 * is, in Korean or English. A line that no longer says what was said stands here
 * with what was, since that is what the speaker is asked about; and where the
 * transcript does not say who spoke, the organizer says it was the speaker. The
 * server refuses without either.
 */
import { useState } from "react";

import { t, type SupportedLocale } from "../lib/i18n";
import { speakerSentence } from "../lib/speaker-yes";
import { textLang } from "../lib/text-lang";

export interface SpeakerAnswer { yes: boolean; self: boolean }
/** A line as it stands, and the words it was made from. */
export interface ChangedLine { now: string; said: string }

export function SpeakerYes({ agreed, changed, unknown, disabled, locale, onAgree }: {
  agreed: SpeakerAnswer; changed: ChangedLine[]; /** the transcript does not say who said some of it */ unknown: boolean; disabled: boolean; locale: SupportedLocale; onAgree: (agreed: SpeakerAnswer) => void;
}): JSX.Element {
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
      {changed.map((line, at) => (
        <div key={at} className="waka-said-changed" data-changed-line>
          <p className="waka-said-original"><span className="waka-cohort-saver">{say("saidNow")}</span><span lang={textLang(line.now)}>{line.now}</span></p>
          <p className="waka-said-original"><span className="waka-cohort-saver">{say("saidOriginal")}</span><span lang={textLang(line.said)}>{line.said}</span></p>
        </div>
      ))}
      {unknown ? (
        <fieldset className="waka-said-self">
          <legend className="waka-cohort-saver">{say("talkWordsUnknown")}</legend>
          <label className="waka-console-yes">
            <input type="checkbox" data-act="speaker-self" checked={agreed.self} disabled={disabled} onChange={(event) => onAgree({ ...agreed, self: event.target.checked })} />
            <span>{say("speakerSelfAsk")}</span>
          </label>
        </fieldset>
      ) : null}
      <label className="waka-console-yes">
        <input type="checkbox" data-act="speaker-yes-lines" checked={agreed.yes} disabled={disabled} onChange={(event) => onAgree({ ...agreed, yes: event.target.checked })} />
        <span>{say("speakerYesGiven")}</span>
      </label>
    </div>
  );
}
