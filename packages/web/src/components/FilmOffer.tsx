/** The last evening of a program: WAKA asks once whether they will watch it together (`lib/season-film`). Any answer is the last. */
import { t, type SupportedLocale } from "../lib/locales";
import { BreathWords } from "./BreathWords";

export function FilmOffer({ locale, onWatch, onLater }: { locale: SupportedLocale; onWatch: () => void; onLater: () => void }): JSX.Element {
  return <>
    <span className="jar-char-bubble-reading"><BreathWords text={t(locale, "filmOffer")} /></span>
    <span className="jar-char-bubble-acts">
      <button type="button" className="jar-char-bubble-act" data-film="watch" onClick={onWatch}>{t(locale, "filmWatch")}</button>
      <button type="button" className="jar-char-bubble-act" data-film="later" onClick={onLater}>{t(locale, "filmLater")}</button>
    </span>
  </>;
}
