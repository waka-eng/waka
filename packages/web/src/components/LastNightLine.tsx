/** Last night's line behind the thought (`lib/last-night`): the line, and the page it is answered on. */
import { t, type SupportedLocale } from "../lib/locales";
import { textLang } from "../lib/text-lang";
import { BreathWords } from "./BreathWords";
import { BubbleActs } from "./UnderWaka";

export function LastNightLine({ body, locale, onOpen }: { body: string; locale: SupportedLocale; onOpen: () => void }): JSX.Element {
  return <>
    <span className="jar-char-bubble-of">{t(locale, "lastNightLine")}</span>
    <span className="jar-char-bubble-reading" lang={textLang(body)}><BreathWords text={body} /></span>
    <BubbleActs>
      <button type="button" className="jar-char-bubble-act" data-last-night onClick={onOpen}>{t(locale, "backWeekLabel")}</button>
    </BubbleActs>
  </>;
}
