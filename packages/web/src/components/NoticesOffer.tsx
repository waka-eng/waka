/**
 * WHAT THE PHONE WILL SAY, AND WHETHER IT MAY (`lib/notices.ts`). WAKA's one
 * line and one act; a yes brings the phone's own question. Made to stand in any
 * pale bubble of WAKA's: home has it now, and a talk can when it has a page.
 */
import { BubbleActs } from './UnderWaka';
import { declineNotices, endNotices, takeNotices, useNoticesState } from '../lib/notices';
import { t, type SupportedLocale } from '../lib/locales';
import { BreathWords } from './BreathWords';
import { RowState } from './SettingsFrame';

export function NoticesOffer({ locale }: { locale: SupportedLocale }): JSX.Element {
  return <>
    <span className="jar-char-bubble-of">{t(locale, 'kindAsks')}</span>
    <span className="jar-char-bubble-reading"><BreathWords text={t(locale, 'noticesTell')} /></span>
    <BubbleActs>
      <button type="button" className="jar-char-bubble-act" data-notices="yes" onClick={() => void takeNotices()}>{t(locale, 'noticesTake')}</button>
      <button type="button" className="jar-char-bubble-act" data-notices="no" onClick={declineNotices}>{t(locale, 'homeScreenNo')}</button>
    </BubbleActs>
  </>;
}

/** In Settings, where a no can be taken back. */
export function NoticesRow({ locale }: { locale: SupportedLocale }): JSX.Element | null {
  const state = useNoticesState();
  if (!state) return null;
  if (state === 'phone') return <div className="waka-settings-row waka-settings-still" data-settings-notices="phone"><span>{t(locale, 'noticesName')}</span><RowState>{t(locale, 'noticesInPhone')}</RowState></div>;
  return <button type="button" className="waka-settings-row" data-settings-notices={state} onClick={() => void (state === 'on' ? endNotices() : takeNotices())}>
    <span>{t(locale, 'noticesName')}</span><RowState>{t(locale, state === 'on' ? 'noticesOn' : 'noticesOff')}</RowState></button>;
}
