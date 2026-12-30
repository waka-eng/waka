/**
 * ═══ WHERE IT CAME FROM, ON A PAGE OF ITS OWN (founder, 2026-12-28) ═══════
 *
 * "where the thoughts came from and these specific inspiration save should
 * never be shown here like this but it should open up a page just to show it
 * ... too much going on." Home says one thing. What it came from is here.
 *
 * THE THOUGHT FIRST, IN WAKA'S OWN BUBBLE (founder, 2026-12-30: "lets explore
 * better design for this as well"). It was last, and in the same type as what
 * it came from. Now it is the bubble home showed, which comes along from where
 * it stood; WAKA is under it; then ONE line that says what theirs have in
 * common, where its writer stored one (`common`), and each of theirs. Only
 * the words that led to it are bright. With room beside it (a laptop, a phone on
 * its side) the thought is on the left and theirs on the right.
 *
 * A FILLED CARD IS SOMETHING SAVED, so each of theirs is one, with its day and
 * the mark every row that opens has. REPLACES "no boxes" and the lights and
 * the line down between them (2026-12-28): what ties them is said, and lit in
 * their own words. What is not saved (a question WAKA once asked, an answer
 * they wrote) stands on the night with no card.
 *
 * ONE PAGE FOR EVERY LINE: the top of mind, an early guess, the moment after a
 * save, a pair they found, a principle. It is an address over home (`?open=line&line=`), so
 * Back, Escape and "<" are what they are on every page, and an inspiration
 * opened from it comes back to it.
 *
 * REPLACES the cards that stood under home's bubble (`LineSaves`), the pair
 * drawn there (`SavesMeet`) and the bubble's own ⋯ (all 2026-12-28).
 */
