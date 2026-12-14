// @vitest-environment jsdom
/** THE FIRST VISIT (founder, 2026-12-14: hello, then the account, then the
 * first save at home).
 *
 * WHAT THIS MOCKS, AND WHY: `lib/api` (the HTTP seam: no server, no model,
 * no WebAuthn ceremony), `lib/auth-context` (the session seam) and
 * `matchMedia` (jsdom has none; a phone width is asked for). The real
 * `FirstVisit` renders, with the real bubble, sheets and copy. */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/api', async (original) => ({
  ...await original<typeof import('../src/lib/api')>(),
  beginGuest: vi.fn(),
  keepWithPassword: vi.fn(), updateGuestProfile: vi.fn(),
  fetchInspirationPage: vi.fn(), registerPasskey: vi.fn(), signInWithPasskey: vi.fn(),
}));
const auth = vi.hoisted(() => ({ account: null as null | { id: string; guest?: boolean }, adoptViewer: vi.fn(), login: vi.fn() }));
vi.mock('../src/lib/auth-context', () => ({ useAuth: () => auth }));

import { ApiError, beginGuest, fetchInspirationPage, keepWithPassword, updateGuestProfile, type ApiViewer } from '../src/lib/api';
import { FirstVisit } from '../src/components/FirstVisit';
import { keepErrorKey, moteSpots, passkeyFlavor, saveLabel } from '../src/lib/first-visit';
import { t } from '../src/lib/locales';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const config = { enabled: true as const, saving: true, passkeys: false, admission: { mode: 'off' as const }, limits: { saves: 12 } };
const viewer = (guest: boolean): ApiViewer => ({
  account: { id: 'a1', email: guest ? '' : 'p@example.test', onboardingCompletedAt: guest ? null : '2026-11-29T00:00:00Z', isAdmin: false, guest },
  profile: { id: 'p1', accountId: 'a1', type: 'human', name: '', avatarUrl: null, preferredLocale: 'en-US', publicHandle: null, publicProfileEnabled: false, publicTopOfMindEnabled: false },
});
let root: Root, host: HTMLDivElement, at = '';
function Where() { const location = useLocation(); at = `${location.pathname}${location.search}`; return null; }
async function open(path = '/login', props: Partial<typeof config> = {}) {
  await act(async () => root.render(createElement(MemoryRouter, { initialEntries: [path] },
    createElement(Where), createElement(Routes, null,
      createElement(Route, { path: '/login', element: createElement(FirstVisit, { config: { ...config, ...props }, locale: 'en-US' }) }),
      createElement(Route, { path: '/', element: createElement('p', null, 'home') })))));
}
const said = () => host.querySelector('.waka-first-line')?.textContent ?? '';
const press = async (label: string) => {
  const button = [...host.querySelectorAll('button')].find((one) => one.textContent === label || one.getAttribute('aria-label') === label);
  if (!button) throw new Error(`no button "${label}" in: ${host.textContent}`);
  await act(async () => button.click());
};
const type = async (selector: string, value: string) => {
  const field = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(field, value); field.dispatchEvent(new Event('input', { bubbles: true })); });
};
const submit = async () => { await act(async () => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))); };

