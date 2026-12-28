import { useEffect, useRef } from 'react';
import { SavedPhoto } from './SavedPhoto';
import { t, type SupportedLocale } from '../lib/locales';
import { litParts, type LitSpan } from '../lib/lit-words';
import { eachOnce } from '../lib/same-words';
import { textLang } from '../lib/text-lang';

/** One of the person's own saves a line rests on, as the bubble shows it. */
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
 *
 * TWO LINES EACH (founder, 2026-12-26: "Every single text and design
 * component must earn its place"). A save's words clamp to two lines with
 * an ellipsis, the same in both languages, where the saves stand in a row
 * (a chat's subject, a principle).
 *
 * NOT UNDER HOME'S SENTENCE AT REST (founder, 2026-12-27: "showing these
 * preview of the inspirations make it more confusing… now two things to
 * read"). Home's sentence stands alone; what it came from is its own page
 * (`LinePage`). `whole` is one save in full, where a card is about it.
 */
export function GroundSaves({ saves, locale, onOpen, whole }: {
  saves: readonly GroundSaveCard[]; locale: SupportedLocale; onOpen?: (id: string) => void;
  /** Each save's words in full, one under the other: where a card is about that save. */
  whole?: boolean;
}) {
  /* CUT AT ITS EDGE, IT SAYS SO IN LIGHT: whichever end has more under it
     fades, so no row is ever chopped through its letters. */
  const list = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = list.current;
    if (!whole || !node) return;
    const check = () => {
      node.toggleAttribute('data-above', node.scrollTop > 2);
      node.toggleAttribute('data-below', node.scrollHeight - node.scrollTop - node.clientHeight > 2);
    };
    check();
    node.addEventListener('scroll', check, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check);
    observer?.observe(node);
    return () => { node.removeEventListener('scroll', check); observer?.disconnect(); };
  }, [whole, saves]);
  if (!saves.length) return null;
  return (
    <span ref={list} className={whole ? 'waka-ground-saves waka-ground-saves--whole' : 'waka-ground-saves'}>
      {eachOnce(saves).map(save => (
        <button key={save.id} type="button" className="jar-char-bubble-close-to waka-ground-save" data-ground-save={save.id}
          disabled={!onOpen} onClick={() => onOpen?.(save.id)}>
          {save.photoId ? <SavedPhoto id={save.photoId} className="jar-char-bubble-close-to-photo" /> : null}
          {save.words
            ? <SaveWords text={save.words} lit={save.lit} />
            /* A picture with no words is its picture; it is named for a screen reader only. */
            : <span className="sr-only">{t(locale, 'cohortPhoto')}</span>}
        </button>
      ))}
    </span>
  );
}

/** One of two to pick between, as a card on the night: its words, or its picture (`PairToFind`). */
export function LineSave({ save, locale, onOpen, className = '' }: { save: GroundSaveCard; locale: SupportedLocale; onOpen: (id: string) => void; className?: string }) {
  return <button type="button" className={`waka-line-save${className}`} data-ground-save={save.id} onClick={() => onOpen(save.id)}>
    {save.photoId ? <SavedPhoto id={save.photoId} className="waka-line-save-photo" /> : null}
    {save.words && !save.photoId ? <SaveWords text={save.words} /> : <span className="sr-only">{save.words || t(locale, 'cohortPhoto')}</span>}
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
