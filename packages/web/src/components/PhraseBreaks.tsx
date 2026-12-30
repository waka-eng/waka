/**
 * Where a chosen line breaks (goal `broadcast-lists`, "Lines from a talk"). A
 * student keeps a line by pressing the piece of it that reached them, so the
 * organizer sees the pieces before anybody else does and moves a break by
 * pressing a word: a new piece begins there, or joins the one before it.
 */
import { t, type SupportedLocale } from "../lib/i18n";
import { textLang } from "../lib/text-lang";

export function PhraseBreaks({ phrases, disabled, locale, onChange }: {
  phrases: string[]; disabled: boolean; locale: SupportedLocale; onChange: (phrases: string[]) => void;
}): JSX.Element | null {
  const pieces = phrases.map((phrase) => phrase.split(" "));
  if (pieces.flat().length < 2) return null;
  const turn = (piece: number, word: number) => {
    const next = [...phrases];
    if (word === 0) next.splice(piece - 1, 2, `${phrases[piece - 1]} ${phrases[piece]}`);
    else next.splice(piece, 1, pieces[piece]!.slice(0, word).join(" "), pieces[piece]!.slice(word).join(" "));
    onChange(next);
  };
  return (
    <div className="waka-said-breaks" role="group" aria-label={t(locale, "phraseBreaks")} data-phrases={phrases.length}>
      <p className="waka-cohort-saver">{t(locale, "phraseBreaksHelp")}</p>
      <div className="waka-said-phrases" lang={textLang(phrases.join(" "))}>
        {pieces.map((words, piece) => (
          <span key={piece} className="waka-said-phrase">
            {words.map((word, at) => piece === 0 && at === 0 ? <span key={at} className="waka-said-word">{word}</span> : (
              <button key={at} type="button" className="waka-said-word" data-act="break" aria-pressed={at === 0 && piece > 0}
                disabled={disabled || (at > 0 && phrases.length >= PHRASES_MAX)} onClick={() => turn(piece, at)}>
                {word}
              </button>
            ))}
          </span>
        ))}
      </div>
    </div>
  );
}
/** As many as the server holds. */
const PHRASES_MAX = 6;
