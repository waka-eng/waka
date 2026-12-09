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
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { AppleSignInButton, appleErrorMessageKey, appleLoginUrl, appleNeedsVerification } from "../AppleSignIn";
import { DoorWaysBack, usePasskeysHere } from "../DoorWaysBack";
import { GoogleSignInButton, googleLoginUrl, oauthErrorMessageKey } from "../GoogleSignIn";
import { LegalLinks } from "../LegalLinks";
import { useNativeBack } from "../SurfaceHeader";
import { LoginForm, SignupForm } from "../../pages/Login";
import { ApiError, type ApiViewer } from "../../lib/api";
import { useReturnedError, useReturnedErrorEvent } from "../../lib/returned-error";
import { useAuth } from "../../lib/auth-context";
import { currentKeep, endKeep, keepFor, keepNative, keepPending } from "../../lib/onboarding-answers";
import { authDoneDestination, openAuthPopup, watchAuthPopups } from "../../lib/auth-popup";
import { t, type MessageKey, type SupportedLocale } from "../../lib/locales";
import { isMobileBuild } from "../../lib/platform";
import { resolveRedirect } from "../../lib/sign-in-destination";
import { CreatureSlot } from "./CreatureStage";
import { SayBubble } from "./SayBubble";


const CANCELLED = new Set(["oauth_denied", "apple_oauth_denied"]);
const GOOGLE_VERIFY = new Set(["signup_verification_required", "signup_admission_used", "signup_busy", "signup_closed"]);

/** What an OAuth code that came back on the URL says, as a catalogue key. */
function oauthLine(code: string | null): MessageKey | null {
  if (!code) return null;
  return appleErrorMessageKey(code) ?? oauthErrorMessageKey(code);
}

/** The creature and what it says, above the ways. */
function Said({ line, note, sayKey }: { line: string; note?: string | null; sayKey: string }): JSX.Element {
  return (
    <div className="onb-entry-top">
      <div className="onb-entry-room">
        <SayBubble say={sayKey} className="onb-entry-bubble">
          <h1>{line}</h1>
          {note ? <p className="onb-say-note" role="status">{note}</p> : null}
        </SayBubble>
      </div>
      <div className="onb-tail-gap" />
      <CreatureSlot size="large" />
    </div>
  );
}

/** Email and password, folded into one quiet line until asked for. */
/* Once unfolded the fields stay mounted while folded (hidden), so folding
   never throws away what was typed. */
function Unfolding({ locale, open, onOpen, onClose, children, label = "entryUseEmail" }: {
  locale: SupportedLocale; open: boolean; onOpen: () => void; onClose: () => void; children: ReactNode;
  /** The one quiet word that unfolds the other ways. */
  label?: "entryUseEmail" | "entryOtherWays";
}): JSX.Element {
  const [ever, setEver] = useState(open);
  useEffect(() => { if (open) setEver(true); }, [open]);
  return (
    <>
      {open ? null : <button type="button" className="onb-quiet" onClick={onOpen}>{t(locale, label)}</button>}
      {open || ever ? (
        <div className="onb-unfold" hidden={!open}>
          {children}
          <button type="button" className="onb-quiet" onClick={onClose}>{t(locale, "entryFewerOptions")}</button>
        </div>
      ) : null}
    </>
  );
}

/* ═══ SIGN IN ═══════════════════════════════════════════════════════════ */
export function SignInScreen({ locale }: { locale: SupportedLocale }): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const { serverUnreachable } = useAuth();
  const code = useReturnedError();
  const passkeys = usePasskeysHere();
  const [open, setOpen] = useState(false);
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
      if (escape.current.open) { setOpen(false); return; }
      escape.current.toFirstScreen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const cancelled = code !== null && CANCELLED.has(code);
  const line = cancelled ? t(locale, "entryCancelled") : t(locale, "loginWelcome");
  const errorKey = cancelled ? "entryCancelledNote" : oauthLine(code);
  const note = errorKey ? t(locale, errorKey) : serverUnreachable ? t(locale, "loginNetworkError") : null;
  return (
    <main className="onb onb--lift onb-entry">
      <div className="onb-stage">
        <Said sayKey={`signin-${code ?? ""}`} line={line} note={note} />
        <div className="onb-ways">
          <AppleSignInButton locale={locale} returnTo={returnTo} className="onb-peb onb-peb--apple" needsVerification={appleNeedsVerification(code)} />
          <GoogleSignInButton locale={locale} returnTo={returnTo} className="onb-peb" needsVerification={code !== null && GOOGLE_VERIFY.has(code)} />
          {/* ONE MAIN WAY, ONE QUIET DOOR TO THE REST (founder, 2026-12-06,
              of four ways in a column: "so many buttons. dont make it
              overwhelming"). Google (and Apple where it is offered) stand
              alone; a passkey and email wait behind "Other ways to sign in". */}
          <Unfolding locale={locale} open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)} label="entryOtherWays">
            <DoorWaysBack locale={locale} passkeys={passkeys} className="onb-peb" />
            <LoginForm locale={locale} />
          </Unfolding>
          <button type="button" className="onb-quiet" onClick={toFirstScreen}>
            {t(locale, "entryNewHere")}
          </button>
        </div>
      </div>
    </main>
  );
}

