import { useEffect, useMemo, useState } from 'react';
import { answerInWords, answerSaveReaction, fetchCloseSaves, fetchSaveReaction, markDrawingSeen, markLinkOpened, markReactionSaid, type CloseSave, type SaveLink, type SaveReaction, type SaveReactionAsk } from '../lib/api';
import { getWhoElse, type ApiWhoElsePerson } from '../lib/api/cohorts';
import { inACohort } from '../lib/cohort-membership';
import { momentSettled, reactionLooks, savedMoment } from '../lib/kept-bubble';
import { t, type SupportedLocale } from '../lib/locales';
import { drawable } from '../lib/drawing-layout';
import { textLang } from '../lib/text-lang';
import { useSaveDrawing } from '../lib/use-save-drawing';
import { LinkedSave, LookingSaves } from './LinkedSave';
import { ThoughtDrawing, type DrawnFrom } from './ThoughtDrawing';
import { WhoElse } from './WhoElse';

/** `link`: the ONE earlier save this one connects with, and the line why
    when one stood. `first`: nothing like it had been saved before. */
type Became = { link: SaveLink | null; thought: string | null; first: boolean; ask: SaveReactionAsk | null; close: CloseSave[] };

/** What a save became, read from the server. `fresh`: just made, so what it
    comes to is looked for as it is written, and `looking` holds the earlier
    saves the server is going through meanwhile. Otherwise read once, with
    the other saves near it. */
function useBecame(id: string, profileId: string | null, fresh: boolean): { read: Became | null; looking: CloseSave[] | null } {
  const [became, setBecame] = useState<{ id: string; read: Became | null; looking: CloseSave[] | null } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const scope = profileId ? { profile: profileId } : {};
    void (async () => {
      const pause = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms));
      const look = () => fetchSaveReaction(id, scope, controller.signal).catch(() => null);
      let answer: SaveReaction | null = await look();
      for (const wait of fresh ? reactionLooks(true) : []) {
        if (controller.signal.aborted || !answer || momentSettled(answer)) break;
        const now = savedMoment(answer);
        if (now?.kind === 'looking') setBecame({ id, read: null, looking: now.saves });
        await pause(wait);
        if (!controller.signal.aborted) answer = await look() ?? answer;
      }
      if (controller.signal.aborted) return;
      /* A looking that ran out still ends in the first save it went through. */
      const moment = savedMoment(answer, true);
      const link = moment?.kind === 'link' ? { save: moment.save, why: moment.why, ...(moment.kept ? { keptPromise: true as const } : {}) }
        /* On its own page the earlier save stands under the thought; in the moment, one thing. */
        : !fresh && answer?.link ? answer.link : null;
      const close = fresh ? [] : await fetchCloseSaves(id, scope, controller.signal).catch(() => [] as CloseSave[]);
      /* Said once, whole: nothing is added under what they are reading. */
      if (!controller.signal.aborted) setBecame({ id, looking: null, read: { link, thought: moment?.kind === 'thought' ? moment.line : null, first: moment?.kind === 'first', ask: moment?.kind === 'ask' ? moment.ask : null,
        close: close.filter(row => row.id !== link?.save.id) } });
    })();
    return () => controller.abort();
  }, [id, profileId, fresh]);
  return became?.id === id ? { read: became.read, looking: became.looking } : { read: null, looking: null };
}

/** The earlier save itself, with the one line why over it when one stood
    (`LinkedSave`): no label, and a press opens that save. */
function Linked({ of, link, profileId, locale, onOpen, still, here = false, kept = false }: { of: string; link: SaveLink; profileId: string | null; locale: SupportedLocale; onOpen?: (id: string) => void; still?: boolean; /** Opened where it stands. */ here?: boolean; /** The promise kept, in the moment only. */ kept?: boolean }) {
  const [whole, setWhole] = useState(false);
  /* One line: why the two connect, else (the promise kept) that this is the
     one. */
  const line = link.why ?? (kept ? t(locale, 'worldBubblePromiseKept') : null);
  return (
    <>
      {line ? <p className="waka-back-reading-line" data-line lang={textLang(line)}>{line}</p> : null}
      <LinkedSave save={link.save} locale={locale} kept={kept} onOpen={here ? () => setWhole(open => !open) : onOpen} still={still} whole={here ? whole : undefined}
        onOpened={() => { void markLinkOpened(of, profileId ? { profile: profileId } : {}).catch(() => { /* a count, never in the way */ }); }} />
    </>
  );
}

