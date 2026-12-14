/**
 * ═══ THE FIRST VISIT: HELLO, THEN THE ACCOUNT, THEN THE FIRST SAVE ═════
 *
 * Founder, 2026-12-14, reversing the order below: "we should make people
 * create an account first because they might not have something that's
 * stuck with them like right now ... let's just do the intro and then the
 * first save ... should come after they create an account." So the visit
 * is the greeting, then one sheet that makes the account, with "I already
 * have an account" on it, and the first save happens at home, where every
 * later one does. A guest still exists for the length of that sheet (the
 * passkey, Google and Apple keeps all attach to one); a guest who saved
 * under the old order keeps those saves, shown on the sheet.
 *
 * Founder, 2026-11-29 (the order this replaced): "it's such a standard login experience ... it
 * requires them to create an account even before they know what they're
 * getting themselves into." Board "First visit" (a. new person, b.
 * returning, c. desktop), built as drawn, with its caveats answered:
 *
 *   - THE LINES ARE REAL. The board scripted each reaction; here the save
 *     goes through the same pipeline as a save at home (`react_to_save`,
 *     decided at save time for the person's own app save), and the bubble
 *     looks for the line as home's does (`reactionLooks`). No line, and it
 *     stays "Saved": a template is the generic answer the founder refused.
 *   - FACE ID IS THE PLATFORM'S OWN PROMPT (WebAuthn), named for what this
 *     device will show: Face ID on an iPhone, Touch ID on a Mac, a passkey
 *     elsewhere. Offered only where the server has a relying party and the
 *     browser can make one; never in the installed app (its pages are not
 *     served from the site's origin), which keeps today's door.
 *   - THE MIC IS NOT DRAWN. The board's mic glyph was never wired; a
 *     control that does nothing is a lie (Law 1). Nor is the Chat circle:
 *     a first visit has nobody to talk to until it is kept.
 *   - NO EMAIL LINK YET. The board's "Email me a link" needs a mail
 *     provider, which nothing in this repo has; it will come as its own
 *     piece. The ways in are a passkey, Google, and a password.
 *
 * The material is the dreamy pass's (`material.css`, `motion.css`): the
 * creature's own light, no grain, the home bar's pill and pebbles, home's
 * bubble. Motion only answers the person: a sheet rises when it is asked
 * for, and nothing moves while nobody does.
 */
import { browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { Companion } from './Companion';
import { DialogSurface } from './DialogSurface';
import { googleLoginUrl, oauthErrorMessageKey } from './GoogleSignIn';
import { AppleMark, appleErrorMessageKey, appleLoginUrl, useAppleWay } from './AppleSignIn';
import { SignupAdmission } from './SignupAdmission';
import { SayBubble } from './onboarding/SayBubble';
import { SurfaceHeader } from './SurfaceHeader';
import { PasskeyMark } from './PasskeyMark';
import {
  ApiError, beginGuest, fetchInspirationPage, keepWithPassword,
  registerPasskey, signInWithPasskey, updateGuestProfile,
  type ApiViewer, type FirstVisitConfiguration,
} from '../lib/api';
import { useAuth } from '../lib/auth-context';
import { keepErrorKey, moteSpots, PASSKEY_LABEL, PASSKEY_WAIT, passkeyFlavor, saveLabel } from '../lib/first-visit';
import { applyDocumentLocale, formatMessage, t, writeStoredLocale, type MessageKey, type SupportedLocale } from '../lib/locales';
import { resolveRedirect } from '../lib/sign-in-destination';
import { useMediaQuery } from '../lib/use-media-query';

type Ready = Extract<FirstVisitConfiguration, { enabled: true }>;
type Act = { label: string; onPress: () => void };
type Line = { id: number; text: string; acts?: Act[] };
type SheetName = 'keep' | 'keep-password' | 'ways' | 'password' | 'waiting';
type Saved = { id: string; label: string };

const WIDE = '(min-width: 720px)';

export function FirstVisit({ config, locale: startLocale }: { config: Ready; locale: SupportedLocale }): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const { account, adoptViewer, login } = useAuth();
  const wide = useMediaQuery(WIDE);
  const [locale, setLocaleState] = useState<SupportedLocale>(startLocale);
  const say = useCallback((key: MessageKey) => t(locale, key), [locale]);
  const setLocale = (next: SupportedLocale) => { setLocaleState(next); applyDocumentLocale(next); writeStoredLocale(next); };

  const [begun, setBegun] = useState(Boolean(account?.guest));
  const [checking, setChecking] = useState(false);
  const [saves, setSavesState] = useState<Saved[]>([]);
  /* Saves a guest made under the old order, shown on the sheet. */
  const savesRef = useRef<Saved[]>([]);
  const setSaves = (next: Saved[] | ((now: Saved[]) => Saved[])) => {
    const value = typeof next === 'function' ? next(savesRef.current) : next;
    savesRef.current = value; setSavesState(value);
  };
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sheetError, setSheetError] = useState<string | null>(null);
  const lineSeq = useRef(0);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const [line, setLineState] = useState<Line | null>(null);
  const speak = useCallback((text: string, acts?: Act[]) => setLineState({ id: ++lineSeq.current, text, ...(acts ? { acts } : {}) }), []);

  const passkeys = useMemo(() => config.passkeys && browserSupportsWebAuthn(), [config.passkeys]);
  /* Apple, when the stage has it, sits above Google and in Apple's own white */
  const apple = useAppleWay() === true;
  const flavor = useMemo(() => passkeyFlavor(typeof navigator === 'undefined' ? '' : navigator.userAgent), []);
  const turnstile = config.admission.mode === 'turnstile';

  const finish = useCallback((viewer: ApiViewer) => {
    adoptViewer(viewer);
    navigate(resolveRedirect(location, viewer.account.id), { replace: true });
  }, [adoptViewer, location, navigate]);

  /* The one sheet that makes the account, opened with a line saying what
     comes after it. */
  const askToKeep = useCallback(() => {
    setSheetError(null); setSheet('keep');
    speak(say('firstVisitAccountFirst'));
  }, [say, speak]);

  /* ═══ WHERE THE VISIT STANDS WHEN THE PAGE OPENS ═══════════════════════
     A Google round trip that came back refused, a guest who reloaded, or
     nobody yet. Read once. */
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const params = new URLSearchParams(location.search);
    const error = params.get('error');
    if (error) {
      params.delete('error');
      const search = params.toString();
      navigate({ pathname: location.pathname, search: search ? `?${search}` : '' }, { replace: true, state: location.state });
    }
    if (error) {
      speak(say(keepErrorKey(error) ?? appleErrorMessageKey(error) ?? oauthErrorMessageKey(error) ?? 'oauthFallback'));
    }
    if (account?.guest) {
      void fetchInspirationPage({ limit: 50 }).then((page) => {
        if (!alive.current) return;
        const restored = page.inspirations.slice().reverse().map((row) => ({ id: row.id, label: saveLabel(row.textPreview, say('worldBarKeepScreenshot')) }));
        setSaves(restored);
        if (!error) askToKeep();
      }).catch(() => { if (!error) askToKeep(); });
    } else if (!error) {
      speak(say('firstVisitHello'), [{ label: say('firstVisitShowMe'), onPress: () => showMe() }]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ═══ BEGINNING: the human check, when the stage has one, then a guest ══ */
  const begin = useCallback(async () => {
    try {
      const viewer = await beginGuest(locale);
      adoptViewer(viewer);
      setBegun(true);
      askToKeep();
    } catch (reason) {
      const code = reason instanceof ApiError ? reason.code : undefined;
      speak(say(code === 'guest_capacity' || code === 'signup_capacity' ? 'firstVisitBusy'
        : code?.startsWith('signup_') ? 'signupVerificationUnavailable' : reason instanceof ApiError && reason.status === 0 ? 'loginNetworkError' : 'firstVisitSaveFailed'));
    } finally { setChecking(false); }
  }, [adoptViewer, askToKeep, locale, say, speak]);
  const showMe = () => {
    if (turnstile) { setChecking(true); return; }
    void begin();
  };

  /* ═══ KEEPING IT, AND COMING BACK ══════════════════════════════════════ */
  const close = () => { setSheet(null); setSheetError(null); };
  const keepNameFirst = () => updateGuestProfile({ name: name.trim(), preferredLocale: locale });
  const failedKeep = (reason: unknown) => {
    const code = reason instanceof ApiError ? reason.code : undefined;
    setSheetError(say(code === 'email_taken' ? 'firstVisitEmailTaken' : code === 'apple_relay_email' ? 'signupAppleRelay' : code === 'guest_gone' ? 'firstVisitGone'
      : code === 'keep_wait' ? 'firstVisitKeepWait' : reason instanceof ApiError && reason.status === 0 ? 'loginNetworkError'
        : reason instanceof ApiError && reason.status === 400 ? 'loginEmailCheck' : 'firstVisitPasskeyFailed'));
  };
  const withPasskey = async (keeping: boolean) => {
    if (busy) return;
    const back: SheetName = keeping ? 'keep' : 'ways';
    setBusy(true); setSheetError(null); setSheet('waiting');
    try {
      finish(keeping ? await registerPasskey({ name: name.trim(), preferredLocale: locale }) : await signInWithPasskey());
    } catch (reason) {
      setSheet(back);
      /* Cancelling the prompt is a choice, not a failure: no words for it. */
      if (!(reason instanceof Error && reason.name === 'NotAllowedError')) failedKeep(reason);
    } finally { setBusy(false); }
  };
  const withGoogle = async (keeping: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      if (keeping) await keepNameFirst();
      const url = googleLoginUrl(keeping ? '/' : resolveRedirect(location), false, locale);
      window.location.assign(keeping ? `${url}&keep=1` : url);
    } catch (reason) { failedKeep(reason); setBusy(false); }
  };
  const withApple = async (keeping: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      if (keeping) await keepNameFirst();
      window.location.assign(appleLoginUrl(keeping ? '/' : resolveRedirect(location), locale, keeping));
    } catch (reason) { failedKeep(reason); setBusy(false); }
  };
  const withPassword = async (event: FormEvent, keeping: boolean) => {
    event.preventDefault();
    const address = email.trim();
    if (!address || !password || busy) return;
    if (keeping && password.length < 8) { setSheetError(formatMessage(locale, 'loginPasswordMin', { count: 8 })); return; }
    setBusy(true); setSheetError(null);
    try {
      if (keeping) { await keepNameFirst(); finish(await keepWithPassword(address, password)); }
      else { const viewer = await login({ email: address, password }); navigate(resolveRedirect(location, viewer.account.id), { replace: true }); }
    } catch (reason) {
      if (!keeping && reason instanceof ApiError && reason.status === 401) setSheetError(say('loginInvalidCredentials'));
      else if (reason instanceof ApiError && reason.status === 429) setSheetError(say('profilePasswordWait'));
      else failedKeep(reason);
    } finally { setBusy(false); }
  };
  const openWays = () => { setSheetError(null); setSheet('ways'); speak(say('loginWelcome')); };

  /* ═══ WHAT IS DRAWN ════════════════════════════════════════════════════ */
  const size = wide ? 164 : 126;
  const motes = moteSpots(Math.min(saves.length, 7), size);
  const waitKey = PASSKEY_WAIT[flavor];
  const passkeyWord = say(PASSKEY_LABEL[flavor]);

  return (
    <main className="waka-first" data-wide={wide ? '' : undefined}>
      <div className="waka-first-bloom" aria-hidden="true" />
      <section className="waka-first-stage" aria-live="polite">
        <div className="waka-first-say">
          {line ? (
            <SayBubble say={String(line.id)} className="waka-first-bubble">
              <p className="waka-first-line">{line.text}</p>
              {line.acts?.length ? (
                <span className="jar-char-bubble-acts waka-first-acts">
                  {line.acts.map((act) => <button key={act.label} type="button" className="jar-char-bubble-act" onClick={act.onPress}>{act.label}</button>)}
                </span>
              ) : null}
            </SayBubble>
          ) : null}
        </div>
        <div className="waka-first-hero" style={{ width: size, height: size }}>
          {motes.map((spot, index) => (
            <span key={index} className="waka-first-mote" aria-hidden="true" style={{ translate: `${spot.x}px ${spot.y}px` }} />
          ))}
          <Companion size={size} />
        </div>
      </section>

      {checking ? (
        <div className="waka-first-check">
          <SignupAdmission flow="guest" locale={locale} onReady={(ready) => { if (ready) void begin(); }} />
        </div>
      ) : null}

      {begun ? (
        sheet === null && !busy ? <button type="button" className="waka-first-quiet" onClick={askToKeep}>{say('firstVisitMakeAccount')}</button> : null
      ) : (
        <button type="button" className="waka-first-quiet" onClick={openWays}>{say('firstVisitBeenHere')}</button>
      )}

      {sheet === 'keep' ? (
        <Sheet locale={locale} onClose={close} title={say('firstVisitKeepTitle')}>
          <p className="waka-first-note">{say('firstVisitKeepNote')}</p>
          {saves.length ? <ul className="waka-first-chips">{saves.map((saved) => <li key={saved.id} className="waka-first-chip"><span>{saved.label || say('worldBarKeepScreenshot')}</span></li>)}</ul> : null}
          <label className="waka-first-field">
            <span className="waka-first-label">{say('firstVisitNameLabel')}</span>
            <input className="waka-first-well" type="text" autoComplete="name" maxLength={120} value={name}
              placeholder={say('firstVisitNamePlaceholder')} onChange={(event) => setName(event.target.value)} />
          </label>
          <div className="waka-first-langs" role="group" aria-label={say('firstVisitLanguage')}>
            <button type="button" className="waka-first-lang" aria-pressed={locale === 'en-US'} lang="en" onClick={() => setLocale('en-US')}>English</button>
            <button type="button" className="waka-first-lang" aria-pressed={locale === 'ko-KR'} lang="ko" onClick={() => setLocale('ko-KR')}>한국어</button>
          </div>
          {sheetError ? <p className="waka-first-error" role="alert">{sheetError}</p> : null}
          {passkeys ? <button type="button" className="waka-first-lit" disabled={busy} onClick={() => void withPasskey(true)}><PasskeyMark />{passkeyWord}</button> : null}
          {apple ? <AppleWay locale={locale} disabled={busy} onPress={() => void withApple(true)} /> : null}
          <GoogleWay locale={locale} lit={!passkeys && !apple} disabled={busy} onPress={() => void withGoogle(true)} />
          <button type="button" className="waka-first-text waka-first-text--quiet" onClick={() => { setSheetError(null); setSheet('keep-password'); }}>{say('firstVisitUsePassword')}</button>
          <button type="button" className="waka-first-text waka-first-text--quiet" onClick={openWays}>{say('firstVisitHaveAccount')}</button>
        </Sheet>
      ) : null}

      {sheet === 'ways' ? (
        <Sheet locale={locale} onClose={close} srTitle={say('loginWelcome')}>
          {sheetError ? <p className="waka-first-error" role="alert">{sheetError}</p> : null}
          {passkeys ? <button type="button" className="waka-first-lit" disabled={busy} onClick={() => void withPasskey(false)}><PasskeyMark />{passkeyWord}</button> : null}
          {apple ? <AppleWay locale={locale} disabled={busy} onPress={() => void withApple(false)} /> : null}
          <GoogleWay locale={locale} lit={!passkeys && !apple} disabled={busy} onPress={() => void withGoogle(false)} />
          <button type="button" className="waka-first-text waka-first-text--quiet" onClick={() => { setSheetError(null); setSheet('password'); }}>{say('firstVisitUsePassword')}</button>
        </Sheet>
      ) : null}

      {sheet === 'password' || sheet === 'keep-password' ? (
        <Sheet locale={locale} onClose={close} title={say(sheet === 'keep-password' ? 'firstVisitPasswordTitle' : 'loginTab')}
          onBack={() => { setSheetError(null); setSheet(sheet === 'keep-password' ? 'keep' : 'ways'); }}>
          <form className="waka-first-form" onSubmit={(event) => void withPassword(event, sheet === 'keep-password')}>
            <label className="waka-first-field">
              <span className="waka-first-label">{say('loginEmail')}</span>
              <input className="waka-first-well" type="email" autoComplete="email" inputMode="email" autoFocus required maxLength={254}
                value={email} onChange={(event) => setEmail(event.target.value)} />
            </label>
            <label className="waka-first-field">
              <span className="waka-first-label">{say('loginPassword')}</span>
              <input className="waka-first-well" type="password" autoComplete={sheet === 'keep-password' ? 'new-password' : 'current-password'} required maxLength={200}
                value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            {sheetError ? <p className="waka-first-error" role="alert">{sheetError}</p> : null}
            <button type="submit" className="waka-first-lit" disabled={busy || !email.trim() || !password}>{say(sheet === 'keep-password' ? 'firstVisitKeepThem' : 'loginTab')}</button>
          </form>
        </Sheet>
      ) : null}

      {sheet === 'waiting' ? (
        <Sheet locale={locale} onClose={() => undefined} srTitle={say(waitKey)} closable={false}>
          <div className="waka-first-waiting">
            <span className="waka-first-ring" aria-hidden="true"><PasskeyMark /></span>
            <p className="waka-first-note" role="status">{say(waitKey)}</p>
          </div>
        </Sheet>
      ) : null}
    </main>
  );
}