/* ═══ REMEMBER = SIGN UP ═════════════════════════════════════════════════
   NOTHING HERE NAVIGATES THE PAGE AWAY: the answers live only in this
   page's memory (`onboarding-answers.ts`). Email and "Sign in instead" run
   in the page; Google and Apple on the web run in a popup
   (`lib/auth-popup.ts`); the app uses its own sheets. Each way marks the keep
   pending as it starts, names the account its own result returned
   (`keepFor`), and ends the keep on any other outcome. The signed-in
   onboarding then uploads to exactly that account. */
const CLOSED = "popup_closed";
export function RememberScreen({ locale, onNotNow }: {
  locale: SupportedLocale;
  onNotNow: () => void;
}): JSX.Element {
  const { login, refresh } = useAuth();
  const [open, setOpen] = useState(false);
  const [taken, setTaken] = useState<{ email: string; password: string } | null>(null);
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
    freshAttempt();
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
        <Said sayKey={`remember-${taken ? "taken" : code ?? ""}`} line={line} note={t(locale, noteKey)} />
        <div className="onb-ways">
          {taken ? (
            <>
              <button type="button" className="onb-peb onb-peb--lit" disabled={signingIn} onClick={() => { void signInInstead(); }}>
                {t(locale, signingIn ? "loginSigningIn" : "entrySignInInstead")}
              </button>
              <button type="button" className="onb-quiet" onClick={() => { setTaken(null); setSignInError(null); }}>{t(locale, "onboardingOtherWays")}</button>
            </>
          ) : (
            <>
              {/* Web: popups. App: its own sheets (Apple names its account
                  directly; Google's answer comes by a deep link, so the next
                  account in this page is it). */}
              <AppleSignInButton locale={locale} className="onb-peb onb-peb--apple" needsVerification={appleNeedsVerification(code)}
                onPress={isMobileBuild ? undefined : viaPopup((returnTo) => appleLoginUrl(returnTo, locale))}
                onSignedIn={signedIn} onFailed={endKeep} />
              {/* the app's sheet comes back to onboarding itself, so the page
                  (and an upload) is never navigated away */}
              <GoogleSignInButton locale={locale} className="onb-peb" returnTo="/onboarding"
                needsVerification={code !== null && GOOGLE_VERIFY.has(code)}
                onPress={viaPopup((returnTo) => googleLoginUrl(returnTo, false, locale))}
                onNativeStarted={() => { freshAttempt(); keepNative(); }}
                onNativeEnded={() => { if (currentKeep()?.state === "native") endKeep(); }} />
              <Unfolding locale={locale} open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)}>
                <SignupForm locale={locale} submitLabel="onboardingRememberEmail" handoffNote="onboardingHandoffNote"
                  onSubmitting={() => { freshAttempt(); keepPending(); }} onFailed={endKeep} onSignedIn={signedIn}
                  onEmailTaken={(credentials) => setTaken(credentials)} />
              </Unfolding>
              <div className="onb-not-now">
                <button type="button" className="onb-quiet" onClick={onNotNow}>{t(locale, "onboardingNotNow")}</button>
                <span className="onb-not-now-note">{t(locale, "onboardingNotNowNote")}</span>
              </div>
              <LegalLinks locale={locale} />
            </>
          )}
        </div>
      </div>
    </main>
  );
}
