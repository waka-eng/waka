/**
 * THE QUESTION BEFORE ANYTHING GOES TO AN AI COMPANY (`lib/ai-yes.ts`). It says what goes,
 * to whom by name, and what still works after a no. Both answers are equally easy to
 * press, and "<" or Escape is a no. The words are a draft until the founder has read them.
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { asksWith } from '../lib/ai-yes';
import { readStoredLocale, t, type MessageKey } from '../lib/locales';
import { DialogSurface } from './DialogSurface';
import { useNativeBack } from './SurfaceHeader';

const LegalArticle = lazy(() => import('../pages/LegalDocument').then((page) => ({ default: page.LegalArticle })));

export function AiAsk() {
  const [answer, setAnswer] = useState<null | ((yes: boolean) => void)>(null);
  useEffect(() => asksWith(() => new Promise<boolean>((done) => setAnswer(() => (yes: boolean) => { setAnswer(null); done(yes); }))), []);
  return answer ? <Question onAnswer={answer} /> : null;
}

function Question({ onAnswer }: { onAnswer: (yes: boolean) => void }) {
  const locale = readStoredLocale(), say = (key: MessageKey) => t(locale, key);
  const [policy, setPolicy] = useState(false);
  useNativeBack(() => (policy ? setPolicy(false) : onAnswer(false)), null);
  return <div className="waka-page waka-ai-ask" lang={locale}>
    <DialogSurface className="waka-over waka-over--line" focusFirst={false} escapeLeavesAsModal={false} aria-label={say('aiAskTitle')} onClose={() => onAnswer(false)}>
      <h2 className="waka-line-title">{say('aiAskTitle')}</h2>
      <div className="waka-ai-ask-words" tabIndex={0} role="group" aria-label={say('aiAskTitle')}>
        <p>{say('aiAskWhat')}</p>
        <p>{say('aiAskWho')}</p>
        <p>{say('aiAskNo')}</p>
        <button type="button" className="waka-over-clear" aria-expanded={policy} onClick={() => setPolicy((was) => !was)}>{say('legalPrivacyLink')}</button>
        {policy ? <Suspense fallback={null}><LegalArticle kind="privacy" onOpen={() => undefined} /></Suspense> : null}
      </div>
      <div className="waka-line-asks">
        <button type="button" className="waka-line-ask" data-ai="yes" onClick={() => onAnswer(true)}>{say('aiAskYes')}</button>
        <button type="button" className="waka-line-ask" data-ai="no" onClick={() => onAnswer(false)}>{say('aiAskNotNow')}</button>
      </div>
    </DialogSurface>
  </div>;
}
