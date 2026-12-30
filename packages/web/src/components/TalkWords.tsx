/**
 * What was said in the list's talk, to choose from (goal `broadcast-lists`,
 * "Lines from a talk"). It opens inside the list being written, under the
 * talk's name: press a piece, press its neighbour and the two are one, and
 * they go into the list, where they are trimmed like any other line. Only the
 * program's organizer is ever given the words. What somebody else said stands
 * there to be read, and cannot be pressed; where the file does not say who spoke,
 * the page says so. They are given and only for the transcript's
 * week; what was put in the list stays.
 */
import { useMemo, useState } from "react";

import type { TalkLine } from "../lib/api/lists";
import { t, type SupportedLocale } from "../lib/i18n";
import { piecesOf, quotesFrom } from "../lib/talk-words";
import { textLang } from "../lib/text-lang";

export function TalkWords({ lines, already, open, disabled, locale, onToggle, onAdd }: {
  lines: TalkLine[]; already: string[]; open: boolean; disabled: boolean; locale: SupportedLocale;
  onToggle: () => void; onAdd: (quotes: string[], name: string, bySpeaker: boolean) => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const pieces = useMemo(() => lines.flatMap(({ text, bySpeaker }) => piecesOf([text]).map((piece) => ({ piece, bySpeaker }))), [lines]);
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const [name, setName] = useState("");

  const press = (at: number) => setChosen((prev) => {
    const next = new Set(prev);
    if (!next.delete(at)) next.add(at);
    return next;
  });

  return (
    <div className="waka-said" data-talk-words={open ? "open" : "shut"}>
      <div className="waka-bc-acts">
        <button type="button" className="waka-console-button" data-act="talk-words" aria-expanded={open} disabled={disabled} onClick={onToggle}>
          {say("talkWords")}
        </button>
      </div>
      {open ? (
        <>
          <p className="waka-cohort-saver">{say("talkWordsHelp")}</p>
          {lines.some((line) => line.bySpeaker === null) ? <p className="waka-cohort-saver" data-voices="unknown">{say("talkWordsUnknown")}</p> : null}
          <div className="waka-said-words" role="group" aria-label={say("talkWords")} tabIndex={0}>
            {pieces.map(({ piece, bySpeaker }, at) => {
              if (bySpeaker === false) return (
                <p key={at} className="waka-said-piece waka-said-another">
                  <span className="waka-said-who">{say("talkWordsAnother")}</span>
                  <span lang={textLang(piece)}>{piece}</span>
                </p>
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
              <input className="field-input" value={name} maxLength={160} disabled={disabled} aria-label={say("talkWordsName")} placeholder={say("talkWordsName")} lang={textLang(name)} onChange={(event) => setName(event.target.value)} />
              <button type="button" className="waka-console-button" data-act="add-words" disabled={disabled} onClick={() => { onAdd(quotesFrom(pieces.map((one) => one.piece), chosen), name.trim(), [...chosen].every((at) => pieces[at]!.bySpeaker === true)); setChosen(new Set()); }}>
                {say("talkWordsAdd")}
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
