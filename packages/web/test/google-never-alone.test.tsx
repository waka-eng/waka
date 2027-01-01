// @vitest-environment jsdom
/** GOOGLE IN THE iOS APP STANDS ONLY BESIDE APPLE (App Review 4.8).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch` (the stage's answer about Apple; no server),
 * `@capacitor/core` (jsdom is no phone: which one is said here), `lib/platform` (this is
 * the installed app, with nobody's key in it), `VITE_API_URL` (the one server it may ask),
 * `lib/platform/google-sign-in` (no browser to leave for) and `lib/auth-context` (nobody is
 * signed in) and `components/Companion` (a canvas jsdom cannot draw). Both real buttons and the question they ask run. */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => { vi.stubEnv('VITE_API_URL', 'https://waka.im'); return { is: 'ios', pending: false }; });
vi.mock('@capacitor/core', async (original) => ({ ...await original<typeof import('@capacitor/core')>(),
  Capacitor: { isNativePlatform: () => true, getPlatform: () => phone.is }, registerPlugin: () => ({}) }));
vi.mock('../src/lib/platform', () => ({ isMobileBuild: true, mobileDiagnosticsEnabled: false, platformServices: async () => ({ credentials: { get: async () => null, set: async () => undefined, remove: async () => undefined } }) }));
vi.mock('../src/lib/platform/google-sign-in', () => ({ hasNativeGoogleSignIn: async () => phone.pending, cancelNativeGoogleSignIn: async () => undefined, startNativeGoogleSignIn: async () => undefined }));
vi.mock('../src/lib/auth-context', () => ({ useAuth: () => ({ account: null, refresh: async () => null, login: async () => null }), hasSignedInHere: () => false, sessionEndedHere: () => false }));
vi.mock('../src/components/Companion', () => ({ Companion: () => null }));
import { AppleSignInButton } from '../src/components/AppleSignIn';
import { GoogleSignInButton } from '../src/components/GoogleSignIn';
import LoginPage from '../src/pages/Login';
import { t } from '../src/lib/locales';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement, asked = 0;
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); phone.is = 'ios'; phone.pending = false; asked = 0; });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
async function door(apple: () => Response | Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => { if (!String(url).endsWith('/auth/apple/config')) throw new Error(`Unexpected request ${url}`); asked += 1; return apple(); }));
  /* Which phone this is comes in a piece of its own. It is here before the door is, so what
     is read below is the door's answer and never how fast the piece came. */
  await import('../src/lib/platform/apple-sign-in');
  await act(async () => root.render(createElement(MemoryRouter, {}, createElement(AppleSignInButton, { locale: 'en-US' }), createElement(GoogleSignInButton, { locale: 'en-US' }))));
  await act(async () => { await vi.waitFor(() => expect(asked || phone.is !== 'ios').toBeTruthy(), 20_000); await new Promise((done) => setTimeout(done, 60)); });
  return [...host.querySelectorAll('button')].map((one) => one.textContent);
}

it('on an iPhone both stand where Apple is offered', async () => {
  expect(await door(() => Response.json({ web: true, native: true }))).toEqual(['Continue with Apple', 'Continue with Google']);
});
it.each([['no Apple here', () => new Response('{"error":"Not found"}', { status: 404 })], ['Apple on the web alone', () => Response.json({ web: true, native: false })], ['nothing heard', () => { throw new TypeError('offline'); }]])('and neither where it is not: %s', async (_name, answer) => {
  expect(await door(answer)).toEqual([]);
});
it('an answer that was lost is asked for again, and a no is not', async () => {
  let up = false;
  expect(await door(() => { if (!up) throw new TypeError('offline'); return Response.json({ web: true, native: true }); })).toEqual([]);
  up = true; const before = asked;
  await act(async () => { await vi.waitFor(() => expect(asked).toBe(before + 2), 10_000); await new Promise((done) => setTimeout(done, 60)); });
  expect(host.querySelectorAll('button')).toHaveLength(2);
  const heard = asked; await act(async () => { await new Promise((done) => setTimeout(done, 3500)); }); expect(asked).toBe(heard);
}, 20_000);
it('a sign-in with Google that is already under way can still be put away', async () => {
  phone.pending = true; expect(await door(() => new Response('{}', { status: 404 }))).toEqual(['Cancel sign-in']);
});
it('Android keeps Google, and asks nothing about Apple', async () => {
  phone.is = 'android'; expect(await door(() => { throw new Error('asked'); })).toEqual(['Continue with Google']); expect(asked).toBe(0);
});
it('what Google hands over is said only where Google stands', async () => {
  const said = async (native: boolean) => {
    await door(() => Response.json({ web: true, native }));
    await act(async () => root.render(createElement(MemoryRouter, { key: String(native), initialEntries: ['/login?signup=1'] }, createElement(LoginPage))));
    await act(async () => { await new Promise((done) => setTimeout(done, 200)); });
    return [host.textContent!.includes(t('en-US', 'loginGoogleDataUse')), host.textContent!.includes('Continue with Google')];
  };
  expect(await said(true)).toEqual([true, true]); expect(await said(false)).toEqual([false, false]);
});
