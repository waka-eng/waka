/**
 * ═══ HOW THEIR THOUGHTS CHANGED: IT LANDED (founder, 2026-12-31: "how to make this experience
 * of viewing how my top of mind evolved more prettier"; and on 12-29: "seeing progress of it
 * evolving via certain inspirations being saved, experiences being experienced sounds so valuable") ═══
 *
 * ONE THOUGHT AT A TIME, AND WAKA SAYS IT. Over its bubble stands the thought it came after, dim,
 * and between the two what they saved in between. "그다음" plays it (`lib/it-landed`): that save
 * drops on WAKA's head and WAKA says what it became. "그 전" lets the earlier one come down again. It
 * opens on the thought home says now. REPLACES, of 12-29, a column of them all: four sentences, the
 * same date three times, a line that said nothing of what it meant, and no WAKA.
 *
 * NOTHING IS CLAIMED. The place above is empty where the server found nothing the two share, and the
 * lights have a gap there. What falls is only what the newer one was written from, and only what was
 * judged fit to be brought up (`api/lib/past-thoughts`); with none, nothing falls and nothing is said
 * of it. No word says "because", none is called better, and nothing is counted.
 *
 * WITH TEN OF THEM OR MORE there is "날짜별로" between the two: a month (`ThoughtMonth`) stands where the bubble was, and a
 * press on a day brings WAKA's words of that day back. Fewer are a press or two away, and nobody new sees it.
 *
 * What a thought was written from, a chat on it and taking a reaction back are its own page
 * (`LinePage`), which the bubble opens as home's does.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

import { towards } from '../character/raster';
import { CREATURE_PRESENT } from '../character/sizes';
import type { ApiPastThought } from '../lib/api/top-of-mind';
import type { Entry } from '../lib/data';
import { landed, stood, type Stood } from '../lib/it-landed';
import { saidAs } from '../lib/line-answers';
import type { LineReaction } from '../lib/line-reactions';
import { formatMessage, t, type SupportedLocale } from '../lib/locales';
import { prefersStillness } from '../lib/motion';
import { saidBefore, thatDay, useHeardAnew, type Past } from '../lib/past-thoughts';
import { eachOnce, sameWords } from '../lib/same-words';
import { textLang } from '../lib/text-lang';
import { dateWords } from '../lib/words';
import { ChatBar } from './ChatBar';
import { Companion, type CompanionHandle } from './Companion';
import { DialogSurface } from './DialogSurface';
import { Face } from './Face';
import { photoSpoken, type GroundSaveCard } from './GroundSaves';
import { SaveWords } from './SaveWords';
import { SavedPhoto } from './SavedPhoto';
import { MANY_THOUGHTS, monthOf, monthsOf, ThoughtMonth } from './ThoughtMonth';
import { useNativeBack } from './SurfaceHeader';

/** This near the first one held, what came before is asked for. */
const NEAR_FIRST = 4;
/** Up at what is coming. */
const UP = towards(0, -1);
/** How far one light stands from the one before it: of one day, of another, and of a thought it does not come from. */
const SAME_DAY = 16, NEXT_DAY = 30, APART = 58;
/** Lights further than this from the one that is lit are not drawn. */
const REACH = 150;
const dayOf = (one: ApiPastThought) => new Date(one.at).toDateString();

