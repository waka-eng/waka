/**
 * ═══ GOOGLE AND APPLE FROM THE REMEMBER BEAT, IN A POPUP ═════════════════
 *
 * The answers given before an account exists live only in this page's
 * memory (`onboarding-answers.ts`), so the remember beat must never navigate
 * the page away. On the web, Google and Apple run in a popup opened on the
 * person's own press, with the same login URLs as anywhere else and a
 * `returnTo` of `/auth/done?attempt=<id>`.
 *
 * THE POPUP KNOWS IT IS ONE. Its attempt id is put in this page's
 * sessionStorage just before `window.open` (a window opened by script starts
 * with a copy of its opener's sessionStorage) and taken back out right
 * after. Whatever our origin page the popup comes back to (`/auth/done`, a
 * `/login?error=…`, or `/` when the API dropped the returnTo), it boots as
 * `AuthDone` only (`main.tsx`): it reports and closes, and never draws the app.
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
const AUTH_DONE_PATH = '/auth/done';
const CHANNEL = 'waka-auth-done';
const POPUP_NAME = 'waka-auth';
const POPUP_FLAG = 'waka.auth.popup';
const ATTEMPT_LIFE_MS = 10 * 60 * 1000;
const CLOSED_FOR_MS = 3000;
export interface AuthDoneMessage { type: 'waka-auth-done'; attempt: string; error?: string }

export function authDoneDestination(attempt: string): string {
  return `${AUTH_DONE_PATH}?${new URLSearchParams({ attempt }).toString()}`;
}

/** Opened on the press itself, so it is not blocked; centred, about 500×650. */
export function openAuthPopup(url: string, attempt: string): Window | null {
  const width = 500, height = 650;
  const left = Math.max(0, Math.round((window.screenX ?? 0) + ((window.outerWidth || width) - width) / 2));
  const top = Math.max(0, Math.round((window.screenY ?? 0) + ((window.outerHeight || height) - height) / 2));
  try { window.sessionStorage.setItem(POPUP_FLAG, attempt); } catch { /* the returnTo still carries it */ }
  try { return window.open(url, POPUP_NAME, `popup=yes,width=${width},height=${height},left=${left},top=${top}`); }
  catch { return null; }
  finally { try { window.sessionStorage.removeItem(POPUP_FLAG); } catch { /* nothing */ } }
}

/** In a page load: the attempt this window was opened for, if it is our
    popup (its copied flag, or its name with the attempt on the address). */
export function popupAttempt(): string | null {
  try {
    const flagged = window.sessionStorage.getItem(POPUP_FLAG);
    if (flagged) return flagged;
  } catch { /* no storage */ }
  if (window.name !== POPUP_NAME) return null;
  const params = new URLSearchParams(window.location.search);
  return params.get('attempt') ?? new URLSearchParams(params.get('returnTo')?.split('?')[1] ?? '').get('attempt') ?? '';
}

/** In the popup: tell the page that opened it, then the channel. */
export function reportAuthDone(attempt: string, error: string | null): void {
  const message: AuthDoneMessage = { type: 'waka-auth-done', attempt, ...(error ? { error } : {}) };
  const opener = window.opener as Window | null;
  try { if (opener && !opener.closed) opener.postMessage(message, window.location.origin); } catch { /* the channel below */ }
  try { const channel = new BroadcastChannel(CHANNEL); channel.postMessage(message); channel.close(); } catch { /* no channel */ }
  try { window.sessionStorage.removeItem(POPUP_FLAG); } catch { /* nothing */ }
}

/** The remember beat's watch over its popups. `onDone` once, for the first
    answer from any live attempt (an error counts only from the newest);
    `onClosed` for the newest popup, softly (see the header). */
export function watchAuthPopups(handlers: { onDone: (error?: string) => void; onClosed: () => void }) {
  const attempts = new Map<string, { popup: Window; until: number }>();
  let newest: string | null = null;
  let finished = false;
  let closedSince: number | null = null;
  let saidClosed = false;
  const take = (data: Partial<AuthDoneMessage> | null, fromPopup?: MessageEventSource | null) => {
    if (finished || data?.type !== 'waka-auth-done' || typeof data.attempt !== 'string') return;
    const known = attempts.get(data.attempt);
    if (!known || Date.now() > known.until) return;
    if (fromPopup !== undefined && fromPopup !== known.popup) return;
    if (data.error && data.attempt !== newest) return;
    if (data.error) { handlers.onDone(data.error); return; }
    finished = true;
    handlers.onDone();
  };
  const fromWindow = (event: MessageEvent) => { if (event.origin === window.location.origin) take(event.data as Partial<AuthDoneMessage>, event.source); };
  window.addEventListener('message', fromWindow);
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL);
  if (channel) channel.onmessage = (event: MessageEvent<Partial<AuthDoneMessage>>) => take(event.data);
  const watch = window.setInterval(() => {
    const current = newest ? attempts.get(newest) : undefined;
    if (finished || !current || saidClosed) return;
    if (!current.popup.closed) { closedSince = null; return; }
    closedSince ??= Date.now();
    if (Date.now() - closedSince >= CLOSED_FOR_MS) { saidClosed = true; handlers.onClosed(); }
  }, 500);
  return {
    start(attempt: string, popup: Window) {
      attempts.set(attempt, { popup, until: Date.now() + ATTEMPT_LIFE_MS });
      newest = attempt; finished = false; closedSince = null; saidClosed = false;
    },
    stop() { finished = true; window.removeEventListener('message', fromWindow); channel?.close(); window.clearInterval(watch); },
  };
}
