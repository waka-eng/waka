/**
 * `/login/password`: YOU ALREADY HAVE AN ACCOUNT HERE, MADE WITH A PASSWORD.
 *
 * Google or Apple proved the address, and nobody ever proved it when the
 * password was made, so the server changed nothing and signed nobody in
 * (`packages/api/src/lib/password-first.ts` says why). Most people who land
 * here are the same student who signed up inside KakaoTalk: they type the
 * password once and everything goes on as it was. This used to be settled
 * without them, and it cost them their seat (2026-12-29).
 *
 * ONE ACT. The other way, for whoever does not know the password, is a quiet
 * line that opens the same page with what it does said first.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { Door } from '../components/Door';
import { ApiError, finishPasswordFirstInApp } from '../lib/api';
import { neverHeard } from '../lib/api/http';
import { answerPasswordFirst, fetchPasswordFirst, type PasswordFirstAnswer, type PasswordFirstWaiting } from '../lib/api/password-first';
import { useAuth } from '../lib/auth-context';
import { caretAtADesk } from '../lib/desk-focus';
import { applyDocumentLocale, formatMessage, isSupportedLocale, readStoredLocale, t, type MessageKey } from '../lib/locales';
import { heldInApp, holdInApp, leaveFor } from '../lib/password-first';
import { whileSigningIn } from '../lib/sign-out-owed';
import { FieldTrouble, ShowPassword } from './Login';

type Standing = { kind: 'asking' } | { kind: 'unheard' } | { kind: 'over' } | { kind: 'to-app'; url: string } | { kind: 'here'; waiting: PasswordFirstWaiting };
const NAMES = { google: 'Google', apple: 'Apple' } as const;

export default function PasswordFirst(): JSX.Element {
  const navigate = useNavigate();
  const { refresh } = useAuth();
  /* the browser the installed app opened may never have met WAKA: the app names its language */
  const [locale] = useState(() => { const hint = new URLSearchParams(window.location.search).get('preferredLocale'); return isSupportedLocale(hint) ? hint : readStoredLocale(); });
  useEffect(() => applyDocumentLocale(locale), [locale]);
  const say = (key: MessageKey) => t(locale, key);
  const [app] = useState(heldInApp);
  const [standing, setStanding] = useState<Standing>(app ? { kind: 'here', waiting: { provider: 'apple', email: app.email } } : { kind: 'asking' });
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    if (app) return undefined;
    const controller = new AbortController();
    void fetchPasswordFirst(controller.signal).then(waiting => setStanding({ kind: 'here', waiting }), (reason: unknown) => {
      if (!controller.signal.aborted) setStanding({ kind: reason instanceof ApiError && reason.status === 410 ? 'over' : 'unheard' });
    });
    return () => controller.abort();
  }, [app, asked]);

  const [without, setWithout] = useState(false);
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<MessageKey | null>(null);
  const form = useRef<HTMLFormElement>(null);
  /* At a desk the caret stands in the one field, and goes back to it after a wrong one. */
  useEffect(() => { if (standing.kind === 'here' && !without && !busy) caretAtADesk(form.current, 'input[name="password"]'); }, [standing.kind, without, busy]);

  const answer = async (given: PasswordFirstAnswer) => {
    if (busy) return;
    setBusy(true); setTrouble(null);
    try {
      if (app) {
        await whileSigningIn(() => finishPasswordFirstInApp(app.waiting, given));
        await refresh();
        holdInApp(null);
        navigate(app.destination, { replace: true });
        return;
      }
      const next = await whileSigningIn(() => answerPasswordFirst(given));
      leaveFor(next);
      /* a page of ours takes this one's place; the installed app opens over
         it, and where the phone would not open it by itself they press */
      if (!/^https?:/.test(next)) { setStanding({ kind: 'to-app', url: next }); setBusy(false); }
    } catch (reason) {
      setBusy(false);
      if (reason instanceof ApiError && reason.status === 410) { holdInApp(null); setStanding({ kind: 'over' }); return; }
      setTrouble(!(reason instanceof ApiError) ? 'loginFailed' : reason.code === 'incorrect_password' ? 'passwordFirstWrong' : reason.status === 429 && !neverHeard(reason) ? 'profilePasswordWait'
        : reason.status === 0 ? 'loginNetworkError' : 'loginFailed');
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (password) void answer({ password });
    else { setTrouble('loginPasswordRequired'); form.current?.querySelector<HTMLInputElement>('input[name="password"]')?.focus(); }
  };

  const lang = locale === 'ko-KR' ? 'ko' : 'en';
  if (standing.kind === 'asking') return <Door lang={lang} />;
  if (standing.kind === 'unheard') return (
    <Door lang={lang} say={{ key: 'unheard', line: say('loginNetworkError') }}
      act={<button type="button" className="onb-peb onb-peb--lit" data-act="again" onClick={() => { setStanding({ kind: 'asking' }); setAsked(n => n + 1); }}>{say('passwordFirstRetry')}</button>} />
  );
  if (standing.kind === 'over') return (
    <Door lang={lang} say={{ key: 'over', line: say('passwordFirstOver'), note: say('passwordFirstOverNote') }}
      act={<Link to="/login" replace className="onb-peb onb-peb--lit" data-act="begin-again">{say('entrySignInInstead')}</Link>} />
  );
  if (standing.kind === 'to-app') return (
    <Door lang={lang} say={{ key: 'to-app', line: say('passwordFirstDone') }} act={<a href={standing.url} className="onb-peb onb-peb--lit" data-act="to-app">{say('passwordFirstToApp')}</a>} />
  );
  const { email, provider, inProgram } = standing.waiting, alone = inProgram === false;
  if (without) return (
    <Door lang={lang} say={{ key: 'without', line: say(alone ? 'passwordFirstWithoutLineAlone' : 'passwordFirstWithoutLine'), note: formatMessage(locale, alone ? 'passwordFirstWithoutNoteAlone' : 'passwordFirstWithoutNote', { provider: NAMES[provider] }) }}
      above={trouble ? <p className="form-error" role="alert">{say(trouble)}</p> : null}
      act={<button type="button" className="onb-peb onb-peb--lit" data-act="without" disabled={busy} onClick={() => void answer({ without: true })}>{say(busy ? 'loginSigningIn' : 'passwordFirstWithout')}</button>}
      quiet={<button type="button" className="onb-quiet" data-act="back" disabled={busy} onClick={() => { setTrouble(null); setWithout(false); }}>{say('entryFewerOptions')}</button>} />
  );
  return (
    <Door lang={lang} say={{ key: 'password', line: say('passwordFirstLine'), note: say('passwordFirstNote') }}
      act={<div className="onb-unfold">
        <form ref={form} className="login-form" onSubmit={submit} noValidate>
          {/* which account it is, and what a password manager looks the password up by */}
          <label className="field">
            <span className="field-label">{say('loginEmail')}</span>
            <input className="field-input" type="email" name="email" autoComplete="username" readOnly tabIndex={-1} value={email} />
          </label>
          <label className="field">
            <span className="field-label" id="first-password-label">{say('loginPassword')}</span>
            <input className="field-input" type={shown ? 'text' : 'password'} name="password" aria-labelledby="first-password-label" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              autoComplete="current-password" enterKeyHint="go" required disabled={busy} value={password} aria-invalid={trouble === 'passwordFirstWrong' || trouble === 'loginPasswordRequired' ? true : undefined}
              onChange={event => { setPassword(event.target.value); setTrouble(null); }} />
            <ShowPassword locale={locale} shown={shown} onFlip={() => setShown(was => !was)} typed={password !== ''} />
          </label>
          <FieldTrouble form="login" said={trouble ? say(trouble) : null} />
          <button className="btn-primary btn-doorway" type="submit" disabled={busy}>{say(busy ? 'loginSigningIn' : 'passwordFirstGo')}</button>
        </form>
      </div>}
      quiet={<button type="button" className="onb-quiet" data-act="no-password" disabled={busy} onClick={() => { setTrouble(null); setWithout(true); }}>{say('passwordFirstUnknown')}</button>} />
  );
}