export function PastThoughts({ past, now: standing, cards, locale, gesture = null, feltAt, onOpen, onSave, onShare, onBack }: {
  past: Past;
  /** What home says first, in its words: that thought is "now", wherever it is in the list. Null while home says none. */
  now: string | null;
  /** An inspiration as its card is drawn everywhere (`pageSaves`). */
  cards: (saves: Entry['groundSaves']) => GroundSaveCard[];
  locale: SupportedLocale; gesture?: string | null;
  /** What they felt at a thought, as it stands now (`LineReactions`). */
  feltAt: (thought: ApiPastThought) => Pick<LineReaction, 'kind' | 'to'> | null;
  onOpen: (thought: ApiPastThought) => void; onSave: (id: string) => void;
  /** This one and one from before it, as a picture (`ThenNowShare`). None in quiet days, nor of one that stands on something painful or not read yet. */
  onShare?: (thought: ApiPastThought) => void; onBack: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const { thoughts, days, older, more, state, said } = past;
  const onward = [...thoughts].reverse(), stands = standing === null ? undefined : thoughts.find(one => sameWords(one.text, standing));
  const [asked, setAsked] = useState(said.current);
  const at = Math.max(0, onward.findIndex(one => one.id === (onward.some(held => held.id === asked) ? asked : (stands ?? thoughts[0])?.id)));
  /* Read anew while they were on a thought further back: that one is waited for, and no other stands in its place. */
  const seeks = asked !== null && more && state !== 'failed' && thoughts.length > 0 && !onward.some(held => held.id === asked) && (!days.length || days.some(held => held.id === asked));
  const one = seeks ? undefined : onward[at], before = one?.follows ? onward[at - 1] : undefined, next = onward[at + 1];
  const moved = (of: ApiPastThought | undefined) => of?.follows ? eachOnce(cards(of.movedBy).map((card, index) => ({ ...card, lit: undefined, talk: of.movedBy[index]!.talk }))) : [];
  const fell = moved(one);

  const stage = useRef<HTMLDivElement>(null), scroller = useRef<HTMLDivElement>(null), place = useRef<HTMLDivElement>(null), body = useRef<CompanionHandle | null>(null);
  const went = useRef<{ was: Stood; onward: boolean; inside: boolean } | null>(null), stop = useRef<() => void>(() => undefined), wants = useRef(false);
  const [looksUp, setLooksUp] = useState(false), [lit, setLit] = useState(0);
  useEffect(() => () => stop.current(), []);

  /* By date: the month that is open, and the day they pressed whose thought is still on its way. */
  const [month, setMonth] = useState<number | null>(null), [sought, setSought] = useState<string | null>(null), back = useRef<'day' | 'button' | null>(null), byDate = useRef<HTMLButtonElement>(null);
  const open = month !== null && days.length > 0, many = days.length >= MANY_THOUGHTS;
  const [came, setCame] = useState(false);
  /* Brought to a day by its number, its thoughts are one after another, wherever they stand on the page. */
  const [walks, setWalks] = useState(false), beside = (step: 1 | -1): string | undefined => { if (!walks || !one) return undefined; const of = thatDay(days, one); return of[of.findIndex(held => held.id === one.id) + step]?.id; };
  useHeardAnew(past.check, open, state === 'reading');
  /* All of them went meanwhile: there is no page to go back to. */
  const none = month !== null && !days.length && state === 'read'; useEffect(() => { if (!none) return; setMonth(null); if (!thoughts.length) onBack(); }, [none]);
  const shut = (to: 'day' | 'button') => { back.current = to; setCame(true); setMonth(null); setSought(null); };
  const onDay = (id: string) => {
    if (!thoughts.some(held => held.id === id)) { setSought(id); return; }
    stop.current(); setLooksUp(false); wants.current = false; went.current = null;
    said.current = id; setAsked(id); setWalks(true); setSought(null);
    if (open) shut('day'); else setLit(times => times + 1);
  };
  useEffect(() => {
    if (!sought) return;
    if (thoughts.some(held => held.id === sought)) onDay(sought); else if (!days.some(held => held.id === sought)) setSought(null); else if (state === 'read') { if (more) older(); else setSought(null); }
  }, [sought, thoughts, days, more, state, older]);
  useLayoutEffect(() => {
    const to = back.current; back.current = null;
    if (open || !to) return;
    (to === 'day' ? stage.current?.querySelector<HTMLElement>('.waka-past-thought') : byDate.current ?? stage.current?.querySelector<HTMLElement>('.waka-past-thought'))?.focus({ preventScroll: true });
    if (to === 'day') { setLit(times => times + 1); body.current?.body(moves => moves.play('poke', performance.now(), { x: 0, y: -0.42 })); }
  }, [open]);
  const turned = (step: 1 | -1) => { const months = monthsOf(days), to = step > 0 ? months.find(one => one > month!) : months.filter(one => one < month!).at(-1); if (to !== undefined) setMonth(to); };

  const go = (step: 1 | -1) => {
    const to = onward[at + step], other = beside(step);
    if (other && other !== to?.id) { setCame(false); onDay(other); return; }
    setSought(null); if (!other) setWalks(false);
    /* What came before is still on its way: they are taken there when it comes. */
    if (!to) { if (step < 0 && more) { wants.current = true; older(); } return; }
    wants.current = false;
    stop.current();
    went.current = stage.current ? { was: stood(stage.current, scroller.current!.parentElement!), onward: step > 0, inside: stage.current.contains(document.activeElement) } : null;
    setCame(false);
    setLooksUp(step > 0 && moved(to).length > 0 && !prefersStillness());
    said.current = to.id; setAsked(to.id);
  };
  /* Said in light at its foot while more of it is below, as home's bubble does. */
  const below = useCallback(() => { const view = scroller.current; view?.toggleAttribute('data-more', view.scrollHeight - view.scrollTop - view.clientHeight > 8); }, []);
  const press = useRef(go); press.current = open ? turned : go;
  useLayoutEffect(() => {
    const view = scroller.current, page = stage.current;
    if (open) below();
    if (!view || !page || !one) return;
    /* All of what WAKA says where it fits, down to WAKA; longer, it begins where the words do. What they came after is further up. */
    const bubble = page.querySelector<HTMLElement>('[data-part="bubble"]')!;
    const end = view.scrollHeight - view.clientHeight, top = view.scrollTop + bubble.getBoundingClientRect().top - view.getBoundingClientRect().top;
    view.scrollTop = top - end >= 12 ? end : top - 36;
    below();
    const from = went.current; went.current = null;
    if (!from) return;
    /* What they pressed is gone from under them: on to the button that does the same. The thought is read out once, where it changes. */
    if (from.inside) view.parentElement!.querySelector<HTMLElement>(`.waka-past-ways [data-way="${from.onward ? 'on' : 'back'}"]`)?.focus({ preventScroll: true });
    if (from.onward && fell.length && prefersStillness()) setLit(times => times + 1);
    stop.current = landed(page, view.parentElement!, place.current, from.was, from.onward, () => {
      setLooksUp(false); setLit(times => times + 1);
      body.current?.body(moves => moves.play('poke', performance.now(), { x: 0, y: -0.42 }));
    });
  }, [one?.id, open, below]);
  useEffect(() => { if (more && state === 'read' && thoughts.length && at < NEAR_FIRST) older(); }, [more, state, at, thoughts.length, older]);
  useEffect(() => { if (seeks && state === 'read') older(); }, [seeks, state, thoughts.length, older]);
  useEffect(() => { if (wants.current && at > 0) go(-1); }, [thoughts.length]);
  /* The arrows of a keyboard are the two buttons, and here before they are home's own (`onKey` in `Home`). */
  const keys = useCallback((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.target !== document.body && !scroller.current?.parentElement?.contains(event.target as Node)) return;
    event.preventDefault(); event.stopPropagation(); press.current(event.key === 'ArrowRight' ? 1 : -1);
  }, []);
  useEffect(() => { window.addEventListener('keydown', keys, true); return () => window.removeEventListener('keydown', keys, true); }, [keys]);

  const day = (ms: string) => new Date(ms).toDateString() === new Date().toDateString() ? say('worldChatsToday') : dateWords(Date.parse(ms), Date.now(), locale);
  const felt = one ? feltAt(one) : null, as = felt && saidAs(felt.kind, felt.to);
  const mark = <svg className="waka-past-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m9.5 5.5 6.5 6.5-6.5 6.5" /></svg>;
  let along = 0;
  const lights = onward.map((held, index) => ({ id: held.id, x: along += index === 0 ? 0 : !held.follows ? APART : dayOf(held) === dayOf(onward[index - 1]!) ? SAME_DAY : NEXT_DAY }));
  /* All of them where they fit, and then only the lit one goes; else the string goes under it. */
  const still = !more && along <= REACH, middle = still ? along / 2 : lights[at]?.x ?? 0;
  const way = (word: 'pastBefore' | 'pastThen', step: 1 | -1, can: boolean) => <button type="button" className="waka-line-ask" data-way={step > 0 ? 'on' : 'back'} aria-disabled={can ? undefined : true} onClick={() => go(step)}>{say(word)}</button>;
  /* From the month, back is to what WAKA was saying. */
  const leave = open ? () => shut('button') : onBack;
  useNativeBack(leave, gesture);
  const waits = sought !== null || !open && (seeks || state === 'reading' && at === 0 || !thoughts.length && state === 'none');

  return <div className="waka-page">
    <DialogSurface className="waka-over waka-over--line waka-over--past" motion="modal" modal={false} focusFirst={false} escapeLeavesAsModal={false}
      aria-label={say('pastTitle')} data-way-out="past" data-by-date={open ? '' : undefined} data-from-date={came && !open ? '' : undefined} onClose={leave}>
      <h2 className="waka-line-title">{say('pastTitle')}</h2>
      <div className="waka-past" ref={scroller} onScroll={below} tabIndex={0} role="group" aria-label={say('pastTitle')}>
        {state === 'failed' ? <p className="waka-past-says" role="status">{say(thoughts.length ? 'worldCouldntLoadRest' : 'worldDaysFail')}<button type="button" className="waka-line-aside" onClick={older}>{say('worldRetry')}</button></p>
          : waits ? <p className="waka-past-says" role="status"><span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span><span className="sr-only">{say('worldSourceChecking')}</span></p> : null}
        {open ? <ThoughtMonth days={days} month={month!} said={sought ?? one?.id ?? null} locale={locale} onMonth={setMonth} onDay={onDay} />
        : one ? <div className="waka-past-stage" ref={stage}>
          {before ? <button key={before.id} type="button" className="waka-past-before" data-part="before" data-before={before.id} onClick={() => go(-1)}>
            <span className="waka-line-day">{day(before.at)}</span><span className="waka-past-was" lang={textLang(before.text)}>{before.text}</span>
          </button> : null}
          {/* Said once when it changes: the thought and its day, then what was saved. */}
          <div className="waka-past-says-it" aria-live="polite" aria-atomic="true">
            <div key={one.id} className="jar-char-bubble-body waka-ground-bubble waka-past-bubble" data-part="bubble" data-now={one === stands ? '' : undefined}>
              <button type="button" className="waka-past-thought" data-part="words" data-thought={one.id} onClick={() => onOpen(one)}>
                <span className="jar-char-bubble-of">{one === stands ? say('pastNow') : before && dayOf(before) === dayOf(one) ? say('pastSameDay') : day(one.at)}{mark}</span>
                <span className="waka-past-said jar-char-bubble-reading" lang={textLang(one.text)}>{one.text}</span>
              </button>
              {as ? <span className="waka-felt" data-felt={felt!.kind}><Face of={as.face} label={formatMessage(locale, 'feelYours', { word: say(as.word) })} /><small aria-hidden="true">{say(as.word)}</small></span> : null}
            </div>
            {fell.length ? <ul key={`${one.id}:fell`} className="waka-past-moved" data-of={fell.length} aria-label={say('pastBetween')}>{fell.map(save => <li key={save.id} data-part="fell" data-picture={save.photoId ?? undefined}>
              <button type="button" className="waka-past-save" data-ground-save={save.id} data-photo={save.photoId ? '' : undefined} onClick={() => onSave(save.id)}>
                {save.photoId ? <SavedPhoto small id={save.photoId} className="waka-line-photo" instead={save.words || say('worldSavePreviewPhoto')} /> : null}
                {save.words && !save.photoId ? <SaveWords text={save.words} /> : <span className="sr-only">{save.words || photoSpoken(locale, save.savedAt)}</span>}
                <span className="waka-line-day"><span>{save.savedAt ? day(save.savedAt) : null}{save.talk ? <> · <span lang={textLang(save.talk)}>{save.talk}</span></> : null}</span></span>
              </button></li>)}</ul> : null}
          </div>
        </div> : null}
      </div>
      {one ? <div className="waka-past-who">
        <div ref={place} className="waka-past-waka"><Companion size={CREATURE_PRESENT} handle={body} look={looksUp || open ? UP : null} flareKey={lit} /></div>
        <span className="waka-past-lights" aria-hidden="true"><span style={{ '--along': `${-middle}px` } as CSSProperties}>{lights.map((light, index) => Math.abs(light.x - (lights[at]?.x ?? 0)) > REACH ? null
          : <i key={light.id} data-on={index === at ? '' : undefined} style={{ left: light.x, opacity: index === at ? 1 : 0.42 * (1 - Math.max(0, Math.abs(light.x - lights[at]!.x) - REACH / 2) / REACH * 1.6) }} />)}</span></span>
        <div className="waka-past-ways">{way('pastBefore', -1, at > 0 || more || Boolean(beside(-1)))}{many ? <button ref={byDate} type="button" className="waka-line-ask" onClick={() => { stop.current(); setLooksUp(false); setMonth(monthOf(one.at)); }}>{say('pastByDate')}</button> : null}{way('pastThen', 1, Boolean(next || beside(1)))}</div>
      </div> : null}
      {/* The next picture is here before it falls: an empty card would land. */}
      <div className="waka-past-ahead" aria-hidden="true">{moved(next).map(save => save.photoId ? <span key={save.photoId} data-ahead={save.photoId}><SavedPhoto small id={save.photoId} /></span> : null)}</div>
      <ChatBar locale={locale} onBack={leave} className="chat-list-bar" action={onShare && !open && one?.mayShare && (more || saidBefore(thoughts, one).length > 0) ? <span className="waka-line-marks">
        <button type="button" className="waka-home-bar-round waka-line-share waka-says-word" onClick={() => onShare(one)}><span>{say('worldShare')}</span></button></span> : undefined} />
    </DialogSurface>
  </div>;
}
