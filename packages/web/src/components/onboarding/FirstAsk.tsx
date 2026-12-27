/**
 * ═══ THE FIRST ASK: ONE QUESTION, THREE THINGS A PERSON ALREADY HAS ═══════
 *
 * Founder, 2026-12-27: "onboarding도 더 공감되고 이쁘고 좋게 만들 수 있으면
 * 고쳐봐", and of the whole product, "saving inspirations is easy and fun".
 *
 * With nothing saved, home did two things in a row. First it asked for what
 * was saved in other apps (Photos, Files, Not now), before the person had
 * saved one thing here. Then it asked "What's something that recently
 * inspired you?", which a first-year answers with "…nothing?": it asks them
 * to recall, and to decide that what they recall is worthy.
 *
 * So the two asks are ONE bubble, and its foot words are things a person
 * already has, each one press from a first save:
 *
 *   a screenshot      the photo picker (many at once: `bringInImports`,
 *                     the day-one bring-in's own path)
 *   words they heard  the creature asks who said what; the bar takes it
 *   a thought         the creature asks which; the bar takes it
 *
 * Nothing here is saved by the press itself and nothing is sent to a model:
 * a foot word only changes what the creature asks and where the caret is.
 * The bar under it works as it always does, with or without a press. There
 * is no Not now: the bubble blocks nothing, so there is nothing to put off.
 *
 * REPLACES, for a home with nothing saved: "asked once: Photos, Files, Not
 * now" (2026-11-27, flow A), which now waits for the first save; and the
 * question's old words (2026-12-15).
 */
import { useState } from 'react';

import { t, type MessageKey, type SupportedLocale } from '../../lib/locales';
import { BreathWords } from '../BreathWords';

type Door = 'heard' | 'thought';
const LINE: Record<Door, MessageKey> = { heard: 'firstAskHeardLine', thought: 'firstAskThoughtLine' };

export function FirstAsk(props: {
  locale: SupportedLocale;
  /** Opens the photo picker, inside this press. */
  onShot: () => void;
  /** Puts the caret in home's bar, inside this press (a phone raises its
      keyboard only from a person's own gesture). */
  onWrite: () => void;
}): JSX.Element {
  const say = (key: MessageKey) => t(props.locale, key);
  const [door, setDoor] = useState<Door | null>(null);
  const write = (next: Door) => { setDoor(next); props.onWrite(); };
  return (
    <>
      <span className="jar-char-bubble-reading" data-first-ask={door ?? 'open'}>
        <BreathWords text={say(door ? LINE[door] : 'worldEmptyAsk')} />
      </span>
      {/* once a door is taken the question stands alone: the bar is the act */}
      {door ? null : (
        <span className="jar-char-bubble-acts">
          <button type="button" className="jar-char-bubble-act" data-first-door="shot" onClick={props.onShot}>{say('firstAskShot')}</button>
          <button type="button" className="jar-char-bubble-act" data-first-door="heard" onClick={() => write('heard')}>{say('firstAskHeard')}</button>
          <button type="button" className="jar-char-bubble-act" data-first-door="thought" onClick={() => write('thought')}>{say('firstAskThought')}</button>
        </span>
      )}
    </>
  );
}
