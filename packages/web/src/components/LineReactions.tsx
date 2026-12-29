import { useLayoutEffect, useRef } from 'react';

import { formatMessage, t, type MessageKey, type SupportedLocale } from '../lib/locales';
import { LINE_REACTIONS, type LineReactionKind } from '../lib/line-reactions';

/**
 * ═══ ONE PRESS SAYS WHAT THEY FELT (founder, 2026-12-29: "user should be able to react
 * to these top of minds"; "i want them to be able to react via emoji somehow"; "so
 * reacting is so easy") ═══
 *
 * Five stand under WAKA, where there was only dark: no menu, no second press. Pressed,
 * it goes to the corner of what WAKA says, WAKA's body answers and says what it will do,
 * and the corner is the way to take it back. Where there is no room under WAKA the same
 * five are behind a mark at the start of the thought's own row.
 *
 * THE PHONE'S OWN EMOJI, as text: nothing drawn, nothing loaded. Its name is what is
 * kept and what is read aloud (`lib/line-reactions`).
 */
export const FELT: Record<LineReactionKind, { emoji: string; word: MessageKey; says: MessageKey }> = {
  moved: { emoji: '💓', word: 'feelMoved', says: 'feelMovedSays' },
  me: { emoji: '😳', word: 'feelMe', says: 'feelMeSays' },
  try: { emoji: '🔥', word: 'feelTry', says: 'feelTrySays' },
  think: { emoji: '🤔', word: 'feelThink', says: 'feelThinkSays' },
  no: { emoji: '🙅', word: 'feelNo', says: 'feelNoSays' },
};

/** The emoji alone; `label` when nothing beside it says what it is. */
export const Emoji = ({ kind, label }: { kind: LineReactionKind; label?: string }) =>
  <span className="waka-emoji" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>{FELT[kind].emoji}</span>;

/** The five. `words`: named under each, until they have pressed one once. `onFeel`: which, and where it stood. */
export const FeelFive = ({ onFeel, locale, words, className }: { onFeel: (kind: LineReactionKind, from: DOMRect) => void; locale: SupportedLocale; words?: boolean; className: string }) =>
  <span className={`waka-feel ${className}`} role="group" aria-label={t(locale, 'feelGroup')} data-jar-chrome="1" data-jar-interactive="1">
    {LINE_REACTIONS.map(kind => { const word = t(locale, FELT[kind].word);
      return <button key={kind} type="button" className="waka-feel-one" data-feel={kind} aria-label={word} title={word}
        onClick={event => onFeel(kind, event.currentTarget.querySelector('.waka-emoji')!.getBoundingClientRect())}>
        <Emoji kind={kind} />{words ? <small aria-hidden="true">{word}</small> : null}
      </button>; })}
  </span>;

/** A mark on the corner comes from where its face was pressed. */
export function comesFrom(node: HTMLElement, was: DOMRect): void {
  if (typeof node.animate !== 'function' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const is = node.querySelector('.waka-emoji')!.getBoundingClientRect();
  node.animate([{ transform: `translate(${was.x + was.width / 2 - is.x - is.width / 2}px, ${was.y + was.height / 2 - is.y - is.height / 2}px)` }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
}

/** What they felt, on the corner of what WAKA says; pressed, it is taken back. `from`: where they pressed it, once. */
export function FeltMark({ kind, locale, from, onTakeBack }: { kind: LineReactionKind; locale: SupportedLocale; from: { current: DOMRect | null }; onTakeBack?: () => void }) {
  const at = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const was = from.current, node = at.current;
    from.current = null;
    if (!was || !node) return;
    /* What they pressed is here now, and so is the keyboard's place. */
    node.focus({ preventScroll: true });
    comesFrom(node, was);
  }, [kind, from]);
  const word = t(locale, FELT[kind].word);
  return <button ref={at} type="button" className="waka-felt" data-felt={kind} disabled={!onTakeBack} aria-label={formatMessage(locale, onTakeBack ? 'feelTakeBack' : 'feelYours', { word })} title={onTakeBack ? t(locale, 'feelRemove') : word} onClick={onTakeBack}><Emoji kind={kind} /></button>;
}
