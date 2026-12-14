// @vitest-environment jsdom
/** SIGN IN WITH APPLE ON THE DOOR, THE FIRST VISIT AND THE iOS APP.
 *
 * WHAT THIS MOCKS, AND WHY: `fetch` (the API's Apple configuration and the
 * native nonce/sign in answers; no server, no Apple), `lib/auth-context`
 * (the session seam), `@capacitor/core` for the native module only (jsdom
 * has no iOS: the platform and the `AppleSignIn` plugin's sheet are
 * replaced), `lib/api/transport`'s native session (no Keychain),
 * `components/Companion` (a canvas character jsdom cannot draw), the page's
 * `location` (so leaving for Apple is read, not followed) and `VITE_APP_ID`
 * (the installed app's id). The
 * real button, its error table, the first visit and the native module's
 * nonce hashing run. */
import { createHash } from 'node:crypto';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  ios: false,
  authorize: vi.fn(),
  adopt: vi.fn(async () => undefined),
  version: 0,
}));
vi.mock('@capacitor/core', async (original) => ({
  ...await original<typeof import('@capacitor/core')>(),
  Capacitor: { isNativePlatform: () => native.ios, getPlatform: () => (native.ios ? 'ios' : 'web') },
  registerPlugin: () => ({ authorize: native.authorize }),
}));
vi.mock('../src/lib/api/transport', async (original) => ({
  ...await original<typeof import('../src/lib/api/transport')>(),
  nativeSession: { beginChange: () => ++native.version, get version() { return native.version; }, adopt: native.adopt },
  revokeRetiredNativeSessions: vi.fn(async () => undefined),
}));
const auth = vi.hoisted(() => ({ account: null, adoptViewer: vi.fn(), login: vi.fn(), refresh: vi.fn(async () => null) }));
vi.mock('../src/lib/auth-context', () => ({ useAuth: () => auth, hasSignedInHere: () => false }));
vi.mock('../src/components/Companion', () => ({ Companion: () => null }));

import { AppleSignInButton, appleErrorMessageKey, appleLoginUrl, appleNeedsVerification } from '../src/components/AppleSignIn';
import { signInWithAppleNatively } from '../src/lib/platform/apple-sign-in';
import { keepErrorKey } from '../src/lib/first-visit';
import LoginPage from '../src/pages/Login';
import { t } from '../src/lib/locales';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement, configAnswer: Response | (() => Response);
beforeEach(() => {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  configAnswer = () => Response.json({ web: true, native: false });
  native.ios = false; native.authorize.mockReset(); native.adopt.mockClear();
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (String(url).endsWith('/api/auth/apple/config')) return typeof configAnswer === 'function' ? configAnswer() : configAnswer;
    throw new Error(`Unexpected request ${url}`);
  }));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const render = async (node: React.ReactNode) => { await act(async () => root.render(createElement(MemoryRouter, { initialEntries: ['/login'] }, node))); };

describe('the button on the door', () => {
  it.each([['en-US', 'Continue with Apple'], ['ko-KR', 'Apple로 계속하기']] as const)('reads plainly in %s, with Apple\'s logo', async (locale, words) => {
    await render(createElement(AppleSignInButton, { locale }));
    const button = host.querySelector('button.btn-apple')!;
    expect(button.textContent).toBe(words);
    expect(button.getAttribute('aria-label')).toBe(words);
    expect(button.querySelector('svg path')?.getAttribute('fill')).toBe('currentColor');
    expect(t(locale, 'loginAppleContinue')).not.toMatch(/[—–]| - /);
  });

  it('is not drawn on a stage without Apple, nor while the stage is being asked', async () => {
    configAnswer = () => new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
    await render(createElement(AppleSignInButton, { locale: 'en-US' }));
    expect(host.querySelector('button')).toBeNull();
    configAnswer = () => Response.json({ web: false, native: true });
    await render(createElement(AppleSignInButton, { locale: 'en-US', returnTo: '/x' }));
    expect(host.querySelector('button')).toBeNull();
  });

  it('leaves for Apple through the API, carrying where the person was going', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign, search: '' });
    await render(createElement(AppleSignInButton, { locale: 'ko-KR', returnTo: '/saved?x=1' }));
    await act(async () => host.querySelector<HTMLButtonElement>('button.btn-apple')!.click());
    expect(assign).toHaveBeenCalledWith('/api/auth/apple/login?returnTo=%2Fsaved%3Fx%3D1&preferredLocale=ko-KR');
    expect(appleLoginUrl('/', 'en-US', true)).toBe('/api/auth/apple/login?returnTo=%2F&preferredLocale=en-US&keep=1');
  });
});

