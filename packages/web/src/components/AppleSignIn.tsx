/**
 * THE APPLE WAY IN, a peer of Google's (`GoogleSignIn.tsx`), and drawn
 * above it wherever Google is offered: App Review asks that Sign in with
 * Apple be at least as prominent as any other account provider.
 *
 * Two trips, one button:
 *   - on the web it is a departure, like Google's: the browser goes to the
 *     API's /auth/apple/login, then to Apple, and Apple's form post comes
 *     back through the API to /login or to where the person was going;
 *   - in the iOS app it is Apple's own sheet (`lib/platform/apple-sign-in.ts`),
 *     and nothing leaves the app.
 * Android draws no Apple button, and neither does a stage without Apple
 * (the API answers 404 for its configuration, `fetchAppleWays`).
 *
 * HOW IT LOOKS IS APPLE'S RULE, NOT OURS (Human Interface Guidelines, Sign
 * in with Apple): the Apple logo and "Continue with Apple" in the system
 * font, black on white or white on black, nothing recoloured. On the dark
 * door it is the white style. The door's own material is kept where the
 * guidelines leave room: the pill shape, the height of the door's other
 * ways, and a soft warm light around it, never on it.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { LEGAL_PRIVACY_VERSION, LEGAL_TERMS_VERSION } from './LegalLinks';
import { SignupAdmission } from './SignupAdmission';
import { ApiError, apiPath, fetchAppleWays, type ApiViewer, type AppleWays } from '../lib/api';
import { useAuth } from '../lib/auth-context';
import { readStoredLocale, t, type MessageKey, type SupportedLocale } from '../lib/locales';
import { isMobileBuild } from '../lib/platform';
import { holdInApp, PASSWORD_FIRST_PATH } from '../lib/password-first';
import { DEFAULT_REDIRECT, safeInAppPath } from '../lib/sign-in-destination';
import { setOffToSignIn, signOutOwed } from '../lib/sign-out-owed';

export function appleLoginUrl(returnTo: string, locale: SupportedLocale = readStoredLocale(), keep = false, legalAccepted = false): string {
  const params = new URLSearchParams({ returnTo, preferredLocale: locale });
  if (keep) params.set('keep', '1');
  if (legalAccepted) {
    params.set('legalAccepted', '1');
    params.set('termsVersion', LEGAL_TERMS_VERSION);
    params.set('privacyVersion', LEGAL_PRIVACY_VERSION);
  }
  return `${apiPath('/auth/apple/login')}?${params.toString()}`;
}

/** What an `apple_*` code on /login means. Null for any code that is not
    Apple's, so Google's table answers those. */
const APPLE_ERROR_KEYS: Record<string, MessageKey> = {
  apple_legal_consent_required: 'signupLegalRequired',
  apple_oauth_denied: 'appleDenied',
  apple_state_expired: 'appleExpired',
  apple_token_exchange_failed: 'appleUnreachable',
  apple_unavailable: 'appleUnreachable',
  apple_account_conflict: 'appleAccountConflict',
  apple_keep_account_exists: 'firstVisitAppleTaken',
  apple_keep_email_exists: 'firstVisitAppleEmailTaken',
  apple_keep_guest_gone: 'firstVisitGone',
  apple_signup_verification_required: 'signupVerificationRequired',
  apple_signup_closed: 'signupVerificationUnavailable',
  apple_signup_busy: 'signupBusy',
  apple_signup_admission_used: 'signupVerificationUnavailable',
  apple_signup_capacity: 'signupCapacity',
  apple_signup_outcome_unknown: 'signupOutcomeUnknown',
};
export function appleErrorMessageKey(code: string | null): MessageKey | null {
  if (!code?.startsWith('apple_')) return null;
  return APPLE_ERROR_KEYS[code] ?? 'appleFailed';
}
/** Apple's round trip came back asking for the human check a new account needs. */
export function appleNeedsVerification(code: string | null): boolean {
  return code === 'apple_signup_verification_required' || code === 'apple_signup_admission_used'
    || code === 'apple_signup_closed';
}

/** Whether this stage, in this build, offers Apple: undefined while asking. */
function useAppleWay(ask = true): boolean | undefined {
  const [shown, setShown] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    if (!ask) return;
    const controller = new AbortController();
    let later: ReturnType<typeof setTimeout> | undefined;
    const askThem = (wait: number): void => {
      /* the app asks the server only where the platform has Apple's sheet */
      const platformHasApple = isMobileBuild ? import('../lib/platform/apple-sign-in').then((native) => native.nativeAppleAvailable()) : Promise.resolve(true);
      void platformHasApple.then(async (possible) => {
        if (!possible) return false;
        const ways: AppleWays | null = await fetchAppleWays(controller.signal);
        return ways ? (isMobileBuild ? ways.native : ways.web) : false;
      }).then((value) => { if (!controller.signal.aborted) setShown(value); })
        .catch(() => {
          if (controller.signal.aborted) return;
          setShown(false);
          /* NOT HEARD IS NOT A NO. In the iPhone app Google waits on this answer too, so
             one lost request would leave somebody without their way in until the app is
             closed. Asked again, ever less often; a server's own no is not. */
          if (isMobileBuild) later = setTimeout(() => askThem(Math.min(wait * 2, 60_000)), wait);
        });
    };
    askThem(3000);
    return () => { controller.abort(); clearTimeout(later); };
  }, [ask]);
  return shown;
}

