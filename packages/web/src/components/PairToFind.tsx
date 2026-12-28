/**
 * ═══ WHICH ONE DOES THIS GO WITH? (founder, 2026-12-28) ═══════════════════
 *
 * "make humans smarter is my ultimate goal"; "the most frictionless and
 * beautiful and exciting and gamified experience possible". WAKA knows which
 * earlier save one of theirs belongs with, and why. It has always said so.
 * Here it asks first, so they remember their own things and see the link
 * themselves a beat before it is said: that beat is the whole of the game.
 *
 * NOTHING IS SCORED. There is no right, no wrong and no count. Their pick is
 * answered by the light under their finger; then the one WAKA had moves to
 * the save's side and the two become the pair a save makes (`SavesMeet`): the
 * words they share light and one light crosses. What it says is only which one
 * it had, and why. The end is their own next question.
 *
 * WHAT MOVES, AND WHY. Two cards move because they belong together, once,
 * after a press. The third goes. Come back to it and it stands as it was
 * left, with nothing moving. With reduced motion the pair is simply there.
 *
 * NO NEW CARD: these are the cards every line's saves are (`LineSave`).
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import type { CloseSave } from '../lib/api';
import { feel } from '../lib/haptics';
import { t, type SupportedLocale } from '../lib/locales';
import { DUR, prefersStillness, scriptEasing } from '../lib/motion';
import { pairSides, type PairGame } from '../lib/pair-to-find';
import { textLang } from '../lib/text-lang';
import { useClearBelow, type MakeWay } from '../lib/use-line-open';
import { BreathWords } from './BreathWords';
import { LineSave, LineSavesCaption } from './GroundSaves';
import { SavesMeet } from './SavesMeet';

/** The press is seen, and the one that does not stay has gone. Their own pick,
    when it is that one, keeps its light a moment longer before it goes. */
const leaveMs = (stays: boolean) => stays ? DUR.focus : DUR.spring;

/** How long what goes takes to go (`claims.css`). */
const LETTING_GO_MS = 200;

type Place = { left: number; top: number; width: number; height: number };
/** Where a card stands under the bubble, whatever the bubble is doing. */
const placeOf = (card: HTMLElement, under: HTMLElement): Place => {
  const at = card.getBoundingClientRect(), from = under.getBoundingClientRect();
  return { left: at.left - from.left, top: at.top - from.top, width: at.width, height: at.height };
};

export function PairToFind({ game, onPick, onAway, locale, makeWay, onOpen, onChat, chatDisabled, onAskFriend }: {
  game: PairGame; onPick: (id: string) => void; locale: SupportedLocale; makeWay?: MakeWay;
  /** Pressed beside it, or Escape: back to the first line, as an opened line shuts. */
  onAway: () => void;
  onOpen: (id: string) => void;
  /** Their next question, pressed: a chat that opens on what was just said. */
  onChat?: (ask: string) => void; chatDisabled?: boolean;
  /** The two of them, handed to a friend as a question (`PairShare`). */
  onAskFriend?: (saves: [CloseSave, CloseSave]) => void;
}): JSX.Element {
  const { pair, picked } = game, joined = pair.pair.save;
  const caption = useId(), question = useId();
  const bubble = useRef<HTMLSpanElement>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  /** Where the two stood when the third had gone. */
  const stood = useRef<{ own: Place; joined: Place; bubble: { width: number; height: number } } | null>(null);
  const [moved, setMoved] = useState(false);
  useClearBelow(bubble, true, makeWay, true);
  /* THE WAY BACK IS WHERE EVERY OPENED LINE HAS IT (`useLineOpen`): with long
     words the creature and its dots make room and are out of sight. */
  const away = useRef(onAway); away.current = onAway;
  useEffect(() => {
    const covered = () => document.querySelector('.waka-over--note') !== null;
    const press = (event: PointerEvent) => {
      const at = event.target;
      if (!(at instanceof Element) || covered() || bubble.current?.contains(at) || at.closest('button, a, input, textarea, [role="dialog"]')) return;
      away.current();
    };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented && !covered()) away.current(); };
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', press, true); document.removeEventListener('keydown', key); };
  }, []);
  const met = picked !== null && leaving === null;

  /* One press is the pick, whatever a second finger does in the same moment. */
  const pressed = useRef(picked !== null);
  const press = (id: string) => {
    if (pressed.current) return;
    pressed.current = true;
    void feel('light');
    if (!prefersStillness()) setLeaving(id);
    setMoved(true);
    onPick(id);
  };
  useEffect(() => {
    if (!leaving) return undefined;
    const timer = window.setTimeout(() => {
      const inside = bubble.current, under = inside?.querySelector<HTMLElement>('.waka-line-saves');
      const own = under?.querySelector<HTMLElement>('.waka-pair-own'), card = under?.querySelector<HTMLElement>(`[data-ground-save="${joined.id}"]`);
      stood.current = inside && under && own && card ? { own: placeOf(own, under), joined: placeOf(card, under), bubble: { width: inside.offsetWidth, height: inside.offsetHeight } } : null;
      setLeaving(null);
    }, leaveMs(leaving === joined.id));
    return () => window.clearTimeout(timer);
  }, [leaving, joined.id]);
  useLayoutEffect(() => {
    if (!met || !moved) return;
    const inside = bubble.current, from = stood.current;
    stood.current = null;
    if (inside && from) comeTogether(inside, from);
    /* The button they pressed is gone: the reader and the keyboard go on from
       the card that took its place. */
    if (document.activeElement === document.body || document.activeElement === null)
      inside?.querySelector<HTMLElement>('.waka-line-save--earlier')?.focus({ preventScroll: true });
  }, [met, moved]);

  const asks = pair.asks?.[0], said = t(locale, picked === joined.id ? 'pairSame' : 'pairMine');
  return <div className="jar-char-bubble" data-jar-chrome="1" data-jar-interactive="1">
    <span ref={bubble} className="jar-char-bubble-body">
      <span id={question} className="jar-char-bubble-reading waka-pair-says" role="status" data-leaving={leaving ? '' : undefined}
        style={leaving ? { transitionDelay: `${leaveMs(leaving === joined.id) - LETTING_GO_MS}ms` } : undefined}>
        {met ? <><span key="said">{said} </span><span key="why" lang={textLang(pair.pair.why)}>{pair.pair.why}</span></> : <BreathWords text={t(locale, 'pairAsk')} />}
      </span>
      {/* TWO WAYS ON, ONE UNDER THE OTHER: ask WAKA, or ask a friend. */}
      {met && ((asks && onChat) || onAskFriend) ? <span className="jar-char-bubble-acts waka-pair-acts">
        {asks && onChat ? <button type="button" className="jar-char-bubble-act" data-invites="chat" lang={textLang(asks)} disabled={chatDisabled} onClick={() => onChat(asks)}>{asks}</button> : null}
        {onAskFriend ? <button type="button" className="jar-char-bubble-act" onClick={() => onAskFriend([pair.own, joined])}>{t(locale, 'pairAskFriend')}</button> : null}
      </span> : null}
      {met ? <SavesMeet own={pair.own} link={joined} found={moved ? 'now' : 'before'} locale={locale} onOpen={onOpen} onOpenOwn={onOpen} />
        : <span className="waka-line-saves waka-pair-pick">
          <LineSavesCaption id={caption} locale={locale} />
          <span role="group" aria-labelledby={caption} className="waka-pair-one"><LineSave save={pair.own} locale={locale} still className=" waka-pair-own" /></span>
          <span role="group" aria-labelledby={question} className="waka-line-saves-row">
            {pairSides(pair).map(save => <LineSave key={save.id} save={{ id: save.id, words: save.words, photoId: save.photoId }} locale={locale} onOpen={press}
              className={leaving ? `${save.id === leaving ? ' waka-pair-picked' : ''}${save.id === joined.id ? '' : ' waka-pair-goes'}` : ''} />)}
          </span>
        </span>}
    </span>
  </div>;
}

