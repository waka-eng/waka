import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BreathWords } from './BreathWords';
import { HomeActionIcon } from './HomeActionIcon';
import { textLang } from '../lib/text-lang';
import { t, type SupportedLocale } from '../lib/locales';

/** At the row's end: home, as a picture (`HomePicture`). It is about the thought,
    so it stands with the thought, comes and goes with it, and leaves with the row
    when the picture is taken. */
export interface ToPicture { label: string; run: () => void }
/** At the row's start, where nothing fits under WAKA: a mark that opens the five in the row's place. */
export interface ToFeel { label: string; open: boolean; toggle: () => void; five: ReactNode }
/** The one row at the bubble's foot. */
export interface BubbleRow { label: string; run: () => void; /** It opens a chat, not the line's page. */ chat?: boolean; disabled?: boolean;
  /** Words of theirs of any length: one line of them, so the thought above does not move. */ theirs?: boolean }

/**
 * ═══ HOME SAYS ONE THING (founder, 2026-12-28: "too much going on") ═══════
 *
 * The sentence, and one row under the hairline. The row opens the line's own
 * page (`LinePage`), where what it came from, the next question and every
 * answer to it are; a press on the words does the same. Nothing opens in the
 * bubble or under it. A sentence that asks is itself the question: its row
 * goes to the chat, and its words still open the page, named for where they go
 * (review, 2026-12-28: a question had no page, so it could not be corrected).
 *
 * REPLACES the question with ⋯ at its end and the cards it opened (earlier
 * the same day), the accordion before that, and the row of words before that.
 */
export function ReadingBubbleText({ text, old, locale, row, page, onWhole, picture, feel }: {
  /** Where there is no room under WAKA, the way to say what they felt (`LineReactions`). */
  feel?: ToFeel;
  picture?: ToPicture;
  text: string; locale: SupportedLocale; row?: BubbleRow;
  /** The line they put right, crossed out over `text`, which is their own words. */
  old?: string;
  /** What a press on the words opens, when the row goes elsewhere (a line that
      asks: its row answers it, its words open where it came from). */
  page?: BubbleRow;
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
    node.addEventListener('scroll', check, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check);
    /* The observer says the first size itself, in this frame and before it is
       painted; asking here too made a slow phone lay home out twice. */
    if (!observer) check();
    observer?.observe(node);
    if (node.firstElementChild) observer?.observe(node.firstElementChild);
    return () => { node.removeEventListener('scroll', check); observer?.disconnect(); };
  }, [text, old]);
  const shown: BubbleRow | undefined = row ?? (onWhole && moreBelow ? { label: t(locale, 'worldLineWhole'), run: onWhole } : undefined);
  const opens = page?.run ?? (shown && !shown.disabled ? shown.run : undefined);
  /* The row already says where the words go, unless it goes to the chat. */
  const own = page && shown?.chat ? page : undefined;
  return <>
    {old ? <del className="waka-reading-old" lang={textLang(old)}>{old}</del> : null}
    <span className="waka-reading-preview">
      <span ref={words} className="jar-char-bubble-reading" role={own ? 'button' : undefined} aria-label={own ? `${text} ${own.label}` : undefined} lang={textLang(text)} data-more={moreBelow ? '' : undefined}
        data-opens={opens ? '' : undefined} tabIndex={own ? 0 : -1}
        onKeyDown={own ? event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); own.run(); } } : undefined}
        /* Words being selected are not a press. */
        onClick={opens ? () => { if (!window.getSelection?.()?.toString()) opens(); } : undefined}><BreathWords text={text} /></span>
    </span>
    {shown || picture ? <BubbleFoot row={shown} picture={picture} feel={feel} /> : null}
  {feel ? <button type="button" className="waka-feel-open" aria-label={feel.label} title={feel.label} aria-expanded={feel.open} onClick={feel.toggle}>{FEEL_MARK}</button> : null}
  </>;
}

/**
 * A sentence about the person that waits for their answer ("Is this you?",
 * `PrincipleQuestion`; a reading in a sitting, `ClaimSlip`). The answers are the
 * bubble's foot, so the sentence itself is the way to what it came from, and it
 * wears the mark a statement on Principles has: pressed, it opens its page.
 */
export function AskWords({ text, locale, from }: { text: string; locale: SupportedLocale; from?: () => void }) {
  const words = 'jar-char-bubble-reading waka-ask-words';
  return from
    ? <button type="button" className={`${words} waka-ask-from`} data-opens="" lang={textLang(text)} aria-label={`${text} ${t(locale, 'worldLineOpens')}`} onClick={from}>{text}</button>
    : <span className={words} lang={textLang(text)}>{text}</span>;
}

/** A face, and a place for one more: not an emoji, which would look like one already given. */
const FEEL_MARK = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M20 11.5a8.5 8.5 0 1 1-7.5-8" /><path d="M8.5 14.5c.9 1.1 2 1.6 3.5 1.6s2.6-.5 3.5-1.6M9 10v.01M15 10v.01M18.5 3v5M16 5.5h5" /></svg>;

/** The bubble's one row, and at its end the picture of it. */
export const BubbleFoot = ({ row, picture, feel }: { row?: BubbleRow; picture?: ToPicture; feel?: ToFeel }) => <span className="jar-char-bubble-acts" data-picture={picture ? '' : undefined}>
  {feel?.open ? feel.five : row ? <button type="button" className="jar-char-bubble-act" lang={row.chat ? textLang(row.label) : undefined} data-invites={row.chat ? 'chat' : undefined} disabled={row.disabled} onClick={row.run}>{row.theirs ? <span className="jar-char-bubble-theirs">{row.label}</span> : row.label}</button> : null}
  {picture ? <button type="button" className="jar-char-bubble-act jar-char-bubble-act--picture" aria-label={picture.label} title={picture.label} onClick={picture.run}><HomeActionIcon kind="share" /></button> : null}
</span>;