/** A sheet from the foot, over the creature. Its way out is the shared
    header's (one navigation system): X closes a first sheet, "<" steps
    back from one opened inside it, and Escape and the scrim do what X
    does. While the platform's passkey prompt is up, that prompt is the way
    out, and the sheet only says what it is waiting for. */
function Sheet({ locale, onClose, onBack, title, srTitle, children, closable = true }: { locale: SupportedLocale; onClose: () => void;
  onBack?: () => void; title?: string; srTitle?: string; children: ReactNode; closable?: boolean }): JSX.Element {
  return (
    <div className="waka-first-layer">
      {closable ? <button type="button" className="waka-first-scrim" aria-label={t(locale, 'worldClose')} tabIndex={-1} onClick={onClose} /> : <div className="waka-first-scrim" aria-hidden="true" />}
      <DialogSurface className="waka-first-sheet" aria-label={title ?? srTitle} onClose={closable ? onClose : () => undefined}>
        <SurfaceHeader locale={locale} className="waka-first-head" title={title} srTitle={srTitle}
          back={onBack ? { kind: 'back', onBack } : { kind: 'close', onBack: onClose, disabled: !closable }} />
        {children}
      </DialogSurface>
    </div>
  );
}

/** Apple's way, in Apple's white with its logo and words in black (Human
    Interface Guidelines), the board's pill and height around it. */
