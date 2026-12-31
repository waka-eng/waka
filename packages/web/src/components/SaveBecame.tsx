import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { CREATURE_MARK } from '../character/sizes';
import { fetchCloseSaves, fetchSaveReaction, markLinkOpened, type CloseSave, type SaveLink, type SaveReaction } from '../lib/api';
import { getWhoElse, type ApiWhoElsePerson } from '../lib/api/cohorts';
import { comesFor, comesIn, wasHeard } from '../lib/answer-comes';
import { inACohort } from '../lib/cohort-membership';
import { reactionLooks, savedMoment } from '../lib/kept-bubble';
import { MISSES } from '../lib/kept-lines';
import { asksOrOffers } from '../lib/line-asks';
import { t, type SupportedLocale } from '../lib/locales';
import { prefersStillness } from '../lib/motion';
import { askBeyond } from '../lib/same-thought';
import { eachOnce } from '../lib/same-words';
import { textLang } from '../lib/text-lang';
import { useMediaQuery } from '../lib/use-media-query';
import { BreathWords } from './BreathWords';
import { Companion } from './Companion';
import { LinkedSave } from './LinkedSave';
import { LiveWord } from './LiveWord';
import { BubbleFoot, BubbleOf, wordsOpen } from './ReadingBubbleText';
import { holdAgain, holdOver } from '../lib/theirs-in-place';
import { WhoElse } from './WhoElse';

/** `link`: the ONE earlier save this one connects with, and the line why
    when one stood. `asks`: what they might ask next, from there. */
type Became = { link: SaveLink | null; thought: string | null; asks: readonly string[]; close: CloseSave[]; /** What it said before they put it right; the words above are then theirs. */ old?: string;
  /** They just saved words that say plainly they may not want to live: the way to somebody who answers, and nothing else. */ help?: { now: boolean; /** Opened again: the row alone. */ again?: true } };

/** An earlier one tied to it and why; a thought of its own; or nothing WAKA has to say. */
export type Has = 'two' | 'says' | 'none';

/** Whose way to somebody was gone to from here: it still stands when they come back from it, as it does at home. */
const wentToSomebody = new Set<string>();

/** What a save became, read once from the server, with the other saves near it. `saved`: they pressed Save here just now,
    so it is looked for as home looks after a save (a bad moment on a train is not the answer), and help is shown. */
function useBecame(id: string, profileId: string | null, saved: boolean, onRead?: (has: Has) => void): Became | null {
  const tell = useRef(onRead); tell.current = onRead;
  const [became, setBecame] = useState<{ id: string; read: Became } | null>(null);
  const [back] = useState(() => wentToSomebody.has(id)), justSaved = saved || back;
  useEffect(() => { wentToSomebody.delete(id); }, [id]);
  useEffect(() => {
    const controller = new AbortController();
    const scope = profileId ? { profile: profileId } : {};
    const read = async (): Promise<SaveReaction | null> => {
      const pauses = justSaved ? reactionLooks(false).slice(0, MISSES - 1) : [];
      for (const pause of [...pauses, null]) {
        try { return await fetchSaveReaction(id, scope, controller.signal); } catch { /* not known yet */ }
        if (pause === null || controller.signal.aborted) break;
        await new Promise(resolve => window.setTimeout(resolve, pause));
        if (controller.signal.aborted) break;
      }
      return null;
    };
    void (async () => {
      /* Asked for together: the page above waits to know its room. */
      const [answer, close] = await Promise.all([
        read(),
        fetchCloseSaves(id, scope, controller.signal).catch(() => [] as CloseSave[]),
      ]);
      if (controller.signal.aborted) return;
      const moment = savedMoment(answer, true);
      /* "Saved" only after they saved it; nothing stands beside it. */
      if (moment?.kind === 'help' && justSaved) {
        tell.current?.('says');
        setBecame({ id, read: { link: null, thought: null, asks: [], close: [], help: { now: moment.now } } });
        return;
      }
      /* Opened again: the way stands there by itself while it is the last to say so, and nothing beside it. */
      if (moment?.kind === 'help' && answer?.phase === 'none' && answer.last) {
        tell.current?.('says');
        setBecame({ id, read: { link: null, thought: null, asks: [], close: [], help: { now: moment.now, again: true } } });
        return;
      }
      const link = moment?.kind === 'link' ? { save: moment.save, why: moment.why }
        /* The earlier save stands under the thought. */
        : answer?.link ?? null;
      const thought = moment?.kind === 'thought' ? moment.line : null;
      /* Said once, whole: nothing is added under what they are reading. */
      if (controller.signal.aborted) return;
      tell.current?.(link?.why ? 'two' : thought ? 'says' : 'none');
      setBecame({ id, read: { link, thought, asks: (moment?.kind === 'thought' || moment?.kind === 'link') && moment.asks || [],
        close: close.filter(row => row.id !== link?.save.id), ...(answer?.phase === 'ready' && answer.old ? { old: answer.old } : {}) } });
    })();
    return () => controller.abort();
  }, [id, profileId, justSaved]);
  return became?.id === id ? became.read : null;
}

