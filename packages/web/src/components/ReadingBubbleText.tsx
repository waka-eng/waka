import { useEffect, useRef, useState } from 'react';
import { BreathWords } from './BreathWords';
import { textLang } from '../lib/text-lang';
import { t, type SupportedLocale } from '../lib/locales';

/** The one row at the bubble's foot. */
export interface BubbleRow { label: string; run: () => void; /** It opens a chat, not the line's page. */ chat?: boolean; disabled?: boolean }

/**
 * ═══ HOME SAYS ONE THING (founder, 2026-12-28: "too much going on") ═══════
 *
 * The sentence, and one row under the hairline. The row opens the line's own
 * page (`LinePage`), where what it came from, the next question and every
 * answer to it are; a press on the words does the same. Nothing opens in the
 * bubble or under it. A sentence that asks is itself the question: its row
 * goes to the chat.
 *
 * REPLACES the question with ⋯ at its end and the cards it opened (earlier
 * the same day), the accordion before that, and the row of words before that.
 */
export function ReadingBubbleText({ text, locale, row, onWhole }: {
  text: string; locale: SupportedLocale; row?: BubbleRow;
  /** A line with no row of its own, too long for its slot: opens the whole of it. */
  onWhole?: () => void;
}) {
  const words = useRef<HTMLSpanElement>(null);
  /* MORE BELOW, SAID IN LIGHT (founder, 2026-12-10). A read taller than its
     slot is cut; its foot fades while more of it is below, so the cut reads
     as "keeps going", not as a sentence chopped in half. Observed, never
     measured once: the slot changes with the window and the words. */
  const [moreBelow, setMoreBelow] = useState(false);
  useEffect(() => {
    const node = words.current;
    if (!node) return;
    const check = () => setMoreBelow(node.scrollHeight - node.scrollTop - node.clientHeight > 2);
    check();
    node.addEventListener('scroll', check, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check);
    observer?.observe(node);
    if (node.firstElementChild) observer?.observe(node.firstElementChild);
    return () => { node.removeEventListener('scroll', check); observer?.disconnect(); };
  }, [text]);
  const shown: BubbleRow | undefined = row ?? (onWhole && moreBelow ? { label: t(locale, 'worldLineWhole'), run: onWhole } : undefined);
  const opens = shown && !shown.disabled ? shown.run : undefined;
  return <>
    <span className="waka-reading-preview">
      <span ref={words} className="jar-char-bubble-reading" role="region" aria-label={t(locale, 'worldNowTitle')} data-more={moreBelow ? '' : undefined}
        data-opens={opens ? '' : undefined} tabIndex={-1}
        /* Words being selected are not a press. */
        onClick={opens ? () => { if (!window.getSelection?.()?.toString()) opens(); } : undefined}><BreathWords text={text} /></span>
    </span>
    {shown ? <BubbleFoot row={shown} /> : null}
  </>;
}

/** The bubble's one row. */
export const BubbleFoot = ({ row }: { row: BubbleRow }) => <span className="jar-char-bubble-acts">
  <button type="button" className="jar-char-bubble-act" lang={row.chat ? textLang(row.label) : undefined} data-invites={row.chat ? 'chat' : undefined} disabled={row.disabled} onClick={row.run}>{row.label}</button>
</span>;
