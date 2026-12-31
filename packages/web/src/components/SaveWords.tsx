/* Apart from the cards of `GroundSaves`: the first screen says two of them, and
   must not wait for the pictures a card can have (2026-12-29). */
import { textLang } from '../lib/text-lang';

/** A save's own words. */
export function SaveWords({ text }: { text: string }) {
  return <span className="jar-char-bubble-close-to-words" lang={textLang(text)}>{text}</span>;
}
