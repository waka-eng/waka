/**
 * ═══ HOW THEIR THOUGHTS CHANGED (founder, 2026-12-29: "seeing progress of it evolving
 * via certain inspirations being saved, experiences being experienced sounds so
 * valuable"; "im sad to lsoe history like this too") ═══
 *
 * Read downward, the way it happened: a thought, what they saved after it, and the
 * thought it became. The newest is at the foot, and the page opens
 * there; further up is further back. The one home says first is lit, and is "now": home can keep an
 * earlier one standing (`home-lines`), and the two said "now" of different thoughts (2026-12-30). NOW IS AT THE FOOT:
 * one they came back to stands where it was, under its day, and again at the foot, with only room over it. In its old
 * place alone, "now" stood over a later day (2026-12-30). Chosen over six others (newest first, one change to
 * a screen, bubbles, the first and the last, by month, the inspiration large): only here
 * is the inspiration between the two where it was in life.
 *
 * NOTHING IS CLAIMED. A line joins two thoughts only where the server found something
 * they share; with nothing saved in between, nothing stands between; two that share
 * nothing have only room between them. No count, no name for the change, no score.
 *
 * The words, the line down and the press on an inspiration are the line page's own
 * (`LinePage`), which every thought here opens.
 */
import { useLayoutEffect, useRef } from 'react';

import type { ApiPastThought } from '../lib/api/top-of-mind';
import type { Entry } from '../lib/data';
import type { LineReaction } from '../lib/line-reactions';
import { formatMessage, t, type SupportedLocale } from '../lib/locales';
import type { Past } from '../lib/past-thoughts';
import { eachOnce, sameWords } from '../lib/same-words';
import { textLang } from '../lib/text-lang';
import { dateWords } from '../lib/words';
import { ChatBar } from './ChatBar';
import { DialogSurface } from './DialogSurface';
import { Face } from './Face';
import { saidAs } from '../lib/line-answers';
import { photoSpoken, type GroundSaveCard } from './GroundSaves';
import { SaveWords } from './SaveWords';
import { SavedPhoto } from './SavedPhoto';
import { useNativeBack } from './SurfaceHeader';

/** This near the top, what came before is asked for. */
const NEAR_TOP = 600;

export function PastThoughts({ past, now: standing, cards, locale, gesture = null, feltAt, onOpen, onSave, onBack }: {
  past: Past;
  /** What home says first, in its words: that thought is "now", wherever it is in the list. Null while home says none. */
  now: string | null;
  /** An inspiration as its card is drawn everywhere (`pageSaves`). */
  cards: (saves: Entry['groundSaves']) => GroundSaveCard[];
  locale: SupportedLocale; gesture?: string | null;
  /** What they felt at a thought, as it stands now (`LineReactions`). */
  feltAt: (thought: ApiPastThought) => Pick<LineReaction, 'kind' | 'to'> | null;
  onOpen: (thought: ApiPastThought) => void; onSave: (id: string) => void; onBack: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  useNativeBack(onBack, gesture);
  const scroller = useRef<HTMLDivElement>(null), { thoughts, older, more, state, left } = past;
  /* What is older comes in over what is read, and what is read does not move; nor when
     letters or a picture settle to another height after it was drawn. */
  const all = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    const at = scroller.current!, hold = () => { at.scrollTop = at.scrollHeight - at.clientHeight - left.current; };
    hold();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(hold); watch.observe(all.current!); watch.observe(at);
    return () => watch.disconnect();
  }, [thoughts, left]);
  const onScroll = () => { const at = scroller.current!; left.current = Math.max(0, at.scrollHeight - at.clientHeight - at.scrollTop); if (more && state === 'read' && at.scrollTop < NEAR_TOP) older(); };
  const stands = standing === null ? undefined : thoughts.find(one => sameWords(one.text, standing));
  const once = [...thoughts].reverse(), downward = stands && stands !== once.at(-1) ? [...once, { ...stands, follows: false, movedBy: [] }] : once, day = (ms: string) => new Date(ms).toDateString() === new Date().toDateString() ? say('worldChatsToday') : dateWords(Date.parse(ms), Date.now(), locale);
  const stem = (up = false) => <i className="waka-line-stem" data-up={up ? '' : undefined} aria-hidden="true" />;
  return <div className="waka-page">
    <DialogSurface className="waka-over waka-over--line" motion="modal" modal={false} focusFirst={false} escapeLeavesAsModal={false}
      aria-label={say('pastTitle')} data-way-out="past" onClose={onBack}>
      <h2 className="waka-line-title">{say('pastTitle')}</h2>
      <div className="waka-past" ref={scroller} onScroll={onScroll} tabIndex={0} role="group" aria-label={say('pastTitle')}>
        {state === 'failed' ? <p className="waka-past-says" role="status">{say(thoughts.length ? 'worldCouldntLoadRest' : 'worldDaysFail')}<button type="button" className="waka-line-aside" onClick={older}>{say('worldRetry')}</button></p>
          : state === 'reading' || !thoughts.length && state === 'none' ? <p className="waka-past-says" role="status"><span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span><span className="sr-only">{say('worldSourceChecking')}</span></p> : null}
        <ol className="waka-past-all" ref={all}>{downward.map((one, at) => {
          const moved = cards(one.movedBy).map((card, index) => ({ ...card, lit: undefined, talk: one.movedBy[index]!.talk })), now = Boolean(stands) && at === downward.length - 1, felt = feltAt(one), as = felt && saidAs(felt.kind, felt.to);
          return <li key={now ? 'now' : one.id} className="waka-past-one" data-apart={!one.follows && at > 0 ? '' : undefined} data-now={now ? '' : undefined}>
            {one.follows ? moved.length ? <>{stem(true)}<ul className="waka-past-moved" aria-label={say('pastBetween')}>{eachOnce(moved).map(save => <li key={save.id}>
              <button type="button" className="waka-line-from" data-ground-save={save.id} onClick={() => onSave(save.id)}>
                {save.photoId ? <SavedPhoto id={save.photoId} className="waka-line-photo" instead={save.words || say('worldSavePreviewPhoto')} /> : null}
                {save.words && !save.photoId ? <SaveWords text={save.words} /> : <span className="sr-only">{save.words || photoSpoken(locale, save.savedAt)}</span>}
                <span className="waka-line-day"><span>{save.talk ? <><span lang={textLang(save.talk)}>{save.talk}</span> · </> : null}{save.savedAt ? day(save.savedAt) : null}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m9.5 6 6 6-6 6" /></svg></span>
              </button></li>)}</ul>{stem()}</> : stem() : null}
            <button type="button" className="waka-past-thought" data-thought={one.id} onClick={() => onOpen(one)}>
              <span className="waka-line-day">{now ? say('pastNow') : day(one.at)}{as ? <Face of={as.face} label={formatMessage(locale, 'feelYours', { word: say(as.word) })} /> : null}{as ? <span aria-hidden="true">{say(as.word)}</span> : null}</span>
              <span className="waka-past-said" lang={textLang(one.text)}>{one.text}</span>
            </button>
          </li>;
        })}</ol>
      </div>
      <ChatBar locale={locale} onBack={onBack} className="chat-list-bar" />
    </DialogSurface>
  </div>;
}
