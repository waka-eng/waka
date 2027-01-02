/**
 * /login page.
 *
 * Hosts two forms behind one switch ("New here? Create account"):
 *   - <SignupForm />  → POST /auth/signup (create account)
 *   - <LoginForm />   → POST /auth/login  (sign in to existing account)
 *
 * Both forms route their success path through the AuthContext rather than
 * the bare API helpers, so that:
 *   - the in-memory `user` state and the localStorage cache are updated
 *     atomically the moment the server confirms the session,
 *   - the route guard on `/` sees a logged-in user on the very next render
 *     instead of bouncing the visitor back to /login because the context
 *     hadn't refreshed yet.
 *
 * Post-auth redirect logic respects `location.state.from` (set by future
 * route-guard redirects, e.g. when an anonymous visitor hits a protected
 * URL and gets bounced here). When absent we default to "/".
 *
 * TWO THINGS THIS PAGE NO LONGER HOLDS, and where to find them.
 *
 *   - `components/GoogleSignIn.tsx` — the other way in. It is a departure
 *     rather than a form: the browser leaves for Google and comes back with
 *     a session or an error code, so the URL that starts it, the button, and
 *     the table of what can come back broken live together there.
 *   - `lib/sign-in-destination.ts` — where a visitor lands afterwards, and
 *     why some answers to that question are refused. It moved because it is
 *     the one rule on this page with security consequences and it needs to
 *     be somewhere a test can execute it.
 *
 * WHAT STAYED, AND WHY IT IS ONE THING. The two forms and the switch read
 * as one flow: the switch under the Google way flips the face and the face
 * swaps the form,
 * and the two forms deliberately validate DIFFERENTLY — signup enforces the
 * password floor, login refuses to, so that an account created under an
 * older policy can still sign in.
 *
 * That asymmetry is the thing a split would endanger, and it is worth being
 * precise about why, because the obvious argument is false: the two rules are
 * NOT near each other. They sit 196 lines apart, and nobody is noticing the
 * difference by reading them side by side. What actually protects it is the
 * explicit comment at `LoginForm`'s pre-flight check saying the omission is
 * deliberate. So the rule is: if these forms are ever split, THAT COMMENT
 * TRAVELS WITH THE FUNCTION. Separate files would strand it and invite the
 * next reader to "de-duplicate" two shapes that are alike by coincidence and
 * different on purpose.
 */

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { CreatureStage } from "../components/onboarding/CreatureStage";
import { SignInScreen } from "../components/onboarding/EntryScreens";
import { Fine, QuietLine, Said } from "../components/onboarding/Skeleton";
import { Unfolding } from "../components/onboarding/Unfolding";
import { useReturnedError } from "../lib/returned-error";
import { discardHeldAnswers } from "../lib/onboarding-answers";
import { SurfaceHeader } from "../components/SurfaceHeader";
import { LEGAL_PRIVACY_VERSION, LEGAL_TERMS_VERSION, LegalConsent, LegalLinks } from "../components/LegalLinks";

import {NativePasswordSignup,SignupAdmission} from "../components/SignupAdmission";
import {isMobileBuild} from "../lib/platform";
import { GoogleSignInButton, oauthErrorMessageKey } from "../components/GoogleSignIn";
import { AppleSignInButton, appleErrorMessageKey, appleNeedsVerification } from "../components/AppleSignIn";
import { DoorWaysBack } from "../components/DoorWaysBack";
import { ApiError } from "../lib/api";
import { neverHeard } from "../lib/api/http";
import type { ApiViewer, LoginFieldErrors, SignupFieldErrors } from "../lib/api";
import { hasSignedInHere, useAuth } from "../lib/auth-context";
import { applyDocumentLocale, formatMessage, isSupportedLocale, readStoredLocale, t, writeStoredLocale } from "../lib/locales";
import type { MessageKey, SupportedLocale } from "../lib/locales";
import { inviteIn, resolveRedirect, safeInAppPath } from "../lib/sign-in-destination";
import { insideAnApp, opensABrowser } from "../lib/in-app-browser";
import { OpenElsewhere } from "../components/OpenElsewhere";
import { caretAtADesk } from "../lib/desk-focus";

/**
 * THE ONE WAY BACK OUT OF THE DOOR, and why there is exactly one.
 *
 * Law 2 of `docs/six-laws.md`: every surface you can enter has a visible way
 * out, and it costs one press. The door is the hardest case in the product,
 * because for most people arriving here there is genuinely nowhere behind
 * them — and a control offering to return a person to a protected URL they
 * were just bounced off would bounce them straight back. A way out that
 * returns you to where you were refused is not a way out, it is a loop.
 *
 * There is one real case, and it is the only one this returns a path for: a
 * stranger reading somebody's PUBLIC page who presses "Create your WAKA".
 * `PublicProfile` sends them here with `state.from` set to `/@handle`, and
 * that page is readable signed out — so going back works, and today nothing
 * offers it. They were reading something, they pressed a button to find out
 * what this is, and the page they were reading is gone with no control
 * anywhere that returns it.
 *
 * SO THE TEST IS "CAN THEY ACTUALLY GET BACK", not "did they come from
 * somewhere". A public handle path is the whole answer to that question while
 * signed out, which is why this matches the shape rather than trusting
 * `from`. It runs `safeInAppPath` first regardless: `from` is visitor-
 * influenced, and `sign-in-destination.ts` is where this product keeps the
 * rule about that.
 */
