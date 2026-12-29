/* Apart from the cards of `GroundSaves`: the first screen says two of them, and
   must not wait for the pictures a card can have (2026-12-29). */
import { litParts, type LitSpan } from '../lib/lit-words';
import { textLang } from '../lib/text-lang';

/** A save's own words, what it shares lit (`lib/lit-words`). */
export function SaveWords({ text, lit }: { text: string; lit?: readonly LitSpan[] }) {
  const parts = litParts(text, lit);
  const some = parts.some(part => part.lit);
  return <span className="jar-char-bubble-close-to-words" lang={textLang(text)} data-lit={some ? '' : undefined}>
    {some ? parts.map((part, at) => part.lit ? <mark key={at} className="waka-lit">{part.text}</mark> : part.text) : text}
  </span>;
}
