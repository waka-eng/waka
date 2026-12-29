/**
 * ═══ GOOGLE AND APPLE FROM THE REMEMBER BEAT, IN A POPUP ═════════════════
 *
 * The answers given before an account exists live only in this page's
 * memory (`onboarding-answers.ts`), so the remember beat must never navigate
 * the page away. On the web, Google and Apple run in a popup opened on the
 * person's own press, with the same login URLs as anywhere else and a
 * `returnTo` of `/auth/done?attempt=<id>`.
 *
 * THE POPUP KNOWS IT IS ONE, BY THREE SIGNALS (`returnPageAttempt`): it is on
 * `/auth/done`; or on `/login?error=…` whose returnTo is `/auth/done?attempt=…`;
 * or it carries this attempt's flag, put in this page's sessionStorage just
 * before `window.open` (a window opened by script starts with a copy of its
 * opener's sessionStorage) and taken back out right after, which covers a
 * return where the API dropped the returnTo. On any of them `main.tsx` boots
 * `AuthDone` only: it reports and closes. If the window will not close it
 * clears the flag and goes to `/`, where the app renders normally. A window's
 * name is never a signal (it can outlive the popup's purpose).
 *
 * HOW THE ANSWER IS TRUSTED. A `window.postMessage` is accepted only from
 * this origin AND from a popup this page opened, for that popup's attempt; a
 * BroadcastChannel copy (same-origin by construction) covers a provider page
 * that cut the popup's link to its opener, and is accepted only for an
 * attempt this page started in the last ten minutes. Either way the message
 * says only "done" or an error code: who signed in is asked of the server
 * afterwards (`/auth/me`), never read from the message.
 *
 * "CLOSED" IS A SOFT SIGNAL. A provider page that cut the opener link makes
 * `popup.closed` read true while the window is still open, so the closed
 * line shows only after it has read true for three seconds with no answer,
 * and a late answer is still taken.
 */
import { PASSWORD_FIRST_PATH } from './password-first';

const AUTH_DONE_PATH = '/auth/done';
const CHANNEL = 'waka-auth-done';
const POPUP_NAME = 'waka-auth-';
const POPUP_FLAG = 'waka.auth.popup';
const ATTEMPT_LIFE_MS = 10 * 60 * 1000;
const CLOSED_FOR_MS = 3000;
export interface AuthDoneMessage { type: 'waka-auth-done'; attempt: string; error?: string }

export function authDoneDestination(attempt: string): string {
  return `${AUTH_DONE_PATH}?${new URLSearchParams({ attempt }).toString()}`;
}

/** Opened on the press itself, so it is not blocked; centred, about 500×650. */
/** A fresh window per attempt (its own name, its own copied flag). */
export function openAuthPopup(url: string, attempt: string): Window | null {
  const width = 500, height = 650;
  const left = Math.max(0, Math.round((window.screenX ?? 0) + ((window.outerWidth || width) - width) / 2));
  const top = Math.max(0, Math.round((window.screenY ?? 0) + ((window.outerHeight || height) - height) / 2));
  try { window.sessionStorage.setItem(POPUP_FLAG, attempt); } catch { /* the returnTo still carries it */ }
  try { return window.open(url, `${POPUP_NAME}${attempt}`, `popup=yes,width=${width},height=${height},left=${left},top=${top}`); }
  catch { return null; }
  finally { try { window.sessionStorage.removeItem(POPUP_FLAG); } catch { /* nothing */ } }
}

/** In a page load: the attempt this window is a popup's return for, by the
    three signals above, or null (an ordinary page: draw the app). */
export function returnPageAttempt(path = window.location.pathname, search = window.location.search): string | null {
  const params = new URLSearchParams(search);
  if (path === AUTH_DONE_PATH) return params.get('attempt') ?? '';
  /* the way back stops for a password (`pages/PasswordFirst.tsx`): the popup
     is still on its way, and goes on to `/auth/done` from there */
  if (path === PASSWORD_FIRST_PATH) return null;
  const returnTo = params.get('returnTo');
  if (path === '/login' && params.get('error') && returnTo) {
    try {
      const target = new URL(returnTo, window.location.origin);
      if (target.origin === window.location.origin && target.pathname === AUTH_DONE_PATH && target.searchParams.get('attempt')) return target.searchParams.get('attempt');
    } catch { /* not ours */ }
  }
  try { return window.sessionStorage.getItem(POPUP_FLAG); } catch { return null; }
}
/** The popup could not close: it stops being one, so the app can render. */
export function forgetPopupFlag(): void { try { window.sessionStorage.removeItem(POPUP_FLAG); } catch { /* nothing */ } }

/** In the popup: tell the page that opened it, then the channel. */
export function reportAuthDone(attempt: string, error: string | null): void {
  const message: AuthDoneMessage = { type: 'waka-auth-done', attempt, ...(error ? { error } : {}) };
  const opener = window.opener as Window | null;
  try { if (opener && !opener.closed) opener.postMessage(message, window.location.origin); } catch { /* the channel below */ }
  try { const channel = new BroadcastChannel(CHANNEL); channel.postMessage(message); channel.close(); } catch { /* no channel */ }
}

/** The remember beat's watch over its popups. `onDone` for the first
    success from any live attempt, or for an error from the newest (an error
    finishes that attempt and always wins over "closed"); `onClosed` for the
    newest popup, softly (see the header). */
export function watchAuthPopups(handlers: { onDone: (error?: string) => void; onClosed: () => void }) {
  const attempts = new Map<string, { popup: Window; until: number }>();
  let newest: string | null = null;
  let finished = false;
  /* the newest attempt is answered (an error) or said closed: no more watching it */
  let settled = false;
  let closedSince: number | null = null;
  const take = (data: Partial<AuthDoneMessage> | null, fromPopup?: MessageEventSource | null) => {
    if (finished || data?.type !== 'waka-auth-done' || typeof data.attempt !== 'string') return;
    const known = attempts.get(data.attempt);
    if (!known || Date.now() > known.until) return;
    if (fromPopup !== undefined && fromPopup !== known.popup) return;
    /* handled once: the second copy (channel or window) finds nothing */
    if (data.error) {
      if (data.attempt !== newest) return;
      attempts.delete(data.attempt);
      settled = true;
      handlers.onDone(data.error);
      return;
    }
    attempts.delete(data.attempt);
    finished = true;
    handlers.onDone();
  };
  const fromWindow = (event: MessageEvent) => { if (event.origin === window.location.origin) take(event.data as Partial<AuthDoneMessage>, event.source); };
  window.addEventListener('message', fromWindow);
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL);
  if (channel) channel.onmessage = (event: MessageEvent<Partial<AuthDoneMessage>>) => take(event.data);
  const watch = window.setInterval(() => {
    const current = newest ? attempts.get(newest) : undefined;
    if (finished || settled || !current) return;
    if (!current.popup.closed) { closedSince = null; return; }
    closedSince ??= Date.now();
    if (Date.now() - closedSince >= CLOSED_FOR_MS) { settled = true; handlers.onClosed(); }
  }, 500);
  return {
    start(attempt: string, popup: Window) {
      /* the previous window is no longer watched for closing, but left open:
         its answer still counts for ten minutes */
      attempts.set(attempt, { popup, until: Date.now() + ATTEMPT_LIFE_MS });
      newest = attempt; finished = false; settled = false; closedSince = null;
    },
    stop() { finished = true; window.removeEventListener('message', fromWindow); channel?.close(); window.clearInterval(watch); },
  };
}
