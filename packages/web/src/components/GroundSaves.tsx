import { SavedPhoto } from './SavedPhoto';
import { formatMessage, t, type SupportedLocale } from '../lib/locales';
import { dateWords } from '../lib/words';
import { litParts, type LitSpan } from '../lib/lit-words';
import { textLang } from '../lib/text-lang';

/** One of the person's own saves a line rests on, as its page shows it. */
export interface GroundSaveCard {
  id: string;
  /** The save's own words (their quoted span, else its first line); empty for a picture with none. */
  words: string;
  photoId?: string | null;
  /** The words this save shares with the one beside it, as spans of `words`
      (`lib/lit-words.ts`). Lit only where they stand exactly. */
  lit?: readonly LitSpan[];
  /** When it was saved; its page says the day (`LinePage`). */
  savedAt?: string | null;
}

/**
 * THE INSPIRATION A QUESTION IS ABOUT, SAID IN THE BUBBLE: its words in quieter
 * ink, or its picture, over the question and in no card (founder, 2026-12-28).
 * "Which one does it go with" (`PairToFind`) and "does this still matter"
 * (`InspirationReviewCard`), where a press reads the whole of it.
 *
 * REPLACES `GroundSaves`, the row of save cards that stood under a sentence:
 * what a line came from is its page (`LinePage`) and nowhere else.
 */
export function OwnSave({ save, locale, leaving, onOpen }: { save: Pick<GroundSaveCard, 'words' | 'photoId' | 'savedAt'>; locale: SupportedLocale; leaving?: boolean; onOpen?: () => void }) {
  const { words, photoId } = save;
  const held = <>
    {photoId ? <SavedPhoto id={photoId} className="waka-pair-own-photo" instead={words && onOpen ? undefined : words || t(locale, 'worldSavePreviewPhoto')} /> : null}
    {words && (!photoId || onOpen) ? <span className="waka-pair-own-words" lang={textLang(words)}>{words}</span> : <span className="sr-only" lang={textLang(words)}>{words || photoSpoken(locale, save.savedAt)}</span>}
  </>;
  return onOpen ? <button type="button" className="waka-pair-own waka-pair-own--opens" onClick={onOpen}>{held}</button>
    : <span className="waka-pair-own" data-leaving={leaving ? '' : undefined}>{held}</span>;
}

/** A photo with no words of its own, for somebody who hears it: the day it was saved, where the day is known. */
export function photoSpoken(locale: SupportedLocale, savedAt?: string | number | null): string {
  const at = savedAt == null ? NaN : new Date(savedAt).getTime();
  return Number.isFinite(at) ? formatMessage(locale, 'worldPhotoOfDay', { day: dateWords(at, Date.now(), locale) }) : t(locale, 'worldPhotoSpoken');
}

/** One of two to pick between, as a card on the night: its words, or its picture (`PairToFind`). */
export function LineSave({ save, locale, onOpen, className = '' }: { save: GroundSaveCard; locale: SupportedLocale; onOpen: (id: string) => void; className?: string }) {
  return <button type="button" className={`waka-line-save${className}`} data-ground-save={save.id} onClick={() => onOpen(save.id)}>
    {save.photoId ? <SavedPhoto id={save.photoId} className="waka-line-save-photo" instead={save.words || t(locale, 'worldSavePreviewPhoto')} /> : null}
    {save.words && !save.photoId ? <SaveWords text={save.words} /> : <span className="sr-only" lang={textLang(save.words)}>{save.words || photoSpoken(locale, save.savedAt)}</span>}
  </button>;
}

/** A save's own words, what it shares lit (`lib/lit-words`). */
export function SaveWords({ text, lit }: { text: string; lit?: readonly LitSpan[] }) {
  const parts = litParts(text, lit);
  const some = parts.some(part => part.lit);
  return <span className="jar-char-bubble-close-to-words" lang={textLang(text)} data-lit={some ? '' : undefined}>
    {some ? parts.map((part, at) => part.lit ? <mark key={at} className="waka-lit">{part.text}</mark> : part.text) : text}
  </span>;
}