beforeEach(() => {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  vi.clearAllMocks(); auth.account = null;
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.mocked(beginGuest).mockResolvedValue(viewer(true));
  vi.mocked(updateGuestProfile).mockResolvedValue(viewer(true));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('a new person', () => {
  it('is greeted, and Show me opens the account before anything is saved', async () => {
    vi.mocked(keepWithPassword).mockResolvedValue(viewer(false));
    await open();
    expect(said()).toBe(t('en-US', 'firstVisitHello'));
    expect(beginGuest).not.toHaveBeenCalled();
    await press(t('en-US', 'firstVisitShowMe'));
    expect(beginGuest).toHaveBeenCalledWith('en-US');
    expect(said()).toBe(t('en-US', 'firstVisitAccountFirst'));
    /* no save here: the first one is made at home, once the account is */
    expect(host.querySelector('.waka-home-bar')).toBeNull();
    expect(host.querySelector('textarea')).toBeNull();
    expect(host.textContent).toContain(t('en-US', 'firstVisitKeepTitle'));
    expect(host.querySelector('.waka-first-chip')).toBeNull();
    await type('input[autocomplete="name"]', 'Yunji');
    await press('한국어');
    await press(t('ko-KR', 'firstVisitUsePassword'));
    await type('input[type="email"]', 'yunji@example.test');
    await type('input[type="password"]', 'synthetic-password');
    await submit();
    expect(updateGuestProfile).toHaveBeenCalledWith({ name: 'Yunji', preferredLocale: 'ko-KR' });
    expect(keepWithPassword).toHaveBeenCalledWith('yunji@example.test', 'synthetic-password');
    expect(auth.adoptViewer).toHaveBeenLastCalledWith(viewer(false));
    expect(at).toBe('/');
  });

  it('lets someone with an account sign in from the account sheet', async () => {
    auth.login.mockResolvedValue(viewer(false));
    await open();
    await press(t('en-US', 'firstVisitShowMe'));
    await press(t('en-US', 'firstVisitHaveAccount'));
    expect(said()).toBe(t('en-US', 'loginWelcome'));
    await press(t('en-US', 'firstVisitUsePassword'));
    await type('input[type="email"]', 'someone@example.test');
    await type('input[type="password"]', 'synthetic-password');
    await submit();
    expect(auth.login).toHaveBeenCalledWith({ email: 'someone@example.test', password: 'synthetic-password' });
    expect(at).toBe('/');
  });

  it('closing the sheet leaves a way back to it, never a save', async () => {
    await open();
    await press(t('en-US', 'firstVisitShowMe'));
    await press(t('en-US', 'worldClose'));
    expect(host.querySelector('.waka-first-sheet')).toBeNull();
    expect(host.querySelector('.waka-home-bar')).toBeNull();
    await press(t('en-US', 'firstVisitMakeAccount'));
    expect(host.textContent).toContain(t('en-US', 'firstVisitKeepTitle'));
  });

  it('comes back to a guest who saved under the old order, and says plainly when an address already has an account', async () => {
    vi.mocked(keepWithPassword).mockRejectedValue(new ApiError({ status: 409, message: 'taken', code: 'email_taken' }));
    auth.account = { id: 'a1', guest: true };
    vi.mocked(fetchInspirationPage).mockResolvedValue({ inspirations: ['Three', 'Two', 'One'].map((textPreview, index) => ({ id: `id-${index}`, textPreview })) } as never);
    await open();
    await act(async () => {});
    expect(said()).toBe(t('en-US', 'firstVisitAccountFirst'));
    expect([...host.querySelectorAll('.waka-first-chip')].map((chip) => chip.textContent)).toEqual(['One', 'Two', 'Three']);
    await press(t('en-US', 'firstVisitUsePassword'));
    await type('input[type="email"]', 'taken@example.test');
    await type('input[type="password"]', 'synthetic-password');
    await submit();
    expect(keepWithPassword).toHaveBeenCalledWith('taken@example.test', 'synthetic-password');
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(t('en-US', 'firstVisitEmailTaken'));
    /* "<" steps back to the account sheet; X closes it */
    await press(t('en-US', 'worldBack'));
    expect(host.textContent).toContain(t('en-US', 'firstVisitKeepTitle'));
    await press(t('en-US', 'worldClose'));
    expect(host.querySelector('.waka-first-sheet')).toBeNull();
  });

  it('greets a returning person with a passkey, Google and a password, the passkey only where it exists', async () => {
    await open('/login', { passkeys: false });
    await press(t('en-US', 'firstVisitBeenHere'));
    expect(said()).toBe(t('en-US', 'loginWelcome'));
    const words = [...host.querySelectorAll('.waka-first-sheet button')].map((one) => one.textContent);
    /* passkey (where it exists), Google, and a password: no email link yet */
    expect(words.filter((word) => word !== '' && word !== t('en-US', 'worldGoBack'))).toEqual([t('en-US', 'loginGoogleContinue'), t('en-US', 'firstVisitUsePassword')]);
    auth.login.mockResolvedValue(viewer(false));
    await press(t('en-US', 'firstVisitUsePassword'));
    await type('input[type="email"]', 'someone@example.test');
    await type('input[type="password"]', 'synthetic-password');
    await submit();
    expect(auth.login).toHaveBeenCalledWith({ email: 'someone@example.test', password: 'synthetic-password' });
    expect(at).toBe('/');
  });

  it('tells a busy stage apart from a broken one', async () => {
    vi.mocked(beginGuest).mockRejectedValue(new ApiError({ status: 429, message: 'x', code: 'guest_capacity' }));
    await open();
    await press(t('en-US', 'firstVisitShowMe'));
    expect(said()).toBe(t('en-US', 'firstVisitBusy'));
  });
});

describe('the parts a test can run', () => {
  it('names the platform prompt for what it will show', () => {
    expect(passkeyFlavor('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe('face');
    expect(passkeyFlavor('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('touch');
    expect(passkeyFlavor('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('passkey');
    expect(passkeyFlavor('Mozilla/5.0 (Linux; Android 15)')).toBe('passkey');
  });
  it('shortens a long save for the keep sheet, and has a word for a picture', () => {
    expect(saveLabel('a'.repeat(100), 'Picture')).toHaveLength(80);
    expect(saveLabel('   ', 'Picture')).toBe('Picture');
  });
  it('knows what a refused Google keep means', () => {
    expect(keepErrorKey('keep_account_exists')).toBe('firstVisitGoogleTaken');
    expect(keepErrorKey('keep_guest_gone')).toBe('firstVisitGone');
    expect(keepErrorKey('oauth_denied')).toBeNull();
  });
  it('puts one mote per save around the creature, no more than the spots', () => {
    expect(moteSpots(0, 126)).toEqual([]);
    expect(moteSpots(9, 126)).toHaveLength(7);
    expect(moteSpots(1, 252)[0]).toEqual({ x: -198, y: -180 });
  });
  it('keeps every Korean line in the app words, without dashes', async () => {
    const ko = (await import('../src/lib/i18n/messages/ko-KR.json')).default as Record<string, string>;
    const en = (await import('../src/lib/i18n/messages/en-US.json')).default as Record<string, string>;
    for (const [key, value] of Object.entries(ko).filter(([key]) => key.startsWith('firstVisit'))) {
      expect([key, value]).not.toEqual([key, expect.stringMatching(/니다|당신|영감|노트|메모리|[‒–—―]|\s-\s/u)]);
      expect([key, en[key]]).not.toEqual([key, expect.stringMatching(/[‒–—―]|\s-\s/u)]);
    }
  });
});
