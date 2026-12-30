import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { CREATURE_MARK } from '../character/sizes';
import { fetchCloseSaves, fetchSaveReaction, markLinkOpened, type CloseSave, type SaveLink, type SaveReaction } from '../lib/api';
import { getWhoElse, type ApiWhoElsePerson } from '../lib/api/cohorts';
import { inACohort } from '../lib/cohort-membership';
import { savedMoment } from '../lib/kept-bubble';
import { asksOrOffers } from '../lib/line-asks';
import { t, type SupportedLocale } from '../lib/locales';
import { prefersStillness } from '../lib/motion';
import { askBeyond } from '../lib/same-thought';
import { eachOnce } from '../lib/same-words';
import { textLang } from '../lib/text-lang';
import { Companion } from './Companion';
import { LinkedSave } from './LinkedSave';
import { BubbleFoot, BubbleOf, wordsOpen } from './ReadingBubbleText';
import { WhoElse } from './WhoElse';

/** `link`: the ONE earlier save this one connects with, and the line why
    when one stood. `asks`: what they might ask next, from there. */
type Became = { link: SaveLink | null; thought: string | null; asks: readonly string[]; close: CloseSave[]; /** What it said before they put it right; the words above are then theirs. */ old?: string };

/** An earlier one tied to it and why; a thought of its own; or nothing WAKA has to say. */
export type Has = 'two' | 'says' | 'none';

/** What a save became, read once from the server, with the other saves near it. */
function useBecame(id: string, profileId: string | null, onRead?: (has: Has) => void): Became | null {
  const tell = useRef(onRead); tell.current = onRead;
  const [became, setBecame] = useState<{ id: string; read: Became } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const scope = profileId ? { profile: profileId } : {};
    void (async () => {
      /* Asked for together: the page above waits to know its room. */
      const [answer, close] = await Promise.all([
        fetchSaveReaction(id, scope, controller.signal).catch((): SaveReaction | null => null),
        fetchCloseSaves(id, scope, controller.signal).catch(() => [] as CloseSave[]),
      ]);
      if (controller.signal.aborted) return;
      const moment = savedMoment(answer, true);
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
  }, [id, profileId]);
  return became?.id === id ? became.read : null;
}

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
 * day; WAKA says it from its own bubble; and the rest is behind its label, as on
 * home, and opens under WAKA: the talk, and the close ones. A sentence that asks has
 * its answer there from the start, as home's has. An earlier one with no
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
 * What a save says the moment it is made is home's bubble (`lib/kept-bubble`).
 */
export function SaveBecame({ id, profileId, locale, onOpen, stands = true, onAsk, onSaid, onRead }: { /** What this page has to say, once it is known: a picture over it takes the room that is left. */ onRead?: (has: Has) => void; /** The sentence of WAKA's on the page now, which "Not quite" answers; null with none, or once they have. */ onSaid?: (line: string | null) => void; id: string; profileId: string | null; locale: SupportedLocale; onOpen?: (id: string) => void; /** False while the page's own words are not there yet. */ stands?: boolean;
  /** The talk WAKA's sentence begins. */ onAsk?: (sentence: string, /** What they might ask next, kept for the talk. */ asks: readonly string[]) => void }) {
  const read = useBecame(id, profileId, onRead);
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
  const answers = !stands || !read || read.old ? null : read.thought ?? read.link?.why ?? null;
  useEffect(() => { onSaid?.(answers); }, [answers, onSaid]);
  const near = useRef<HTMLDivElement>(null), [open, setOpen] = useState(() => stoodOpen.has(id));
  const listed = Boolean(stands && read && open);
  useLayoutEffect(() => {
    const at = stoodOpen.get(id), page = near.current?.closest('.waka-over--note');
    if (!listed || at === undefined) return;
    stoodOpen.delete(id);
    if (page && at) page.scrollTop = at;
  }, [listed, id]);
  if (!stands || !read || (!read.link && !read.thought && !read.close.length && !who.length)) return null;
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const { link } = read;
  /* On an opened save an earlier one with nothing said about it is one of the close ones. */
  const alone = link && !link.why ? link : null;
  const said = read.thought ?? link?.why ?? null;
  const close = eachOnce(alone ? [alone.save, ...read.close] : read.close);
  const turn = () => {
    setOpen(!open);
    if (!open) requestAnimationFrame(() => near.current?.scrollIntoView?.({ block: 'nearest', behavior: prefersStillness() ? 'auto' : 'smooth' }));
  };
  const opened = (then?: () => void) => () => { stoodOpen.set(id, near.current?.closest('.waka-over--note')?.scrollTop ?? 0); then?.(); };
  const counted = () => { void markLinkOpened(id, profileId ? { profile: profileId } : {}).catch(() => { /* a count, never in the way */ }); };
  const similar = say('worldNoteBecameClose');
  const talk = said && !read.old && onOpen && onAsk ? { at: 'talk' as const, label: say(asksOrOffers(said) ? 'worldLineAnswer' : 'worldLineMore'),
    run: () => onAsk(said, read.asks.filter(ask => askBeyond(said, [ask]) !== null)) } : null;
  const asking = Boolean(talk && asksOrOffers(said!)), behind = close.length > 0 || Boolean(talk && !asking);
  return (
    <section className="waka-became" aria-label={say('worldNoteBecame')}>
      {link && !alone ? <div className="waka-became-two">
        <span className="waka-line-light" aria-hidden="true" />
        <LinkedSave older save={link.save} locale={locale} onOpen={onOpen} still={!onOpen} onOpened={counted} />
      </div> : null}
      {said ? <div className="waka-became-says">
        <div className="jar-char-bubble-body waka-ground-bubble">
          <BubbleOf open={behind ? { label: close.length ? similar : talk!.label, run: turn, open } : undefined}>{say(read.thought ? 'kindFromSave' : 'kindTwo')}</BubbleOf>
          {read.old ? <del className="waka-reading-old" lang={textLang(read.old)}>{read.old}</del> : null}
          <span className="jar-char-bubble-reading" data-line lang={textLang(said)} {...wordsOpen(behind ? turn : undefined)}>{said}</span>
        </div>
        <div className="waka-became-waka"><Companion size={CREATURE_MARK} /></div>
        {talk && asking ? <BubbleFoot row={talk} /> : null}
      </div> : close.length ? <button type="button" className="waka-line-ask waka-became-near" aria-expanded={open} onClick={turn}>{similar}</button> : null}
      {open && (close.length || talk && !asking) ? (
        <div ref={near} className="waka-became-part" role="group" aria-label={close.length ? similar : undefined}>
          {talk && !asking ? <BubbleFoot row={talk} /> : null}
          {close.length && said ? <h2 className="waka-became-what">{similar}</h2> : null}
          {close.length ? <ul className="waka-became-list">
            {close.map(row => (
              <li key={row.id}>
                <LinkedSave save={row} locale={locale} onOpen={onOpen} still={!onOpen} onOpened={opened(alone?.save.id === row.id ? counted : undefined)} />
              </li>
            ))}
          </ul> : null}
        </div>
      ) : null}
      <WhoElse people={who} locale={locale} />
    </section>
  );
}
