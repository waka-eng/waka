import { useEffect, useState } from 'react';
import { fetchCloseSaves, fetchSaveReaction, markLinkOpened, type CloseSave, type SaveLink, type SaveReaction } from '../lib/api';
import { getWhoElse, type ApiWhoElsePerson } from '../lib/api/cohorts';
import { inACohort } from '../lib/cohort-membership';
import { savedMoment } from '../lib/kept-bubble';
import { t, type SupportedLocale } from '../lib/locales';
import { eachOnce } from '../lib/same-words';
import { askBeyond } from '../lib/same-thought';
import { textLang } from '../lib/text-lang';
import { LinkedSave } from './LinkedSave';
import { WhoElse } from './WhoElse';

/** `link`: the ONE earlier save this one connects with, and the line why
    when one stood. `asks`: what they might ask next, from there. */
type Became = { link: SaveLink | null; thought: string | null; asks: readonly string[]; close: CloseSave[]; /** What it said before they put it right; the words above are then theirs. */ old?: string };

/** What a save became, read once from the server, with the other saves near it. */
function useBecame(id: string, profileId: string | null): Became | null {
  const [became, setBecame] = useState<{ id: string; read: Became } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const scope = profileId ? { profile: profileId } : {};
    void (async () => {
      const answer: SaveReaction | null = await fetchSaveReaction(id, scope, controller.signal).catch(() => null);
      if (controller.signal.aborted) return;
      const moment = savedMoment(answer, true);
      const link = moment?.kind === 'link' ? { save: moment.save, why: moment.why }
        /* The earlier save stands under the thought. */
        : answer?.link ?? null;
      const close = await fetchCloseSaves(id, scope, controller.signal).catch(() => [] as CloseSave[]);
      /* Said once, whole: nothing is added under what they are reading. */
      if (!controller.signal.aborted) setBecame({ id, read: { link, thought: moment?.kind === 'thought' ? moment.line : null, asks: (moment?.kind === 'thought' || moment?.kind === 'link') && moment.asks || [],
        close: close.filter(row => row.id !== link?.save.id), ...(answer?.phase === 'ready' && answer.old ? { old: answer.old } : {}) } });
    })();
    return () => controller.abort();
  }, [id, profileId]);
  return became?.id === id ? became.read : null;
}

/** The earlier save itself, with the one line why over it when one stood
    (`LinkedSave`): no label, and a press opens that save. */
function Linked({ of, link, profileId, locale, onOpen, still }: { of: string; link: SaveLink; profileId: string | null; locale: SupportedLocale; onOpen?: (id: string) => void; still?: boolean }) {
  return (
    <>
      {link.why ? <p className="waka-back-reading-line" data-line lang={textLang(link.why)}>{link.why}</p> : null}
      <LinkedSave save={link.save} locale={locale} onOpen={onOpen} still={still}
        onOpened={() => { void markLinkOpened(of, profileId ? { profile: profileId } : {}).catch(() => { /* a count, never in the way */ }); }} />
    </>
  );
}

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
 * ONE SHAPE FOR EVERY SAVE HERE (2026-12-28). It was four: a line larger than
 * the person's own words, a card, a list of raw text with a small mark, and
 * WAKA's filed readings as words nobody could press. Each save is the same
 * card and opens the same way; an earlier save with no line why stands with
 * the other close ones, under the one word that says what they are. The
 * readings are gone: they gave nothing to do (law 12), and home says a
 * thought when it has one.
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
export function SaveBecame({ id, profileId, locale, onOpen, stands = true, onAsk, onSaid }: { /** The sentence of WAKA's on the page now, which "Not quite" answers; null with none, or once they have. */ onSaid?: (line: string | null) => void; id: string; profileId: string | null; locale: SupportedLocale; onOpen?: (id: string) => void; /** False while the page's own words are not there yet. */ stands?: boolean;
  /** Their own page of it: the chat its next question begins. */ onAsk?: (sentence: string, /** Null: they asked for more, and WAKA goes on. */ question: string | null) => void }) {
  const read = useBecame(id, profileId);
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
  if (!stands || !read || (!read.link && !read.thought && !read.close.length && !who.length)) return null;
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const { link } = read;
  /* On an opened save an earlier one with nothing said about it is one of the close ones. */
  const alone = link && !link.why ? link : null;
  /* WHAT IT ASKS NEXT: the same words and the same chat as home's bubble. */
  const said = read.thought ?? link?.why ?? null;
  /* Never the line over it said again (`askBeyond`). */
  const beyond = said ? askBeyond(said, read.asks) : null;
  /* "Tell me more" says nothing for them: WAKA goes on (2026-12-28). */
  const next = said && read.asks.length && onOpen && onAsk ? { said, asks: beyond, label: beyond ?? say('worldLineMore') } : null;
  const close = eachOnce(alone ? [alone.save, ...read.close] : read.close);
  return (
    <section className="waka-became" aria-label={say('worldNoteBecame')}>
      {read.old ? <del className="waka-line-old waka-became-old" lang={textLang(read.old)}>{read.old}</del> : null}
      {read.thought ? <p className="waka-back-reading-line" data-line lang={textLang(read.thought)}>{read.thought}</p> : null}
      {link && !alone ? <Linked of={id} link={link} profileId={profileId} locale={locale} onOpen={onOpen} still={!onOpen} /> : null}
      {next ? <button type="button" className="waka-became-ask" data-invites="chat" onClick={() => onAsk?.(next.said, next.asks)}>{next.label}</button> : null}
      {close.length ? (
        <div className="waka-became-part">
          <span className="waka-became-what">{say('worldNoteBecameClose')}</span>
          <ul className="waka-became-list">
            {close.map(row => (
              <li key={row.id}>
                <LinkedSave save={row} locale={locale} onOpen={onOpen} still={!onOpen}
                  onOpened={alone?.save.id === row.id ? () => { void markLinkOpened(id, profileId ? { profile: profileId } : {}).catch(() => { /* a count, never in the way */ }); } : undefined} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <WhoElse people={who} locale={locale} />
    </section>
  );
}
