import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchCloseSaves, fetchSaveReaction, markDrawingSeen, markLinkOpened, type CloseSave, type SaveLink, type SaveReaction } from '../lib/api';
import { getWhoElse, type ApiWhoElsePerson } from '../lib/api/cohorts';
import { inACohort } from '../lib/cohort-membership';
import { savedMoment } from '../lib/kept-bubble';
import { t, type SupportedLocale } from '../lib/locales';
import { drawable, shownIn } from '../lib/drawing-layout';
import { eachOnce } from '../lib/same-words';
import { askBeyond } from '../lib/same-thought';
import { textLang } from '../lib/text-lang';
import { useSaveDrawing } from '../lib/use-save-drawing';
import { LinkedSave } from './LinkedSave';
import { ThoughtDrawing, type DrawnFrom } from './ThoughtDrawing';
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
 * What a save says the moment it is made is home's bubble (`lib/kept-bubble`).
 * WHILE IT IS BEING DRAWN it says that, and nothing about looking for another
 * one: no search runs then (founder, 2026-12-28: "이 과정이 대체 뭘 위한 과정인지가
 * 너무 뭐가 없어서").
 */
export function SaveBecame({ id, profileId, locale, onOpen, stands = true, pictures, onSaid }: { /** The sentence of WAKA's on the page now, which "Not quite" answers, and whether it is the drawing's; null with none, or once they have. */ onSaid?: (line: string | null, drawn: boolean) => void; id: string; profileId: string | null; locale: SupportedLocale; onOpen?: (id: string) => void; /** False while the page's own words are not there yet. */ stands?: boolean;
  /** Their own page of it: what a line or a principle in the drawing opens, and the chat its question begins. */ pictures?: { open?: (from: DrawnFrom) => void; ask?: (sentence: string, /** Null: they asked for more, and WAKA goes on. */ question: string | null, /** The sentence is the drawing's, not what WAKA wrote of it. */ drawn: boolean) => void } }) {
  const read = useBecame(id, profileId);
  /* NOTHING OF WAKA'S STANDS HERE YET (2026-12-28): it says it is drawing,
     with its lights, UNDER the inspirations this one is close to, which were
     held back for as long as it drew. The drawing lands where that was said,
     so nothing moves; if none comes, it says so in the same place. */
  const quiet = useRef(false); quiet.current = Boolean(read && !read.old && !read.thought && !read.link?.why);
  const drawn = useSaveDrawing(id, Boolean(pictures), stands, quiet);
  const under = quiet.current && Boolean(drawn.making);
  const drawing = useMemo(() => drawn.drawing && !read?.old && drawable(drawn.drawing.spec, new Map(drawn.drawing.from.map(row => [row.thing, row.kind]))) ? drawn.drawing : null, [drawn.drawing, read?.old]);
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
  const answers = !stands || !read || read.old || drawn.coming ? null : drawing ? drawing.sentence : read.thought ?? read.link?.why ?? null;
  const ofDrawing = Boolean(answers && drawing);
  useEffect(() => { onSaid?.(answers, ofDrawing); }, [answers, ofDrawing, onSaid]);
  if (!stands || !read || (!drawing && !drawn.making && !read.link && !read.thought && !read.close.length && !who.length)) return null;
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const { link } = read;
  /* On an opened save an earlier one with nothing said about it is one of the close ones. */
  const alone = link && (!link.why || drawing) ? link : null;
  const inFigure = drawing && !under && shownIn(drawing.spec, new Map(drawing.from.map(row => [row.thing, row.kind]))), inIt = new Set(inFigure ? drawing!.from.filter(row => inFigure.has(row.thing)).map(row => row.id) : []);
  /* Under the drawing, and only once it is settled whether there is one: nothing moves. */
  /* WHAT IT ASKS NEXT, DRAWN OR NOT (2026-12-28): only a drawing carried its
     question, so a written thought was the end of the page. The same words
     and the same chat as home's bubble. */
  const said = read.thought ?? (alone ? null : link?.why ?? null);
  /* Never the line over it said again (`askBeyond`). */
  const beyond = said ? askBeyond(said, read.asks) : null;
  /* "Tell me more" says nothing for them: WAKA goes on (2026-12-28). */
  const next = !drawing && !drawn.coming && said && read.asks.length && onOpen && pictures?.ask ? { said, asks: beyond, label: beyond ?? say('worldLineMore'), ask: pictures.ask } : null;
  const close = drawn.coming && !under ? [] : eachOnce(alone ? [alone.save, ...read.close] : read.close).filter(row => !inIt.has(row.id));
  const figure = drawing ? <ThoughtDrawing key={id} spec={drawing.spec} from={drawing.from} sentence={drawing.sentence} question={drawing.question} first={drawing.first}
    onSeen={() => { void markDrawingSeen(id).catch(() => { /* it draws itself once more, nothing worse */ }); }}
    onOpen={onOpen ? from => (from.kind === 'inspiration' ? onOpen(from.id) : pictures?.open?.(from)) : undefined}
    onAsk={onOpen && pictures?.ask ? () => pictures.ask!(drawing.sentence, drawing.question, true) : undefined} /> : null;
  return (
    <section className="waka-became" aria-label={say('worldNoteBecame')}>
      {read.old ? <del className="waka-line-old waka-became-old" lang={textLang(read.old)}>{read.old}</del> : null}
      {under ? null : figure ?? (read.thought ? <p className="waka-back-reading-line" data-line lang={textLang(read.thought)}>{read.thought}</p> : null)}
      {link && !alone ? <Linked of={id} link={link} profileId={profileId} locale={locale} onOpen={onOpen} still={!onOpen} /> : null}
      {next ? <button type="button" className="waka-drawing-ask" data-invites="chat" onClick={() => next.ask(next.said, next.asks, false)}>{next.label}</button> : null}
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
      {drawn.coming && !under ? null : <WhoElse people={who} locale={locale} />}
      {!under ? null : figure ?? <p className="waka-back-reading-line waka-saved-looking" role="status">
        {say(drawn.missed === 'none' ? 'worldDrawingNone' : drawn.missed ? 'worldDrawingLater' : 'worldDrawingTry')}
        {drawn.missed ? null : <span className="chat-thinking-dots" aria-hidden="true"><i/><i/><i/></span>}</p>}
    </section>
  );
}
