/**
 * ═══ THE TWO WAYS IN, IN ONBOARDING'S OWN MATERIAL ═══════════════════════
 *
 * Founder, 2026-11-30: "I really want the experience to be going through the
 * onboarding first and the sign up should be more like an extension of the
 * existing onboarding experience. I hate the current design." The door
 * (fields first, Create account as a switch) is gone as an entry. What
 * replaces it is two beats of the same scene, the creature as the only voice:
 *
 *   SIGN IN ("Welcome back.")  reached only from the quiet line at the foot
 *     of the first screen, or by a link that needs an account. Apple (where
 *     the stage has it), Google, a passkey where this stage and browser can
 *     use one, and email and password unfolding in place.
 *
 *   REMEMBER ("Want me to remember this?")  the last beat of onboarding,
 *     after the third answer. The same ways make an account; the answers held
 *     in memory go up to it, and only to it (`lib/onboarding-answers.ts`).
 *
 * Errors and cancellations change the creature's line, never add a banner.
 * Nothing here has an X: the acts are words (Fewer options, Not now).
 */
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { setOffToSignIn, signOutOwed } from "../../lib/sign-out-owed";
import { AppleSignInButton, appleErrorMessageKey, appleLoginUrl, appleNeedsVerification } from "../AppleSignIn";
import { DoorWaysBack, usePasskeysHere } from "../DoorWaysBack";
import { GoogleSignInButton, googleLoginUrl, oauthErrorMessageKey } from "../GoogleSignIn";
import { LegalConsent } from "../LegalLinks";
import { useNativeBack } from "../SurfaceHeader";
import { LoginForm, SignupForm } from "../../pages/Login";
import { ApiError, type ApiViewer } from "../../lib/api";
import { useReturnedError, useReturnedErrorEvent } from "../../lib/returned-error";
import { hasSignedInHere, sessionEndedHere, useAuth } from "../../lib/auth-context";
import { currentKeep, endKeep, heldCount, keepFor, keepNative, keepPending } from "../../lib/onboarding-answers";
import { authDoneDestination, openAuthPopup, watchAuthPopups } from "../../lib/auth-popup";
import { t, type MessageKey, type SupportedLocale } from "../../lib/locales";
import { insideAnApp, opensABrowser } from "../../lib/in-app-browser";
import { isMobileBuild } from "../../lib/platform";
import { resolveRedirect } from "../../lib/sign-in-destination";
import { sharesAtTheDoor } from "../../lib/shares-waiting";
import { OpenElsewhere } from "../OpenElsewhere";
import { Fine, QuietLine, Said } from "./Skeleton";
import { Unfolding } from "./Unfolding";


const CANCELLED = new Set(["oauth_denied", "apple_oauth_denied"]);
const GOOGLE_VERIFY = new Set(["signup_verification_required", "signup_admission_used", "signup_closed"]);

/** What an OAuth code that came back on the URL says, as a catalogue key. */
function oauthLine(code: string | null): MessageKey | null {
  if (!code) return null;
  return appleErrorMessageKey(code) ?? oauthErrorMessageKey(code);
}

/** THE SESSION ENDED WHILE THEY WERE WRITING (2026-12-29). They pressed Save
    and met "Good to see you again" with their words nowhere in sight. The
    words are on the device and go by themselves after sign-in, so the door
    says so. Nobody can press Sign out from these places (a page being
    written, a chat, a principle), so an `owner` who left from one was let go,
    and no sign-out path has to say why (docs/plans/session-expiry.md). */
function endedMidWords(state: unknown): boolean {
  const { from, owner } = (state ?? {}) as { from?: unknown; owner?: unknown };
  return typeof owner === "string" && typeof from === "string" && /^\/(?:chat|principles)\/|[?&](?:compose=1|note=)/.test(from);
}