export function wayBackFrom(from: unknown): string | null {
  const path = safeInAppPath(from);
  if (!path) return null;
  return /^\/@[^/]+$/.test(path) ? path : null;
}

// ---------------------------------------------------------------------------
// Shared constants
// ---------------------------------------------------------------------------

/**
 * Mirror of the server's password policy so the UI can fail fast without a
 * round-trip. Keeping the constant here (instead of importing it across
 * package boundaries) is a deliberate trade-off — the server remains the
 * source of truth via its zod schema, and any drift just means the user
 * gets a server-side error instead of a client-side one. That's safe; the
 * inverse (loose client, strict server) would be the dangerous direction.
 */
const MIN_PASSWORD_LENGTH = 8;

// ---------------------------------------------------------------------------
// Signup form
// ---------------------------------------------------------------------------

interface SignupValues {
  email: string;
  password: string;
  preferredLocale: SupportedLocale;
}

const EMPTY_SIGNUP: SignupValues = {
  email: "",
  password: "",
  preferredLocale: readStoredLocale(),
};

interface SignupFormProps {
  locale?: SupportedLocale;
  /** The page says that nothing could be reached: it is not said here too. */
  saidAbove?: boolean;
  /** the page around the form follows the choice — picking 한국어 must flip
      the whole surface, not just the fields inside the border */
  onLocaleChange?: (locale: SupportedLocale) => void;
  /** Told once the form has passed its own checks and the request starts,
      so the door's creature settles only for a real submit, never for a
      refusal. Says nothing about the outcome and changes nothing in it. */
  onSubmitting?: () => void;
  /** Where the new account goes; absent, the shared return rule decides
      (`resolveRedirect`). Onboarding's "remember" beat sends it back to
      onboarding, which uploads the held answers. */
  destination?: string;
  /** The submit's words, when the surface names the act differently. */
  submitLabel?: MessageKey;
  /** The address already has an account: the surface offers to sign in with
      what was typed instead (onboarding's "Sign in instead"). */
  onEmailTaken?: (credentials: { email: string; password: string }) => void;
  /** In the installed app, what to say when the account must be made in the
      browser (the human check); the remember beat says the answers stay. */
  handoffNote?: MessageKey;
  /** The request was made and did not make an account (any refusal or
      failure): the remember beat ends the keep it set for it. */
  onFailed?: () => void;
  /** The account exists: the surface takes it from here, in the page (the
      remember beat uploads onboarding's answers to it), and nothing navigates. */
  onSignedIn?: (viewer: ApiViewer) => void;
  /** Controlled by a parent sign-up surface (RememberScreen / TodaysDoor) so
      one checkbox covers Google, Apple, and email. When omitted, SignupForm
      renders its own inline checkbox. */
  legalAccepted?: boolean;
  onRequireLegal?: () => void;
}

