/**
 * THE WEEK'S READING, ON HOME, ONCE, THE FIRST DAY BACK (2026-12-29). It lived only on a
 * page of the program, which nobody opens again from their own desk, so the one sentence
 * about their week was met by whoever happened to press for it in the hall.
 *
 * The same line and the same three answers as there (`WeekLine`). Where none was written,
 * home offers one, and it is written only by their press, as it is there.
 */
import { useEffect, useRef, useState } from 'react';

import { useAgainByItself, usePressesGo } from '../lib/again-by-itself';
import { answerWeekReading, askWeekReading, readWeekReading } from '../lib/api/cohorts';
import type { Brought } from '../lib/brought-back';
import { t, type SupportedLocale } from '../lib/locales';
import { BreathWords } from './BreathWords';
import { BubbleActs } from './UnderWaka';
import { WeekLine } from './WeekLine';
import { WorkingLights } from './WorkingLights';

const LOOK_MS = 3_000, LOOKS = 20;

export function WeekBack({ brought, profileId, locale, onOver }: { brought: Brought; profileId: string; locale: SupportedLocale; onOver: () => void }): JSX.Element {
  const { back, read, close } = brought, groupId = back.groupId!, reading = back.reading ?? null;
  const [asked, setAsked] = useState<'no' | 'waits' | 'late'>('no');
  const live = useRef(true), answers = usePressesGo();
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const look = async () => { const found = await readWeekReading(groupId); if (found && live.current) { setAsked('no'); read(found); } return Boolean(found); };
  /* One that took longer than the minute still comes, as it does on its own page. */
  useAgainByItself(asked === 'late', look);
  const ask = async () => {
    setAsked('waits');
    try {
      const { outcome, reading: there } = await askWeekReading(groupId);
      if (!live.current) return;
      if (there) { setAsked('no'); read(there); return; }
      if (outcome === 'asked') for (let turn = 0; turn < LOOKS; turn += 1) {
        await new Promise(done => setTimeout(done, LOOK_MS));
        if (!live.current || await look().catch(() => false)) return;
      }
    } catch { /* said below: it was pressed, so it answers */ }
    if (live.current) setAsked('late');
  };
  return <div className="jar-char-bubble" data-back="week" data-jar-chrome="1" data-jar-interactive="1">
    <span className="jar-char-bubble-body" aria-busy={asked === 'waits'}>
      {reading ? <WeekLine onHome kind="week" said={{ ...reading, saves: [] }} locale={locale} trouble={answers.said('week')}
        onAnswer={(verdict, novelty) => void answers.go('week', async () => { const next = await answerWeekReading(groupId, reading.id, verdict, novelty, profileId); if (next && live.current) read(next); })} />
        : <>
            {asked === 'late' ? null : <span className="jar-char-bubble-of">{t(locale, 'kindAsks')}</span>}
            <span className="jar-char-bubble-reading" role="status"><BreathWords key={asked === 'late' ? 'late' : 'ask'} text={t(locale, asked === 'late' ? 'backWeekLater' : 'backWeekHomeAsk')} /></span>
            {/* The lights stand where the press was: nothing else moves. */}
            {asked === 'waits' ? <BubbleActs className="jar-pick-wait" role="status"><WorkingLights words={t(locale, 'backWeekReading')} /></BubbleActs> : null}
            {asked !== 'no' ? null : <BubbleActs>
              <button type="button" className="jar-char-bubble-act" data-answer="read" onClick={() => void ask()}>{t(locale, 'backWeekHomeYes')}</button>
              <button type="button" className="jar-char-bubble-act jar-char-bubble-act--quiet" data-answer="passed" onClick={() => { close(); onOver(); }}>{t(locale, 'backEveningNone')}</button>
            </BubbleActs>}
          </>}
    </span>
  </div>;
}
