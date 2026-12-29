/**
 * ═══ ONE OF THEIR OWN, BROUGHT BACK (goal `end-the-geography-of-ambition`; 2026-12-29) ═══
 *
 * WAKA says their own words back, small, asks one short thing under them, and the answers
 * are the bubble's foot, one press each. The form of every question home asks (the review
 * of an inspiration, "Is this you?"), so nothing here has to be learned.
 *
 * NEVER A REMINDER: it does not say when it was saved, how long it has been, or that
 * nothing was done. Which one, when and how often is the server's (`api/lib/brought-back`).
 */
import { useEffect, useRef, useState } from 'react';

import type { Brought } from '../lib/brought-back';
import { t, type MessageKey, type SupportedLocale } from '../lib/locales';
import { sendToOne } from '../lib/send-to-one';
import { BreathWords } from './BreathWords';
import { OwnSave } from './GroundSaves';

interface Act { label: MessageKey; run: () => void; id: string }

export function BroughtBack({ brought, locale, onOver }: { brought: Brought; locale: SupportedLocale; /** Nothing more to say of it: home goes back to its first line. */ onOver: () => void }): JSX.Element {
  const { back, item, last, lost, press, takeBack, close } = brought;
  const about = item ?? last!, body = useRef<HTMLSpanElement>(null), pressed = useRef(false);
  const [copied, setCopied] = useState(false);
  /* ON THE LAST EVENING THEY PICK, AND WAKA LIFTS NOTHING: none of theirs is up until they ask to see them. */
  const [looks, setLooks] = useState(false), asksFirst = back.kind === 'evening' && !looks && !last;
  /* The button they pressed is gone: the keyboard goes on from the row that took its place. */
  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    if (document.activeElement === document.body || document.activeElement === null) body.current?.querySelector<HTMLElement>('.jar-char-bubble-act')?.focus({ preventScroll: true });
  }, [about.id, about.answer, looks]);
  const does = (run: () => void) => () => { pressed.current = true; run(); };
  const send = async () => {
    const went = await sendToOne(about.words);
    if (went === 'left') return;
    setCopied(went === 'copied');
    if (!about.answer) { pressed.current = true; press(about, 'sent'); }
  };
  const [ask, acts]: [MessageKey, Act[]] = asksFirst
    ? ['backEveningPick', [{ id: 'look', label: 'backEveningLook', run: () => setLooks(true) }, { id: 'over', label: 'backEveningNone', run: () => { close(); onOver(); } }]]
    : back.kind === 'evening'
    ? about.answer === 'picked' ? ['backEveningPicked', [{ id: 'change', label: 'backEveningChange', run: takeBack }]]
      : ['backEveningAsk', [{ id: 'picked', label: 'backEveningThis', run: () => press(about, 'picked') },
        back.items.filter(row => !row.answer).length > 1 ? { id: 'passed', label: 'backEveningOther', run: () => press(about, 'passed') } : { id: 'passed', label: 'backEveningNone', run: () => { press(about, 'passed'); onOver(); } }]]
    : about.answer === 'sent' ? [copied ? 'backCopied' : 'backSent', []]
      : ['backQuietAsk', [{ id: 'sent', label: 'backSend', run: () => void send() }, { id: 'passed', label: 'backNotNow', run: () => { press(about, 'passed'); onOver(); } }]];
  return <div className="jar-char-bubble" data-back={back.kind} data-jar-chrome="1" data-jar-interactive="1">
    <span ref={body} className="jar-char-bubble-body">
      {asksFirst ? null : <OwnSave save={{ words: about.words, photoId: null, savedAt: about.savedAt }} locale={locale} />}
      <span className="jar-char-bubble-reading" role="status"><BreathWords key={ask} text={t(locale, ask)} /></span>
      {lost ? <span className="jar-char-bubble-of" role="alert">{t(locale, 'worldReviewAnswerFailed')}</span> : null}
      {acts.length ? <span className="jar-char-bubble-acts">
        {acts.map((act, at) => <button key={act.id} type="button" className={`jar-char-bubble-act${at ? ' jar-char-bubble-act--quiet' : ''}`} data-answer={act.id} onClick={does(act.run)}>{t(locale, act.label)}</button>)}
      </span> : null}
    </span>
  </div>;
}
