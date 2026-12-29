// @vitest-environment jsdom
/**
 * SIGNED OUT WITH NO NETWORK IS SIGNED OUT (2026-12-29). The cookie stayed good,
 * so the next opening signed them in again for whoever held the device. The
 * ending is owed until the server has it, and it never ends a new session,
 * never holds the door shut and never runs away with itself.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): global `fetch`, standing in for a server
 * whose cookie no script can see (`cookie` is who it opens). `lib/platform`
 * says this is the web. The real api, provider, storage and sweep run.
 */
import { IDBFactory } from 'fake-indexeddb';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('../src/lib/platform', async original => ({ ...await original<typeof import('../src/lib/platform')>(), isMobileBuild: false }));
import { AuthProvider, useAuth, type AuthContextValue } from '../src/lib/auth-context';
import { endOwedSession, oweSignOut, setOffToSignIn, signOutOwed, whileSigningIn } from '../src/lib/sign-out-owed';

const who = (id: string) => ({ account: { id, email: `${id}@example.test`, onboardingCompletedAt: '2026-10-07', isAdmin: false }, profile: { id: `p-${id}`, accountId: id, type: 'human', name: id, avatarUrl: null, preferredLocale: 'en-US', publicHandle: null, publicProfileEnabled: false, publicTopOfMindEnabled: false } });
const net = { cookie: 'a' as string | null, online: true, ending: 'ok' as 'ok' | 'wifi page' | 'down' | 'dead', slow: null as Promise<void> | null, asked: [] as string[] };
let auth: AuthContextValue, root: Root | null = null;
function Reader() { auth = useAuth(); return null; }
const settle = (ms = 50) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });
async function open() { root = createRoot(document.createElement('div')); await act(async () => { root!.render(createElement(AuthProvider, null, createElement(Reader))); }); await settle(); }
async function close() { await act(async () => root?.unmount()); root = null; }
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.indexedDB = new IDBFactory(); localStorage.clear();
  Object.assign(net, { cookie: 'a', online: true, ending: 'ok', slow: null, asked: [] });
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input).replace(/^.*\/auth/, '/auth'), signal = init?.signal ?? (input instanceof Request ? input.signal : null);
    net.asked.push(url);
    if (!net.online) throw new TypeError('Failed to fetch');
    if (url === '/auth/logout') {
      if (net.slow) await Promise.race([net.slow, new Promise((_, no) => signal?.addEventListener('abort', () => no(new DOMException('stopped', 'AbortError'))))]);
      if (net.ending === 'down') return new Response('{}', { status: 503 });
      if (net.ending === 'wifi page') return new Response('<html>Sign in to the wifi</html>', { status: 200, headers: { 'content-type': 'text/html' } });
      if (net.ending === 'dead') return new Response('{}', { status: 401 });
      net.cookie = null; return Response.json({ ok: true });
    }
    if (url === '/auth/login') { net.cookie = 'b'; return Response.json(who('b')); }
    if (url === '/auth/me') return net.cookie ? Response.json(who(net.cookie)) : new Response('{}', { status: 401 });
    return Response.json({});
  }));
});
afterEach(async () => { await close(); localStorage.clear(); await whileSigningIn(async () => undefined); vi.unstubAllGlobals(); });
const offlineSignOut = async () => { await open(); net.online = false; await act(async () => { await auth.logout(); }); };

it('signed out with no network, the next opening is signed out, and asks who only after it ended', async () => {
  await offlineSignOut(); expect(auth.isAuthenticated).toBe(false); expect(signOutOwed()).toBe(true);
  await close(); net.online = true; net.asked = []; await open();
  expect(auth.isAuthenticated).toBe(false); expect(net.cookie).toBeNull(); expect(signOutOwed()).toBe(false);
  expect(net.asked.filter((url) => /logout|me/.test(url))).toEqual(['/auth/logout', '/auth/me']);
});
it('on the page it was pressed on, it ends when the network is back', async () => {
  await offlineSignOut(); net.online = true;
  await act(async () => { window.dispatchEvent(new Event('online')); }); await settle();
  expect(net.cookie).toBeNull(); expect(signOutOwed()).toBe(false);
});
it.each(['down', 'wifi page'] as const)('while the call fails (%s) nobody is shown, nothing loops, and they can sign in', async (ending) => {
  await offlineSignOut(); await close(); net.online = true; net.ending = ending; net.asked = []; await open(); await settle(300);
  expect(auth.isAuthenticated).toBe(false); expect(auth.isLoading).toBe(false); expect(net.asked).not.toContain('/auth/me');
  expect(net.asked.filter((url) => url === '/auth/logout').length).toBeLessThanOrEqual(1);
  await act(async () => { await auth.login({ email: 'b@example.test', password: 'invented-words' }); });
  expect(auth.account?.id).toBe('b'); expect(signOutOwed()).toBe(false);
  net.ending = 'ok'; await act(async () => { window.dispatchEvent(new Event('online')); }); await settle();
  await close(); await open();
  expect(auth.account?.id).toBe('b');
});
it('a session already dead counts as ended', async () => {
  oweSignOut(); net.ending = 'dead'; net.cookie = null;
  expect(await endOwedSession()).toBe(true); expect(signOutOwed()).toBe(false);
});
it('an ending on its way is stopped by a sign-in, and never takes the new session', async () => {
  await offlineSignOut(); net.online = true; let answer!: () => void; net.slow = new Promise((done) => { answer = done; });
  const ending = endOwedSession(); await settle(0);
  await act(async () => { await auth.login({ email: 'b@example.test', password: 'invented-words' }); });
  answer(); await ending; await settle();
  expect(net.cookie).toBe('b'); expect(auth.account?.id).toBe('b');
});
it('a sign-in that fails leaves it owed', async () => {
  oweSignOut();
  await expect(whileSigningIn(async () => { throw new Error('wrong password'); })).rejects.toThrow();
  expect(signOutOwed()).toBe(true); expect(await endOwedSession()).toBe(true);
});
it('off to Google or Apple: ended first; not left at all with no network; not kept out by a server that will not end it', async () => {
  oweSignOut(); expect(await setOffToSignIn()).toBe(true); expect(net.cookie).toBeNull();
  oweSignOut(); net.online = false; expect(await setOffToSignIn()).toBe(false); expect(signOutOwed()).toBe(true);
  net.online = true; net.ending = 'down'; expect(await setOffToSignIn()).toBe(true); expect(signOutOwed()).toBe(false);
});
it('signed out in another tab, this one shows nobody', async () => {
  await open(); expect(auth.isAuthenticated).toBe(true);
  await act(async () => { window.dispatchEvent(new StorageEvent('storage', { key: 'waka.auth.signOutOwed', newValue: 'x' })); });
  expect(auth.isAuthenticated).toBe(false);
});