/** A page their eyes have been on for this long is a page something arrives on; before that it opens whole. */
const STOOD_MS = 300;
/** Room for theirs on the left and WAKA on the right (`styles/opened.css` lays them out at the same size). */
export const BESIDE = '(min-width: 56.25em) and (min-height: 35em)';
/** Said aloud, the words for the ear go: they are on the page. */
const SAID_MS = 8_000;

/** Whose close ones stood open when one of them was opened, and how far down that page was: coming back is to there. */
const stoodOpen = new Map<string, number>();

/**
 * ═══ WHAT A SAVE BECAME (journeys audit, item 7, 2026-12-06) ═══
 *
 * An opened save showed its words and nothing the product made of them, so
 * the earlier save the creature showed, the other saves near it and the
 * readings it now feeds were gone the moment the bubble faded. Under the
 * words, in the note's own column: the earlier save it connects with, as
 * that save, with the one line why (`LinkedSave`, 2026-12-26), or WAKA's own
 * thought about it when no line why stands (2026-12-28), and the other saves it is close to.
 *
 * TWO OF THEIRS, A LIGHT BETWEEN THEM, AND WAKA SAYS WHY (founder, 2026-12-30:
 * "못생겼고 헷갈림"). WAKA's sentence stood on the page in cream with nobody saying
 * it, over a card, over a list of cards that looked the same for another reason.
 * The earlier one stands under theirs with the light home ties two with, by its
 * day; WAKA says it from its own bubble; the talk it begins stands under WAKA, as on
 * home, and the close ones are behind the bubble's label. An earlier one with no
 * line why has no reason, so it has no light: it stands with the close ones.
 * REPLACES "one shape for every save here" (2026-12-28) and the outline of what
 * they might ask, which goes into the talk with them.
 *
 * In a cohort, the classmates who kept the same thing (`WhoElse`, task D3);
 * outside one nothing is asked.
 *
 * NO DRAWING OF IT (founder, 2026-12-29: "too many things dont generate a good
 * image to view sinpirations so lets just remove that functionality"). For a
 * day a figure of words and lines stood in place of the thought, and the page
 * waited to learn whether one was coming. The thought, what it asks next and
 * the close ones now stand together, at once.
 *
 * Nothing at all when there is nothing: no heading over an empty space, no
 * "not yet". Every read is best effort; a failed one leaves its part out.
 * `onOpen` is absent while the open note has unsaved words, so a press can
 * never leave them behind; the saves then read as words, not links.
 *
 * `stands` is false while the page's own words are still on their way: the
 * reads start with the press, beside the read of the words, and nothing shows
 * until the words stand, so nothing moves under them (2026-12-28).
 *
 * IT COMES AS SOMEBODY SAYS IT (founder, 2026-12-30, of the chat: "not show the full message from 0 to 1"). When
 * the read is slow the page stands first; then WAKA is there, then its bubble, then the words as they are read
 * (`lib/answer-comes`), then the talk under it, each in the place it keeps. A read as quick as the page, a line
 * heard before, one about something painful, their own words put right and help stand whole at once.
 *
 * WHERE THERE IS ROOM, THEIRS ON THE LEFT AND WAKA ON THE RIGHT (founder, 2026-12-30, of a wide window), as the page of
 * two of theirs stands. WAKA is there from the first and stays when it has nothing to say, so its bubble opens over it
 * and nothing of theirs moves.
 *
 * What a save says the moment it is made is home's bubble (`lib/kept-bubble`). One thing of it is said here too:
 * HELP NEVER WAITS. New words saved on this page that say plainly they may not want to live, or that somebody is
 * hurting them, get what home gives them, "Saved" and one row to somebody who answers (`onSomebody`).
 */