/* ═══ SIGN IN ═══════════════════════════════════════════════════════════ */
export function SignInScreen({ locale }: { locale: SupportedLocale }): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const { serverUnreachable } = useAuth();
  const [unreached, setUnreached] = useState(false);
  const code = useReturnedError();
  const passkeys = usePasskeysHere();
  /* inside another app Google refuses: the browser is the way in where the app
     opens one, and email where it does not (`OpenElsewhere`) */
  const inApp = insideAnApp() !== null, leaves = opensABrowser(), onlyEmail = inApp && !leaves;
  const chose = (location.state as { emailChosen?: unknown } | null)?.emailChosen === true;
  /* Opened from inside another app by somebody who is signed in there (`pages/HomeScreen`):
     email is how they signed up, and their address came with them where it could. */
  const carried = (location.state as { email?: unknown } | null)?.email;
  const byEmail = typeof carried === "string";
  const [open, setOpen] = useState(onlyEmail || byEmail || chose);
  const returnTo = resolveRedirect(location);
  /* NOTHING IN THE CORNERS (founder, 2026-11-30): no back arrow. The way
     back to the first screen is "New here? Begin" in the foot, Escape, and
     the platform's own back (the browser's, Android's button, the iOS edge
     swipe through `useNativeBack`). */
  /* Back to the first screen keeps where this visit was going (`returnTo`,
     the guard's `from`), so signing in from there still lands there. */
  const toFirstScreen = () => navigate({ pathname: "/onboarding", search: location.search }, { state: location.state });
  useNativeBack(toFirstScreen, "/login");
  /* ESCAPE NEVER TAKES WHAT WAS TYPED: inside a field it does nothing here,
     with the fields unfolded it folds them (they stay filled), and only on
     the bare ways does it go back. */
  const escape = useRef({ open, toFirstScreen });
  escape.current = { open, toFirstScreen };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable='true']")) return;
      if (escape.current.open && !onlyEmail) { setOpen(false); return; }
      escape.current.toFirstScreen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const cancelled = code !== null && CANCELLED.has(code);
  /* "Good to see you again" only where somebody has signed in before
     (`hasSignedInHere`: a bare yes, naming nobody). This said it to a person
     meeting WAKA for the first time by a link (2026-12-28). */
  const [returning] = useState(hasSignedInHere);
  /* Not a stranger, and not somebody who left: said under the greeting, until they are in. */
  const [ended] = useState(sessionEndedHere);
  const line = t(locale, cancelled ? "entryCancelled" : returning ? "loginWelcome" : "loginWelcomeFirst");
  const errorKey = cancelled ? "entryCancelledNote" : oauthLine(code);
  /* A picture shared while signed out was not kept (`ShareArrival`). */
  const shareAgain = (location.state as { shareAgain?: unknown } | null)?.shareAgain === true;
  const cannot = unreached || (serverUnreachable && !errorKey);
  const note = cannot ? t(locale, "loginNetworkError") : errorKey ? t(locale, errorKey) : shareAgain ? t(locale, "loginShareAgain") : byEmail ? t(locale, "loginByPassword") : endedMidWords(location.state) ? t(locale, "loginWordsSafe") : ended ? t(locale, "loginEnded") : null;
  return (
    <main className="onb onb--lift onb-entry">
      <div className="onb-stage">
        <Said sayKey={`signin-${code ?? ""}`} line={line} note={note} />
        <div className="onb-ways">
          {leaves && open ? null : <OpenElsewhere locale={locale} main={leaves} path={`/login?${new URLSearchParams({ returnTo })}`} />}
          <AppleSignInButton locale={locale} returnTo={returnTo} className="onb-peb onb-peb--apple" needsVerification={appleNeedsVerification(code)} onUnreached={setUnreached} />
          {/* ONE MAIN WAY, ONE QUIET DOOR TO THE REST (founder, 2026-12-06,
              of four ways in a column: "so many buttons. dont make it
              overwhelming"). Google (and Apple where it is offered) stand
              alone, lit; a passkey and email wait behind the door sign-up has,
              by the same name (2026-12-30; it was "Other ways" here). */}
          {inApp ? null : <GoogleSignInButton locale={locale} returnTo={returnTo} className="onb-peb onb-peb--lit" needsVerification={code !== null && GOOGLE_VERIFY.has(code)} onUnreached={setUnreached} />}
          <Unfolding open={open}>
            <DoorWaysBack locale={locale} passkeys={passkeys} className="onb-peb" />
            <LoginForm locale={locale} email={byEmail ? carried : ""} saidAbove={cannot} />
          </Unfolding>
          <QuietLine>
            {onlyEmail ? null : <button type="button" className="onb-quiet" aria-expanded={open} onClick={() => setOpen(!open)}>
              {t(locale, open ? "entryFewerOptions" : "entryUseEmail")}
            </button>}
            <button type="button" className="onb-quiet" onClick={toFirstScreen}>{t(locale, "entryNewHere")}</button>
          </QuietLine>
          <Fine />
        </div>
      </div>
    </main>
  );
}