function AppleWay({ locale, disabled, onPress }: { locale: SupportedLocale; disabled: boolean; onPress: () => void }): JSX.Element {
  return (
    <button type="button" className="waka-first-apple" disabled={disabled} onClick={onPress}>
      <AppleMark className="waka-first-g" />
      <span>{t(locale, 'loginAppleContinue')}</span>
    </button>
  );
}

function GoogleWay({ locale, lit, disabled, onPress }: { locale: SupportedLocale; lit: boolean; disabled: boolean; onPress: () => void }): JSX.Element {
  return (
    <button type="button" className={lit ? 'waka-first-lit' : 'waka-first-pebble'} disabled={disabled} onClick={onPress}>
      <svg className="waka-first-g" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
        <path fill="#4285F4" d="M17.64 9.2045c0-.6381-.0573-1.2518-.1636-1.8409H9v3.4814h4.8436c-.2086 1.125-.8427 2.0782-1.7959 2.7164v2.2581h2.9087c1.7018-1.5668 2.6836-3.8741 2.6836-6.615z" />
        <path fill="#34A853" d="M9 18c2.43 0 4.4673-.806 5.9564-2.1805l-2.9087-2.2581c-.8059.54-1.8368.8595-3.0477.8595-2.344 0-4.3282-1.5831-5.0359-3.7104H.9573v2.3318C2.4382 15.9831 5.4818 18 9 18z" />
        <path fill="#FBBC05" d="M3.9641 10.71c-.18-.54-.2823-1.1168-.2823-1.71s.1023-1.17.2823-1.71V4.9582H.9573A8.9965 8.9965 0 0 0 0 9c0 1.4523.3477 2.8268.9573 4.0418L3.9641 10.71z" />
        <path fill="#EA4335" d="M9 3.5795c1.3214 0 2.5077.4541 3.4405 1.346l2.5813-2.5814C13.4632.8918 11.426 0 9 0 5.4818 0 2.4382 2.0168.9573 4.9582L3.9641 7.29C4.6718 5.1627 6.656 3.5795 9 3.5795z" />
      </svg>
      <span>{t(locale, 'loginGoogleContinue')}</span>
    </button>
  );
}
