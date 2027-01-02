/**
 * ═══ NOTHING SAVED, AND NOTHING IN MIND (2026-12-28) ═══
 *
 * The empty home said one sentence ("A screenshot, something someone said:
 * save just one?") and lit the bar. That is right for someone who has a thing
 * in mind. Someone who has not is being asked to choose, and choosing is the
 * hard part. So under the sentence stands one act that chooses for them: a
 * screenshot they took. It opens the ordinary capture picker in that press,
 * with the same notepad, draft and explicit Save as the dock. There is no
 * surprise import or second way to save a single picture.
 *
 * CLOSED WITH NOTHING PICKED, it does not ask the same again. It asks for the
 * other thing everyone has: something they heard today, one word of it, and
 * the act opens the page to write on. Nothing is counted, nothing is owed, and
 * the bar is there all along.
 *
 * REPLACES, in part, 2026-12-27 ("one thing to read: nothing under the
 * sentence, no acts in the bubble"): there is still one sentence. The act is
 * the answer to it, not a second thing to read.
 */
import { BubbleActs } from './UnderWaka';
import { useEffect, useState, type RefObject } from 'react';

import { t, type SupportedLocale } from '../lib/locales';
import { BreathWords } from './BreathWords';

export function FirstAsk({ locale, photos, photoDisabled, onWrite }: {
  locale: SupportedLocale;
  /** The ordinary capture picker shared with the home bar, clicked in the press. */
  photos: RefObject<HTMLInputElement>;
  photoDisabled?: boolean;
  onWrite: () => void;
}): JSX.Element {
  const [closedEmpty, setClosedEmpty] = useState(false);
  useEffect(() => {
    const input = photos.current;
    if (!input) return undefined;
    /* Said by the browser when the picker is closed with nothing chosen. One
       that never says it leaves the first sentence standing. */
    const closed = () => setClosedEmpty(true);
    input.addEventListener('cancel', closed);
    return () => input.removeEventListener('cancel', closed);
  }, [photos]);
  return <>
    <span className="jar-char-bubble-of">{t(locale, 'kindAsks')}</span>
    <span className="jar-char-bubble-reading"><BreathWords key={closedEmpty ? 'heard' : 'ask'} text={t(locale, closedEmpty ? 'worldFirstHeard' : 'worldEmptyAsk')} /></span>
    <BubbleActs>
      <button type="button" className="jar-char-bubble-act" disabled={!closedEmpty && photoDisabled} onClick={() => closedEmpty ? onWrite() : photos.current?.click()}>
        {t(locale, closedEmpty ? 'worldFirstHeardWrite' : 'worldFirstLastScreenshot')}
      </button>
    </BubbleActs>
  </>;
}
