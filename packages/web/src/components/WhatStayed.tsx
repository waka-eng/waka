/**
 * ═══ WHICH WANTS STAYED (goal `end-the-geography-of-ambition`; 2026-12-29) ═══
 *
 * On the last evening they picked one thing of that week for an evening at home. Three
 * weeks on WAKA says it back, once, and asks what became of it. One press.
 *
 * NO ANSWER IS THE GOOD ONE. The three stand alike, "gone quiet" is let go kindly and
 * loses nothing, and the week was enough without it.
 *
 * ASKED ONLY OF SOMETHING THAT GAVE THEM SOMETHING TO DO (2026-12-30, `meansToDo`).
 *
 * An answer in words is an outline under WAKA, as every answer is (`UnderWaka`), and is
 * taken back the way the evening's pick is: choose again.
 *
 * The same three for somebody in no program (`alone`), which the server has off.
 */
import { useRef, useState } from 'react';

import type { Feeling } from '../character/gesture';
import type { BroughtAnswer } from '../lib/api/brought-back';
import { plainlyBack, type Brought } from '../lib/brought-back';
import { feel } from '../lib/haptics';
import { t, type MessageKey, type SupportedLocale } from '../lib/locales';
import { sendToOne } from '../lib/send-to-one';
import { dateWords } from '../lib/words';
import { wakaFeels } from '../lib/waka-feels';
import { BreathWords } from './BreathWords';
import { OwnSave } from './GroundSaves';
import { BubbleActs } from './UnderWaka';

type Press = Extract<BroughtAnswer, 'did' | 'still' | 'gone_quiet'>;
const PRESSES: Record<Press, { word: MessageKey; said: MessageKey; body: Feeling }> = {
  did: { word: 'stayedDid', said: 'stayedDidSaid', body: 'me' },
  still: { word: 'stayedStill', said: 'stayedStillSaid', body: 'try' },
  gone_quiet: { word: 'stayedQuiet', said: 'stayedQuietSaid', body: 'later' },
};
const AGAIN_MS = 450;
const ORDER = ['did', 'still', 'gone_quiet'] as const;

export function WhatStayed({ brought, locale, onNew }: { brought: Brought; locale: SupportedLocale; /** The bar's own page for something new. */ onNew: () => void }): JSX.Element {
  const { back, item, last, lost, press, takeBack } = brought, alone = back.kind === 'alone';
  const at = useRef(0);
  const [sent, setSent] = useState<'sent' | 'copied' | null>(null);
  const felt = last?.answer ? PRESSES[last.answer as Press] : null;
  const stayed = back.items.find(row => row.answer === 'still' || row.answer === 'did') ?? null;
  /* What comes next stands under the same finger: a second tap is no answer to it. The row that
     took the place of the one they pressed takes the keyboard too. */
  const does = (run: () => void) => () => {
    if (Date.now() - at.current < AGAIN_MS) return;
    at.current = Date.now(); run();
    requestAnimationFrame(() => { if (document.activeElement === document.body) document.querySelector<HTMLElement>('[data-back-acts] button')?.focus({ preventScroll: true }); });
  };
  const send = async (words: string) => { const went = await sendToOne(words); if (went !== 'left') setSent(went); };
  const row = (acts: Array<{ id: string; label: MessageKey; run: () => void; quiet?: boolean }>) => <BubbleActs data-back-acts={back.kind}>
    {acts.map(act => <button key={act.id} type="button" className={`jar-char-bubble-act${act.quiet ? ' jar-char-bubble-act--quiet' : ''}`} data-answer={act.id} onClick={does(act.run)}>{t(locale, act.label)}</button>)}</BubbleActs>;
  const says = (key: MessageKey) => <span className="jar-char-bubble-all">
    {lost ? <span className="jar-char-bubble-of" role="alert">{t(locale, 'worldReviewAnswerFailed')}</span> : null}
    <span className="jar-char-bubble-reading" role="status"><BreathWords key={`${item?.id ?? ''}${key}`} text={t(locale, key)} /></span>
  </span>;
  const change = { id: 'change', label: 'backEveningChange' as const, quiet: true, run: () => { setSent(null); takeBack(); } };
  /* The label says what kind of thing it is: asked, or theirs from that week. An answer to them has none. */
  const kind = item ? 'kindAsks' as const : alone ? null : stayed ? 'stayedLabel' as const : felt?.said ?? null;

  /* Nothing to have tried: it is theirs, and it has come to mind. What they feel at it stands under WAKA, as for any memo. */
  if (plainlyBack(brought) && item) return <div className="jar-char-bubble" data-back={back.kind} data-jar-chrome="1" data-jar-interactive="1">
    <span className="jar-char-bubble-body"><span className="jar-char-bubble-of">{t(locale, 'worldPastInspirationAsk')}{Number.isFinite(Date.parse(item.savedAt)) ? ` · ${dateWords(Date.parse(item.savedAt), Date.now(), locale)}` : ''}</span><OwnSave save={{ words: item.words, photoId: null, savedAt: item.savedAt }} locale={locale} /></span>
  </div>;

  return <div className="jar-char-bubble" data-back={back.kind} data-jar-chrome="1" data-jar-interactive="1">
    <span className="jar-char-bubble-body">
      {kind ? <span className="jar-char-bubble-of">{t(locale, kind)}</span> : null}
      {item ? <>
        <OwnSave save={{ words: item.words, photoId: null, savedAt: item.savedAt }} locale={locale} />
        {says(alone ? 'stayedAlone' : 'stayedAsk')}
        {row(ORDER.map(id => ({ id, label: PRESSES[id].word, run: () => { wakaFeels(PRESSES[id].body); void feel('light'); press(item, id); } })))}
      </> : stayed ? <>
        <OwnSave save={{ words: stayed.words, photoId: null, savedAt: stayed.savedAt }} locale={locale} />
        {says(sent ? sent === 'copied' ? 'backCopied' : 'backSent' : alone ? PRESSES[stayed.answer as Press].said : 'stayedEnd')}
        {row(sent ? [change] : [{ id: 'send', label: 'backSend', run: () => void send(stayed.words) }, change])}
      </> : <>
        {says(alone ? 'stayedQuietSaid' : 'stayedNone')}
        {row([{ id: 'new', label: 'worldBarKeepThought', run: onNew }, change])}
      </>}
    </span>
  </div>;
}