export function SignupForm(props:SignupFormProps = {}):JSX.Element{
 return isMobileBuild?<NativePasswordSignup locale={props.locale??readStoredLocale()} handoffNote={props.handoffNote}><PasswordForm {...props} admissionOff/></NativePasswordSignup>:<PasswordForm {...props}/>;
}
function PasswordForm({
  locale: shellLocale = readStoredLocale(),
  admissionOff=false,
  onSubmitting,
  destination,
  submitLabel = "loginCreateAccount",
  onEmailTaken,
  onFailed,
  onSignedIn,
  saidAbove = false,
  legalAccepted,
  onRequireLegal,
}: SignupFormProps&{admissionOff?:boolean}): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const { signup, login } = useAuth();

  const [values, setValues] = useState<SignupValues>(() => ({
    ...EMPTY_SIGNUP,
    preferredLocale: shellLocale,
  }));
  const locale = values.preferredLocale;
  const [fieldErrors, setFieldErrors] = useState<SignupFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [shown, setShown] = useState(false);
  const [ownLegalAccepted, setOwnLegalAccepted] = useState(false);
  const [ownLegalError, setOwnLegalError] = useState(false);
  const ownLegalRef = useRef<HTMLInputElement>(null);
  const isLegalAccepted = legalAccepted ?? ownLegalAccepted;
  const [admissionReady,setAdmissionReady]=useState(admissionOff);
  /* ═══ NO ANSWER IS NEVER THE END OF THE WAY IN (2026-12-28) ═══════════
     A dropped connection or a server error used to shut this form for good,
     so an account that might exist was not asked for twice. Asking twice is
     safe, and the server is what makes it so: an address that has an account
     is a 409 before a creation slot or a hash is spent, the unique index
     settles two requests at once, and a human check already used is refused
     and asked for again (`signup_*` below). So the button stays, and this
     holds the address that went unanswered: a 409 for it is most likely the
     account that press made, and what was typed signs in to it. */
  const unanswered=useRef<string|null>(null);
  const [admissionRevision,setAdmissionRevision]=useState(0);

  useEffect(() => {
    setValues((prev) => {
      if (prev.preferredLocale === shellLocale) return prev;
      return { ...prev, preferredLocale: shellLocale };
    });
  }, [shellLocale]);

  function handleChange<K extends keyof SignupValues>(
    key: K,
    value: SignupValues[K],
  ): void {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key as keyof SignupFieldErrors]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key as keyof SignupFieldErrors];
        return next;
      });
    }
    if (formError) setFormError(null);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    if (submittingRef.current || !admissionReady) return;

    // Cheap pre-flight validation so common typos don't even hit the network.
    const local: SignupFieldErrors = {};
    const email = values.email.trim();
    if (!email) {
      local.email = [t(locale, "loginEmailRequired")];
    }
    if (!values.password) {
      local.password = [t(locale, "loginPasswordRequired")];
    } else if (values.password.length < MIN_PASSWORD_LENGTH) {
      local.password = [
        formatMessage(locale, "loginPasswordMin", { count: MIN_PASSWORD_LENGTH }),
      ];
    }
    if (Object.keys(local).length > 0) {
      setFieldErrors(local);
      e.currentTarget.querySelector<HTMLInputElement>(`input[name="${local.email ? "email" : "password"}"]`)?.focus();
      return;
    }
    if (!isLegalAccepted) {
      setFieldErrors({});
      if (onRequireLegal) onRequireLegal();
      else {
        setOwnLegalError(true);
        ownLegalRef.current?.focus();
      }
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    onSubmitting?.();
    setFormError(null);
    setFieldErrors({});
    const enter = (viewer: ApiViewer) => {
      if (onSignedIn) onSignedIn(viewer);
      else navigate(destination ?? resolveRedirect(location, viewer.account.id), { replace: true });
    };
    /* the program link they came with has places of its own */
    const invite = inviteIn(destination ?? resolveRedirect(location));
    try {
      const created = await signup({
        email,
        password: values.password,
        preferredLocale: values.preferredLocale,
        ...(invite ? { invite } : {}),
        agreedToTerms: true,
        attestedAdult: true,
        termsVersion: LEGAL_TERMS_VERSION,
        privacyVersion: LEGAL_PRIVACY_VERSION,
      });
      /* EMAIL AND PASSWORD ONLY (founder, 2026-11-26, from the iOS and
         simplicity audit: "do all 6"): the name and language are asked by
         onboarding's "Let's get you set up", which shows because no `named`
         marker is written here. The language sent is the page's own, which
         that step then confirms. */
      // AuthContext has already cached the user; the route guard on `/`
      // (or the user's pre-redirect destination) will see them as
      // authenticated on the very next render.
      enter(created);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && unanswered.current === email) {
        unanswered.current = null;
        /* not theirs after all, or no answer again: the 409 is said below */
        const made = await login({ email, password: values.password }).catch(() => null);
        if (made) { enter(made); return; }
      }
      onFailed?.();
      if (err instanceof ApiError) {
        /* STATUS 0 IS A DEAD CONNECTION, NOT AN ANSWER, and neither is a
           server error: whether an account was made is not known here. (The
           connection used to surface as the API client's own "network
           unreachable"; only pressing this with the network dead showed it.) */
        if (err.status === 0 || err.status >= 500 && (!err.code?.startsWith("signup_") || err.code === "signup_outcome_unknown")) {
          unanswered.current = email;
          setFormError(t(locale, err.status === 0 && navigator.onLine === false ? "loginNetworkError" : "signupPressAgain"));
        } else if (neverHeard(err)) {
          /* THE HOST HAD NO PLACE FOR THE PRESS (2026-12-30). Nothing they typed
             was looked at, and it was told to be checked. No account was made and
             a human check they passed is unused: both stay, and one press is all.
             After a press that was never answered, this one says nothing of that. */
          setFormError(t(locale, unanswered.current === email ? "signupPressAgain" : "signupNotMade"));
        } else if(err.code === "signup_capacity"||err.code === "signup_busy"){
          if(!admissionOff){setAdmissionReady(false);setAdmissionRevision(v=>v+1);}
          setFormError(t(locale,err.code==="signup_busy"?"signupBusy":"signupCapacity"));
        } else if(err.code?.startsWith("signup_")){
          setAdmissionReady(false);setAdmissionRevision(v=>v+1);setFormError(t(locale,"signupVerificationUnavailable"));
        } else {
          // OFF has no widget to restore readiness. Ordinary correctable
          // errors keep the legacy native form usable; the policy refusals
          // above still hold new attempts.
          if(!admissionOff){setAdmissionReady(false);setAdmissionRevision(v=>v+1);}
          const fields: SignupFieldErrors = {};
          if (err.fieldErrors?.email?.length) fields.email = [t(locale, "loginEmailCheck")];
          if (err.fieldErrors?.password?.length) fields.password = [t(locale, "loginPasswordCheck")];
          if (err.fieldErrors?.name?.length) fields.name = [t(locale, "loginNameTooLong")];
          setFieldErrors(fields);
          if (err.status === 409) { setFormError(t(locale, "signupEmailTaken")); onEmailTaken?.({ email, password: values.password }); }
          /* a Hide My Email relay address is Apple's: the way in is Apple */
          else if (err.code === "apple_relay_email") setFormError(t(locale, "signupAppleRelay"));
          else if (err.code === "legal_consent_required" || err.code === "legal_version_outdated") setFormError(t(locale, "signupLegalRequired"));
          else if (!Object.keys(fields).length) setFormError(t(locale, "signupInputInvalid"));
        }
      } else {
        unanswered.current = email;
        setFormError(t(locale, "signupPressAgain"));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const emailError = fieldErrors.email?.[0];
  const passwordError = fieldErrors.password?.[0];

  return (
    <form className="login-form" onSubmit={handleSubmit} noValidate>
      <label className="field">
        <span className="field-label">{t(locale, "loginEmail")}</span>
        <input
          className="field-input"
          type="email"
          name="email"
          autoComplete="username"
          enterKeyHint="next"
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.form?.querySelector<HTMLInputElement>('input[name="password"]')?.focus(); } }}
          inputMode="email"
          required
          disabled={submitting}
          value={values.email}
          onChange={(e) => handleChange("email", e.target.value)}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? "signup-email-error" : undefined}
        />
      </label>

      <label className="field">
        <span className="field-label" id="signup-password-label">{t(locale, "loginPassword")}</span>
        <input
          className="field-input"
          type={shown ? "text" : "password"}
          name="password"
          aria-labelledby="signup-password-label"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="new-password"
          enterKeyHint="go"
          required
          minLength={MIN_PASSWORD_LENGTH}
          disabled={submitting}
          value={values.password}
          onChange={(e) => handleChange("password", e.target.value)}
          aria-invalid={passwordError ? true : undefined}
          aria-describedby={
            passwordError && !emailError ? "signup-password-error" : undefined
          }
        />
        <ShowPassword locale={locale} shown={shown} onFlip={() => setShown(was => !was)} typed={values.password !== ""} />
      </label>
      <FieldTrouble form="signup" email={emailError} password={passwordError} said={saidAbove && formError === t(locale, "loginNetworkError") ? null : formError} />

      {/* `btn-doorway`: the login page's own submit, and NOT `.profile-card`'s
          save or onboarding's. `.login-card` is shared by four screens, so
          the weight this control needs had to be asked for by name rather
          than inherited by ancestor. */}
      {legalAccepted === undefined ? (
        <LegalConsent
          locale={locale}
          checked={ownLegalAccepted}
          onChange={(checked) => { setOwnLegalAccepted(checked); if (checked) setOwnLegalError(false); }}
          error={ownLegalError ? t(locale, "signupLegalRequired") : null}
          inputRef={ownLegalRef}
          showLinks={false}
        />
      ) : null}
      {!admissionOff&&<SignupAdmission key={admissionRevision} flow="password" locale={locale} onReady={setAdmissionReady}/>}
      <button className="btn-primary btn-doorway" type="submit" aria-busy={submitting || undefined} disabled={submitting||!admissionReady}>
        {submitting ? t(locale, "loginCreatingAccount") : t(locale, submitLabel)}
      </button>
    </form>
  );
}