/**
 * GOOGLE NEVER STANDS ALONE IN THE iOS APP (App Review 4.8: an app that signs in with
 * Google offers an equal way that can keep an address private). A stage without Apple is
 * then a door with email only. Undefined while asking. Elsewhere it is always yes.
 */
export function useGoogleMayStand(): boolean | undefined {
  const apple = useAppleWay(isMobileBuild);
  const [iphone, setIphone] = useState<boolean | undefined>(isMobileBuild ? undefined : false);
  useEffect(() => {
    if (!isMobileBuild) return;
    let gone = false;
    void import('../lib/platform/apple-sign-in').then((native) => { if (!gone) setIphone(native.nativeAppleAvailable()); }, () => { if (!gone) setIphone(false); });
    return () => { gone = true; };
  }, []);
  return iphone === undefined ? undefined : iphone ? apple : true;
}

/** Apple's logo, in the ink of its button (never recoloured otherwise). */
function AppleMark({ className = 'btn-apple__icon' }: { className?: string }): JSX.Element {
  return (
    <svg className={className} viewBox="0 0 814 1000" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76.5 0-103.7 40.8-165.9 40.8s-105.6-57-155.5-127C46.7 790.7 0 663 0 541.8c0-194.4 126.4-297.5 250.8-297.5 66.1 0 121.2 43.4 162.7 43.4 39.5 0 101.1-46 176.3-46 28.5 0 130.9 2.6 198.3 99.2zm-234-181.5c31.1-36.9 53.1-88.1 53.1-139.3 0-7.1-.6-14.3-1.9-20.1-50.6 1.9-110.8 33.7-147.1 75.8-28.5 32.4-55.1 83.6-55.1 135.5 0 7.8 1.3 15.6 1.9 18.1 3.2.6 8.4 1.3 13.6 1.3 45.4 0 102.5-30.4 135.5-71.3z" />
    </svg>
  );
}

/**
 * The button on today's door. `onPress`, when given, replaces the default
 * trip (the first visit uses it to save the guest's name first and to keep).
 */
export function AppleSignInButton({ locale = readStoredLocale(), returnTo = DEFAULT_REDIRECT, needsVerification = false, disabled = false,
  className = 'btn-apple', legalAccepted, onRequireLegal, onPress, onUnreached, onFailed, onSignedIn }: {
  locale?: SupportedLocale; returnTo?: string; needsVerification?: boolean; disabled?: boolean; className?: string; legalAccepted?: boolean; onRequireLegal?: () => void; onPress?: () => void;
  /** See `GoogleSignInButton`: the page says it, once. */
  onUnreached?: (now: boolean) => void;
  /** The app's own sheet ended without an account (cancelled or failed). */
  onFailed?: () => void;
  /** The app's own sheet made or found the account: the surface takes it from here. */
  onSignedIn?: (viewer: ApiViewer) => void;
}): JSX.Element | null {
  const shown = useAppleWay();
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  if (!shown) return null;
  const press = () => {
    if (disabled || busy) return;
    if (legalAccepted === false) { onRequireLegal?.(); return; }
    if (onPress) { onPress(); return; }
    if (!isMobileBuild) {
      const go = () => window.location.assign(appleLoginUrl(returnTo, locale, false, legalAccepted === true));
      if (!signOutOwed()) { go(); return; }
      setBusy(true); setError(null); onUnreached?.(false);
      void setOffToSignIn().then((may) => { if (may) go(); else if (onUnreached) onUnreached(true); else setError('loginNetworkError'); }).finally(() => setBusy(false));
      return;
    }
    setBusy(true); setError(null);
    void import('../lib/platform/apple-sign-in').then(async (native) => {
      try {
        const destination = legalAccepted === true
          ? await native.signInWithAppleNatively(returnTo, locale, true)
          : await native.signInWithAppleNatively(returnTo, locale);
        const viewer = await refresh();
        if (onSignedIn && viewer) onSignedIn(viewer); else navigate(destination);
      } catch (reason) {
        /* they made this account with a password: the page asks for it once */
        if (reason instanceof ApiError && reason.code === 'password_first' && reason.waiting) {
          holdInApp({ waiting: reason.waiting.token, email: reason.waiting.email, destination: safeInAppPath(returnTo) ?? DEFAULT_REDIRECT });
          navigate(PASSWORD_FIRST_PATH);
          return;
        }
        onFailed?.();
        if (reason instanceof native.AppleSignInCancelled) return;
        const code = reason instanceof ApiError ? reason.code : undefined;
        setError(code === 'legal_consent_required' || code === 'legal_version_outdated' ? 'signupLegalRequired'
          : code === 'account_conflict' ? 'appleAccountConflict' : code === 'apple_unavailable' ? 'appleUnreachable' : code?.startsWith('signup_') ? 'signupNativeBrowserHint'
          : reason instanceof ApiError && reason.status === 0 ? 'loginNetworkError' : 'appleFailed');
      }
    }).catch(() => setError('appleFailed')).finally(() => setBusy(false));
  };
  return <>
    {needsVerification && !isMobileBuild && <SignupAdmission flow="apple" locale={locale} />}
    <button type="button" className={className} onClick={press} disabled={disabled || busy} aria-label={t(locale, 'loginAppleContinue')}>
      <AppleMark />
      <span>{t(locale, 'loginAppleContinue')}</span>
    </button>
    {error && <p className="form-error" role="alert">{t(locale, error)}</p>}
  </>;
}
