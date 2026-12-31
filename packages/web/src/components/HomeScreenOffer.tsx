/**
 * WAKA ON THE HOME SCREEN, SAID ONCE (`lib/home-screen.ts`). One sentence of
 * what it gives and one act; "No thanks" ends it for good. On Android the act
 * is the phone's own question; anywhere else it opens the page that says how.
 */
import { BubbleActs } from './UnderWaka';
import { askThePhone, type HomeScreenWay } from '../lib/home-screen';
import { answerHomeScreen } from '../lib/home-screen-watch';
import { t, type SupportedLocale } from '../lib/locales';
import { BreathWords } from './BreathWords';

export function HomeScreenOffer({ way, locale, onHow }: { way: NonNullable<HomeScreenWay>; locale: SupportedLocale; onHow: () => void }): JSX.Element {
  return <>
    <span className="jar-char-bubble-of">{t(locale, 'kindAsks')}</span>
    <span className="jar-char-bubble-reading"><BreathWords text={t(locale, way === 'ask' ? 'homeScreenGivesShare' : 'homeScreenGives')} /></span>
    <BubbleActs>
      <button type="button" className="jar-char-bubble-act" data-home-screen="yes"
        onClick={() => { if (way === 'ask') { void askThePhone(); return; } answerHomeScreen(); onHow(); }}>{t(locale, way === 'ask' ? 'homeScreenPut' : 'homeScreenHow')}</button>
      <button type="button" className="jar-char-bubble-act" data-home-screen="no" onClick={answerHomeScreen}>{t(locale, 'homeScreenNo')}</button>
    </BubbleActs>
  </>;
}
