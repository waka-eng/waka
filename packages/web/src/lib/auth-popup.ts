/**
 * ═══ GOOGLE AND APPLE FROM THE REMEMBER BEAT, IN A POPUP ═════════════════
 *
 * The answers given before an account exists live only in this page's
 * memory (`onboarding-answers.ts`), so the remember beat must never navigate
 * the page away. On the web, Google and Apple run in a popup opened on the
 * person's own press, with the same login URLs as anywhere else and a
 * `returnTo` of `/auth/done?attempt=<id>`. That page (`AuthDone`) tells this
 * one it is done and closes itself.
 *
 * HOW THE ANSWER IS TRUSTED. A `window.postMessage` is accepted only from
 * this origin AND from the popup this page opened; a BroadcastChannel copy
 * (same-origin by construction) covers a provider page that cut the popup's
 * link to its opener, and is accepted only for this attempt's id. Either way
 * the message carries nothing but "done" or an error code: who signed in is
 * asked of the server afterwards (`/auth/me`), never read from the message.
 */
export const AUTH_DONE_PATH = '/auth/done';
const CHANNEL = 'waka-auth-done';
export interface AuthDoneMessage { type: 'waka-auth-done'; attempt: string; error?: string }

export function authDoneDestination(attempt: string): string {
  return `${AUTH_DONE_PATH}?${new URLSearchParams({ attempt }).toString()}`;
}

/** Opened on the press itself, so it is not blocked; centred, about 500×650. */
export function openAuthPopup(url: string): Window | null {
  const width = 500, height = 650;
  const left = Math.max(0, Math.round((window.screenX ?? 0) + ((window.outerWidth || width) - width) / 2));
  const top = Math.max(0, Math.round((window.screenY ?? 0) + ((window.outerHeight || height) - height) / 2));
  try { return window.open(url, 'waka-auth', `popup=yes,width=${width},height=${height},left=${left},top=${top}`); } catch { return null; }
}

/** Listen for this attempt's answer. `onClosed` when the popup is gone with
    no answer yet; a late answer (a provider that cut the link reports the
    popup closed early) is still taken. Returns the way to stop listening. */
export function listenForAuthDone(attempt: string, popup: Window, onDone: (error?: string) => void, onClosed: () => void): () => void {
  let finished = false;
  const done = (data: AuthDoneMessage) => { if (finished || data.attempt !== attempt) return; finished = true; stop(); onDone(data.error); };
  const fromWindow = (event: MessageEvent) => {
    if (event.origin !== window.location.origin || event.source !== popup) return;
    const data = event.data as Partial<AuthDoneMessage> | null;
    if (data?.type === 'waka-auth-done' && typeof data.attempt === 'string') done(data as AuthDoneMessage);
  };
  window.addEventListener('message', fromWindow);
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL);
  if (channel) channel.onmessage = (event: MessageEvent<Partial<AuthDoneMessage>>) => {
    if (event.data?.type === 'waka-auth-done' && typeof event.data.attempt === 'string') done(event.data as AuthDoneMessage);
  };
  let saidClosed = false;
  const watch = window.setInterval(() => {
    if (!saidClosed && popup.closed && !finished) { saidClosed = true; onClosed(); }
  }, 500);
  function stop() { window.removeEventListener('message', fromWindow); channel?.close(); window.clearInterval(watch); }
  return () => { finished = true; stop(); };
}

/** In the popup: tell the page that opened it, then close. */
export function reportAuthDone(attempt: string, error: string | null): void {
  const message: AuthDoneMessage = { type: 'waka-auth-done', attempt, ...(error ? { error } : {}) };
  const opener = window.opener as Window | null;
  try { if (opener && !opener.closed) opener.postMessage(message, window.location.origin); } catch { /* the channel below */ }
  try { const channel = new BroadcastChannel(CHANNEL); channel.postMessage(message); channel.close(); } catch { /* no channel */ }
}
