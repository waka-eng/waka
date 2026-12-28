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
 * answered by the light under their finger; then the two go, and the bubble
 * says which one WAKA had, and why. Its one row opens the two of them together
 * on their page (`LinePage`), where the next question and a friend are.
 *
 * ONE TO THINK OF, TWO TO PICK (founder, 2026-12-28, of the pair under the
 * bubble: "디자인이 이상해"). The one being asked about is said in the bubble, in
 * their words, over the question. The two under it are the only cards home
 * draws, because they are what is pressed.
 */
import { useEffect, useId, useRef, useState } from 'react';

import { feel } from '../lib/haptics';
import { t, type SupportedLocale } from '../lib/locales';
import { DUR, prefersStillness } from '../lib/motion';
import { pairSides, type PairGame } from '../lib/pair-to-find';
import { textLang } from '../lib/text-lang';
import { useClearBelow, type MakeWay } from '../lib/clear-below';
import { BreathWords } from './BreathWords';
import { LineSave } from './GroundSaves';
import { BubbleFoot } from './ReadingBubbleText';
import { SavedPhoto } from './SavedPhoto';

/** The press is seen, and the two have gone. */
const LEAVE_MS = DUR.spring;

export function PairToFind({ game, onPick, onAway, locale, makeWay, onTogether }: {
  game: PairGame; onPick: (id: string) => void; locale: SupportedLocale; makeWay?: MakeWay;
  /** Pressed beside it, or Escape: back to the first line. */
  onAway: () => void;
  /** Found, and pressed: the two together, on their page. */
  onTogether: () => void;
}): JSX.Element {
  const { pair, picked } = game, joined = pair.pair.save, own = pair.own;
  const question = useId();
  const bubble = useRef<HTMLSpanElement>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const met = picked !== null && leaving === null;
  useClearBelow(bubble, !met, makeWay);
  /* THE WAY BACK: with long words the creature and its dots make room and are
     out of sight, so a press beside it, or Escape, is the first line again. */
  const away = useRef(onAway); away.current = onAway;
  useEffect(() => {
    const covered = () => document.querySelector('.waka-over') !== null;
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

  /* One press is the pick, whatever a second finger does in the same moment. */
  const pressed = useRef(picked !== null), pressedNow = useRef(false);
  const press = (id: string) => {
    if (pressed.current) return;
    pressed.current = pressedNow.current = true;
    void feel('light');
    if (!prefersStillness()) setLeaving(id);
    onPick(id);
  };
  useEffect(() => {
    if (!leaving) return undefined;
    const timer = window.setTimeout(() => setLeaving(null), LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving]);
  /* The button they pressed is gone: the reader and the keyboard go on from
     the row that took its place. */
  useEffect(() => {
    if (met && pressedNow.current && (document.activeElement === document.body || document.activeElement === null))
      bubble.current?.querySelector<HTMLElement>('.jar-char-bubble-act')?.focus({ preventScroll: true });
  }, [met]);

  return <div className="jar-char-bubble" data-jar-chrome="1" data-jar-interactive="1">
    <span ref={bubble} className="jar-char-bubble-body">
      {met ? null : <span className="waka-pair-own" data-leaving={leaving ? '' : undefined}>
        {own.photoId ? <SavedPhoto id={own.photoId} className="waka-pair-own-photo" /> : null}
        {own.words && !own.photoId ? <span className="waka-pair-own-words" lang={textLang(own.words)}>{own.words}</span> : <span className="sr-only">{own.words || t(locale, 'cohortPhoto')}</span>}
      </span>}
      <span id={question} className="jar-char-bubble-reading waka-pair-says" role="status" data-leaving={leaving ? '' : undefined}>
        {met ? <><span key="said">{t(locale, picked === joined.id ? 'pairSame' : 'pairMine')} </span><span key="why" lang={textLang(pair.pair.why)}>{pair.pair.why}</span></> : <BreathWords text={t(locale, 'pairAsk')} />}
      </span>
      {met ? <BubbleFoot row={{ label: t(locale, 'worldLineTogether'), run: onTogether }} />
        : <span role="group" aria-labelledby={question} className="waka-pair-pick">
          {pairSides(pair).map(save => <LineSave key={save.id} save={{ id: save.id, words: save.words, photoId: save.photoId }} locale={locale} onOpen={press}
            className={leaving ? save.id === leaving ? ' waka-pair-picked' : ' waka-pair-goes' : ''} />)}
        </span>}
    </span>
  </div>;
}