/** THE PASSWORD CAN BE READ BEFORE IT IS SENT (2026-12-29). It is typed once, on
    a phone, by somebody in a hurry, and WAKA cannot reset one: a letter wrong
    here was an account nobody could open the next day. The word comes with the
    first letter; before it there is nothing to show. */
export function ShowPassword({ locale, shown, onFlip, typed }: { locale: SupportedLocale; shown: boolean; onFlip: () => void; typed: boolean }): JSX.Element | null {
  if (!typed) return null;
  /* the keyboard stays: the press takes no focus from the field */
  return <button type="button" className="field-show" data-act="show-password" onPointerDown={event => event.preventDefault()} onClick={onFlip}>{t(locale, shown ? "passwordHide" : "passwordShow")}</button>;
}

/** ONE THING TO FIX AT A TIME, under the fields (founder, 2026-12-28, of a
    sentence under each field: "조잡하고 못생겼는데?"). Two sentences cut the
    one card of two rows in half; the field it is about is where the cursor
    already stands. */
export function FieldTrouble({ form, email, password, said }: { form: "signup" | "login"; email?: string; password?: string; said?: string | null }): JSX.Element | null {
  const line = email ?? password;
  if (!line && said) return <span className="field-error form-error" role="alert">{said}</span>;
  return line ? <span id={`${form}-${email ? "email" : "password"}-error`} className="field-error" role="alert">{line}</span> : null;
}

