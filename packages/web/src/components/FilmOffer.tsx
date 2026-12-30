/** The last evening of a program: WAKA asks once whether they will watch it together (`lib/season-film`). Any answer is the last. */
import { BubbleActs } from "./UnderWaka";
import { t, type SupportedLocale } from "../lib/locales";
import { BreathWords } from "./BreathWords";

export function FilmOffer({ locale, onPick, onLater }: { locale: SupportedLocale; onPick: () => void; onLater: () => void }): JSX.Element {
  return <>
    <span className="jar-char-bubble-of">{t(locale, "kindAsks")}</span>
    <span className="jar-char-bubble-reading"><BreathWords text={t(locale, "filmOffer")} /></span>
    <BubbleActs>
      <button type="button" className="jar-char-bubble-act" data-film="pick" onClick={onPick}>{t(locale, "filmPick")}</button>
      <button type="button" className="jar-char-bubble-act" data-film="later" onClick={onLater}>{t(locale, "filmLater")}</button>
    </BubbleActs>
  </>;
}
