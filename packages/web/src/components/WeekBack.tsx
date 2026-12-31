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
import { answerWeekReading, askWeekReading, readAskedWeek } from '../lib/api/cohorts';
import type { Brought } from '../lib/brought-back';
import { formatMessage, t, type SupportedLocale } from '../lib/locales';
import { BreathWords } from './BreathWords';
import { BubbleActs } from './UnderWaka';
import { WeekLine } from './WeekLine';
import { WorkingLights } from './WorkingLights';

const LOOK_MS = 3_000, LOOKS = 20;

export function WeekBack({ brought, profileId, locale, onOver }: { brought: Brought; profileId: string; locale: SupportedLocale; onOver: () => void }): JSX.Element {
  const { back, read, close } = brought, groupId = back.groupId!, reading = back.reading ?? null;
  const [asked, setAsked] = useState<'no' | 'waits' | 'still' | 'nothing' | 'late'>('no');
  const live = useRef(true), answers = usePressesGo();
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  /* True once it is over: the reading is here, or it is heard that there was nothing to say. */
  const look = async () => {
    const { reading: found, writing } = await readAskedWeek(groupId);
    if (live.current && found) { setAsked('no'); read(found); } else if (live.current && writing === false) setAsked('nothing');
    return Boolean(found) || writing === false;
  };
  /* One that took longer than the minute still comes, as it does on its own page. */
  useAgainByItself(asked === 'still', look);
  const ask = async () => {
    setAsked('waits');
    try {
      const { outcome, reading: there } = await askWeekReading(groupId);
      if (!live.current) return;
      if (there) { setAsked('no'); read(there); return; }
      if (outcome === 'asked') {
        for (let turn = 0; turn < LOOKS; turn += 1) {
          await new Promise(done => setTimeout(done, LOOK_MS));
          if (!live.current || await look().catch(() => false)) return;
        }
        if (live.current) setAsked('still');
        return;
      }
    } catch { /* said below: it was pressed, so it answers */ }
    if (live.current) setAsked('late');
  };
  const said = asked === 'still' ? 'backWeekStill' : asked === 'nothing' ? 'backWeekNothing' : asked === 'late' ? 'backWeekLater' : null;
  return <div className="jar-char-bubble" data-back="week" data-jar-chrome="1" data-jar-interactive="1">
    <span className="jar-char-bubble-body" aria-busy={asked === 'waits'}>
      {reading ? <WeekLine onHome kind="week" said={{ ...reading, saves: [] }} locale={locale} trouble={answers.said('week')}
        onAnswer={(verdict, novelty) => void answers.go('week', async () => { const next = await answerWeekReading(groupId, reading.id, verdict, novelty, profileId); if (next && live.current) read(next); })} />
        : <>
            {said ? null : <span className="jar-char-bubble-of">{t(locale, 'kindAsks')}</span>}
            <span className="jar-char-bubble-reading" role="status"><BreathWords key={said ?? 'ask'} text={said || !back.program ? t(locale, said ?? 'backWeekHomeAsk') : formatMessage(locale, 'backWeekOfAsk', { program: back.program })} /></span>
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