// ---------------------------------------------------------------------------
// Login form
// ---------------------------------------------------------------------------

interface LoginValues {
  email: string;
  password: string;
}

const EMPTY_LOGIN: LoginValues = { email: "", password: "" };

/** `email`: an address already typed on the way here, so it is not asked twice. */
export function LoginForm({ locale = readStoredLocale(), email: carried = "", saidAbove = false, onSubmitting, destination, onFailed, onSignedIn }: { locale?: SupportedLocale; email?: string; /** The page says that nothing could be reached: it is not said here too. */ saidAbove?: boolean; onSubmitting?: () => void; destination?: string; onFailed?: () => void; onSignedIn?: (viewer: ApiViewer) => void } = {}): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const [values, setValues] = useState<LoginValues>({ ...EMPTY_LOGIN, email: carried });
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  /**
   * WHY THE KIND IS TRACKED AND NOT INFERRED FROM THE MESSAGE.
   *
   * The recovery line under a failed sign-in used to be rendered on
   * `formError === t(locale, "loginInvalidCredentials")` — comparing a
   * RENDERED SENTENCE to decide what to show. Reword that string and the line
   * silently stops appearing, with nothing failing anywhere: the exact hazard
   * this codebase has spent a week removing from its stylesheets, written
   * fresh into a page the same week. A state flag set where the 401 is
   * actually handled cannot drift from the copy, because it does not read it.
   */
  const [wrongCredentials, setWrongCredentials] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [shown, setShown] = useState(false);
  /* The fields were off while it asked, so focus fell to the page: at a desk
     the caret goes back to the password, the one to type again. */
  const again = useRef(false), form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (submitting || !again.current) return;
    again.current = false;
    caretAtADesk(form.current, 'input[name="password"]');
  });

  function handleChange<K extends keyof LoginValues>(
    key: K,
    value: LoginValues[K],
  ): void {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key as keyof LoginFieldErrors]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key as keyof LoginFieldErrors];
        return next;
      });
    }
    if (formError) setFormError(null);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    if (submittingRef.current) return;

    // Pre-flight: presence only. We deliberately do NOT enforce the password
    // length floor on the login form — existing accounts created before any
    // future policy change must still be able to sign in. The server is the
    // single arbiter of "is this credential valid".
    const local: LoginFieldErrors = {};
    const email = values.email.trim();
    if (!email) local.email = [t(locale, "loginEmailRequired")];
    if (!values.password) local.password = [t(locale, "loginPasswordRequired")];
    if (Object.keys(local).length > 0) {
      setFieldErrors(local);
      e.currentTarget.querySelector<HTMLInputElement>(`input[name="${local.email ? "email" : "password"}"]`)?.focus();
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    onSubmitting?.();
    setFormError(null);
    setWrongCredentials(false);
    setFieldErrors({});
    try {
      const signedIn = await login({ email, password: values.password });
      if (onSignedIn) onSignedIn(signedIn);
      else navigate(destination ?? resolveRedirect(location, signedIn.account.id), { replace: true });
    } catch (err) {
      onFailed?.();
      if (err instanceof ApiError) {
        // A dead connection is not an answer from the server — see the same
        // branch in SignupForm above for why this exists and what it is
        // repairing. Measured: "Login failed: network unreachable" where the
        // catalogue already had the product's own sentence for it.
        if (err.status === 0) {
          setFormError(t(locale, "loginNetworkError"));
        } else if (err.status === 401) {
          setFormError(t(locale, "loginInvalidCredentials"));
          setWrongCredentials(true);
          again.current = true;
        } else if (err.status === 404) {
          // Endpoint not yet wired on the backend (earlier sub-ACs). Surface
          // a useful, non-scary message rather than letting the raw "HTTP
          // 404" bubble through.
          setFormError(
            t(locale, "loginUnavailable"),
          );
        } else if (err.status === 429 && !neverHeard(err)) {
          setFormError(t(locale, "profilePasswordWait"));
        } else {
          const fields: LoginFieldErrors = {};
          if (err.fieldErrors?.email?.length) fields.email = [t(locale, "loginEmailCheck")];
          if (err.fieldErrors?.password?.length) fields.password = [t(locale, "loginPasswordCheck")];
          setFieldErrors(fields);
          if (!Object.keys(fields).length) setFormError(t(locale, "loginFailed"));
        }
      } else {
        setFormError(
          t(locale, "loginNetworkError"),
        );
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const emailError = fieldErrors.email?.[0];
  const passwordError = fieldErrors.password?.[0];

  return (
    <form ref={form} className="login-form" onSubmit={handleSubmit} noValidate>
      <label className="field">
        <span className="field-label">{t(locale, "loginEmail")}</span>
        <input
          className="field-input"
          type="email"
          name="email"
          autoComplete="username"
          enterKeyHint="next"
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.form?.querySelector<HTMLInputElement>('input[name="password"]')?.focus(); } }}
          inputMode="email"
          required
          disabled={submitting}
          value={values.email}
          onChange={(e) => handleChange("email", e.target.value)}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? "login-email-error" : undefined}
        />
      </label>

      <label className="field">
        <span className="field-label" id="login-password-label">{t(locale, "loginPassword")}</span>
        <input
          className="field-input"
          type={shown ? "text" : "password"}
          name="password"
          aria-labelledby="login-password-label"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="current-password"
          enterKeyHint="go"
          required
          disabled={submitting}
          value={values.password}
          onChange={(e) => handleChange("password", e.target.value)}
          aria-invalid={passwordError ? true : undefined}
          aria-describedby={passwordError && !emailError ? "login-password-error" : undefined}
        />
        <ShowPassword locale={locale} shown={shown} onFlip={() => setShown(was => !was)} typed={values.password !== ""} />
      </label>
      <FieldTrouble form="login" email={emailError} password={passwordError} said={saidAbove && formError === t(locale, "loginNetworkError") ? null : formError} />

      {/* `btn-doorway`: the login page's own submit, and NOT `.profile-card`'s
          save or onboarding's. `.login-card` is shared by four screens, so
          the weight this control needs had to be asked for by name rather
          than inherited by ancestor. */}
      <button className="btn-primary btn-doorway" type="submit" aria-busy={submitting || undefined} disabled={submitting}>
        {submitting ? t(locale, "loginSigningIn") : t(locale, "loginTab")}
      </button>

      {/* THE WAY BACK IN, SAID WHERE THE PERSON IS STUCK.
          Found in the heuristic pass, 2026-08-26: there is no password
          reset anywhere in this product — `auth-password.ts` has exactly
          `signup` and `login` — so someone who forgets one is locked out
          of everything they kept, on a door that says "return to what you
          kept". The message said "Incorrect email or password." and
          stopped there, and a person would go looking for the reset link
          that is not there.

          What IS true is that `auth-google.ts` links an existing account
          by VERIFIED email, so Continue with Google below really does open
          the same archive — and it refuses to link an unverified claim,
          which is why saying this is safe rather than an invitation. The
          missing reset is stated plainly rather than left to be
          discovered: this product's whole posture is that it does not have
          quiet corners, and "there is no way to do this" is exactly the
          kind of thing a quiet corner hides.

          Only under the credentials failure. A network error or an
          unavailable endpoint is not a person who has forgotten
          something, and offering them a way back in would be noise.
          Inside KakaoTalk or Instagram Google's button is not here to point
          at (`OpenElsewhere`), so there it says to open a browser first. */}
      {wrongCredentials ? <p className="login-recover">{t(locale, insideAnApp() ? "loginNoResetInApp" : "loginNoResetYet")}</p> : null}
    </form>
  );
}

