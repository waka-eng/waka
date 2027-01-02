import { useLayoutEffect, useRef, useState } from 'react';

import { addInspirationReflection } from '../lib/api/inspirations';
import { t, type SupportedLocale } from '../lib/locales';
import type { ProfileStorageScope } from '../lib/profile-storage';
import { keepTyped, readTyped, wordsWent } from '../lib/typed-answers';
import { BubbleActs } from './UnderWaka';

/** One optional personal reflection on an existing saved inspiration.
 * The draft belongs to that note and owner; Cancel simply closes it. */
export function PastReflection({ id, scope, locale, onSaved }: {
  id: string; scope: ProfileStorageScope; locale: SupportedLocale; onSaved: () => void;
}) {
  const about = `pastReflection:${id}`;
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState(() => readTyped(scope, about)?.text ?? '');
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const active = useRef(false), flight = useRef(false);
  useLayoutEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const change = (text: string) => {
    setWords(text); setFailed(false);
    keepTyped(scope, about, { text });
  };
  const save = async () => {
    const answer = words.trim();
    if (!answer || flight.current) return;
    flight.current = true; setBusy(true); setFailed(false);
    const previous = readTyped(scope, about);
    const requestId = previous?.as ?? crypto.randomUUID();
    keepTyped(scope, about, { text: words, as: requestId });
    try {
      await addInspirationReflection(id, { question: t(locale, 'worldPastInspirationPrompt'), answer }, { profile: scope.profileId, requestId });
      wordsWent(scope, about, answer);
      if (active.current) { setWords(''); setOpen(false); onSaved(); }
    } catch { if (active.current) setFailed(true); }
    finally { flight.current = false; if (active.current) setBusy(false); }
  };
  return <BubbleActs className={open ? 'waka-past-reflection-acts' : ''}>
    {open ? <form className="waka-past-reflection" onSubmit={event => { event.preventDefault(); void save(); }}>
      <textarea className="waka-bl-reflection-field" rows={2} maxLength={4000} value={words} disabled={busy}
        aria-label={t(locale, 'worldPastAddThought')} placeholder={t(locale, 'worldPastAddThought')} onChange={event => change(event.target.value)} />
      {failed ? <span role="alert" className="waka-past-reflection-error">{t(locale, 'listSaveError')}</span> : null}
      <span className="waka-past-reflection-buttons">
        <button type="submit" className="jar-char-bubble-act" disabled={busy || !words.trim()}>{t(locale, busy ? 'listSavingItem' : 'listSaveItem')}</button>
        <button type="button" className="jar-char-bubble-act jar-char-bubble-act--quiet" disabled={busy} onClick={() => setOpen(false)}>{t(locale, 'listAddLineCancel')}</button>
      </span>
    </form> : <button type="button" className="jar-char-bubble-act jar-char-bubble-act--quiet" onClick={() => setOpen(true)}>{t(locale, 'worldPastAddThought')}</button>}
  </BubbleActs>;
}