/** The two cards travel from where they stood to each other's side, and the
    bubble grows to what it now says; its words come once it has. */
function comeTogether(inside: HTMLElement, from: { own: Place; joined: Place; bubble: { width: number; height: number } }): void {
  if (typeof inside.animate !== 'function') return;
  const under = inside.querySelector<HTMLElement>('.waka-line-saves'), own = under?.querySelector<HTMLElement>('.waka-line-save:not(.waka-line-save--earlier)'), joined = under?.querySelector<HTMLElement>('.waka-line-save--earlier');
  if (!under || !own || !joined) return;
  const timing = { duration: DUR.spring, easing: scriptEasing('settle'), fill: 'backwards' as const };
  const travel = (card: HTMLElement, was: Place) => {
    const now = placeOf(card, under);
    card.animate([{ transform: `translate(${was.left - now.left}px, ${was.top - now.top}px)`, width: `${was.width}px`, height: `${was.height}px` },
      { transform: 'none', width: `${now.width}px`, height: `${now.height}px` }], timing);
    return now;
  };
  travel(joined, from.joined);
  /* It was lit as the one being asked about; now it is one of two. */
  own.animate([{ background: 'color-mix(in srgb, var(--ink) 20%, var(--bg))' }, {}], timing);
  const now = travel(own, from.own), words = own.querySelector<HTMLElement>('.jar-char-bubble-close-to-words');
  /* ITS WORDS ARE NEVER SEEN BREAKING ANEW: they go as they stood, and come
     back as they will stand, while the card narrows under them. */
  if (words) {
    const edge = own.clientWidth - words.offsetWidth, wide = `${from.own.width - edge}px`, narrow = `${now.width - edge}px`;
    words.animate([{ width: wide, opacity: 1, flex: 'none' }, { width: wide, opacity: 0, flex: 'none', offset: 0.35 }, { width: narrow, opacity: 0, flex: 'none', offset: 0.36 }, { width: narrow, opacity: 1, flex: 'none' }], timing);
  }
  const size = { width: inside.offsetWidth, height: inside.offsetHeight };
  /* What it says is broken into lines once, for the size it ends at. */
  const says = inside.querySelector<HTMLElement>('.waka-pair-says'), measure = says ? `${says.offsetWidth}px` : '';
  says?.animate([{ width: measure, flex: 'none' }, { width: measure, flex: 'none' }], timing);
  /* The creature is told where it all ends, not every height on the way. */
  inside.dataset.tall = String(Math.ceil(under.offsetTop + under.offsetHeight));
  const growing = inside.animate([{ boxSizing: 'border-box', width: `${from.bubble.width}px`, height: `${from.bubble.height}px` }, { boxSizing: 'border-box', width: `${size.width}px`, height: `${size.height}px` }], timing);
  growing.onfinish = growing.oncancel = () => { delete inside.dataset.tall; };
}