// ---------------------------------------------------------------------------
// Page shell
// ---------------------------------------------------------------------------

type Mode = "login" | "signup";

/**
 * ═══ THE DOOR IS NOT AN ENTRY ANY MORE ═════════════════════════════════
 *
 * Founder, 2026-11-30: "I hate the current design [the door] ... The first
 * page of the onboarding should also say 'sign in if you have an account',
 * that's where it should be." A signed-out visitor now lands on onboarding
 * (`components/onboarding/Welcome.tsx`), and `/login` is the calm sign-in
 * beat that line opens (`SignInScreen`): the only sign-in surface, and where
 * a link that needs an account sends a visitor, with its destination kept.
 *
 * THE TWO HANDOFFS (`TodaysDoor`): the browser the installed app opens to
 * create an account behind the human check and a cohort link's "sign up"
 * (`?signup=1`), and a Google return that continues into the app
 * (`?mobile=1`). They stand on the same skeleton as sign-in (2026-12-26);
 * what differs is that one page holds both faces and a switch between them.
 *
 * Google or Apple pressed on "Want me to remember this?" run in a popup
 * (`lib/auth-popup.ts`); one that fails lands here inside that popup and
 * only reports back (`AuthDone`).
 */
export default function LoginPage(): JSX.Element {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  /* EVERY ORDINARY WAY IN lets onboarding's answers in memory go: an account
     made from here was not asked for on the remember beat. (A popup's return
     page never renders this: `main.tsx` boots `AuthDone` for it.) */
  useEffect(() => { discardHeldAnswers(); }, []);
  if (params.get("signup") === "1" || params.get("mobile") === "1") return <TodaysDoor passkeys={false} />;
  return <SignIn />;
}
function SignIn(): JSX.Element {
  const [locale] = useState<SupportedLocale>(readStoredLocale);
  useEffect(() => applyDocumentLocale(locale), [locale]);
  return <CreatureStage><SignInScreen locale={locale} /></CreatureStage>;
}
/* ON THE ONE SKELETON (founder, 2026-12-26: "Every single text and design
   component must earn its place"; third whole-flow walk). This was the last
   page before home with its own frame: a creature over a headline, an "Or"
   rule, boxed buttons, a card. It is `onboarding/Skeleton.tsx`'s frame now,
   the same as sign-in and "Want me to remember this?":

     the creature says the headline       and what came back wrong, under it
     Apple, then Google                   the lit pebble, the one act
     email and password                   folded behind the quiet line's first
                                          word; already open where they are
                                          the way in (the app's handoff to
                                          make a password account; KakaoTalk)
     the switch to the other face         the quiet line's second word
     what Google hands over               a quiet line above the pebbles
     the legal links                      the fine print, under everything

   Every field, check, error and link is the one it was: the forms are the
   same two components. Gone, because the skeleton has no place for them: the
   "Or" rule, the line under "Welcome." saying what WAKA is, and the
   creature brightening as a field is typed in (no other page before home
   does). */
