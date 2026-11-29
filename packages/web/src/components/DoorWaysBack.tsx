/**
 * ═══ THE WAYS BACK IN THAT ARE NOT A FORM, ON TODAY'S DOOR ══════════════
 *
 * A passkey and an email sign in link belong to the person, not to the
 * first visit: whatever the first visit's flags say, and whichever door is
 * showing, a returning person can sign in with their passkey, and a link
 * they were mailed opens here. The first visit (`FirstVisit.tsx`) offers
 * the same two on its own surface; this is the door's.
 *
 *   - THE PASSKEY is offered only where the server has a relying party (the
 *     door is told, `passkeys`) and the browser can make the ceremony, and never in the installed app
 *     (its pages are not served from the site), named for what this device
 *     will show (Face ID, Touch ID, a passkey).
 *   - A LINK (`?link=`) leaves the address bar before anything else, is
 *     spent by a POST, and when it was opened in another browser it names
 *     the account (masked) and signs in only when asked.
 */
import { browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { ApiError, completeEmailLink, signInWithPasskey, type ApiViewer } from '../lib/api';
import { useAuth } from '../lib/auth-context';
import { PASSKEY_LABEL, passkeyFlavor } from '../lib/first-visit';
import { formatMessage, t, type MessageKey, type SupportedLocale } from '../lib/locales';
import { isMobileBuild } from '../lib/platform';
import { resolveRedirect } from '../lib/sign-in-destination';
import { PasskeyMark } from './PasskeyMark';

type Said = { key: MessageKey } | { confirm: string; token: string };

export function DoorWaysBack({ locale, passkeys: offered }: { locale: SupportedLocale; passkeys: boolean }): JSX.Element | null {
  const navigate = useNavigate();
  const location = useLocation();
  const { adoptViewer } = useAuth();
  const passkeys = offered && !isMobileBuild && browserSupportsWebAuthn();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  /* THE LINK IS READ ONCE, when the page opens, and spent by one POST: the
     token is taken into state before the address bar forgets it, and the
     POST in flight is remembered by its token, so StrictMode's second run of
     the effect (or any re-run) joins it rather than spending twice. */
  const [token] = useState(() => new URLSearchParams(location.search).get('link'));
  const inFlight = useRef<string | null>(null);

  const finish = (viewer: ApiViewer) => {
    adoptViewer(viewer);
    navigate(resolveRedirect(location, viewer.account.id), { replace: true });
  };
  const linkFailed = (reason: unknown) => {
    const code = reason instanceof ApiError ? reason.code : undefined;
    setSaid({ key: code === 'link_other_browser' ? 'firstVisitLinkOtherDevice' : code === 'email_taken' ? 'firstVisitEmailTaken'
      : reason instanceof ApiError && reason.status === 0 ? 'loginNetworkError' : 'firstVisitLinkUsed' });
  };
  const open = (link: string, confirm: boolean) => {
    setBusy(true);
    setSaid({ key: 'firstVisitOpeningLink' });
    void completeEmailLink(link, confirm).then(finish).catch((reason: unknown) => {
      if (reason instanceof ApiError && reason.code === 'link_confirm' && reason.confirmEmail) setSaid({ confirm: reason.confirmEmail, token: link });
      else linkFailed(reason);
    }).finally(() => setBusy(false));
  };

  useEffect(() => {
    if (!token) return;
    const params = new URLSearchParams(location.search);
    if (params.has('link')) {
      params.delete('link');
      const search = params.toString();
      navigate({ pathname: location.pathname, search: search ? `?${search}` : '' }, { replace: true, state: location.state });
    }
    if (inFlight.current === token) return;
    inFlight.current = token;
    open(token, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const withPasskey = () => {
    if (busy) return;
    setBusy(true); setSaid(null);
    void signInWithPasskey().then(finish).catch((reason: unknown) => {
      /* cancelling the prompt is a choice, not a failure: no words for it */
      if (!(reason instanceof Error && reason.name === 'NotAllowedError')) setSaid({ key: 'firstVisitPasskeyFailed' });
    }).finally(() => setBusy(false));
  };

  if (!passkeys && !said) return null;
  return (
    <>
      {said ? (
        <div className="form-error" role="status">
          {'confirm' in said ? formatMessage(locale, 'firstVisitConfirmLink', { email: said.confirm }) : t(locale, said.key)}
        </div>
      ) : null}
      {said && 'confirm' in said ? (
        <>
          <button type="button" className="btn-primary btn-doorway" disabled={busy} onClick={() => open(said.token, true)}>{t(locale, 'loginTab')}</button>
          <button type="button" className="waka-door-switch" onClick={() => setSaid(null)}>{t(locale, 'firstVisitNotMe')}</button>
        </>
      ) : null}
      {passkeys ? (
        <button type="button" className="btn-google" disabled={busy} onClick={withPasskey}>
          <PasskeyMark />
          <span>{t(locale, PASSKEY_LABEL[passkeyFlavor(navigator.userAgent)])}</span>
        </button>
      ) : null}
    </>
  );
}