/**
 * THE MOMENT A SAVE IS MADE: ONE THING (founder, 2026-12-26, of a first
 * version with a line, a label, two saves, a question and its answers: "is
 * this clean and simple and abstracted design? really?"). Who else kept it,
 * else the earlier save
 * this one connects with, shown as that save with the one line why
 * (`LinkedSave`; the same day: "find connections with other things that they
 * saved throughout the week or in the past"), else one plain line that there
 * is nothing like it yet. When the earlier save is one that was told that
 * (`keptPromise`), it arrives lit: the promise kept. Which one is settled as it appears and never
 * swapped under a finger. Pressed, the earlier save is whole where it stands
 * (leaving would drop the talk they are in). While WAKA is still looking for the earlier save,
 * the saves it is going through pass under its lights. Everything else waits
 * in Back to you.
 */
export function SavedMoment({ id, profileId, locale, people, onStands }: {
  id: string; profileId: string | null; locale: SupportedLocale; people: ApiWhoElsePerson[]; onStands: () => void;
}) {
  const { read, looking } = useBecame(id, profileId, true);
  const [under, setUnder] = useState<'who' | 'link' | 'thought' | 'first' | null>(null);
  /* Names are said as soon as they are known: there is nothing in them to press. */
  const now = people.length ? 'who' : read?.link ? 'link' : read?.thought ? 'thought' : read?.first ? 'first' : null;
  useEffect(() => { if (now && !under) setUnder(now); }, [now, under]);
  /* The lights only while the earlier save is what will be shown. */
  const goingThrough = !under && !people.length ? looking : null;
  const stands = Boolean(under || goingThrough);
  useEffect(() => { if (stands) onStands(); }, [stands]); // eslint-disable-line react-hooks/exhaustive-deps -- said once, as it comes to stand
  /* What the moment came to is reported once, as home's bubble reports it:
     the server keeps it on the save, so a first of its kind can be come
     back to, and the promise kept is shown one time only. */
  useEffect(() => {
    if (under === 'link' || under === 'thought' || under === 'first') void markReactionSaid(id, profileId ? { profile: profileId } : {}).catch(() => { /* a record, never in the way */ });
  }, [under, id, profileId]);
  if (!stands) return null;
  return (
    <div className="waka-saved-moment">
      {goingThrough ? <>
        <span className="waka-saved-looking" role="status"><span className="chat-thinking-dots" aria-hidden="true"><i/><i/><i/></span><span className="sr-only">{t(locale, 'worldBubbleLooking')}</span></span>
        <LookingSaves saves={goingThrough} locale={locale} />
      </> : under === 'who' ? <WhoElse people={people} locale={locale} />
          : under === 'link' && read?.link ? <Linked of={id} link={read.link} profileId={profileId} locale={locale} here kept={read.link.keptPromise === true} />
            : under === 'thought' && read?.thought ? <p className="waka-back-reading-line" data-line lang={textLang(read.thought)}>{read.thought}</p>
            : under === 'first' ? <p className="waka-back-reading-line" data-first>{t(locale, 'worldBubbleFirstOfKind')}</p> : null}
    </div>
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
 * ═══ DRAWN, WHEN IT CAN BE (founder, 2026-12-28: "really leverage what
 * Claude does best to visualize saved inspirations, how they connect") ═══
 * With `pictures`, the drawing of it (`ThoughtDrawing`) stands in place of
 * WAKA's written thought, or of the line why and its card, never on top of
 * them; an inspiration the drawing shows is not listed again under it.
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
 * With `follow` (Back to you) the earlier save opens on its own page, and
 * WAKA's question about the save can be answered in one press or in their own
 * words (never beside an earlier save: one thing). An unanswered question costs nothing. What a save says the moment it
 * is made is `SavedMoment`, below.
 */
export function SaveBecame({ id, profileId, locale, onOpen, follow = false, asks = true, stands = true, pictures }: { id: string; profileId: string | null; locale: SupportedLocale; onOpen?: (id: string) => void; follow?: boolean; /** False while something else on the page asks. */ asks?: boolean; /** False while the page's own words are not there yet. */ stands?: boolean;
  /** Their own page of it: what a line or a principle in the drawing opens, and the chat its question begins. */ pictures?: { open?: (from: DrawnFrom) => void; ask?: (sentence: string, question: string) => void } }) {
  const { read } = useBecame(id, profileId, false);
  const drawn = useSaveDrawing(id, Boolean(pictures) && !follow, stands);
  const drawing = useMemo(() => drawn.drawing && drawable(drawn.drawing.spec, new Map(drawn.drawing.from.map(row => [row.thing, row.kind]))) ? drawn.drawing : null, [drawn.drawing]);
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
  if (!stands || !read || (!drawing && !drawn.making && !read.link && !read.thought && !read.close.length && !who.length && !(follow && asks && read.ask))) return null;
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const { link } = read;
  /* On an opened save an earlier one with nothing said about it is one of the close ones. */
  const alone = !follow && link && (!link.why || drawing) ? link : null;
  const inIt = new Set(drawing?.from.map(row => row.id));
  /* Under the drawing, and only once it is settled whether there is one: nothing moves. */
  const close = follow || drawn.coming ? [] : (alone ? [alone.save, ...read.close] : read.close).filter(row => !inIt.has(row.id));
  return (
    <section className="waka-became" aria-label={say('worldNoteBecame')}>
      {drawing ? <ThoughtDrawing key={id} spec={drawing.spec} from={drawing.from} sentence={drawing.sentence} question={drawing.question} first={drawing.first}
        onSeen={() => { void markDrawingSeen(id).catch(() => { /* it draws itself once more, nothing worse */ }); }}
        onOpen={onOpen ? from => (from.kind === 'inspiration' ? onOpen(from.id) : pictures?.open?.(from)) : undefined}
        onAsk={onOpen && pictures?.ask ? () => pictures.ask!(drawing.sentence, drawing.question) : undefined} />
        : read.thought ? <p className="waka-back-reading-line" data-line lang={textLang(read.thought)}>{read.thought}</p> : null}
      {/* Nothing of WAKA's to stand in its place meanwhile: its lights, as wherever it is looking. */}
      {drawn.making && !read.thought && !(link && !alone) ? <span className="waka-saved-looking" role="status"><span className="chat-thinking-dots" aria-hidden="true"><i/><i/><i/></span><span className="sr-only">{say('worldBubbleLooking')}</span></span> : null}
      {link && !alone ? <Linked of={id} link={link} profileId={profileId} locale={locale} onOpen={onOpen} still={!follow && !onOpen} /> : null}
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
      {drawn.coming ? null : <WhoElse people={who} locale={locale} />}
      {follow && asks && read.ask ? <Question key={id} id={id} profileId={profileId} locale={locale} ask={read.ask} /> : null}
    </section>
  );
}

/** WAKA's question about the save: one press, or their own words. */
function Question({ id, profileId, locale, ask }: { id: string; profileId: string | null; locale: SupportedLocale; ask: SaveReactionAsk }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [picked, setPicked] = useState<number | null>(null);
  const [writing, setWriting] = useState(false);
  const [words, setWords] = useState('');
  const [said, setSaid] = useState<string | null>(null);
  const scope = profileId ? { profile: profileId } : {};
  const pick = (at: number) => {
    setPicked(at);
    /* Not saved: the answers are offered again, nothing else is said. */
    void answerSaveReaction(id, at, scope).catch(() => setPicked(null));
  };
  const add = async () => {
    const answer = words.trim();
    if (!answer) return;
    setSaid(answer);
    try { await answerInWords(id, ask.question, answer, scope); setWriting(false); setWords(''); }
    catch { setSaid(null); /* the words are still in the field; pressing again is the retry */ }
  };
  if (said && !writing) return <p className="waka-became-said" data-said lang={textLang(said)}>{said}</p>;
  if (writing) return (
    <form className="waka-became-more" onSubmit={event => { event.preventDefault(); void add(); }}>
      <input className="field-input" autoFocus value={words} maxLength={2_000} lang={textLang(words)} data-more
        aria-label={say('backSayMore')} placeholder={say('backSayMore')} onChange={event => setWords(event.target.value)} />
      <button type="submit" className="waka-back-act" data-act="add-more" disabled={!words.trim() || said !== null}>{say('backSayMoreKeep')}</button>
    </form>
  );
  return (
    <div className="waka-became-part" data-ask>
      <span className="waka-became-question" lang={textLang(ask.question)}>{ask.question}</span>
      <div className="waka-back-reading-row">
        {ask.options.map((option, at) => (picked === null || picked === at ? (
          <button key={option} type="button" className="waka-back-act" data-answer={at} aria-pressed={picked === at} disabled={picked !== null}
            lang={textLang(option)} onClick={() => pick(at)}>{option}</button>
        ) : null))}
        {picked === null ? <button type="button" className="waka-back-act" data-act="say-more" onClick={() => setWriting(true)}>{say('worldAskSomethingElse')}</button> : null}
      </div>
    </div>
  );
}
