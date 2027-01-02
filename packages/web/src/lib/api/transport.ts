import { isMobileBuild, platformServices } from '../platform';
import { NativeSession } from '../platform/session';
import { checkedNativeApiOrigin } from '../platform/api-origin';
import { askedAhead } from './asked-ahead';
import { onceMore } from './once-more';
import { bumpReadCacheEpoch, invalidateReadCache } from './read-cache';

export const nativeSession = new NativeSession({
  get: async key => (await platformServices()).credentials.get(key),
  set: async (key, value) => (await platformServices()).credentials.set(key, value),
  remove: async key => (await platformServices()).credentials.remove(key),
}, () => window.dispatchEvent(new Event('waka:session-expired')));

/**
 * THE WEB READ DEADLINE — and nothing about sessions.
 *
 * The native branch below has always had a 20s deadline. The web branch was
 * a bare `fetch`, and a browser waits for a server that accepted the
 * connection and then said nothing for as long as the socket stays open, so
 * every screen waiting on a read waited with it, with no "Try again" for a
 * request that had not yet failed. Web READS now get the same 20s for the
 * server to START answering (time to response headers); the body then reads
 * as on dev, with no deadline, so a slow but progressing download is never
 * cut off. Every auth READ is untouched: `/auth/me` waits as on dev, so
 * a slow server can never turn a valid session into "signed out". 401s pass
 * through exactly as before.
 *
 * A WRITE HAS A MINUTE (2026-12-29). It had none, because one that has been
 * sent may already be committing. It still may, so it is not called off and
 * it is never said to have been refused: only nobody is kept waiting for it,
 * and it ends as "no answer". A full hall's wifi can take a request and never
 * answer it, and the button that was pressed said "saving" for good. A minute
 * is what the server itself may take (`sst.config.ts`).
 */
const READ_FIRST_BYTE_MS = 20_000;
const WRITE_FIRST_BYTE_MS = 60_000;
function isAuthEndpoint(url: string): boolean {
  try { return new URL(url, window.location.href).pathname.startsWith('/api/auth/'); } catch { return false; }
}
function answeredInTime(sent: Promise<Response>): Promise<Response> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new DOMException('No answer', 'TimeoutError')), WRITE_FIRST_BYTE_MS); });
  return Promise.race([sent, late]).finally(() => clearTimeout(timeout));
}
async function webRead(url: string, init: RequestInit): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return answeredInTime(fetch(url, init));
  if (isAuthEndpoint(url)) return fetch(url, init);
  /* The deadline has its own signal, combined with the caller's by
     `AbortSignal.any`: no listener is added to the caller's signal, so none
     can outlive the read, and the caller's abort still reaches the body read
     that follows. Where `any` is missing, a listener bridges the two and is
     removed the moment the read settles. */
  const deadline = new AbortController();
  const timeout = setTimeout(() => deadline.abort(new DOMException('Request timed out', 'TimeoutError')), READ_FIRST_BYTE_MS);
  const caller = init.signal ?? null;
  const combine = (AbortSignal as unknown as { any?: (signals: AbortSignal[]) => AbortSignal }).any;
  let release = () => {};
  let signal: AbortSignal = deadline.signal;
  if (caller && combine) signal = combine([caller, deadline.signal]);
  else if (caller) {
    const abort = () => deadline.abort(caller.reason);
    if (caller.aborted) abort(); else caller.addEventListener('abort', abort, { once: true });
    release = () => caller.removeEventListener('abort', abort);
  }
  try {
    return await fetch(url, { ...init, signal });
  } finally {
    clearTimeout(timeout);
    release();
  }
}

/** Counts the presses that may change whose session this browser holds, as each goes out and as it is
    answered: a read waiting to be asked again is never asked as somebody else. */
let sessionPresses = 0;
const mayChangeSession = (url: string, method = 'GET') => !['GET', 'HEAD', 'PATCH'].includes(method.toUpperCase()) && isAuthEndpoint(url) && !url.includes('/api/auth/signup-admission');

