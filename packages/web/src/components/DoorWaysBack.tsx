/**
 * ═══ A PASSKEY ON TODAY'S DOOR ═══════════════════════════════════════════
 *
 * A passkey belongs to the person, not to the first visit: whatever the
 * first visit's flags say, and whichever door is showing, a returning
 * person can sign in with their passkey here. The first visit
 * (`FirstVisit.tsx`) offers it on its own surface; this is the door's.
 *
 * Offered only where the server has a relying party (the door is told,
 * `passkeys`) and the browser can make the ceremony, and never in the
 * installed app (its pages are not served from the site), named for what
 * this device will show (Face ID, Touch ID, a passkey).
 */
import { browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { whileSigningIn } from '../lib/sign-out-owed';
import { fetchFirstVisitConfiguration, signInWithPasskey, type ApiViewer } from '../lib/api';
import { useAuth } from '../lib/auth-context';
import { PASSKEY_LABEL, passkeyFlavor } from '../lib/first-visit';
import { t, type SupportedLocale } from '../lib/locales';
import { isMobileBuild } from '../lib/platform';
import { resolveRedirect } from '../lib/sign-in-destination';
import { PasskeyMark } from './PasskeyMark';

export function DoorWaysBack({ locale, passkeys: offered, className = 'btn-google' }: { locale: SupportedLocale; passkeys: boolean; className?: string }): JSX.Element | null {
  const navigate = useNavigate();
  const location = useLocation();
  const { adoptViewer } = useAuth();
  const passkeys = offered && !isMobileBuild && browserSupportsWebAuthn();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const finish = (viewer: ApiViewer) => {
    adoptViewer(viewer);
    navigate(resolveRedirect(location, viewer.account.id), { replace: true });
  };
  const withPasskey = () => {
    if (busy) return;
    setBusy(true); setFailed(false);
    void whileSigningIn(signInWithPasskey).then(finish).catch((reason: unknown) => {
      /* cancelling the prompt is a choice, not a failure: no words for it */
      if (!(reason instanceof Error && reason.name === 'NotAllowedError')) setFailed(true);
    }).finally(() => setBusy(false));
  };

  if (!passkeys) return null;
  return (
    <>
      {failed ? <div className="form-error" role="status">{t(locale, 'firstVisitPasskeyFailed')}</div> : null}
      <button type="button" className={className} disabled={busy} onClick={withPasskey}>
        <PasskeyMark />
        <span>{t(locale, PASSKEY_LABEL[passkeyFlavor(navigator.userAgent)])}</span>
      </button>
    </>
  );
}

/** Whether this stage offers a passkey sign in (the API says so). */
export function usePasskeysHere(): boolean {
  const [passkeys, setPasskeys] = useState(false);
  useEffect(() => {
    /* the installed app has no passkey ceremony (`DoorWaysBack`): nothing to ask */
    if (isMobileBuild) return undefined;
    const controller = new AbortController();
    void fetchFirstVisitConfiguration(controller.signal).then((config) => setPasskeys(config.passkeys === true)).catch(() => undefined);
    return () => controller.abort();
  }, []);
  return passkeys;
}
