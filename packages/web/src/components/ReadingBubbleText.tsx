import { useEffect, useRef, useState } from 'react';
import { BreathWords, ComesIn } from './BreathWords';
import { BubbleActs } from './UnderWaka';
import { textLang } from '../lib/text-lang';
import { t, type SupportedLocale } from '../lib/locales';

/** What can be done about what is said. `at`: `from`, the page it came from, and `words`, a page with nothing under
    it, are the bubble's label; `talk` and none at all are written out under WAKA. */
export interface BubbleRow { label: string; run: () => void; at?: 'from' | 'talk' | 'words';
  /** It opens a chat, not the line's page. */ chat?: boolean; disabled?: boolean;
  /** Words of theirs of any length: one line of them. */ theirs?: boolean;
  /** It opens under WAKA, on the same page: whether it is open. */ open?: boolean;
  /** The way to somebody who answers: nothing takes its place (`lib/gives-place`). */ helps?: boolean }

/**
 * ═══ THE LABEL IS THE WAY TO WHERE IT CAME FROM (founder, 2026-12-30, of the two that stood
 * at WAKA's hands: "I don't like it being so visible at all times … find a more subtle way to
 * provide these two options") ═══
 *
 * "요즘 드는 생각 ›": the name of what is said, with the small mark every row that opens has.
 * It opens the line's page (`LinePage`), which holds what it came from and sending it. So a
 * bubble is still a label and its words, and nothing stands beside WAKA. A press on the words
 * goes there too. With nowhere to go it is only a name.
 */
export function BubbleOf({ children, open, heading }: { children: string; open?: BubbleRow; heading?: boolean }) {
  return <span className="jar-char-bubble-of" role={heading ? 'heading' : undefined} aria-level={heading ? 1 : undefined}>
    {open ? <button type="button" className="jar-char-bubble-door" aria-expanded={open.open} aria-label={`${children}${/[?？.!]$/.test(children) ? '' : '.'} ${open.label}`} title={open.label} onClick={open.run}>{children}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m9.5 5.5 6.5 6.5-6.5 6.5" /></svg></button> : children}
  </span>;
}

/**
 * ═══ HOME SAYS ONE THING (founder, 2026-12-28: "too much going on") ═══════
 *
 * The label and the sentence, and nothing else in the bubble (2026-12-30). A sentence
 * that asks has the chat that answers it as an outline under WAKA.
 *
 * REPLACES what stood at WAKA's two hands (that morning), the question with ⋯ at its end and
 * the cards it opened, the accordion before that, and the row of words before that.
 */
export function ReadingBubbleText({ text, old, locale, of, heading, row, page, onWhole, still, comes }: {
  /** What it is, over it. */ of?: string; heading?: boolean;
  text: string; locale: SupportedLocale; row?: BubbleRow;
  /** The line they put right, crossed out over `text`, which is their own words. */
  old?: string;
  /** What a press on the words opens, when the row goes elsewhere (a line that
      asks: its row answers it, its words open where it came from). */
  page?: BubbleRow;
  /** A line with no row of its own, too long for its slot: opens the whole of it. */
  onWhole?: () => void;
  /** It came by itself: said a phrase at a time, once (`ComesIn`). */
  comes?: boolean;
  /** Nothing stands under WAKA in these days (`still-days`): the words themselves open the whole. */
  still?: boolean;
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
    node.addEventListener('scroll', check, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check);
    /* The observer says the first size itself, in this frame and before it is
       painted; asking here too made a slow phone lay home out twice. */
    if (!observer) check();
    observer?.observe(node);
    if (node.firstElementChild) observer?.observe(node.firstElementChild);
    return () => { node.removeEventListener('scroll', check); observer?.disconnect(); };
  }, [text, old]);
  const shown: BubbleRow | undefined = row ?? (onWhole && moreBelow ? { at: still ? 'words' : undefined, label: t(locale, 'worldLineWhole'), run: onWhole } : undefined);
  const opens = page?.run ?? (shown && !shown.disabled ? shown.run : undefined);
  const door = page ?? (row?.at === 'from' || row?.at === 'words' ? row : undefined);
  /* The label says where the words go. Where there is none, they say it themselves. */
  const own = of && door ? undefined : page && shown?.chat ? page : shown?.at === 'words' ? shown : undefined;
  return <>
    {of ? <BubbleOf heading={heading} open={door}>{of}</BubbleOf> : null}
    {old ? <del className="waka-reading-old" lang={textLang(old)}>{old}</del> : null}
    <span className="waka-reading-preview">
      <span ref={words} className="jar-char-bubble-reading" role={own ? 'button' : undefined} aria-label={own ? `${text} ${own.label}` : undefined} lang={textLang(text)} data-more={moreBelow ? '' : undefined}
        data-opens={opens ? '' : undefined} tabIndex={own ? 0 : -1}
        onKeyDown={own ? event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); own.run(); } } : undefined}
        /* Words being selected are not a press. */
        onClick={opens ? () => { if (!window.getSelection?.()?.toString()) opens(); } : undefined}>{comes ? <ComesIn key={text} text={text} /> : <BreathWords text={text} />}</span>
    </span>
    {shown ? <BubbleFoot row={shown} /> : null}
  </>;
}

/**
 * A sentence about the person that waits for their answer ("Is this you?",
 * `PrincipleQuestion`; a reading in a sitting, `ClaimSlip`; the week's line,
 * `WeekSaid`). Its label opens what it came from (`BubbleOf`), the answers stand under
 * WAKA, and a press on the words goes where the label does, as home's do.
 */
export const AskWords = ({ text, from }: { text: string; from?: () => void }) =>
  <span className="jar-char-bubble-reading waka-ask-words" lang={textLang(text)} {...wordsOpen(from)}>{text}</span>;
/** Words being selected are not a press. Its way for a keyboard and a reader is the label. */
export const wordsOpen = (from?: () => void) => from ? { 'data-opens': '', onClick: () => { if (!window.getSelection?.()?.toString()) from(); } } : {};
/** The page a sentence came from, as its label's way there. */
export const fromRow = (locale: SupportedLocale, run?: () => void): BubbleRow | undefined => run && { at: 'from', label: t(locale, 'worldLineOpens'), run };

/** What stands under WAKA about what it says: the one way on, written out. A page is the label's (`BubbleOf`). */
export const BubbleFoot = ({ row }: { row: BubbleRow }): JSX.Element | null => row.at === 'from' || row.at === 'words' ? null
  : <BubbleActs data-helps={row.helps ? '' : undefined}><button type="button" className="jar-char-bubble-act" lang={row.chat ? textLang(row.label) : undefined} data-invites={row.chat || row.at === 'talk' ? 'chat' : undefined} disabled={row.disabled} onClick={row.run}>{row.theirs ? <span className="jar-char-bubble-theirs">{row.label}</span> : row.label}</button></BubbleActs>;
