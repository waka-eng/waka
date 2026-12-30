/**
 * ═══ WHERE IT CAME FROM, ON A PAGE OF ITS OWN (founder, 2026-12-28) ═══════
 *
 * "where the thoughts came from and these specific inspiration save should
 * never be shown here like this but it should open up a page just to show it
 * ... too much going on." Home says one thing. What it came from is here: the
 * person's own inspirations in their own words, a light between them, a short
 * line down, and what WAKA made of them. Then one question.
 *
 * ONE PAGE FOR EVERY LINE: the top of mind, an early guess, the moment after a
 * save, a pair they found, a principle. It is an address over home (`?open=line&line=`), so
 * Back, Escape and "<" are what they are on every page, and an inspiration
 * opened from it comes back to it.
 *
 * NO BOXES. The words are the thing. Each is a press that opens it, which its
 * day says with the mark every row that opens has. What they share is lit.
 *
 * REPLACES the cards that stood under home's bubble (`LineSaves`), the pair
 * drawn there (`SavesMeet`) and the bubble's own ⋯ (all 2026-12-28).
 */
import type { OpeningSelection } from '../lib/conversation-opening';
import { Fragment, lazy, Suspense, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { t, type SupportedLocale } from '../lib/locales';
import { standing, turn, type Standing } from '../lib/line-turn';
import { eachOnce } from '../lib/same-words';
import { textLang } from '../lib/text-lang';
import { dateWords } from '../lib/words';
import { ChatBar } from './ChatBar';
import { DialogSurface } from './DialogSurface';
import type { GroundSaveCard } from './GroundSaves';
import { SaveWords } from './SaveWords';
import { HomeActionIcon } from './HomeActionIcon';
import { LineMore, type LineAct } from './LineMore';
import type { ReadingDetailActions } from './ReadingDetails';
import { SavedPhoto } from './SavedPhoto';
import { SurfaceHeader, useNativeBack } from './SurfaceHeader';

const ReadingDetails = lazy(() => import('./ReadingDetails'));

export interface LineContent {
  id: string;
  /** What WAKA said. */
  line: string;
  /** What it said before they put it right. `line` is then their own words. */
  old?: string;
  /** A question WAKA asked them long before, over what answers it (`ApiAsked`). */
  asked?: { when: string; question: string };
  /** The inspirations it was said of, the earliest first. */
  saves: readonly GroundSaveCard[];
  /** The person's own next question, or going on with the chat that stands. */
  ask?: { label: string; run: () => void; /** What the chat it opens stands on, bound while the page is read (`opening-ahead.ts`). */ about?: OpeningSelection;
    /** Their next question, shown over the row, which then says what a press gives (a principle, 2026-12-28). */
    said?: string };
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
  /** A PRINCIPLE (founder, 2026-12-28, of the opened card: "this is also too
      ugly"): theirs to hold, so it stands first and what it rests on is under it. */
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

export function LinePage({ content, arrives, locale, asking, gesture = null, onOpen, onBack }: {
  /** Null while the line it names is still being read. */
  content: LineContent | null;
  /** Opened just now, not come back to: the light comes once. */
  arrives?: boolean;
  locale: SupportedLocale; asking?: boolean; onOpen: (id: string) => void; onBack: () => void;
  /** Its address, for the platform's own back (`useNativeBack`). */
  gesture?: string | null;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [editing, setEditing] = useState<{ text: string; details: ReadingDetailActions } | null>(null);
  const [once] = useState(arrives);
  useNativeBack(onBack, gesture);
  const saves = eachOnce(content?.saves ?? []), pair = saves.length === 2, many = saves.length > 2;
  const edit = content?.edit;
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
  const ask = content?.beside && !content.ask?.said ? undefined : content?.ask, held = content?.beside && !ask && content.ask ? [{ first: true, label: content.ask.label, run: content.ask.run, disabled: asking }] : [];
  const more: readonly LineAct[] = content?.field ? [] : content && edit ? [
    ...(content.acts ?? []).filter(act => act.first),
    { label: say('worldEditWording'), run: () => setEditing({ text: content.line, details: edit }) },
    ...(content.acts ?? []).filter(act => !act.first),
  ] : content?.acts ?? [];
  const acts = held.length ? [...held, ...more] : more;
  const row = (save: GroundSaveCard, last: boolean) => {
    const day = save.savedAt ? <span className="waka-line-day">{new Date(save.savedAt).toDateString() === new Date().toDateString() ? say('worldChatsToday') : dateWords(Date.parse(save.savedAt), Date.now(), locale)}{save.id.startsWith('words:') ? null : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m9.5 6 6 6-6 6" /></svg>}</span> : null;
    return <li><button type="button" className="waka-line-from" data-ground-save={save.id} disabled={save.id.startsWith('words:')} onClick={() => onOpen(save.id)}>
      {last ? null : day}
      {save.photoId ? <SavedPhoto small={many} id={save.photoId} className="waka-line-photo" instead={save.words || say('worldSavePreviewPhoto')} /> : null}
      {save.words && !save.photoId ? <SaveWords key={id} text={save.words} lit={save.lit} /> : <span className="sr-only" lang={textLang(save.words)}>{save.words || say('cohortPhoto')}</span>}
      {last ? day : null}
    </button></li>;
  };
  /* Words an older server sent without saying which inspiration they are of are shown, and are not a door. */
  const title = saves.length ? <h2 className="waka-line-title">{say('lineCameFrom')}</h2> : null;
  const froms = saves.length ? <ul className="waka-line-froms">
    {content?.asked ? <><li className="waka-line-asked"><span className="waka-line-day">{content.asked.when}</span><q lang={textLang(content.asked.question)}>{content.asked.question}</q></li><li className="waka-line-light" aria-hidden="true" /></> : null}
    {saves.map((save, at) => <Fragment key={save.id}>
      {at ? <li key={id} className="waka-line-light" aria-hidden="true" /> : null}
      {/* Two stand either side of the light, their days on the outside. */}
      {row(save, pair && at === 1)}
    </Fragment>)}
  </ul> : null;
  const against = content?.against ? <><h2 className="waka-line-title" data-against="">{content.against.title}</h2><ul className="waka-line-froms">{row(content.against.save, false)}</ul></> : null;
  const stem = <i key={`stem:${id}`} className="waka-line-stem" aria-hidden="true" />;
  const said = content ? <>{content.old ? <del className="waka-line-old" lang={textLang(content.old)}>{content.old}</del> : null}<p key={id} className="waka-line-said" lang={textLang(content.line)}>{content.line}</p></> : null;
  return <div className="waka-page">
    <DialogSurface className="waka-over waka-over--line" motion="modal" modal={false} focusFirst={false} escapeLeavesAsModal={false}
      aria-label={content?.first ? content.line : say(saves.length ? 'lineCameFrom' : 'worldNowTitle')} data-way-out="line" data-first={content?.first ? '' : undefined} data-pair={pair && !content?.first ? '' : undefined} data-arrives={once && !turned.current ? '' : undefined} data-turned={turned.current || undefined} onClose={onBack}>
      {content?.first ? null : title}
      <div ref={body} className="waka-line-body">{!content ? <span className="waka-line-column" role="status"><span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span><span className="sr-only">{say('worldSourceChecking')}</span></span>
        : content.field ? <div className="waka-line-column waka-line-field">{content.field}</div>
        : content.first ? <div className="waka-line-column" data-many={many ? '' : undefined}>{said}{content.facts}{froms || content.after ? <>{stem}{title}{froms}{content.after}</> : null}{against}</div>
        : <div className="waka-line-column" data-many={many ? '' : undefined}>{froms ?? said}</div>}</div>
      {/* WHAT IT MADE OF THEM IS NEVER UNDER THE FOLD (found by a walk, 2026-12-28: two
          photos filled the page and hid the sentence it is the page of). It stands right
          under them, and where they are taller than the window they scroll over it. */}
      {content && !content.field && !content.first && froms ? <div className="waka-line-made">{stem}{said}</div> : null}
      {content?.confirm && !content.field ? <div className="waka-line-asks">{content.confirm}</div> : !content?.field && content && (ask || content.beside || content.aside) ? <div className="waka-line-asks">
        {ask?.said ? <p className="waka-line-next" lang={textLang(ask.said)}>{ask.said}</p> : null}
        {ask ? <button key="ask" type="button" className="waka-line-ask" lang={textLang(ask.label)} data-invites="chat" disabled={asking} onClick={settled(ask.run)}>{ask.label}</button>
          : content.beside ? <button key="beside" type="button" className="waka-line-ask" data-beside="" onClick={settled(() => { pressed.current = true; content.beside!(); })}>{say('worldLineBeside')}</button> : null}
        {content.aside ? <button type="button" className="waka-line-aside" onClick={content.aside.run}>{content.aside.label}</button> : null}
      </div> : null}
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
