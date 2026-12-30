/**
 * What was said in the list's talk, to choose from (goal `broadcast-lists`,
 * "Lines from a talk"). It opens inside the list being written, under the
 * talk's name: press a piece, press its neighbour and the two are one, and
 * they go into the list, where one is pressed to trim it. Arriving from the talk
 * (`first`), these words are the whole page and the one button stays in reach. Only the
 * program's organizer is ever given the words. What somebody else said stands
 * there to be read, and cannot be pressed; where the file does not say who spoke,
 * the page says so. They are given and only for the transcript's
 * week; what was put in the list stays.
 */
import { useMemo, useState } from "react";

import type { TalkLine } from "../lib/api/lists";
import { formatMessage, t, type SupportedLocale } from "../lib/i18n";
import { piecesOf, quotesFrom } from "../lib/talk-words";
import { textLang } from "../lib/text-lang";

export function TalkWords({ lines, already, open, first = false, disabled, locale, onToggle, onAdd, onSpeakers }: {
  lines: TalkLine[]; already: string[]; open: boolean; first?: boolean; disabled: boolean; locale: SupportedLocale;
  onToggle: () => void; onAdd: (quotes: string[], bySpeaker: boolean) => void;
  /** "This is the speaker too", of a line the file put under another name. */ onSpeakers?: (position: number) => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const pieces = useMemo(() => lines.flatMap(({ position, text, bySpeaker }) => piecesOf([text]).map((piece, at) => ({ piece, bySpeaker, position, opens: at === 0 }))), [lines]);
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const quotes = quotesFrom(pieces.map((one) => one.piece), chosen);

  const press = (at: number) => setChosen((prev) => {
    const next = new Set(prev);
    if (!next.delete(at)) next.add(at);
    return next;
  });

  return (
    <div className="waka-said" data-talk-words={open ? "open" : "shut"} data-first={first || undefined}>
      {first ? null : <div className="waka-bc-acts">
        <button type="button" className="waka-console-button" data-act="talk-words" aria-expanded={open} disabled={disabled} onClick={onToggle}>
          {say("talkWords")}
        </button>
      </div>}
      {open ? (
        <>
          <p className="waka-cohort-saver">{say("talkWordsHelp")}</p>
          {lines.some((line) => line.bySpeaker === null) ? <p className="waka-cohort-saver" data-voices="unknown">{say("talkWordsUnknown")}</p> : null}
          <div className="waka-said-words" role="group" aria-label={say("talkWords")} tabIndex={0}>
            {pieces.map(({ piece, bySpeaker, position, opens }, at) => {
              if (bySpeaker === false) return (
                <div key={at} className="waka-said-piece waka-said-another">
                  {opens ? (
                    <span className="waka-said-who">
                      <span>{say("talkWordsAnother")}</span>
                      {onSpeakers ? <button type="button" className="waka-back-act" data-act="the-speaker" disabled={disabled} onClick={() => onSpeakers(position)}>{say("talkWordsSpeakers")}</button> : null}
                    </span>
                  ) : null}
                  <span lang={textLang(piece)}>{piece}</span>
                </div>
              );
              const inList = already.some((body) => body.includes(piece));
              return (
                <button key={at} type="button" className="waka-said-piece" data-act="press-words" aria-pressed={chosen.has(at)} disabled={disabled} lang={textLang(piece)} onClick={() => press(at)}>
                  {piece}
                  {inList ? <span className="waka-said-in" lang={locale === "ko-KR" ? "ko" : "en"}>{say("talkWordsIn")}</span> : null}
                </button>
              );
            })}
          </div>
          {chosen.size ? (
            <div className="waka-said-foot">
              <button type="button" className="waka-console-button" data-act="add-words" disabled={disabled} onClick={() => { onAdd(quotes, [...chosen].every((at) => pieces[at]!.bySpeaker === true)); setChosen(new Set()); }}>
                {formatMessage(locale, "talkWordsAdd", { count: quotes.length })}
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
