/**
 * ═══ WHICH WANTS STAYED (goal `end-the-geography-of-ambition`; 2026-12-29) ═══
 *
 * Everything somebody saves in a week like that feels like theirs. Three weeks on, some
 * of it still is, and only they can say which. So a few of their own come back one at a
 * time, one press each, and what stayed is said to them in their own words.
 *
 * NO ANSWER IS THE GOOD ONE. The three stand alike, "gone quiet" is let go kindly and
 * loses nothing, and what none of them stayed is enough too. How many is never said.
 *
 * ONE PRESS, AND THE NEXT ONE IS THERE. What they pressed goes to the corner, as it does
 * for a thought (`LineReactions`), and the corner is the way to take it back.
 *
 * The same three for somebody in no program, over one old inspiration (`alone`).
 */
import { useLayoutEffect, useRef, useState } from 'react';

import type { Flourish } from '../character/flourish';
import type { BroughtAnswer } from '../lib/api/brought-back';
import type { Brought } from '../lib/brought-back';
import { feel } from '../lib/haptics';
import { formatMessage, t, type MessageKey, type SupportedLocale } from '../lib/locales';
import { sendToOne } from '../lib/send-to-one';
import { BreathWords } from './BreathWords';
import { OwnSave } from './GroundSaves';

type Press = Extract<BroughtAnswer, 'did' | 'still' | 'gone_quiet'>;
const PRESSES: Record<Press, { emoji: string; word: MessageKey; said: MessageKey; body: Flourish }> = {
  did: { emoji: '🙌', word: 'stayedDid', said: 'stayedDidSaid', body: 'double' },
  still: { emoji: '💓', word: 'stayedStill', said: 'stayedStillSaid', body: 'pop' },
  gone_quiet: { emoji: '🌙', word: 'stayedQuiet', said: 'stayedQuietSaid', body: 'nod' },
};
const AGAIN_MS = 450;
const ORDER = ['did', 'still', 'gone_quiet'] as const;

export function WhatStayed({ brought, locale, onOver, onNew, onFelt }: { brought: Brought; locale: SupportedLocale; onOver: () => void; /** The bar's own page for something new. */ onNew: () => void; /** WAKA's body answers the press. */ onFelt: (move: Flourish) => void }): JSX.Element {
  const { back, item, last, lost, press, takeBack, close } = brought, alone = back.kind === 'alone';
  const from = useRef<DOMRect | null>(null), body = useRef<HTMLSpanElement>(null);
  const at = useRef(0);
  const [sent, setSent] = useState<'sent' | 'copied' | null>(null);
  const felt = last?.answer ? PRESSES[last.answer as Press] : null;
  /* What stayed: the one that still moves them, or the one they did something about. */
  const stayed = back.items.find(row => row.answer === 'still') ?? back.items.find(row => row.answer === 'did') ?? null;
  const over = () => { close(); onOver(); };
  const send = async (words: string) => { const went = await sendToOne(words); if (went !== 'left') setSent(went); };
  const row = (acts: Array<{ id: string; label: MessageKey; run: () => void }>) => <span className="jar-char-bubble-acts">
    {acts.map((act, at) => <button key={act.id} type="button" className={`jar-char-bubble-act${at ? ' jar-char-bubble-act--quiet' : ''}`} data-answer={act.id} onClick={act.run}>{t(locale, act.label)}</button>)}</span>;
  const says = (key: MessageKey) => <span className="jar-char-bubble-reading" role="status"><BreathWords key={`${item?.id ?? ''}${key}`} text={t(locale, key)} /></span>;
  const done = { id: 'over', label: 'stayedDone' as const, run: over };

  return <div className="jar-char-bubble" data-back={back.kind} data-jar-chrome="1" data-jar-interactive="1">
    <span ref={body} className={`jar-char-bubble-body${item ? ' waka-stayed' : ''}`}>
      {lost ? <span className="jar-char-bubble-of" role="alert">{t(locale, 'worldReviewAnswerFailed')}</span>
        : item && felt ? <span className="jar-char-bubble-of" role="status">{t(locale, felt.said)}</span>
          : !item && stayed && !alone ? <span className="jar-char-bubble-of">{t(locale, 'stayedLabel')}</span> : null}
      {item ? <>
        <OwnSave save={{ words: item.words, photoId: null, savedAt: item.savedAt }} locale={locale} />
        {says(alone ? 'stayedAlone' : !last ? 'stayedAsk' : back.items.filter(one => !one.answer).length === 1 ? 'stayedLast' : 'stayedNext')}
        <span className="jar-char-bubble-acts">
          {ORDER.map(kind => <button key={kind} type="button" className="jar-char-bubble-act" data-answer={kind} onClick={event => {
            /* The next one comes up under the same finger: a second tap is not its answer. */
            if (Date.now() - at.current < AGAIN_MS) return;
            at.current = Date.now();
            from.current = event.currentTarget.querySelector('.waka-emoji')!.getBoundingClientRect();
            onFelt(PRESSES[kind].body); void feel('light'); press(item, kind);
          }}><span className="waka-emoji" aria-hidden="true">{PRESSES[kind].emoji}</span>{t(locale, PRESSES[kind].word)}</button>)}
        </span>
      </> : stayed ? <>
        <OwnSave save={{ words: stayed.words, photoId: null, savedAt: stayed.savedAt }} locale={locale} />
        {says(sent ? sent === 'copied' ? 'backCopied' : 'backSent' : alone ? PRESSES[stayed.answer as Press].said : 'stayedEnd')}
        {row(sent ? [done] : [{ id: 'send', label: 'backSend', run: () => void send(stayed.words) }, done])}
      </> : <>
        {says(alone ? 'stayedQuietSaid' : 'stayedNone')}
        {row([{ id: 'new', label: 'worldBarKeepThought', run: onNew }, done])}
      </>}
      {felt && last ? <Pressed key={`${last.id}${last.answer}`} emoji={felt.emoji} label={formatMessage(locale, 'stayedUndo', { word: t(locale, felt.word) })} from={from} onTakeBack={() => { setSent(null); takeBack(); requestAnimationFrame(() => body.current?.querySelector<HTMLElement>('.jar-char-bubble-act')?.focus({ preventScroll: true })); }} /> : null}
    </span>
  </div>;
}

/** What they just pressed, on the corner; pressed again, it is taken back. It comes from where they pressed it. */
function Pressed({ emoji, label, from, onTakeBack }: { emoji: string; label: string; from: { current: DOMRect | null }; onTakeBack: () => void }) {
  const at = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const was = from.current, node = at.current;
    from.current = null;
    if (!was || !node || typeof node.animate !== 'function' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const is = node.querySelector('.waka-emoji')!.getBoundingClientRect();
    node.animate([{ transform: `translate(${was.x + was.width / 2 - is.x - is.width / 2}px, ${was.y + was.height / 2 - is.y - is.height / 2}px)` }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }, [from]);
  return <button ref={at} type="button" className="waka-felt" data-take-back aria-label={label} title={label} onClick={onTakeBack}><span className="waka-emoji" aria-hidden="true">{emoji}</span></button>;
}
