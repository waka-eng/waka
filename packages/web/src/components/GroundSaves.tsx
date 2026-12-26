import { useEffect, useRef } from 'react';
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
 *
 * TWO LINES EACH (founder, 2026-12-26: "Every single text and design
 * component must earn its place"; the bubble stood about nine lines tall).
 * A save's words clamp to two lines with an ellipsis, the same in both
 * languages. Fading never deletes: a press on the bubble shows each save
 * whole (`whole`, in `WholeLine`), and a press on a save still opens it.
 */
export function GroundSaves({ saves, locale, onOpen, whole, onCut }: {
  saves: readonly GroundSaveCard[]; locale: SupportedLocale; onOpen?: (id: string) => void;
  /** Each save's words in full, one under the other: what a press on the bubble shows. */
  whole?: boolean;
  /** Told whether any save's words are cut by the two-line clamp, so the
      bubble knows a press has more to show. Observed, never measured once. */
  onCut?: (cut: boolean) => void;
}) {
  const row = useRef<HTMLSpanElement>(null);
  const tell = useRef(onCut); tell.current = onCut;
  const words = saves.map(save => save.words).join('\n');
  useEffect(() => {
    const node = row.current;
    if (!node || whole) return;
    const lines = [...node.querySelectorAll<HTMLElement>('.jar-char-bubble-close-to-words')];
    const check = () => tell.current?.(lines.some(line => line.scrollHeight - line.clientHeight > 1));
    check();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check);
    for (const line of lines) observer?.observe(line);
    return () => { observer?.disconnect(); tell.current?.(false); };
  }, [words, whole]);
  if (!saves.length) return null;
  return (
    <span ref={row} className={whole ? 'waka-ground-saves waka-ground-saves--whole' : 'waka-ground-saves'}>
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
