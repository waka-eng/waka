/**
 * ═══ THE FIRST VISIT: THE EXPERIENCE FIRST, THE ACCOUNT LAST ═══════════
 *
 * Founder, 2026-11-29: "it's such a standard login experience ... it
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
 *   - AN EMPTY EMAIL IS NOT SENT. The board's "your email" fallback became
 *     a field that must hold an address before Send link does anything.
 *
 * The material is the dreamy pass's (`material.css`, `motion.css`): the
 * creature's own light, no grain, the home bar's pill and pebbles, home's
 * bubble. Motion only answers the person: a save lands as a mote of light
 * and a flare on the creature, a sheet rises when it is asked for, and
 * nothing moves while nobody does.
 */
import { browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { Companion } from './Companion';
import { DialogSurface } from './DialogSurface';
import { googleLoginUrl, oauthErrorMessageKey } from './GoogleSignIn';
import { HomeActionIcon } from './HomeActionIcon';
import { SignupAdmission } from './SignupAdmission';
import { SayBubble } from './onboarding/SayBubble';
import { SurfaceHeader } from './SurfaceHeader';
import {
  ApiError, beginGuest, completeEmailLink, createInspiration, fetchInspirationPage, fetchSaveReaction, keepWithPassword, markReactionSaid,
  presignAttachment, registerPasskey, requestEmailLink, signInWithPasskey, updateGuestProfile, uploadToPresignedUrl,
  type ApiViewer, type FirstVisitConfiguration,
} from '../lib/api';
import { useAuth } from '../lib/auth-context';
import { keepErrorKey, moteSpots, PASSKEY_LABEL, PASSKEY_WAIT, passkeyFlavor, REMEMBER_EVERY, saveLabel, writtenSave } from '../lib/first-visit';
import { inspectInspirationPhoto, PHOTO_ACCEPT, PhotoRefused } from '../lib/inspiration-photo';
import { reactionLooks } from '../lib/kept-bubble';
import { applyDocumentLocale, formatMessage, t, writeStoredLocale, type MessageKey, type SupportedLocale } from '../lib/locales';
import { resolveRedirect } from '../lib/sign-in-destination';
import { useMediaQuery } from '../lib/use-media-query';

type Ready = Extract<FirstVisitConfiguration, { enabled: true }>;
type Act = { label: string; onPress: () => void };
type Line = { id: number; text: string; acts?: Act[] };
type SheetName = 'write' | 'keep' | 'keep-email' | 'keep-password' | 'ways' | 'email' | 'password' | 'waiting';
type Saved = { id: string; label: string };

const WIDE = '(min-width: 720px)';
const REMEMBER_AFTER_MS = 2_600;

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
  /* Read by lines asked for later (the ask to remember), so they see the
     saves as they are then, not as they were when the save was made. */
  const savesRef = useRef<Saved[]>([]);
  const setSaves = (next: Saved[] | ((now: Saved[]) => Saved[])) => {
    const value = typeof next === 'function' ? next(savesRef.current) : next;
    savesRef.current = value; setSavesState(value);
  };
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [busy, setBusy] = useState(false);
  const [flare, setFlare] = useState(0);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [draft, setDraft] = useState('');
  const [sheetError, setSheetError] = useState<string | null>(null);
  const lineSeq = useRef(0);
  const saveSeq = useRef(0);
  const timers = useRef<number[]>([]);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; timers.current.forEach((id) => window.clearTimeout(id)); }, []);
  const later = (run: () => void, ms: number) => { timers.current.push(window.setTimeout(() => { if (alive.current) run(); }, ms)); };

  const [line, setLineState] = useState<Line | null>(null);
  const speak = useCallback((text: string, acts?: Act[]) => setLineState({ id: ++lineSeq.current, text, ...(acts ? { acts } : {}) }), []);

  const passkeys = useMemo(() => config.passkeys && browserSupportsWebAuthn(), [config.passkeys]);
  const flavor = useMemo(() => passkeyFlavor(typeof navigator === 'undefined' ? '' : navigator.userAgent), []);
  const turnstile = config.admission.mode === 'turnstile';
  /* With the first visit switched off, a guest can still keep what it
     saved, and cannot save more. */
  const atLimit = saves.length >= config.limits.saves || !config.saving;

  const finish = useCallback((viewer: ApiViewer) => {
    adoptViewer(viewer);
    navigate(resolveRedirect(location, viewer.account.id), { replace: true });
  }, [adoptViewer, location, navigate]);

  const askToRemember = useCallback(() => {
    speak(say('firstVisitRemember'), [
      { label: say('firstVisitRememberYes'), onPress: () => { setSheetError(null); setSheet('keep'); } },
      ...(config.saving && savesRef.current.length < config.limits.saves ? [{ label: say('firstVisitRememberNotYet'), onPress: () => speak(say('firstVisitMore')) }] : []),
    ]);
  }, [config.limits.saves, config.saving, say, speak]);

  /* ═══ WHERE THE VISIT STANDS WHEN THE PAGE OPENS ═══════════════════════
     A link from an email, a Google round trip that came back refused, a
     guest who reloaded, or nobody yet. Read once. */
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const params = new URLSearchParams(location.search);
    const token = params.get('link');
    const error = params.get('error');
    if (token || error) {
      /* The token leaves the address bar before anything else happens, so
         it is in no history entry, referrer or screenshot after this. */
      params.delete('link'); params.delete('error');
      const search = params.toString();
      navigate({ pathname: location.pathname, search: search ? `?${search}` : '' }, { replace: true, state: location.state });
    }
    if (token) {
      speak(say('firstVisitOpeningLink'));
      const linkFailed = (reason: unknown) => {
        const code = reason instanceof ApiError ? reason.code : undefined;
        speak(say(code === 'link_other_browser' ? 'firstVisitLinkOtherDevice' : code === 'guest_gone' ? 'firstVisitGone'
          : code === 'email_taken' ? 'firstVisitEmailTaken' : reason instanceof ApiError && reason.status === 0 ? 'loginNetworkError' : 'firstVisitLinkUsed'));
      };
      void completeEmailLink(token).then(finish).catch((reason: unknown) => {
        /* A SIGN IN LINK OPENED IN ANOTHER BROWSER NEVER SIGNS IN BY
           ITSELF: it names the account (masked) and waits to be asked, so a
           link someone else sent cannot quietly put this browser in their
           account. */
        if (reason instanceof ApiError && reason.code === 'link_confirm' && reason.confirmEmail) {
          speak(formatMessage(locale, 'firstVisitConfirmLink', { email: reason.confirmEmail }), [
            { label: say('loginTab'), onPress: () => { speak(say('firstVisitOpeningLink')); void completeEmailLink(token, true).then(finish).catch(linkFailed); } },
            { label: say('firstVisitNotMe'), onPress: () => speak(say('firstVisitHello'), [{ label: say('firstVisitShowMe'), onPress: () => showMe() }]) },
          ]);
          return;
        }
        linkFailed(reason);
      });
    } else if (error) {
      speak(say(keepErrorKey(error) ?? oauthErrorMessageKey(error) ?? 'oauthFallback'));
    }
    if (account?.guest) {
      void fetchInspirationPage({ limit: 50 }).then((page) => {
        if (!alive.current) return;
        const restored = page.inspirations.slice().reverse().map((row) => ({ id: row.id, label: saveLabel(row.textPreview, say('worldBarKeepScreenshot')) }));
        setSaves(restored);
        if (!token && !error) { if (restored.length >= REMEMBER_EVERY || !config.saving) askToRemember(); else speak(say('firstVisitAsk')); }
      }).catch(() => { if (!token && !error) speak(say('firstVisitAsk')); });
    } else if (!token && !error) {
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
      speak(say('firstVisitAsk'));
    } catch (reason) {
      const code = reason instanceof ApiError ? reason.code : undefined;
      speak(say(code === 'guest_capacity' || code === 'signup_capacity' ? 'firstVisitBusy'
        : code?.startsWith('signup_') ? 'signupVerificationUnavailable' : reason instanceof ApiError && reason.status === 0 ? 'loginNetworkError' : 'firstVisitSaveFailed'));
    } finally { setChecking(false); }
  }, [adoptViewer, locale, say, speak]);
  const showMe = () => {
    if (turnstile) { setChecking(true); speak(say('firstVisitAsk')); return; }
    void begin();
  };

  /* ═══ A SAVE, AND THE LINE BACK ════════════════════════════════════════ */
  const hearBack = useCallback((id: string, media: boolean, count: number, seq: number) => {
    const looks = reactionLooks(media);
    const settle = () => { if (seq === saveSeq.current && count % REMEMBER_EVERY === 0) later(askToRemember, REMEMBER_AFTER_MS); };
    const look = (index: number) => {
      if (seq !== saveSeq.current) return;
      if (index >= looks.length) { settle(); return; }
      later(() => {
        void fetchSaveReaction(id).then((reaction) => {
          if (seq !== saveSeq.current) return;
          if (reaction.phase === 'ready') { speak(reaction.line); void markReactionSaid(id).catch(() => undefined); settle(); }
          else if (reaction.phase === 'none') settle();
          else look(index + 1);
        }).catch(() => settle());
      }, looks[index]!);
    };
    look(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askToRemember, speak]);

  const landed = (id: string, label: string, media: boolean) => {
    const count = savesRef.current.length + 1;
    setSaves((now) => [...now, { id, label }]);
    setFlare((n) => n + 1);
    speak(say('worldBubbleKept'));
    hearBack(id, media, count, ++saveSeq.current);
  };
  const refused = (reason: unknown) => {
    if (reason instanceof ApiError && reason.code === 'guest_save_limit') { speak(say('firstVisitAtLimit'), [{ label: say('firstVisitRememberYes'), onPress: () => setSheet('keep') }]); return; }
    if (reason instanceof ApiError && reason.status === 401) { setBegun(false); speak(say('firstVisitGone'), [{ label: say('firstVisitShowMe'), onPress: () => showMe() }]); return; }
    if (reason instanceof PhotoRefused) { speak(say(reason.reason)); return; }
    speak(say(reason instanceof ApiError && reason.status === 0 ? 'loginNetworkError' : 'firstVisitSaveFailed'));
  };

  const saveWords = async (event: FormEvent) => {
    event.preventDefault();
    const words = draft.trim();
    if (!words || busy || !begun) return;
    setBusy(true); setSheet(null);
    try {
      const made = await createInspiration(writtenSave(words), { requestId: crypto.randomUUID() });
      setDraft('');
      landed(made.id, saveLabel(words, ''), writtenSave(words).attachments !== undefined);
    } catch (reason) { refused(reason); } finally { setBusy(false); }
  };

  const photos = useRef<HTMLInputElement>(null);
  const savePicture = async (file: File) => {
    if (busy || !begun) return;
    setBusy(true);
    try {
      const checked = await inspectInspirationPhoto(file);
      const signed = await presignAttachment({ filename: checked.name || 'picture', contentType: checked.type, size: checked.size });
      await uploadToPresignedUrl(signed.uploadUrl, checked, signed.headers);
      const made = await createInspiration({ text: '', kind: 'image', source: 'app',
        attachments: [{ type: 'image', key: signed.key, contentType: checked.type, size: checked.size }] }, { requestId: crypto.randomUUID() });
      landed(made.id, say('worldBarKeepScreenshot'), true);
    } catch (reason) { refused(reason); } finally { setBusy(false); }
  };

  /* ═══ KEEPING IT, AND COMING BACK ══════════════════════════════════════ */
  const close = () => { setSheet(null); setSheetError(null); };
  const keepNameFirst = () => updateGuestProfile({ name: name.trim(), preferredLocale: locale });
  const failedKeep = (reason: unknown) => {
    const code = reason instanceof ApiError ? reason.code : undefined;
    setSheetError(say(code === 'email_taken' ? 'firstVisitEmailTaken' : code === 'guest_gone' ? 'firstVisitGone'
      : code === 'email_link_limit' ? 'firstVisitTooManyLinks' : reason instanceof ApiError && reason.status === 0 ? 'loginNetworkError'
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
  const sendLink = async (event: FormEvent, keeping: boolean) => {
    event.preventDefault();
    const address = email.trim();
    if (!address || busy) return;
    setBusy(true); setSheetError(null);
    try {
      if (keeping) await keepNameFirst();
      await requestEmailLink(address, keeping ? 'keep' : 'sign_in', locale);
      setSheet(null);
      speak(formatMessage(locale, keeping ? 'firstVisitSentKeep' : 'firstVisitSentSignIn', { email: address }),
        [{ label: say('firstVisitDifferentEmail'), onPress: () => setSheet(keeping ? 'keep-email' : 'email') }]);
    } catch (reason) { failedKeep(reason); } finally { setBusy(false); }
  };
  const withPassword = async (event: FormEvent, keeping: boolean) => {
    event.preventDefault();
    const address = email.trim();
    if (!address || !password || busy) return;
    if (keeping && password.length < 8) { setSheetError(formatMessage(locale, 'loginPasswordMin', { count: 8 })); return; }
    setBusy(true); setSheetError(null);
    try {
      if (keeping) {
        await keepNameFirst();
        await keepWithPassword(address, password);
        setSheet(null); setPassword('');
        speak(formatMessage(locale, 'firstVisitSentKeep', { email: address }),
          [{ label: say('firstVisitDifferentEmail'), onPress: () => setSheet('keep-password') }]);
      }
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
          <Companion size={size} flareKey={flare} />
        </div>
      </section>

      {checking ? (
        <div className="waka-first-check">
          <SignupAdmission flow="guest" locale={locale} onReady={(ready) => { if (ready) void begin(); }} />
        </div>
      ) : null}

      {begun && config.saving ? (
        <div className="waka-home-bar waka-first-bar">
          <div className="waka-home-bar-row">
            {wide ? (
              <form className="waka-home-bar-pill waka-first-inline" onSubmit={saveWords}>
                <input className="waka-first-inline-field" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={10_000}
                  placeholder={say('firstVisitWritePlaceholder')} aria-label={say('worldBarKeepThought')} enterKeyHint="send" disabled={atLimit} />
                <button type="submit" className="waka-home-bar-door waka-first-inline-save" disabled={busy || atLimit || !draft.trim()}>{say('firstVisitSave')}</button>
                <button type="button" className="waka-home-bar-door waka-home-bar-glyph" aria-label={say('worldBarKeepScreenshot')} title={say('worldBarKeepScreenshot')}
                  disabled={busy || atLimit} onClick={() => photos.current?.click()}><HomeActionIcon kind="photo" /></button>
              </form>
            ) : (
              <nav className="waka-home-bar-pill" aria-label={say('worldBarLabel')}>
                <button type="button" className="waka-home-bar-door waka-home-bar-field" aria-label={say('worldBarKeepThought')} disabled={atLimit}
                  onClick={() => { setSheetError(null); setSheet('write'); }}>
                  <span>{say('worldBarThoughtPrompt')}</span>
                </button>
                <button type="button" className="waka-home-bar-door waka-home-bar-glyph" aria-label={say('worldBarKeepScreenshot')} title={say('worldBarKeepScreenshot')}
                  disabled={busy || atLimit} onClick={() => photos.current?.click()}><HomeActionIcon kind="photo" /></button>
              </nav>
            )}
            <input ref={photos} type="file" hidden accept={PHOTO_ACCEPT}
              onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void savePicture(file); }} />
          </div>
        </div>
      ) : begun ? null : (
        <button type="button" className="waka-first-quiet" onClick={openWays}>{say('firstVisitBeenHere')}</button>
      )}

      {sheet === 'write' ? (
        <Sheet locale={locale} onClose={close} srTitle={say('firstVisitWriteLabel')}>
          <form className="waka-first-form" onSubmit={saveWords}>
            <label className="waka-first-field">
              <span className="waka-first-label">{say('firstVisitWriteLabel')}</span>
              <textarea className="waka-first-well waka-first-well--tall" value={draft} autoFocus maxLength={10_000}
                placeholder={say('firstVisitWritePlaceholder')} onChange={(event) => setDraft(event.target.value)} />
            </label>
            <button type="submit" className="waka-first-lit" disabled={busy || !draft.trim()}>{say('firstVisitSave')}</button>
          </form>
        </Sheet>
      ) : null}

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
          <GoogleWay locale={locale} lit={!passkeys} disabled={busy} onPress={() => void withGoogle(true)} />
          {config.emailLink ? <button type="button" className="waka-first-text" onClick={() => { setSheetError(null); setSheet('keep-email'); }}>{say('firstVisitEmailLink')}</button> : null}
          {config.emailLink ? <button type="button" className="waka-first-text waka-first-text--quiet" onClick={() => { setSheetError(null); setSheet('keep-password'); }}>{say('firstVisitUsePassword')}</button> : null}
        </Sheet>
      ) : null}

      {sheet === 'ways' ? (
        <Sheet locale={locale} onClose={close} srTitle={say('loginWelcome')}>
          {sheetError ? <p className="waka-first-error" role="alert">{sheetError}</p> : null}
          {passkeys ? <button type="button" className="waka-first-lit" disabled={busy} onClick={() => void withPasskey(false)}><PasskeyMark />{passkeyWord}</button> : null}
          <GoogleWay locale={locale} lit={!passkeys} disabled={busy} onPress={() => void withGoogle(false)} />
          {config.emailLink ? <button type="button" className="waka-first-text" onClick={() => { setSheetError(null); setSheet('email'); }}>{say('firstVisitEmailLink')}</button> : null}
          <button type="button" className="waka-first-text waka-first-text--quiet" onClick={() => { setSheetError(null); setSheet('password'); }}>{say('firstVisitUsePassword')}</button>
        </Sheet>
      ) : null}

      {sheet === 'email' || sheet === 'keep-email' ? (
        <Sheet locale={locale} onClose={close} title={say('firstVisitEmailTitle')}
          onBack={() => { setSheetError(null); setSheet(sheet === 'keep-email' ? 'keep' : 'ways'); }}>
          <form className="waka-first-form" onSubmit={(event) => void sendLink(event, sheet === 'keep-email')}>
            <label className="waka-first-field">
              <span className="waka-first-label">{say('loginEmail')}</span>
              <input className="waka-first-well" type="email" autoComplete="email" inputMode="email" autoFocus required maxLength={254}
                value={email} onChange={(event) => setEmail(event.target.value)} />
            </label>
            {sheetError ? <p className="waka-first-error" role="alert">{sheetError}</p> : null}
            <button type="submit" className="waka-first-lit" disabled={busy || !email.trim()}>{say('firstVisitSendLink')}</button>
          </form>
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

function PasskeyMark(): JSX.Element {
  return (
    <svg className="waka-first-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true" focusable="false">
      <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
      <path d="M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 16c1.4 1 3.6 1 5 0" />
    </svg>
  );
}