/* ═══ REMEMBER = SIGN UP ═════════════════════════════════════════════════
   NOTHING HERE NAVIGATES THE PAGE AWAY: a keep begun here is in this page's
   memory (`onboarding-answers.ts`; no answers are in it since 2026-12-14). Email and "Sign in instead" run
   in the page; Google and Apple on the web run in a popup
   (`lib/auth-popup.ts`); the app uses its own sheets. Each way marks the keep
   pending as it starts, names the account its own result returned
   (`keepFor`), and ends the keep on any other outcome. The signed-in
   onboarding then uploads to exactly that account. */
const CLOSED = "popup_closed";
export function RememberScreen({ locale, onBack }: {
  locale: SupportedLocale;
  onBack: () => void;
}): JSX.Element {
  const { login, refresh } = useAuth();
  /* ═══ INSIDE KAKAOTALK OR INSTAGRAM THE BROWSER IS THE WAY, AND EMAIL THE OTHER
     ONE (2026-12-29) ═══ This page said to stay, because what had been answered
     before the account lived only in it. Nothing is answered before an account
     since 2026-12-14 (`onboarding-answers`: nothing adds one), so leaving loses
     nothing: where this visit was going (a link, an invitation) and the
     language go along in the address, and this page stays open behind. All but
     something shared, which waits in this very tab: then it does stay. */
  const inApp = insideAnApp() !== null;
  const location = useLocation();
  const [waits] = useState(() => heldCount() > 0 || sharesAtTheDoor().length > 0);
  const leaves = opensABrowser() && !waits;
  const going = resolveRedirect(location);
  const there = `/login?${new URLSearchParams({ signup: "1", lang: locale, ...(going === "/" ? {} : { returnTo: going }) })}`;
  const [open, setOpen] = useState(inApp && !leaves);
  const [taken, setTaken] = useState<{ email: string; password: string } | null>(null);
  const [legalAccepted, setLegalAccepted] = useState(false);
  const [legalError, setLegalError] = useState(false);
  const legalRef = useRef<HTMLInputElement>(null);
  const requireLegal = () => { setLegalError(true); legalRef.current?.focus(); };
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState<MessageKey | null>(null);
  /* what the last way came back with: a popup's answer, or (the app's own
     Google sheet, which returns by a deep link) an error MobileShell sent
     back here on the address */
  const returned = useReturnedErrorEvent();
  const [popupCode, setPopupCode] = useState<string | null>(null);
  /* a new attempt clears what the last one came back with (the hook already
     took it off the address); a later arrival, even of the same code, shows */
  const [clearedSeq, setClearedSeq] = useState<number | null>(null);
  const code = popupCode ?? (returned.seq === clearedSeq ? null : returned.code);
  const freshAttempt = () => { setPopupCode(null); setClearedSeq(returned.seq); };

  const signedIn = (viewer: ApiViewer) => keepFor(viewer.profile.id);

  /* ONE WATCH for every popup this beat opens: a late answer from an earlier
     attempt (within ten minutes) still counts; "closed" is soft. */
  const watch = useRef<ReturnType<typeof watchAuthPopups> | null>(null);
  useEffect(() => {
    const watching = watchAuthPopups({
      onDone: (error) => {
        if (error) { endKeep(); setPopupCode(error); return; }
        keepPending();
        /* who signed in is asked of the server, never read from the message */
        void refresh().then((viewer) => { if (viewer) signedIn(viewer); else { endKeep(); setPopupCode(CLOSED); } }, () => { endKeep(); setPopupCode(CLOSED); });
      },
      onClosed: () => { endKeep(); setPopupCode(CLOSED); },
    });
    watch.current = watching;
    return () => watching.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Google or Apple on the web: a popup, opened on the press itself. */
  const viaPopup = (url: (returnTo: string) => string) => () => {
    freshAttempt(); setSignInError(null);
    /* A sign-out this device still owes ends first: the account made in the
       popup would otherwise be the one it ended (`sign-out-owed`). */
    if (signOutOwed()) { void setOffToSignIn().then((may) => { if (may) inPopup(url); else setSignInError("loginNetworkError"); }); return; }
    inPopup(url);
  };
  const inPopup = (url: (returnTo: string) => string) => {
    const attempt = crypto.randomUUID();
    const popup = openAuthPopup(url(authDoneDestination(attempt)), attempt);
    if (!popup) { setPopupCode(CLOSED); return; }
    keepPending();
    watch.current?.start(attempt, popup);
  };

  const cancelled = code !== null && (CANCELLED.has(code) || code === CLOSED);
  const line = taken ? t(locale, "entryEmailTaken") : cancelled ? t(locale, "entryCancelled") : t(locale, "onboardingRememberAsk");
  const noteKey: MessageKey = signInError ?? (taken ? "entryEmailTakenNote" : code === CLOSED ? "entryPopupClosed" : cancelled ? "entryRememberCancelledNote" : oauthLine(code) ?? "onboardingRememberNote");

  const signInInstead = async () => {
    if (!taken || signingIn) return;
    setSigningIn(true); setSignInError(null);
    keepPending();
    try {
      signedIn(await login(taken));
    } catch (reason) {
      endKeep();
      setSignInError(reason instanceof ApiError && reason.status === 401 ? "loginInvalidCredentials" : "loginNetworkError");
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <main className="onb onb--lift onb-entry">
      <div className="onb-stage">
        {/* The reason is read before the way in is chosen; over the fields it is
            only words in their room (2026-12-28). News always stays. */}
        <Said sayKey={`remember-${taken ? "taken" : code ?? ""}`} line={line} note={noteKey !== "onboardingRememberNote" ? t(locale, noteKey) : open ? null : t(locale, leaves ? "inAppWhy" : noteKey)} />
        <div className="onb-ways">
          {taken ? (
            <>
              <button type="button" className="onb-peb onb-peb--lit" disabled={signingIn} onClick={() => { void signInInstead(); }}>
                {t(locale, signingIn ? "loginSigningIn" : "entrySignInInstead")}
              </button>
              <QuietLine>
                <button type="button" className="onb-quiet" onClick={() => { setTaken(null); setSignInError(null); }}>{t(locale, "onboardingOtherWays")}</button>
              </QuietLine>
              <Fine />
            </>
          ) : (
            <>
              {/* Web: popups. App: its own sheets (Apple names its account
                  directly; Google's answer comes by a deep link, so the next
                  account in this page is it). */}
              <AppleSignInButton locale={locale} className="onb-peb onb-peb--apple" needsVerification={appleNeedsVerification(code)}
                legalAccepted={legalAccepted} onRequireLegal={requireLegal}
                onPress={isMobileBuild ? undefined : viaPopup((returnTo) => appleLoginUrl(returnTo, locale, false, true))}
                onSignedIn={signedIn} onFailed={endKeep} />
              {/* the app's sheet comes back to onboarding itself, so the page
                  (and an upload) is never navigated away */}
              {leaves && open ? null : inApp ? <OpenElsewhere locale={locale} stay={waits} main={leaves} said={leaves} path={there} /> : null}
              {inApp ? null : <GoogleSignInButton locale={locale} className="onb-peb onb-peb--lit" returnTo="/onboarding"
                legalAccepted={legalAccepted} onRequireLegal={requireLegal}
                needsVerification={code !== null && GOOGLE_VERIFY.has(code)}
                onPress={viaPopup((returnTo) => googleLoginUrl(returnTo, false, locale, true))}
                onNativeStarted={() => { freshAttempt(); keepNative(); }}
                onNativeEnded={() => { if (currentKeep()?.state === "native") endKeep(); }} />}
              <Unfolding open={open}>
                <SignupForm locale={locale} submitLabel="onboardingRememberEmail" handoffNote="onboardingHandoffNote"
                  legalAccepted={legalAccepted} onRequireLegal={requireLegal}
                  onSubmitting={() => { freshAttempt(); keepPending(); }} onFailed={endKeep} onSignedIn={signedIn}
                  onEmailTaken={(credentials) => setTaken(credentials)} />
              </Unfolding>
              {/* GOOGLE IS THE ONE ACT; THE REST IS ONE QUIET LINE (founder,
                  2026-12-26, of this screen: "off"): email and the way back
                  share the line Sign in and the language share on the first
                  page, and the legal links are the fine print under it.
                  ONE WAY BACK, AND IT SAYS SO (2026-12-29): "Not now" led to
                  the first page, whose only way on is back to this one, and
                  with email open it stood beside a second Back. */}
              <QuietLine>
                {open ? null : <button type="button" className="onb-quiet" aria-expanded={false} onClick={() => setOpen(true)}>{t(locale, "entryUseEmail")}</button>}
                <button type="button" className="onb-quiet" onClick={open && !(inApp && !leaves) ? () => setOpen(false) : onBack}>{t(locale, "entryFewerOptions")}</button>
              </QuietLine>
              <Fine>
                <LegalConsent
                  locale={locale}
                  checked={legalAccepted}
                  onChange={(checked) => { setLegalAccepted(checked); if (checked) setLegalError(false); }}
                  error={legalError ? t(locale, "signupLegalRequired") : null}
                  inputRef={legalRef}
                />
              </Fine>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
