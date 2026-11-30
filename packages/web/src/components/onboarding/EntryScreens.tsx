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
 *     on this device go up the moment it exists (`lib/held-upload.ts`).
 *
 * Errors and cancellations change the creature's line, never add a banner.
 * Nothing here has an X: the acts are words (Fewer options, Not now).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { AppleSignInButton, appleErrorMessageKey, appleNeedsVerification } from "../AppleSignIn";
import { DoorWaysBack, usePasskeysHere } from "../DoorWaysBack";
import { GoogleSignInButton, oauthErrorMessageKey } from "../GoogleSignIn";
import { LegalLinks } from "../LegalLinks";
import { useNativeBack } from "../SurfaceHeader";
import { LoginForm, SignupForm } from "../../pages/Login";
import { ApiError } from "../../lib/api";
import { useReturnedError } from "../../lib/returned-error";
import { useAuth } from "../../lib/auth-context";
import { claimedDestination, prepareHeldClaim, startHeldClaim } from "../../lib/held-answers";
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
function Unfolding({ locale, open, onOpen, onClose, children }: {
  locale: SupportedLocale; open: boolean; onOpen: () => void; onClose: () => void; children: ReactNode;
}): JSX.Element {
  const [ever, setEver] = useState(open);
  useEffect(() => { if (open) setEver(true); }, [open]);
  return (
    <>
      {open ? null : <button type="button" className="onb-quiet" onClick={onOpen}>{t(locale, "entryUseEmail")}</button>}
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
          <DoorWaysBack locale={locale} passkeys={passkeys} className="onb-peb" />
          <Unfolding locale={locale} open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)}>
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

/* ═══ REMEMBER = SIGN UP ═════════════════════════════════════════════════ */
export function RememberScreen({ locale, returnedError, onNotNow }: {
  locale: SupportedLocale;
  /** An OAuth code that came back from a way pressed here. */
  returnedError: string | null;
  onNotNow: () => void;
}): JSX.Element {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [open, setOpen] = useState(false);
  const [taken, setTaken] = useState<{ email: string; password: string } | null>(null);
  const [madeElsewhere, setMadeElsewhere] = useState(false);
  /* THE CLAIM, PREPARED AS THE BEAT SHOWS: its nonce is written on the held
     rows now, so pressing Google or Apple only has to set this tab's claim
     (synchronous) before the page leaves. Until it is ready the ways still
     work; an account made then simply receives nothing (fail closed). */
  const [prepared, setPrepared] = useState<{ nonce: string; heldSetId: string } | null>(null);
  useEffect(() => { let live = true; void prepareHeldClaim().then((value) => { if (live) setPrepared(value); }); return () => { live = false; }; }, []);
  /* back into onboarding, carrying the nonce: there the held answers go up,
     then the name is asked */
  const REMEMBERED_AT = claimedDestination(prepared);
  const claim = () => startHeldClaim(prepared);
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState<MessageKey | null>(null);
  const code = returnedError;
  const cancelled = code !== null && CANCELLED.has(code);

  const line = taken ? t(locale, "entryEmailTaken") : cancelled ? t(locale, "entryCancelled") : t(locale, "onboardingRememberAsk");
  const noteKey: MessageKey | null = signInError ?? (taken ? "entryEmailTakenNote" : cancelled ? "entryRememberCancelledNote" : oauthLine(code) ?? "onboardingRememberNote");

  const signInInstead = async () => {
    if (!taken || signingIn) return;
    setSigningIn(true); setSignInError(null);
    claim();
    try {
      await login(taken);
      navigate(REMEMBERED_AT, { replace: true });
    } catch (reason) {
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
              {/* Apple and Google leave the page; the claim is marked first, so
                  whatever account comes back, the answers follow it. */}
              <div className="onb-ways-one" onClickCapture={() => claim()}>
                <AppleSignInButton locale={locale} returnTo={REMEMBERED_AT} className="onb-peb onb-peb--apple" needsVerification={appleNeedsVerification(code)} />
              </div>
              <div className="onb-ways-one" onClickCapture={() => claim()}>
                <GoogleSignInButton locale={locale} returnTo={REMEMBERED_AT} className="onb-peb"
                  needsVerification={code !== null && GOOGLE_VERIFY.has(code)} />
              </div>
              <Unfolding locale={locale} open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)}>
                <SignupForm locale={locale} destination={REMEMBERED_AT} submitLabel="onboardingRememberEmail" handoffNote="onboardingHandoffNote"
                  onSubmitting={() => claim()} onEmailTaken={(credentials) => setTaken(credentials)} />
              </Unfolding>
              {/* THE INSTALLED APP, WHEN THE ACCOUNT IS MADE IN THE BROWSER (the
                  human check lives there). The answers cannot follow to the
                  browser, so they stay in the app, the person is told so, and
                  signing in here afterwards (a fresh claim) brings them in. */}
              {isMobileBuild ? (
                madeElsewhere ? (
                  <LoginForm locale={locale} destination={REMEMBERED_AT} onSubmitting={() => claim()} />
                ) : (
                  <button type="button" className="onb-quiet" onClick={() => setMadeElsewhere(true)}>{t(locale, "onboardingHandoffSignIn")}</button>
                )
              ) : null}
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