function TodaysDoor({ passkeys }: { passkeys: boolean }): JSX.Element {
  const location = useLocation();
  const arrived = new URLSearchParams(location.search);
  // A browser handoff chooses the visible face only; it carries no proof.
  const [mode, setMode] = useState<Mode>(() => arrived.get("signup") === "1" ? "signup" : "login");
  const [locale, setLocale] = useState<SupportedLocale>(() => {
    const hint = arrived.get("preferredLocale");
    if ((arrived.get("mobile") === "1" || arrived.get("signup") === "1") && isSupportedLocale(hint)) return hint;
    /* the language chosen inside another app, before its browser was left (`RememberScreen`) */
    const chosen = arrived.get("lang");
    return isSupportedLocale(chosen) ? chosen : readStoredLocale();
  });
  useEffect(() => applyDocumentLocale(locale), [locale]);
  const navigate = useNavigate();
  /* Why the door is standing here, when the reason is "we could not ask":
     see `AuthContextValue.serverUnreachable`. It never decides access. */
  const { serverUnreachable } = useAuth();
  /* or a press just met it: said in that one place, never under the way in too */
  const [unreached, setUnreached] = useState(false);
  const wayBack = wayBackFrom((location.state as { from?: unknown } | null)?.from);

  /* The OAuth error code (if any) the API redirected back with; the hook
     takes it off the address so a refresh does not repeat it. An `apple_*`
     code is Apple's to word; every other one is Google's. An attempt's own
     error outranks the standing condition (the server cannot be reached). */
  const oauthErrorCode = useReturnedError();
  const oauthErrorKey = appleErrorMessageKey(oauthErrorCode) ?? oauthErrorMessageKey(oauthErrorCode);
  const cannot = unreached || (serverUnreachable && !oauthErrorKey);
  const note = cannot ? t(locale, "loginNetworkError") : oauthErrorKey ? t(locale, oauthErrorKey) : null;

  /* "Welcome back." only to a browser that has been signed in before; a
     first visit is greeted without the claim that it is a return. */
  const [returning] = useState(hasSignedInHere);
  const headline = t(locale, mode === "login" ? (returning ? "loginWelcome" : "loginWelcomeFirst") : "loginBegin");

  /* THE FIELDS ARE OPEN ONLY WHERE THEY ARE THE WAY IN: for the handoff the
     app makes to create an account with a password behind the human check
     (`NativePasswordSignup`, the only caller that names a language), and
     inside another app that Google refuses and that opens no browser of its
     own, or where email was pressed on the page before (`tools/e2e/groups.ts`
     walks a student signing up by email from a cohort link there). */
  const inApp = insideAnApp() !== null, leaves = opensABrowser(), onlyEmail = inApp && !leaves;
  const chose = (location.state as { emailChosen?: unknown } | null)?.emailChosen === true;
  const [open, setOpen] = useState(() => (arrived.get("signup") === "1" && arrived.has("preferredLocale")) || onlyEmail || chose);

  /* ONE SWITCH BETWEEN THE TWO WAYS IN (sign-in board, 2026-11-28). After
     the press, focus moves to the creature's line, which names the new face
     aloud for a screen reader (a field would raise a phone's keyboard). */
  const [switched, setSwitched] = useState(false);
  /* The address signing up found an account for goes to the sign-in face. */
  const [taken, setTaken] = useState("");
  const [legalAccepted, setLegalAccepted] = useState(false);
  const [legalError, setLegalError] = useState(false);
  const legalRef = useRef<HTMLInputElement>(null);
  const requireLegal = (): void => { setLegalError(true); legalRef.current?.focus(); };
  const flip = (): void => { setSwitched(true); setLegalError(false); setMode((now) => (now === "login" ? "signup" : "login")); };
  useEffect(() => {
    if (!switched) return;
    const title = document.getElementById("login-title");
    title?.setAttribute("tabindex", "-1");
    /* never scrolled to: with the fields open the page is taller than a
       phone, and the focus would pull it up under the thumb that pressed */
    title?.focus({ preventScroll: true });
  }, [mode, switched]);
  const returnTo = resolveRedirect(location);
  return (
    <CreatureStage>
      <main className="onb onb--lift onb-entry" data-door={mode}>
        {/* BACK TO WHAT THEY WERE READING: see `wayBackFrom` for why this is
            the only arrival this page can honestly offer a way out of, and
            why most visitors correctly see nothing here. */}
        {wayBack ? <SurfaceHeader locale={locale} className="login-head" back={{ kind: "back", onBack: () => navigate(wayBack) }} /> : null}
        <div className="onb-stage">
          <Said sayKey={`door-${mode}-${oauthErrorCode ?? ""}`} line={headline} note={note} noteRole="alert" titleId="login-title" />
          <div className="onb-ways">
            {/* WHAT GOOGLE HANDS OVER, said before the press, above the
                pebble it is about ("what a page adds stacks above the
                pebble", `Door`): under the fine print it pushed the pebble
                47px up from where sign-in keeps it (MEASURED at 390x760). */}
            {!inApp && (!returning || mode === "signup") && <p className="onb-ways-hint">{t(locale, "loginGoogleDataUse")}</p>}
            {/* INSIDE KAKAOTALK, INSTAGRAM OR THREADS (2026-12-29): Google
                refuses to sign in there, so its pebble is not drawn, and the
                way to a real browser stands in its place: lit in KakaoTalk. */}
            {leaves && open ? null : <OpenElsewhere locale={locale} main={leaves} path={`/login?${new URLSearchParams({ ...(mode === "signup" ? { signup: "1" } : {}), returnTo })}`} />}
            {/* APPLE ABOVE GOOGLE: App Review asks that Sign in with Apple be
                at least as prominent as any other provider (`AppleSignIn.tsx`). */}
            <AppleSignInButton locale={locale} returnTo={returnTo} className="onb-peb onb-peb--apple" needsVerification={appleNeedsVerification(oauthErrorCode)} onUnreached={setUnreached}
              legalAccepted={mode === "signup" ? legalAccepted : undefined} onRequireLegal={mode === "signup" ? requireLegal : undefined} />
            {inApp ? null : <GoogleSignInButton locale={locale} returnTo={returnTo} className="onb-peb onb-peb--lit" needsVerification={oauthErrorCode === "signup_verification_required" || oauthErrorCode === "signup_admission_used" || oauthErrorCode === "signup_closed"} onUnreached={setUnreached}
              legalAccepted={mode === "signup" ? legalAccepted : undefined} onRequireLegal={mode === "signup" ? requireLegal : undefined} />}
            <Unfolding open={open}>
              <div id="login-panel" role="group" aria-labelledby="login-title" key={`panel-${mode}`} className="onb-unfold-group">
                {/* A PASSKEY SIGNS IN ON THIS DOOR TOO, whatever the first
                    visit's flags say (`DoorWaysBack`). */}
                <DoorWaysBack locale={locale} passkeys={passkeys} className="onb-peb" />
                {mode === "login" ? <LoginForm locale={locale} email={taken} saidAbove={cannot} /> : (
                  <SignupForm
                    locale={locale}
                    saidAbove={cannot}
                    legalAccepted={legalAccepted}
                    onRequireLegal={requireLegal}
                    onEmailTaken={({ email }) => setTaken(email)}
                    onLocaleChange={(next) => {
                      setLocale(next);
                      /* remembered, so the sign-in face and the next visit
                         speak it too; the account's own setting takes over
                         after signup */
                      writeStoredLocale(next);
                    }}
                  />
                )}
              </div>
            </Unfolding>
            <QuietLine>
              {onlyEmail ? null : <button type="button" className="onb-quiet" aria-expanded={open} aria-controls="login-panel" onClick={() => setOpen(!open)}>
                {t(locale, open ? "entryFewerOptions" : "entryUseEmail")}
              </button>}
              <button type="button" id="login-switch" className="onb-quiet" onClick={flip}>
                {t(locale, mode === "login" ? "loginSwitchNewHere" : "loginSwitchHaveAccount")} <b>{t(locale, mode === "login" ? "signupTab" : "loginTab")}</b>
              </button>
            </QuietLine>
            <Fine>
              {mode === "signup" ? (
                <LegalConsent
                  locale={locale}
                  checked={legalAccepted}
                  onChange={(checked) => { setLegalAccepted(checked); if (checked) setLegalError(false); }}
                  error={legalError ? t(locale, "signupLegalRequired") : null}
                  inputRef={legalRef}
                />
              ) : (
                <LegalLinks locale={locale} />
              )}
            </Fine>
          </div>
        </div>
      </main>
    </CreatureStage>
  );
}
