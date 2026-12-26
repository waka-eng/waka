import { SavedPhoto } from './SavedPhoto';
import { t, type SupportedLocale } from '../lib/locales';
import { textLang } from '../lib/text-lang';

/** One of the person's own saves a line rests on, as the bubble shows it. */
export interface GroundSaveCard {
  id: string;
  /** The save's own words (their quoted span, else its first line); empty for a picture with none. */
  words: string;
  photoId?: string | null;
}

/**
 * ═══ THE SAVES UNDER THE SENTENCE (founder, 2026-12-26) ═══════════════════
 *
 * "this current top of mind feels so complex and not wow". The sentence was
 * carrying every save in words. Now it is one line, and the two or three
 * saves it rests on stand under it as saves: the person's own words, or the
 * picture. They see them collide and judge with their own eyes.
 *
 * NO NEW CARD: each wears the bubble's existing earlier-save card ("Close
 * to", `.jar-char-bubble-close-to`), set side by side. No heading, no "based
 * on", no date: a save under a sentence says what it is. A press opens it.
 */
export function GroundSaves({ saves, locale, onOpen }: {
  saves: readonly GroundSaveCard[]; locale: SupportedLocale; onOpen?: (id: string) => void;
}) {
  if (!saves.length) return null;
  return (
    <span className="waka-ground-saves">
      {saves.map(save => (
        <button key={save.id} type="button" className="jar-char-bubble-close-to waka-ground-save" data-ground-save={save.id}
          disabled={!onOpen} onClick={() => onOpen?.(save.id)}>
          {save.photoId ? <SavedPhoto id={save.photoId} className="jar-char-bubble-close-to-photo" /> : null}
          {save.words
            ? <span className="jar-char-bubble-close-to-words" lang={textLang(save.words)}>{save.words}</span>
            /* A picture with no words is its picture; it is named for a screen reader only. */
            : <span className="sr-only">{t(locale, 'cohortPhoto')}</span>}
        </button>
      ))}
    </span>
  );
}
