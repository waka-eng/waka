import { useEffect, useRef, useState } from 'react';
import { BreathWords } from './BreathWords';
import { BubbleActs, Hands } from './UnderWaka';
import { textLang } from '../lib/text-lang';
import { t, type SupportedLocale } from '../lib/locales';

/** At WAKA's right hand: home, as a picture (`HomePicture`). */
export interface ToPicture { label: string; run: () => void }
/** What can be done about what is said. `at`: which of WAKA's hands it stands at, and nowhere when only a
    press on the words opens it; without one it is written out under WAKA. */
export interface BubbleRow { label: string; run: () => void; at?: 'from' | 'talk' | 'words'; /** The one or two words under a hand. */ short?: string;
  /** It opens a chat, not the line's page. */ chat?: boolean; disabled?: boolean;
  /** Words of theirs of any length: one line of them. */ theirs?: boolean }

/**
 * ═══ HOME SAYS ONE THING (founder, 2026-12-28: "too much going on") ═══════
 *
 * The sentence, and nothing else in the bubble (2026-12-30). At WAKA's left
 * hand is what it came from: the line's own page (`LinePage`), which a press
 * on the words opens too; at the right a picture of it to send or, for a
 * sentence that asks, the chat that answers it.
 *
 * REPLACES the question with ⋯ at its end and the cards it opened (earlier
 * the same day), the accordion before that, and the row of words before that.
 */
export function ReadingBubbleText({ text, old, locale, row, page, onWhole, still, picture }: {
  picture?: ToPicture;
  text: string; locale: SupportedLocale; row?: BubbleRow;
  /** The line they put right, crossed out over `text`, which is their own words. */
  old?: string;
  /** What a press on the words opens, when the row goes elsewhere (a line that
      asks: its row answers it, its words open where it came from). */
  page?: BubbleRow;
  /** A line with no row of its own, too long for its slot: opens the whole of it. */
  onWhole?: () => void;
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
  /* What stands under WAKA says where the words go, unless it goes to the chat, or nothing does. */
  const own = page && shown?.chat ? page : shown?.at === 'words' ? shown : undefined;
  return <>
    {old ? <del className="waka-reading-old" lang={textLang(old)}>{old}</del> : null}
    <span className="waka-reading-preview">
      <span ref={words} className="jar-char-bubble-reading" role={own ? 'button' : undefined} aria-label={own ? `${text} ${own.label}` : undefined} lang={textLang(text)} data-more={moreBelow ? '' : undefined}
        data-opens={opens ? '' : undefined} tabIndex={own ? 0 : -1}
        onKeyDown={own ? event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); own.run(); } } : undefined}
        /* Words being selected are not a press. */
        onClick={opens ? () => { if (!window.getSelection?.()?.toString()) opens(); } : undefined}><BreathWords text={text} /></span>
    </span>
    {shown || picture ? <BubbleFoot row={shown} page={page} picture={picture} locale={locale} /> : null}
  </>;
}

/**
 * A sentence about the person that waits for their answer ("Is this you?",
 * `PrincipleQuestion`; a reading in a sitting, `ClaimSlip`; the week's line,
 * `WeekSaid`). What it came from is at WAKA's left hand, as it is for every
 * line, and the answers stand under WAKA. A press on the words goes there too, as
 * home's do, unmarked (2026-12-30: the sentence was a button with a mark at its end).
 */
export function AskWords({ text, locale, from }: { text: string; locale: SupportedLocale; from?: () => void }) {
  return <>
    <span className="jar-char-bubble-reading waka-ask-words" lang={textLang(text)} {...wordsOpen(from)}>{text}</span>
    {from ? <FromHand locale={locale} run={from} /> : null}
  </>;
}
/** Words being selected are not a press. Its way for a keyboard and a reader is the hand. */
export const wordsOpen = (from?: () => void) => from ? { 'data-opens': '', onClick: () => { if (!window.getSelection?.()?.toString()) from(); } } : {};
export const FromHand = ({ locale, run }: { locale: SupportedLocale; run: () => void }) =>
  <Hands left={{ shape: 'from', word: t(locale, 'handFrom'), label: t(locale, 'worldLineOpens'), run }} />;

/** What stands under WAKA about what it says: where it came from at one hand, sending it or answering it at the other. */
export function BubbleFoot({ row, page, picture, locale }: { row?: BubbleRow; page?: BubbleRow; picture?: ToPicture; locale: SupportedLocale }) {
  const from = row?.at === 'from' ? row : page?.at === 'from' ? page : undefined, talk = row?.at === 'talk' ? row : undefined;
  return <>
    <Hands left={from && { shape: 'from', word: t(locale, 'handFrom'), label: from.label, run: from.run }}
      right={talk ? { shape: 'talk', word: talk.short ?? t(locale, 'handMore'), label: talk.label, run: talk.run, disabled: talk.disabled } : picture && { shape: 'share', word: t(locale, 'handShare'), label: picture.label, run: picture.run }} />
    {row && !row.at ? <BubbleActs><button type="button" className="jar-char-bubble-act" lang={row.chat ? textLang(row.label) : undefined} data-invites={row.chat ? 'chat' : undefined} disabled={row.disabled} onClick={row.run}>{row.theirs ? <span className="jar-char-bubble-theirs">{row.label}</span> : row.label}</button></BubbleActs> : null}
  </>;
}
