import { useEffect, useId, useRef } from 'react';
import { HomeActionIcon } from './HomeActionIcon';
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
 * read"). Home's sentence stands alone; a press shows its saves as
 * `LineSaves`, below. `whole` is one save in full, where a card is about it.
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
            ? <Words text={save.words} lit={save.lit} />
            /* A picture with no words is its picture; it is named for a screen reader only. */
            : <span className="sr-only">{t(locale, 'cohortPhoto')}</span>}
        </button>
      ))}
    </span>
  );
}

/**
 * ═══ WHAT A LINE CAME FROM, SEEN AT A GLANCE (founder, 2026-12-28: "이것들이
 * inspiration인것도 티가 하나도 안 나고") ═════════════════════════════════════
 *
 * The person's own saves as things: up to three cards of one height, side by
 * side under the bubble and outside it, each its words or its picture. One
 * caption for all of them, with the mark the bar's own door to the saves
 * wears, says whose they are; no card has a label. The words the saves share
 * are lit, and lit is light alone.
 */
export function LineSaves({ saves, locale, onOpen }: { saves: readonly GroundSaveCard[]; locale: SupportedLocale; onOpen?: (id: string) => void }) {
  const caption = useId();
  if (!saves.length) return null;
  return <span className="waka-line-saves" role="group" aria-labelledby={caption}>
    <LineSavesCaption id={caption} locale={locale} />
    <span className="waka-line-saves-row">
      {eachOnce(saves).map(save => <LineSave key={save.id} save={save} locale={locale} onOpen={onOpen} />)}
    </span>
  </span>;
}

/** Whose they are, once for all the cards under it. */
export const LineSavesCaption = ({ id, locale }: { id: string; locale: SupportedLocale }) =>
  <span id={id} className="waka-line-saves-caption"><HomeActionIcon kind="saves" />{t(locale, 'worldFromYourSaves')}</span>;

/** One save as a card on the night: its words, or its picture. `day`: when it
    was saved, where that is what tells two apart. */
export function LineSave({ save, locale, day, onOpen, still, className = '' }: { save: GroundSaveCard; locale: SupportedLocale; day?: string; /** Shown, not a control. */ still?: boolean; onOpen?: (id: string) => void; className?: string }) {
  const inside = <>
    {save.photoId ? <SavedPhoto id={save.photoId} className="waka-line-save-photo" /> : null}
    {save.words && !save.photoId ? <Words text={save.words} lit={save.lit} /> : <span className="sr-only">{save.words || t(locale, 'cohortPhoto')}</span>}
    {day ? <span className={save.photoId ? 'sr-only' : 'waka-line-save-day'}>{day}</span> : null}
  </>;
  if (still) return <span className={`waka-line-save${className}`}>{inside}</span>;
  return <button type="button" className={`waka-line-save${className}`} data-ground-save={save.id} disabled={!onOpen} onClick={() => onOpen?.(save.id)}>{inside}</button>;
}

function Words({ text, lit }: { text: string; lit?: readonly LitSpan[] }) {
  const parts = litParts(text, lit);
  const some = parts.some(part => part.lit);
  return <span className="jar-char-bubble-close-to-words" lang={textLang(text)} data-lit={some ? '' : undefined}>
    {some ? parts.map((part, at) => part.lit ? <mark key={at} className="waka-lit">{part.text}</mark> : part.text) : text}
  </span>;
}
