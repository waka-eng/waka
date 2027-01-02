import { useLayoutEffect, useRef, useState } from 'react';

import { ApiError } from '../lib/api/http';
import { dismissBroadcastItem, type ApiReaderBroadcastFeedItem } from '../lib/api/lists';
import { t, type SupportedLocale } from '../lib/locales';
import type { ProfileStorageScope } from '../lib/profile-storage';
import { saveListItem } from '../lib/save-list-item';
import { textLang } from '../lib/text-lang';
import { notifyBroadcastFeedChanged } from '../lib/use-together-door';
import { BreathWords } from './BreathWords';
import { BubbleActs } from './UnderWaka';

/** Shared inspirations are not a reading of someone's own archive. Save and
 * pass are explicit decisions; a failed decision leaves the same card. */
export function BroadcastDiscovery({ item, scope, locale, onDecided }: {
  item: ApiReaderBroadcastFeedItem;
  scope: ProfileStorageScope;
  locale: SupportedLocale;
  onDecided: (id: string, saved: boolean) => void;
}): JSX.Element {
  const active = useRef(false), inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<'save' | 'pass' | null>(null);
  useLayoutEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const decide = async (save: boolean) => {
    if (inFlight.current || item.own || item.dismissedAt) return;
    inFlight.current = true; setBusy(true); setFailed(null);
    try {
      if (save) await saveListItem({ scope, item });
      else {
        try { await dismissBroadcastItem(item.id); }
        catch (error) { if (!(error instanceof ApiError && error.status === 404)) throw error; }
      }
      if (active.current) onDecided(item.id, save);
      notifyBroadcastFeedChanged(scope.profileId);
    } catch {
      if (active.current) setFailed(save ? 'save' : 'pass');
    } finally {
      inFlight.current = false;
      if (active.current) setBusy(false);
    }
  };
  let source: URL | null = null;
  if (item.kind === 'link' && item.url) {
    try { const parsed = new URL(item.url); if (parsed.protocol === 'https:' || parsed.protocol === 'http:') source = parsed; } catch { /* a malformed link is not a control */ }
  }
  return <div className="jar-char-bubble" data-broadcast-bubble data-jar-chrome="1" data-jar-interactive="1">
    <span className="jar-char-bubble-body">
      <span className="jar-char-bubble-of">{t(locale, 'worldNewInspiration')} · <span lang={textLang(item.groupName)}>{item.groupName}</span></span>
      <span className="jar-char-bubble-reading" lang={textLang(item.body)}><BreathWords text={item.body} /></span>
      {source ? <a className="jar-char-bubble-of" href={source.href} target="_blank" rel="noopener noreferrer"
        aria-label={t(locale, 'listOpenExternal')}>{source.hostname}</a> : null}
      {failed ? <span className="jar-char-bubble-of" role="alert">{t(locale, failed === 'save' ? 'listSaveError' : 'listPassError')}</span> : null}
    </span>
    <BubbleActs>
      <button type="button" className="jar-char-bubble-act" data-act="save-broadcast" disabled={busy} onClick={() => void decide(true)}>{t(locale, 'listSaveItem')}</button>
      <button type="button" className="jar-char-bubble-act jar-char-bubble-act--quiet" data-act="pass-broadcast" disabled={busy} onClick={() => void decide(false)}>{t(locale, 'listPassItem')}</button>
    </BubbleActs>
  </div>;
}