import type { OpeningSelection } from '../lib/conversation-opening';
import { lazy, Suspense, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { CREATURE_MARK } from '../character/sizes';
import { comeAlong } from '../lib/bubble-comes-along';
import { anyLit, fromLit } from '../lib/lit-words';
import { t, type SupportedLocale } from '../lib/locales';
import { standing, turn, type Standing } from '../lib/line-turn';
import { eachOnce } from '../lib/same-words';
import { textLang } from '../lib/text-lang';
import { useMediaQuery } from '../lib/use-media-query';
import { dateWords } from '../lib/words';
import { ChatBar } from './ChatBar';
import { Companion } from './Companion';
import { DialogSurface } from './DialogSurface';
import type { GroundSaveCard } from './GroundSaves';
import { SaveWords } from './SaveWords';
import { HomeActionIcon } from './HomeActionIcon';
import { LineMore, type LineAct } from './LineMore';
import type { ReadingDetailActions } from './ReadingDetails';
import { BubbleOf } from './ReadingBubbleText';
import { SavedPhoto } from './SavedPhoto';
import { SurfaceHeader, useNativeBack } from './SurfaceHeader';

const ReadingDetails = lazy(() => import('./ReadingDetails'));

export interface LineContent {
  id: string;
  /** What it is, over it, as home says it. */
  of?: string;
  /** What WAKA said. */
  line: string;
  /** What it said before they put it right. `line` is then their own words. */
  old?: string;
  /** A question WAKA asked them long before, over what answers it (`ApiAsked`). */
  asked?: { when: string; question: string };
  /** The inspirations it was said of, the earliest first. */
  saves: readonly GroundSaveCard[];
  /** What they have in common, in the words its writer stored. None: nothing is made up here. */
  common?: string | null;
  /** The person's own next question, or going on with the chat that stands. */
  ask?: { label: string; run: () => void; /** What the chat it opens stands on, bound while the page is read (`opening-ahead.ts`). */ about?: OpeningSelection };
  /** ANOTHER OF THEIRS BESIDE THIS ONE (founder, 2026-12-29), when a line about
      the two is already written. It is then the page's row, and `ask` is the
      first thing behind the ⋯: one press that shows them something of theirs
      before one that goes on to talk. With none left the row is `ask` again,
      so going through them ends in the question. Never two rows. */
  beside?: () => void;
  /** One quiet word under it. */
  aside?: { label: string; run: () => void };
  /** Sending it, beside the ⋯: home as a picture (`HomePicture`). */
  share?: () => void;
  /** "Not quite" and Edit, behind the ⋯. */
  acts?: readonly LineAct[];
  /** What WAKA said of an inspiration (the id is that one): the sentence "Not quite" answers. */
  saidOf?: string | null;
  /** The line can be put in their own words. */
  edit?: ReadingDetailActions;
  /** A principle: the page is named by it. */
  first?: boolean;
  /** Quiet facts about it, under the statement. */
  facts?: ReactNode;
  /** One of them that went another way (`strainingSave`), under its own name. */
  against?: { title: string; save: GroundSaveCard };
  /** Their own words that are not an inspiration (an answer they once wrote). */
  after?: ReactNode;
  /** The statement as a field, in the page's place while it is being written. */
  field?: ReactNode;
  /** Something asked in place before it is done, where the question stands. */
  confirm?: ReactNode;
}

/** Room beside the thought: a laptop, or a phone on its side. */
const BESIDE = '(min-width: 900px), (min-width: 600px) and (max-height: 500px)';
/** The letters of one there is room for, by how many stand here: fewer of them, more of each. */
const CUT = [0, 260, 150, 90];

export function LinePage({ content, arrives, from, locale, asking, gesture = null, onOpen, onBack }: {
  /** Null while the line it names is still being read. */
  content: LineContent | null;
  /** Opened just now, not come back to: what it came from comes once. */
  arrives?: boolean;
  /** Where home's bubble stood when it was pressed: it comes along from there. */
  from?: DOMRect | null;
  locale: SupportedLocale; asking?: boolean; onOpen: (id: string) => void; onBack: () => void;
  /** Its address, for the platform's own back (`useNativeBack`). */
  gesture?: string | null;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [editing, setEditing] = useState<{ text: string; details: ReadingDetailActions } | null>(null);
  const [once] = useState(arrives), [start] = useState(from);
  const beside = useMediaQuery(BESIDE);
  useNativeBack(onBack, gesture);
  const saves = eachOnce(content?.saves ?? []), size = Math.min(saves.length, 3);
  const edit = content?.edit;
  /* The bubble that was pressed is the one that is here: it comes from where it stood, and theirs after it. */
  const bubble = useRef<HTMLDivElement>(null), waka = useRef<HTMLDivElement>(null), came = useRef(false);
  useLayoutEffect(() => { if (once && start && bubble.current && !came.current) { came.current = true; comeAlong(bubble.current, start, waka.current); } }, [once, start, Boolean(content)]);
  /* ANOTHER ONE COMES BESIDE THE ONE THAT STAYS: where the two stood is read
     off the page before it changes, and what stays is moved from there. */
  const body = useRef<HTMLDivElement>(null), stood = useRef<{ id: string; at: Standing } | null>(null), turned = useRef(''), pressed = useRef(false), arriving = useRef(false);
  const id = content?.id ?? '', turning = Boolean(id && stood.current && stood.current.id !== id && body.current);
  if (turning) { stood.current = { id, at: standing(body.current!) }; turned.current = pressed.current ? 'next' : 'back'; pressed.current = false; }
  useLayoutEffect(() => {
    if (!id || !body.current) return undefined;
    const was = stood.current?.at;
    stood.current = { id, at: {} };
    if (!was) return undefined;
    turn(body.current, was, turned.current === 'next');
    arriving.current = true;
    const here = window.setTimeout(() => { arriving.current = false; }, 450);
    return () => window.clearTimeout(here);
  }, [id]);
  /** A second press meant for "another" never lands on what took its place. */
  const settled = (run: () => void) => () => { if (!arriving.current) run(); };
  const ask = content?.beside ? undefined : content?.ask, held = content?.beside && !ask && content.ask ? [{ first: true, label: content.ask.label, run: content.ask.run, disabled: asking }] : [];
  const more: readonly LineAct[] = content?.field ? [] : content && edit ? [
    ...(content.acts ?? []).filter(act => act.first),
    { label: say('worldEditWording'), run: () => setEditing({ text: content.line, details: edit }) },
    ...(content.acts ?? []).filter(act => !act.first),
  ] : content?.acts ?? [];
  const acts = held.length ? [...held, ...more] : more;
  const card = (save: GroundSaveCard) => {
    const known = !save.id.startsWith('words:'), { words, lit } = fromLit(save.words, save.lit, CUT[size]!);
    /* What was read off a picture is for WAKA (founder, 2026-12-30): the picture says it, and what it is stands
       beside it, so one that never lands is not an empty place. */
    const shown = Boolean(words) && (!save.photoId || save.theirs === true || save.wordsAre === 'own');
    return <li key={save.id}><button type="button" className="waka-line-from" data-ground-save={save.id} data-photo={save.photoId ? '' : undefined} disabled={!known} onClick={() => onOpen(save.id)}>
      {save.savedAt ? <span className="waka-line-day">{new Date(save.savedAt).toDateString() === new Date().toDateString() ? say('worldChatsToday') : dateWords(Date.parse(save.savedAt), Date.now(), locale)}</span> : null}
      {known ? <svg className="waka-line-opens" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m9.5 6 6 6-6 6" /></svg> : null}
      {save.photoId ? <SavedPhoto small id={save.photoId} className="waka-line-photo" /> : null}
      {shown ? <span className="waka-line-words">{save.kind === 'link' || save.kind === 'audio' ? <HomeActionIcon kind={save.kind === 'link' ? 'link' : 'record'} className="waka-line-kind" /> : null}<SaveWords key={id} text={words} lit={lit} /></span>
        : <span className="waka-line-words"><span className="waka-line-what">{say('cohortPhoto')}</span>{save.words ? <span className="sr-only" lang={textLang(save.words)}> {save.words}</span> : null}</span>}
    </button></li>;
  };
  /* Words an older server sent without saying which inspiration they are of are shown, and are not a door. */
  /* One alone shares nothing with another. */
  const common = saves.length > 1 ? content?.common?.trim() : null;
  const title = !saves.length ? null : common ? <h2 className="waka-line-common" lang={textLang(common)}>{common}</h2> : <h2 className="waka-line-title">{say('lineCameFrom')}</h2>;
  const froms = saves.length ? <ul className="waka-line-froms" data-lights={saves.some(save => anyLit(save.words, save.lit)) ? '' : undefined}>{saves.map(card)}</ul> : null;
  const against = content?.against ? <><h2 className="waka-line-title" data-against="">{content.against.title}</h2><ul className="waka-line-froms">{card(content.against.save)}</ul></> : null;
  const asks = content?.confirm && !content.field ? <div className="waka-line-asks">{content.confirm}</div> : !content?.field && content && (ask || content.beside || content.aside) ? <div className="waka-line-asks">
    {ask ? <button key="ask" type="button" className="waka-line-ask" lang={textLang(ask.label)} data-invites="chat" disabled={asking} onClick={settled(ask.run)}>{ask.label}</button>
      : content.beside ? <button key="beside" type="button" className="waka-line-ask" data-beside="" onClick={settled(() => { pressed.current = true; content.beside!(); })}>{say('worldLineBeside')}</button> : null}
    {content.aside ? <button type="button" className="waka-line-aside" onClick={content.aside.run}>{content.aside.label}</button> : null}
  </div> : null;
  const says = content && !content.field ? <div className="waka-line-says">
    <div ref={bubble} className="jar-char-bubble-body waka-ground-bubble waka-line-bubble">
      {content.of ? <BubbleOf>{content.of}</BubbleOf> : null}
      {content.old ? <del className="waka-reading-old" lang={textLang(content.old)}>{content.old}</del> : null}
      <p key={id} className="waka-line-said jar-char-bubble-reading" lang={textLang(content.line)}>{content.line}</p>
    </div>
    <div ref={waka} className="waka-line-waka"><Companion size={CREATURE_MARK} pressable={false} /></div>
    {beside ? asks : null}
  </div> : null;
  const theirs = froms || content?.facts || content?.after || against;
  return <div className="waka-page">
    <DialogSurface className="waka-over waka-over--line" motion="modal" modal={false} focusFirst={false} escapeLeavesAsModal={false}
      aria-label={content?.first ? content.line : say(saves.length ? 'lineCameFrom' : 'worldNowTitle')} data-way-out="line" data-first={content?.first ? '' : undefined} data-of={size || undefined} data-comes={once && start ? '' : undefined} data-arrives={once && !turned.current ? '' : undefined} data-turned={turned.current || undefined} onClose={onBack}>
      <div className="waka-line-page" data-alone={content && !content.field && !theirs ? '' : undefined}>
        {says}
        {!content ? <span className="waka-line-wait" role="status"><span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span><span className="sr-only">{say('worldSourceChecking')}</span></span>
          : content.field ? <div className="waka-line-body"><div className="waka-line-column waka-line-field">{content.field}</div></div>
          : theirs ? <div className="waka-line-theirs">
            {content.asked ? null : title}
            <div ref={body} className="waka-line-body"><div className="waka-line-column">
              {content.facts}
              {content.asked ? <div className="waka-line-asked"><span className="waka-line-day">{content.asked.when}</span><q lang={textLang(content.asked.question)}>{content.asked.question}</q></div> : null}
              {froms}{content.after}{against}
            </div></div>
          </div> : null}
      </div>
      {beside && says ? null : asks}
      {/* What came, for somebody who does not see it come. */}
      {content?.beside || turned.current ? <p className="sr-only" role="status">{turned.current ? `${saves[0]?.words ?? ''} ${content?.line ?? ''}` : ''}</p> : null}
      <ChatBar locale={locale} onBack={onBack} className="chat-list-bar" action={acts.length || content?.share ? <>
        {content?.share ? <button type="button" className="waka-home-bar-round waka-line-share" aria-label={say('worldShare')} title={say('worldShare')} onClick={content.share}><HomeActionIcon kind="share" /></button> : null}
        {acts.length ? <LineMore locale={locale} acts={acts} /> : null}</> : undefined} />
    </DialogSurface>
    {editing ? <EditLine {...editing} locale={locale} onDone={() => setEditing(null)} /> : null}
  </div>;
}

/** Rewriting needs a field and room to type: the quiet page with the words
    already in it. Leaving it with unsaved words asks first. */
function EditLine({ text, details, locale, onDone }: { text: string; details: ReadingDetailActions; locale: SupportedLocale; onDone: () => void }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [state, setState] = useState({ dirty: false, busy: false });
  const [asks, setAsks] = useState(false);
  const close = () => { if (state.busy) return; if (state.dirty) setAsks(true); else onDone(); };
  return createPortal(<div className="waka-reading-sheet">
    <DialogSurface className="waka-reading-full" aria-label={say('worldNowTitle')} onClose={close}>
      <SurfaceHeader locale={locale} back={{ kind: 'close', onBack: close, disabled: state.busy }} title={say('worldNowTitle')} />
      <div className="waka-reading-full-body" tabIndex={0}>{asks ? <div role="alert"><p>{say('worldReadingDiscardConfirm')}</p><button onClick={() => setAsks(false)}>{say('worldReadingKeepEditing')}</button><button onClick={onDone}>{say('worldReadingDiscard')}</button></div> : null}<Suspense fallback={<p role="status">{say('worldSourceChecking')}</p>}><ReadingDetails text={text} locale={locale} actions={details} onEditState={setState} onClose={onDone} /></Suspense></div>
    </DialogSurface>
  </div>, document.body);
}
