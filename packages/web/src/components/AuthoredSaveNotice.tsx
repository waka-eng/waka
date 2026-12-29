import { useEffect, useState } from 'react';
import type { useAuthoredSave } from '../lib/use-authored-save';
import { t, type SupportedLocale } from '../lib/i18n';
import { WorkingLights } from './WorkingLights';

/** A failed save the bar's own button can send again (`noteBarSave` in `Home.tsx`). */
export const saveRetries = (save: ReturnType<typeof useAuthoredSave>): boolean =>
  Boolean(save.pending) && !save.busy && save.phase !== 'invalid' && save.phase !== 'rejected';

/**
 * IN THE NOTE'S BAR (`inBar`) THE SAVE HAS ONE BUTTON (2026-12-28). The bar
 * said "Saving…" beside a dim Save, and after a failure "Try again" over a
 * Save nothing could press. Under way it is the app's three lights and
 * nothing beside them; failed, this is the sentence alone and the bar's own
 * button is the one that says Try again.
 */
export function AuthoredSaveNotice({ save, locale, inBar = false }: { save: ReturnType<typeof useAuthoredSave>; locale: SupportedLocale; inBar?: boolean }) {
  /* STARTING AGAIN IS ASKED IN PLACE, never in a browser dialog: the
     sentence, then Cancel and Start again. */
  const [asking, setAsking] = useState(false);
  /* THE QUESTION BELONGS TO THE STATE IT WAS ASKED IN (code review,
     2026-11-09): when the save moves on, it is put away, so a later failure
     never opens already asking. */
  useEffect(() => { setAsking(false); }, [save.phase]);
  if (save.phase === 'idle') return null;
  const message = save.phase === 'checking' ? 'worldSaveChecking' : save.phase === 'saving' ? 'worldKeeping'
    : save.phase === 'removed' ? 'worldSaveRemoved' : save.phase === 'invalid' ? 'worldSaveInvalid'
    : save.phase === 'storage_error' ? 'worldSaveStorageFailed' : save.phase === 'unsupported' ? 'worldSaveUnavailable'
    : save.phase === 'rejected' ? 'worldSaveRejected'
    : save.waitsHere ? 'worldSaveWaitsHere'
    : save.pending?.acknowledged ? 'worldSaveKeptCheckFailed' : 'worldSaveUncertain';
  if (inBar && (save.phase === 'checking' || save.phase === 'saving')) {
    return <div className="jar-source-status" role="status" data-jar-chrome="1"><WorkingLights words={t(locale, message)} /></div>;
  }
  return <div className="jar-source-status" role="status" data-jar-chrome="1" data-said="">
    <span>{save.phase === 'invalid' && asking ? t(locale, 'worldSaveResetConfirm') : save.phase === 'rejected' && save.pending?.validationMessage ? save.pending.validationMessage : t(locale, message)}</span>
    {save.phase === 'invalid' && asking ? <>
        <button type="button" onClick={() => setAsking(false)}>{t(locale, 'worldCancel')}</button>
        <button type="button" onClick={() => { setAsking(false); save.resetInvalid(); }}>{t(locale, 'worldSaveStartAgain')}</button>
      </>
      : save.phase === 'invalid' ? <button type="button" onClick={() => setAsking(true)}>{t(locale, 'worldSaveStartAgain')}</button>
      : save.phase === 'rejected' ? <button type="button" onClick={save.editRejected}>{t(locale, 'worldSaveEditDraft')}</button>
      : inBar && saveRetries(save) ? null
      : save.pending && !save.busy ? <button type="button" onClick={(event) => {
        event.currentTarget.closest<HTMLElement>('[data-jar-surface]')?.focus({ preventScroll: true });
        void save.retry();
      }}>{t(locale, 'worldSourceRetry')}</button>
      : !save.pending && !save.busy ? <button type="button" onClick={save.dismiss}>{t(locale, 'worldSourceDismiss')}</button> : null}
  </div>;
}