it('sits above Google on the sign-in beat, at least as prominent', async () => {
  await render(createElement(LoginPage));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const apple = host.querySelector('button.onb-peb--apple'), google = [...host.querySelectorAll('button.onb-peb')].find((button) => button.textContent === t('en-US', 'loginGoogleContinue'));
  expect(apple && google).toBeTruthy();
  expect(apple!.compareDocumentPosition(google!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('is not on the sign-in beat when the stage has no Apple', async () => {
  configAnswer = () => new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
  await render(createElement(LoginPage));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  expect(host.querySelector('button.onb-peb--apple')).toBeNull();
  expect(host.textContent).toContain(t('en-US', 'loginGoogleContinue'));
});

describe("Apple's codes on the door", () => {
  it('are worded as Apple, never as Google, and leave every other code to Google', () => {
    expect(appleErrorMessageKey('apple_oauth_denied')).toBe('appleDenied');
    expect(appleErrorMessageKey('apple_account_conflict')).toBe('appleAccountConflict');
    expect(appleErrorMessageKey('apple_something_new')).toBe('appleFailed');
    expect(appleErrorMessageKey('oauth_denied')).toBeNull();
    expect(appleErrorMessageKey(null)).toBeNull();
    for (const key of ['appleDenied', 'appleExpired', 'appleFailed', 'appleUnreachable', 'appleAccountConflict', 'firstVisitAppleTaken'] as const) {
      expect(t('en-US', key)).not.toMatch(/Google/);
      expect(t('ko-KR', key)).not.toMatch(/Google/);
    }
  });
  it('ask for Apple\'s own human check when a new account needs one', () => {
    expect(appleNeedsVerification('apple_signup_verification_required')).toBe(true);
    expect(appleNeedsVerification('signup_verification_required')).toBe(false);
  });
  it('tell a first visit an Apple ID already has a WAKA', () => {
    expect(keepErrorKey('apple_keep_account_exists')).toBe('firstVisitAppleTaken');
    expect(keepErrorKey('apple_keep_guest_gone')).toBe('firstVisitGone');
    /* an Apple ID match and an address match are told apart */
    expect(keepErrorKey('apple_keep_email_exists')).toBe('firstVisitAppleEmailTaken');
    expect(t('en-US', 'firstVisitAppleTaken')).toBe('That Apple ID already has a WAKA. Sign in with Apple instead.');
    expect(t('en-US', 'firstVisitAppleEmailTaken')).toBe('An account with this email already exists. Sign in to it instead.');
    for (const key of ['firstVisitAppleTaken', 'firstVisitAppleEmailTaken', 'signupAppleRelay'] as const) for (const locale of ['en-US', 'ko-KR'] as const) expect(t(locale, key)).not.toMatch(/[—–]| - /);
  });
});

describe('in the iOS app', () => {
  it('asks the server for a nonce, has Apple sign its hash, and adopts the session it is given', async () => {
    native.ios = true;
    vi.stubEnv('VITE_APP_ID', 'im.waka.app');
    const raw = 'n'.repeat(43);
    const posts: Array<{ url: string; body: any }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      posts.push({ url: String(url), body: JSON.parse(String(init.body)) });
      if (String(url).endsWith('/api/auth/apple/nonce')) return Response.json({ nonce: raw });
      if (String(url).endsWith('/api/auth/apple/native')) return Response.json({ token: 'synthetic-session', account: { id: 'a1' }, profile: { type: 'human', accountId: 'a1' } });
      throw new Error(`Unexpected request ${url}`);
    }));
    native.authorize.mockResolvedValue({ identityToken: 'synthetic.identity.token', givenName: 'Ada', familyName: null });
    expect(await signInWithAppleNatively('/saved', 'ko-KR')).toBe('/saved');
    expect(native.authorize).toHaveBeenCalledWith({ nonce: createHash('sha256').update(raw).digest('hex') });
    expect(posts.map((post) => post.url.replace(/^.*\/api/, '/api'))).toEqual(['/api/auth/apple/nonce', '/api/auth/apple/native']);
    expect(posts[1]!.body).toEqual({ appId: 'im.waka.app', identityToken: 'synthetic.identity.token', nonce: raw, givenName: 'Ada', familyName: null, preferredLocale: 'ko-KR' });
    expect(native.adopt).toHaveBeenCalledWith('synthetic-session', native.version);
  });

  it('says nothing when the person closes Apple\'s sheet', async () => {
    native.ios = true;
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ nonce: 'n'.repeat(43) })));
    native.authorize.mockRejectedValue(Object.assign(new Error('closed'), { code: 'CANCELED' }));
    await expect(signInWithAppleNatively('/')).rejects.toMatchObject({ name: 'AppleSignInCancelled' });
    expect(native.adopt).not.toHaveBeenCalled();
  });

  it('is refused outside iOS', async () => {
    await expect(signInWithAppleNatively('/')).rejects.toThrow(/iOS app/);
  });
});
