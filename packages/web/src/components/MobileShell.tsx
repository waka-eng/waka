import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { isMobileBuild, mobileDiagnosticsEnabled, platformServices } from '../lib/platform';
import { readStoredLocale, t } from '../lib/locales';
import { parseAppLink } from '../lib/platform/links';
import { useAuth } from '../lib/auth-context';
import { AuthorizationCancelled } from '../lib/platform/authorization';
import { nativeLinkDestination } from '../lib/platform/navigation';
import { currentKeep, endKeep, keepFor } from '../lib/onboarding-answers';

/** The session was adopted; ask for it a few times before giving up the
    asking (never the keep: onboarding waits for the session either way). */
async function refreshWithPatience(refresh: () => Promise<unknown>, tries = 3): Promise<void> {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    try { if (await refresh()) return; } catch { /* asked again below */ }
    await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
  }
}

export function MobileShell() {
  const navigate = useNavigate();
  const navigation = useRef(navigate); navigation.current = navigate;
  const { refresh } = useAuth();
  const refreshAuth = useRef(refresh); refreshAuth.current = refresh;
  const diagnosticFailure = useRef(false);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    if (!isMobileBuild) return;
    let stopped = false, release: (() => void) | undefined;
    /* A sign in that did not finish goes back where it started: onboarding's
       remember beat (its keep ended, its answers kept in memory, the line
       saying so) when it started there, else the sign-in beat. */
    const failedTo = (reason: string) => {
      if (currentKeep()?.state === 'native') { endKeep(); navigation.current(`/onboarding?error=${reason}`); return; }
      navigation.current(`/login?error=${reason}`);
    };
    void platformServices().then(async services => {
      const google = await import('../lib/platform/google-sign-in');
      const identity = await services.identity();
      const cleanup = await services.listenForLinks(raw => {
        if (stopped) return;
        try {
          const destination = nativeLinkDestination(raw, import.meta.env.VITE_APP_ID as string, import.meta.env.VITE_PUBLIC_WEB_URL as string);
          if (destination) { navigation.current(destination); return; }
          const link = parseAppLink(raw, import.meta.env.VITE_APP_ID as string);
          if (link.hostname === 'auth') {
            google.noteNativeAuthorizationCallback(raw);
            void google.hasNativeGoogleSignIn().then(async pending => {
              if (pending) {
                try {
                  const { destination, profileId } = await google.completeNativeGoogleSignInFor(raw);
                  /* started on onboarding's remember beat: the answers in
                     memory go to exactly the profile this exchange signed in
                     (onboarding compares it with the session, and says so
                     if they differ). Bound before the session is asked, so
                     a slow or failed revalidation never ends the keep. */
                  if (currentKeep()?.state === 'native') keepFor(profileId);
                  await refreshWithPatience(() => refreshAuth.current());
                  if (!stopped) navigation.current(destination);
                } catch (error) {
                  await google.cancelNativeGoogleSignIn().catch(() => {});
                  const reason = error instanceof AuthorizationCancelled && error.reason === 'cancelled' ? 'oauth_denied' : 'native_sign_in_failed';
                  if (!stopped) failedTo(reason);
                }
              } else if (mobileDiagnosticsEnabled && link.searchParams.get('code') === 'synthetic_authorization_code') {
                navigation.current(`/mobile-check?${new URLSearchParams({ phase: 'callback', callback: raw })}`);
              } else if (!stopped) {
                failedTo('state_expired');
              }
            }).catch(() => {
              if (!stopped) failedTo('native_sign_in_failed');
            });
            return;
          }
          if (mobileDiagnosticsEnabled && (link.hostname === 'diagnostics' || link.hostname === 'auth')) {
            // A dev-only UI failure fixture avoids changing the Mac's network.
            // Retry still calls the real native HTTPS handshake.
            if (link.hostname === 'diagnostics' && link.pathname === '/connection-failure') {
              diagnosticFailure.current = true;
              setConnected(false); navigation.current('/login'); return;
            }
            const params = new URLSearchParams();
            if (link.hostname === 'auth') { params.set('phase', 'callback'); params.set('callback', raw); }
            else params.set('phase', link.searchParams.get('phase') ?? 'read');
            navigation.current(`/mobile-check?${params.toString()}`);
          }
        } catch (error) {
          if (mobileDiagnosticsEnabled) void services.files.write('m1/navigation-error.json', JSON.stringify({ errorName: error instanceof Error ? error.name : 'Unknown navigation error' }));
        }
      });
      if (stopped) cleanup(); else release = cleanup;
      const health = await services.health();
      await services.files.write('runtime/readiness.json', JSON.stringify({ identity, health }));
      if (!stopped && !diagnosticFailure.current) setConnected(health.connected);
    }).catch(() => { if (!stopped) setConnected(false); });
    return () => { stopped = true; release?.(); };
  }, []);
  if (!isMobileBuild || connected !== false) return null;
  const locale = readStoredLocale();
  return <div role="status" style={{ position: 'fixed', zIndex: 20000, top: 'env(safe-area-inset-top, 0px)', left: 0, right: 0, padding: '12px 16px', background: '#171c26', color: '#e9e5db', fontSize: 14, textAlign: 'center' }}>
    <span>{t(locale, 'mobileConnectionUnavailable')}</span>{' '}
    <button type="button" disabled={retrying} style={{ padding: '10px 14px', marginLeft: 8, minHeight: 44, border: '1px solid #596273', borderRadius: 18, background: 'transparent', color: 'inherit', font: 'inherit' }} onClick={() => {
      diagnosticFailure.current = false;
      setRetrying(true);
      void platformServices().then(services => services.health()).then(health => setConnected(health.connected)).catch(() => setConnected(false)).finally(() => setRetrying(false));
    }}>{t(locale, 'mobileRetryConnection')}</button>
  </div>;
}
