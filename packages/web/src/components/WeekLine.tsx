/**
 * One line about the student and their answer to it, in the bubble's form: tonight's and
 * the week's in "Back to you" (`WeekSaid`, which says why each part is as it is), and the
 * week's on home, once, the first day back (`WeekBack`).
 */
import type { ApiWeekReading, ApiWeekVerdict } from "../lib/api/cohorts";
import { t, type SupportedLocale } from "../lib/i18n";
import { textLang } from "../lib/text-lang";
import { BreathWords } from "./BreathWords";
import { BubbleOf, fromRow, wordsOpen } from "./ReadingBubbleText";
import { BubbleActs } from "./UnderWaka";

export function WeekLine({ kind, said, arriving = false, locale, trouble, onAnswer, onFrom, onHome }: { /** On home, in its own bubble. */ onHome?: boolean; trouble: Parameters<typeof t>[1] | null; onFrom?: () => void; kind: "tonight" | "week"; arriving?: boolean; said: Pick<ApiWeekReading, "body" | "saves" | "verdict" | "novelty">; locale: SupportedLocale; onAnswer: (verdict: ApiWeekVerdict, novelty: "knew" | "new" | null) => void }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const { verdict, novelty } = said, from = said.saves.length ? onFrom : undefined;
  const act = "jar-char-bubble-act", quiet = `${act} ${act}--quiet`;
  /* Nothing answered: the yes leads. Answered: the one they gave is in ink. */
  const ink = (mine: ApiWeekVerdict) => (verdict ? verdict === mine : mine === "true") ? act : quiet;
  const second = (verdict === "true" || verdict === "partly") && !novelty;
  const answers = second ? (
    <BubbleActs>
      <button type="button" className={quiet} data-act="knew" aria-pressed={false} onClick={() => onAnswer(verdict!, "knew")}>{say("backKnew")}</button>
      <button type="button" className={quiet} data-act="new" aria-pressed={false} onClick={() => onAnswer(verdict!, "new")}>{say("backNew")}</button>
    </BubbleActs>
  ) : (
    <BubbleActs>
      <button type="button" className={ink("true")} data-act="yes" aria-pressed={verdict === "true"} onClick={() => onAnswer("true", null)}>{say("worldClaimTrue")}</button>
      <button type="button" className={ink("partly")} data-act="partly" aria-pressed={verdict === "partly"} onClick={() => onAnswer("partly", null)}>{say("backPartly")}</button>
      <button type="button" className={ink("not_true")} data-act="not-me" aria-pressed={verdict === "not_true"} onClick={() => onAnswer("not_true", null)}>{say("backNotMe")}</button>
    </BubbleActs>
  );
  const all = (
    <>
      <BubbleOf open={fromRow(locale, from)}>{say(kind === "tonight" ? "backTonightLabel" : "backWeekLabel")}</BubbleOf>
      <span className="jar-char-bubble-all">
      <span className={`jar-char-bubble-reading waka-ask-words${arriving ? " waka-week-arriving" : ""}`} data-said-line lang={textLang(said.body)} {...wordsOpen(from)}><BreathWords text={said.body} /></span>
      {trouble ? <span className="jar-char-bubble-reading" role="status" data-answer-waits>{say(trouble)}</span> : null}
      </span>
      {answers}
    </>
  );
  /* On home the words are the bubble's own, so that larger ones scroll in it as every other line's do. */
  return onHome ? all : <span className="waka-ask waka-ask--bubble" {...(kind === "tonight" ? { "data-tonight": "" } : { "data-reading": "" })}>{all}</span>;
}