export function SaveBecame({ id, profileId, locale, onOpen, stands = true, theirs = '', onAsk, onSaid, onRead, saved = false, onSomebody, onWord }: { /** A picture with no words is whole. Beside it, where there is room, stands the way to
      some, and it says that nobody has to; on a phone it is the ⋯'s. */ onWord?: () => void; /** Their words on this page. */ theirs?: string; /** Its words were changed and saved here, on this visit. */ saved?: boolean; /** To the page of who answers (`SomebodyThere`). */ onSomebody?: (now: boolean) => void; /** What this page has to say, once it is known: a picture over it takes the room that is left. */ onRead?: (has: Has) => void; /** The sentence of WAKA's on the page now, which "Not quite" answers; null with none, or once they have. */ onSaid?: (line: string | null) => void; id: string; profileId: string | null; locale: SupportedLocale; onOpen?: (id: string) => void; /** False while the page's own words are not there yet. */ stands?: boolean;
  /** The talk WAKA's sentence begins. */ onAsk?: (sentence: string, /** What they might ask next, kept for the talk. */ asks: readonly string[]) => void }) {
  const read = useBecame(id, profileId, saved, onRead);
  /* Who else is read on its own, so the line and the readings never wait on it. */
  const [whoElse, setWhoElse] = useState<{ id: string; people: ApiWhoElsePerson[] } | null>(null);
  useEffect(() => {
    if (!profileId) return;
    const controller = new AbortController();
    void inACohort(profileId)
      .then(member => (member ? getWhoElse(id, controller.signal) : []))
      .catch(() => [] as ApiWhoElsePerson[])
      .then(people => { if (!controller.signal.aborted) setWhoElse({ id, people }); });
    return () => controller.abort();
  }, [id, profileId]);
  const who = whoElse?.id === id ? whoElse.people : [];
  /* Who else is read by itself, and under WAKA it took the room WAKA stood on: WAKA stays where it was, and they come below. */
  const waka = useRef<HTMLDivElement>(null), stoodAt = useRef<number | null>(null);
  useLayoutEffect(() => {
    const node = waka.current, was = stoodAt.current;
    if (node && who.length && was !== null && node.offsetTop < was) node.style.marginTop = `${parseFloat(getComputedStyle(node).marginTop) + was - node.offsetTop}px`;
    stoodAt.current = node?.offsetTop ?? null;
  }, [who.length, read, stands]);
  const answers = !stands || !read || read.old ? null : read.thought ?? read.link?.why ?? null;
  useEffect(() => { onSaid?.(answers); }, [answers, onSaid]);
  /* How long their page had stood when this came, asked once: the first time there is something to say. */
  const stoodFrom = useRef<number | null>(null), comes = useRef<'whole' | 'said' | null>(null);
  useEffect(() => { if (stands && !read) stoodFrom.current ??= performance.now(); }, [stands, read]);
  const says = stands && read && !read.help ? read.thought ?? read.link?.why ?? '' : null;
  if (says !== null && comes.current === null) {
    const late = stoodFrom.current !== null && performance.now() - stoodFrom.current > STOOD_MS && !document.hidden;
    comes.current = late && !read?.old && comesIn(says, theirs, prefersStillness()) ? 'said' : 'whole';
  }
  const arrived = says !== null && stoodFrom.current !== null;
  useEffect(() => { if (says) wasHeard(says); }, [says]);
  const [aloud, setAloud] = useState(true);
  useEffect(() => {
    if (!says) return;
    const timer = window.setTimeout(() => setAloud(false), SAID_MS);
    return () => window.clearTimeout(timer);
  }, [says]);
  const beside = useMediaQuery(BESIDE);
  /* Its place is there before WAKA's own is known: the page is laid out once. */
  const word = beside && onWord ? <button key="word" type="button" className="waka-line-ask waka-became-word" style={read ? undefined : { visibility: 'hidden' }} onClick={onWord}>{t(locale, 'worldComposeLeadPlaceholder')}</button> : null;
  const section = useRef<HTMLElement>(null), near = useRef<HTMLDivElement>(null), [open, setOpen] = useState(() => stoodOpen.has(id));
  const listed = Boolean(stands && read && open);
  useLayoutEffect(() => {
    const at = stoodOpen.get(id), page = near.current?.closest('.waka-over--note');
    if (!listed || at === undefined) return;
    stoodOpen.delete(id);
    if (section.current) holdAgain(section.current);
    if (page && at) page.scrollTop = at;
  }, [listed, id]);
  /* What was held is of the window it was held in: once the page is laid out for the new one, it is held as it is there. */
  useEffect(() => {
    if (!listed) return undefined;
    let frame = 0;
    const turned = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { if (section.current) holdAgain(section.current); }); };
    window.addEventListener('resize', turned);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', turned); };
  }, [listed]);
  /* A picture keeps its height, and under one the row was behind the bar (2026-12-30): the page goes to it. */
  const somebody = useRef<HTMLDivElement>(null), helps = stands ? read?.help : undefined;
  useEffect(() => { if (helps && !helps.again) somebody.current?.scrollIntoView?.({ block: 'nearest', behavior: prefersStillness() ? 'auto' : 'smooth' }); }, [helps]);
  if (helps && onSomebody) return (
    <section className="waka-became" aria-label={t(locale, 'worldNoteBecame')}>
      <div key="says" ref={somebody} className="waka-became-says waka-became-helps">
        {helps.again ? null : <div className="jar-char-bubble-body waka-ground-bubble" role="status"><span className="jar-char-bubble-reading">{t(locale, 'worldBubbleKept')}</span></div>}
        {/* Where it was there from the first it does not go when there is only this to say. */}
        {!helps.again || beside ? <div key="waka" className="waka-became-waka"><Companion size={CREATURE_MARK} /></div> : null}
        <BubbleFoot row={{ label: t(locale, 'thereRow'), run: () => { if (!helps.again) wentToSomebody.add(id); onSomebody(helps.now); } }} />
      </div>
    </section>
  );
  if (!stands || !read || read.help || (!read.link && !read.thought && !read.close.length && !who.length)) return !beside ? null : (
    <section className="waka-became"><div key="says" className="waka-became-says" data-quiet><div key="waka" className="waka-became-waka"><Companion size={CREATURE_MARK} /></div>{word}</div></section>
  );
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const { link } = read;
  /* On an opened save an earlier one with nothing said about it is one of the close ones. */
  const alone = link && !link.why ? link : null;
  const said = read.thought ?? link?.why ?? null;
  const close = eachOnce(alone ? [alone.save, ...read.close] : read.close);
  /* OPENED, THEY GO DOWN FROM UNDER WAKA AND NOTHING ELSE MOVES (2026-12-31): the page went to them by itself, and the
     words they were reading went over its top. What the page leaves free over WAKA is held as it is while they are open. */
  const turn = () => {
    if (section.current) holdOver(section.current, !open);
    setOpen(!open);
  };
  const opened = (then?: () => void) => () => { stoodOpen.set(id, near.current?.closest('.waka-over--note')?.scrollTop ?? 0); then?.(); };
  const counted = () => { void markLinkOpened(id, profileId ? { profile: profileId } : {}).catch(() => { /* a count, never in the way */ }); };
  const similar = say('worldNoteBecameClose');
  const talk = said && !read.old && onOpen && onAsk ? { at: 'talk' as const, label: say(asksOrOffers(said) ? 'worldLineAnswer' : 'worldLineMore'),
    run: () => onAsk(said, read.asks.filter(ask => askBeyond(said, [ask]) !== null)) } : null;
  const behind = close.length > 0, shown = open && behind;
  /* On a phone the talk goes to the foot of the page, where it waits on a long one: the list has its place under WAKA. */
  const talkLast = Boolean(talk && shown && !beside);
  const similarOnes = !said && close.length ? <button type="button" className="waka-line-ask waka-became-near" aria-expanded={open} onClick={turn}>{similar}</button> : null;
  return (
    <section ref={section} className="waka-became" aria-label={say('worldNoteBecame')} data-listed={said && shown && !beside ? '' : undefined} data-comes={comes.current === 'said' ? '' : undefined} data-late={arrived && comes.current === 'whole' ? '' : undefined}
      style={comes.current === 'said' ? { ['--ends' as string]: `${comesFor(said!)}ms` } : undefined}>
      {/* A place that arrives full is silence to a screen reader: what came late is said once (`LiveWord`), and goes. */}
      {arrived && said && aloud ? <LiveWord text={said} lang={textLang(said)} /> : null}
      {link && !alone ? <div className="waka-became-two">
        <span className="waka-line-light" aria-hidden="true" />
        <LinkedSave older save={link.save} locale={locale} onOpen={onOpen} still={!onOpen} onOpened={counted} />
      </div> : null}
      {said || beside ? <div key="says" className="waka-became-says" data-quiet={said ? undefined : ''}>
        {said ? <div ref={waka} className="jar-char-bubble-body waka-ground-bubble">
          <BubbleOf open={behind ? { label: similar, run: turn, open } : undefined}>{say(read.thought ? 'kindFromSave' : 'kindTwo')}</BubbleOf>
          {read.old ? <del className="waka-reading-old" lang={textLang(read.old)}>{read.old}</del> : null}
          <span className="jar-char-bubble-reading" data-line lang={textLang(said)} {...wordsOpen(behind ? turn : undefined)}><BreathWords text={said} comes={comes.current === 'said'} /></span>
        </div> : null}
        <div key="waka" className="waka-became-waka"><Companion size={CREATURE_MARK} /></div>
        {talk && !talkLast ? <BubbleFoot row={talk} /> : null}
        {beside ? similarOnes : null}
        {word}
      </div> : null}
      {beside ? null : similarOnes}
      {open && close.length ? (
        <div ref={near} className="waka-became-part" role="group" aria-label={similar}>
          {said ? <h2 className="waka-became-what">{similar}</h2> : null}
          <ul className="waka-became-list">
            {close.map(row => (
              <li key={row.id}>
                <LinkedSave save={row} locale={locale} onOpen={onOpen} still={!onOpen} onOpened={opened(alone?.save.id === row.id ? counted : undefined)} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {talk && talkLast ? <BubbleFoot row={talk} /> : null}
      <WhoElse people={who} locale={locale} />
    </section>
  );
}
