/**
 * `/home-screen`: how to keep WAKA on this phone's home screen, for the browser
 * this page is standing in (`lib/home-screen.ts`). Reached from the creature's
 * one offer and from Settings.
 *
 * INSIDE KAKAOTALK it opens itself in the phone's own browser, which knows
 * nobody: that visitor signs in once and lands back here. Their address goes
 * with them after the `#`, which no server sees and which is taken off at once,
 * so the password is all that is typed, and the page says that is how they sign
 * in: Google pressed there by habit asked them for the same password one page
 * later (`pages/PasswordFirst.tsx`). An account with no password (Apple's) is
 * sent there without a word of it. The address is given only to the opening itself,
 * never to an address that is copied; an address says only that email is the way
 * in (`?by=email`), so the fields stand open. (Typing it the same day is also when the
 * browser offers to keep it, and WAKA cannot reset one.)
 */
import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';

import { Door } from '../components/Door';
import { HomeActionIcon } from '../components/HomeActionIcon';
import { LoadingHome } from '../components/LoadingHome';
import { OpenElsewhere } from '../components/OpenElsewhere';
import { useAuth } from '../lib/auth-context';
import { askThePhone, useHomeScreenWay } from '../lib/home-screen';
import { readStoredLocale, t } from '../lib/i18n';

const HERE = '/home-screen';

export default function HomeScreen(): JSX.Element {
  const { account, profile, isLoading, isAuthenticated } = useAuth();
  const { hash, search } = useLocation();
  const way = useHomeScreenWay();
  const [put, setPut] = useState(false);
  const locale = profile?.preferredLocale ?? readStoredLocale();
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  if (isLoading) return <LoadingHome />;
  if (!isAuthenticated || account?.guest) return <Navigate to="/login" replace state={{ from: HERE, email: new URLSearchParams(hash.slice(1)).get('email') ?? (search ? '' : undefined) }} />;
  if (hash || search) return <Navigate to={HERE} replace />;
  if (!way && !put) return <Navigate to="/" replace />;
  const lang = locale === 'ko-KR' ? 'ko' : 'en';
  const home = <Link to="/" className="onb-quiet" data-act="home">{say('homeScreenBack')}</Link>;
  if (put) return <Door lang={lang} say={{ key: 'put', line: say('homeScreenDone') }} quiet={home} />;
  const byPassword = account?.hasPassword !== false;
  if (way === 'elsewhere') return (
    <Door lang={lang} say={{ key: 'elsewhere', line: say('homeScreenElsewhere'), note: say('homeScreenElsewhereNote') }}
      act={<OpenElsewhere locale={locale} main said alone path={byPassword ? `${HERE}?by=email` : HERE} hash={account && byPassword ? `#${new URLSearchParams({ email: account.email })}` : ''} />} quiet={home} />
  );
  if (way === 'ask') return (
    <Door lang={lang} say={{ key: 'ask', line: say('homeScreenGivesShare') }}
      act={<button type="button" className="onb-peb onb-peb--lit" data-act="put" onClick={() => void askThePhone().then(yes => { if (yes) setPut(true); })}>{say('homeScreenPut')}</button>} quiet={home} />
  );
  const agent = navigator.userAgent, android = /Android/i.test(agent);
  return (
    <Door lang={lang} say={{ key: 'by-hand', line: say('homeScreenByHand'), note: android ? null : say('homeScreenOnce') }} quiet={home}
      above={<ol className="onb-steps">
        {android ? <>
          <li><p>{say('homeScreenMenu')}</p></li>
          <li><p>{say(/SamsungBrowser/.test(agent) ? 'homeScreenMenuAddSamsung' : 'homeScreenMenuAdd')}</p></li>
        </> : <>
          <li><p>{say('homeScreenShare')} <HomeActionIcon kind="share" /></p><p className="onb-steps-where">{say(/CriOS/.test(agent) ? 'homeScreenShareChrome' : 'homeScreenShareSafari')}</p></li>
          <li><p>{say('homeScreenAdd')}</p></li>
          <li><p>{say('homeScreenConfirm')}</p></li>
        </>}
      </ol>} />
  );
}