/** The shared resource client only. Signed object-storage uploads bypass it. */
export async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  if (!isMobileBuild) {
    const method = (init.method ?? 'GET').toUpperCase();
    const presses = mayChangeSession(url, init.method);
    if (presses) { sessionPresses += 1; bumpReadCacheEpoch(); }
    else if (method !== 'GET' && method !== 'HEAD') invalidateReadCache();
    const asked = sessionPresses;
    /* The document may have asked this already; one that failed is asked again. */
    const first = await (askedAhead(url, init)?.catch(reason => { if (init.signal?.aborted) throw reason; return webRead(url, init); }) ?? webRead(url, init)).finally(() => {
      if (presses) { sessionPresses += 1; bumpReadCacheEpoch(); }
      else if (method !== 'GET' && method !== 'HEAD') invalidateReadCache();
    });
    /* A full house turned it away before our server heard it: once more, for reads that leave no line. */
    const response = await onceMore(first, url, init, async () => asked === sessionPresses ? webRead(url, init) : first);
    /* A WEB 401 IS A QUESTION, NOT AN ANSWER. The cookie is invisible to
       script, so this cannot tell a 401 from the current session apart from
       a slow read sent under the previous one. It only asks the provider to
       check with `/auth/me` (docs/plans/session-expiry.md, B); the response
       still passes through unchanged and nothing here signs anyone out. */
    if (response.status === 401 && typeof window !== 'undefined' && !isAuthEndpoint(url)) window.dispatchEvent(new Event('waka:session-check'));
    return response;
  }
  const origin = checkedNativeApiOrigin();
  const parsed = new URL(url);
  if (parsed.origin !== origin ||
    parsed.username || parsed.password || parsed.hash || !parsed.pathname.startsWith('/api/')) {
    throw new Error('Native credentials may only reach the configured WAKA API.');
  }
  const publicAuth = ['/api/auth/login', '/api/auth/signup', '/api/auth/mobile/exchange'].includes(parsed.pathname);
  const version = nativeSession.version, token = publicAuth ? null : await nativeSession.read();
  if (version !== nativeSession.version) throw new Error('Account changed before the request started.');
  const headers = new Headers(init.headers);
  if (headers.has('Authorization')) throw new Error('Resource callers cannot choose a session credential.');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  // Browser fetch keeps genuine AbortSignal and Blob semantics. A native
  // session never depends on WebView cookies or globally patched native HTTP.
  const controller = new AbortController();
  const abort = () => controller.abort(init.signal?.reason);
  if (init.signal?.aborted) abort();
  else init.signal?.addEventListener('abort', abort, { once: true });
  /* THE APP WAITS AS LONG AS THE WEB DOES (2026-12-29). It cut every request
     off at twenty seconds, a save or a long import with it, and said "no
     answer" to what the server was still doing. A read has the same twenty for
     its first word, a write its minute; what comes after has a minute more, so
     a long archive on a slow phone is not cut while it arrives. */
  const late = () => controller.abort(new DOMException('Request timed out', 'TimeoutError'));
  const reads = ['GET', 'HEAD'].includes((init.method ?? 'GET').toUpperCase());
  let timeout = setTimeout(late, reads ? READ_FIRST_BYTE_MS : WRITE_FIRST_BYTE_MS);
  try {
    const response = await fetch(url, { ...init, headers, credentials: 'omit', redirect: 'error', signal: controller.signal });
    clearTimeout(timeout);
    timeout = setTimeout(late, WRITE_FIRST_BYTE_MS);
    if (response.status === 401 && token) await nativeSession.clearIfCurrent(version, token);
    // Resource APIs are buffered JSON/markdown, not upload streams. Keep a
    // deadline active through body transfer rather than only response headers.
    const body = response.status === 204 || response.status === 205 || response.status === 304 ? null : await response.arrayBuffer();
    return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
  } finally {
    clearTimeout(timeout); init.signal?.removeEventListener('abort', abort);
  }
}

/** Whether somebody's session is held on this phone. No word on whether the
    server still takes it, and never a reason to show anything of theirs. */
export async function sessionHeldHere(): Promise<boolean> {
  if (!isMobileBuild) return false;
  try { return await nativeSession.read() !== null; } catch { return false; }
}

let revoking: Promise<void> | undefined;
/** Retry offline retirements without restoring the retired account. */
export function revokeRetiredNativeSessions(): Promise<void> {
  if (!isMobileBuild) return Promise.resolve();
  return revoking ??= (async () => {
    const origin = checkedNativeApiOrigin();
    for (const token of await nativeSession.revocations()) {
      try {
        const response = await fetch(`${origin}/api/auth/logout`, { method: 'POST', credentials: 'omit', redirect: 'error',
          headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
        if (response.ok) await nativeSession.acknowledgeRevocation(token);
      } catch { /* Encrypted pending retirement survives offline/restart. */ }
    }
  })().finally(() => { revoking = undefined; });
}
