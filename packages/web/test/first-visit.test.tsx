// @vitest-environment jsdom
/** THE FIRST VISIT (founder, 2026-11-29: experience first, account last).
 *
 * WHAT THIS MOCKS, AND WHY: `lib/api` (the HTTP seam: no server, no model,
 * no WebAuthn ceremony), `lib/auth-context` (the session seam) and
 * `matchMedia` (jsdom has none; a phone width is asked for). The real
 * `FirstVisit` renders, with the real bubble, bar, sheets, copy and the real
 * reaction cadence (`reactionLooks`), run on fake timers. */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/api', async (original) => ({
  ...await original<typeof import('../src/lib/api')>(),
  beginGuest: vi.fn(), createInspiration: vi.fn(), fetchSaveReaction: vi.fn(), markReactionSaid: vi.fn(async () => undefined),
  keepWithPassword: vi.fn(), updateGuestProfile: vi.fn(), requestEmailLink: vi.fn(), completeEmailLink: vi.fn(),
  fetchInspirationPage: vi.fn(), registerPasskey: vi.fn(), signInWithPasskey: vi.fn(),
}));
const auth = vi.hoisted(() => ({ account: null as null | { id: string; guest?: boolean }, adoptViewer: vi.fn(), login: vi.fn() }));
vi.mock('../src/lib/auth-context', () => ({ useAuth: () => auth }));

import { ApiError, beginGuest, completeEmailLink, createInspiration, fetchInspirationPage, fetchSaveReaction, keepWithPassword, requestEmailLink, updateGuestProfile, type ApiViewer } from '../src/lib/api';
import { FirstVisit } from '../src/components/FirstVisit';
import { keepErrorKey, moteSpots, passkeyFlavor, saveLabel, writtenSave } from '../src/lib/first-visit';
import { t } from '../src/lib/locales';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const config = { enabled: true as const, saving: true, passkeys: false, emailLink: true, admission: { mode: 'off' as const }, limits: { saves: 12 } };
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
  let n = 0;
  vi.mocked(createInspiration).mockImplementation(async () => ({ id: `00000000-0000-4000-8000-00000000000${++n}` }) as never);
  vi.mocked(updateGuestProfile).mockResolvedValue(viewer(true));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('a new person', () => {
  it('is greeted, begins as a guest only when they ask, saves, and hears the real line back', async () => {
    vi.useFakeTimers();
    vi.mocked(fetchSaveReaction).mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValue({ phase: 'ready', line: 'A one chair studio. Small on purpose?', connectsTo: [] });
    await open();
    expect(said()).toBe(t('en-US', 'firstVisitHello'));
    expect(beginGuest).not.toHaveBeenCalled();
    expect(host.querySelector('.waka-home-bar')).toBeNull();
    await press(t('en-US', 'firstVisitShowMe'));
    expect(beginGuest).toHaveBeenCalledWith('en-US');
    expect(auth.adoptViewer).toHaveBeenCalled();
    expect(said()).toBe(t('en-US', 'firstVisitAsk'));
    /* the board's mic and chat are not drawn: neither is wired for a guest */
    expect(host.querySelectorAll('.waka-home-bar-glyph')).toHaveLength(1);
    expect(host.querySelector('.waka-home-bar-chat')).toBeNull();
    await press(t('en-US', 'worldBarKeepThought'));
    await type('textarea', 'A studio with one chair in it');
    await submit();
    expect(createInspiration).toHaveBeenCalledWith({ text: 'A studio with one chair in it', kind: 'note', source: 'app' }, expect.objectContaining({ requestId: expect.any(String) }));
    expect(said()).toBe(t('en-US', 'worldBubbleKept'));
    expect(host.querySelectorAll('.waka-first-mote')).toHaveLength(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(said()).toBe('A one chair studio. Small on purpose?');
  });

  it('after three saves asks to remember them, and keeping with a password sends the proving link', async () => {
    vi.useFakeTimers();
    vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'none' });
    vi.mocked(keepWithPassword).mockResolvedValue({ sent: true });
    await open();
    await press(t('en-US', 'firstVisitShowMe'));
    for (const words of ['One', 'Two', 'Three']) {
      await press(t('en-US', 'worldBarKeepThought'));
      await type('textarea', words);
      await submit();
      await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    }
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(said()).toBe(t('en-US', 'firstVisitRemember'));
    await press(t('en-US', 'firstVisitRememberYes'));
    expect(host.textContent).toContain(t('en-US', 'firstVisitKeepTitle'));
    expect([...host.querySelectorAll('.waka-first-chip')].map((chip) => chip.textContent)).toEqual(['One', 'Two', 'Three']);
    await type('input[autocomplete="name"]', 'Yunji');
    await press('한국어');
    await press(t('ko-KR', 'firstVisitUsePassword'));
    await type('input[type="email"]', 'yunji@example.test');
    await type('input[type="password"]', 'synthetic-password');
    await submit();
    expect(updateGuestProfile).toHaveBeenCalledWith({ name: 'Yunji', preferredLocale: 'ko-KR' });
    expect(keepWithPassword).toHaveBeenCalledWith('yunji@example.test', 'synthetic-password');
    /* the password waits for the address to be proven by the link */
    expect(said()).toBe(t('ko-KR', 'firstVisitSentKeep').replace('{email}', 'yunji@example.test'));
    expect(at).toBe('/login');
  });

  it('comes back to a guest who reloaded, and says plainly when an address already has an account', async () => {
    vi.mocked(requestEmailLink).mockRejectedValue(new ApiError({ status: 409, message: 'taken', code: 'email_taken' }));
    auth.account = { id: 'a1', guest: true };
    vi.mocked(fetchInspirationPage).mockResolvedValue({ inspirations: ['Three', 'Two', 'One'].map((textPreview, index) => ({ id: `id-${index}`, textPreview })) } as never);
    await open();
    await act(async () => {});
    expect(said()).toBe(t('en-US', 'firstVisitRemember'));
    await press(t('en-US', 'firstVisitRememberYes'));
    expect([...host.querySelectorAll('.waka-first-chip')].map((chip) => chip.textContent)).toEqual(['One', 'Two', 'Three']);
    await press(t('en-US', 'firstVisitEmailLink'));
    await type('input[type="email"]', 'taken@example.test');
    await submit();
    expect(requestEmailLink).toHaveBeenCalledWith('taken@example.test', 'keep', 'en-US');
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(t('en-US', 'firstVisitEmailTaken'));
    /* "<" steps back to the keep sheet; X closes it */
    await press(t('en-US', 'worldBack'));
    expect(host.textContent).toContain(t('en-US', 'firstVisitKeepTitle'));
    await press(t('en-US', 'worldClose'));
    expect(host.querySelector('.waka-first-sheet')).toBeNull();
  });

  it('opens an email link by POST, and takes the token out of the address first', async () => {
    vi.mocked(completeEmailLink).mockResolvedValue(viewer(false));
    await open('/login?link=SYNTHETICtokenSYNTHETICtokenSYNTHETICtoken12');
    await act(async () => {});
    expect(completeEmailLink).toHaveBeenCalledWith('SYNTHETICtokenSYNTHETICtokenSYNTHETICtoken12');
    expect(at).toBe('/');
  });

  it('never signs in by itself from a link opened in another browser: it names the account and waits', async () => {
    vi.mocked(completeEmailLink).mockRejectedValueOnce(new ApiError({ status: 409, message: 'x', code: 'link_confirm', confirmEmail: 'y•••@example.test' }))
      .mockResolvedValueOnce(viewer(false));
    await open('/login?link=SYNTHETICtokenSYNTHETICtokenSYNTHETICtoken12');
    await act(async () => {});
    expect(said()).toBe(t('en-US', 'firstVisitConfirmLink').replace('{email}', 'y•••@example.test'));
    expect(auth.adoptViewer).not.toHaveBeenCalled();
    await press(t('en-US', 'loginTab'));
    expect(completeEmailLink).toHaveBeenLastCalledWith('SYNTHETICtokenSYNTHETICtokenSYNTHETICtoken12', true);
    expect(at).toBe('/');
  });

  it('with the first visit switched off, a guest can keep but not save', async () => {
    auth.account = { id: 'a1', guest: true };
    vi.mocked(fetchInspirationPage).mockResolvedValue({ inspirations: [{ id: 'x', textPreview: 'Saved before' }] } as never);
    await open('/login', { saving: false });
    await act(async () => {});
    expect(host.querySelector('.waka-home-bar')).toBeNull();
    expect(said()).toBe(t('en-US', 'firstVisitRemember'));
    expect([...host.querySelectorAll('.waka-first-acts button')].map((one) => one.textContent)).toEqual([t('en-US', 'firstVisitRememberYes')]);
  });

  it('says where a keep link opens when it was opened somewhere else', async () => {
    vi.mocked(completeEmailLink).mockRejectedValue(new ApiError({ status: 403, message: 'x', code: 'link_other_browser' }));
    await open('/login?link=SYNTHETICtokenSYNTHETICtokenSYNTHETICtoken12');
    await act(async () => {});
    expect(at).toBe('/login');
    expect(said()).toBe(t('en-US', 'firstVisitLinkOtherDevice'));
  });

  it('greets a returning person with ways back that are not a form, passkey only where it exists', async () => {
    await open('/login', { passkeys: false });
    await press(t('en-US', 'firstVisitBeenHere'));
    expect(said()).toBe(t('en-US', 'loginWelcome'));
    const words = [...host.querySelectorAll('.waka-first-sheet button')].map((one) => one.textContent);
    expect(words).toEqual(expect.arrayContaining([t('en-US', 'loginGoogleContinue'), t('en-US', 'firstVisitEmailLink'), t('en-US', 'firstVisitUsePassword')]));
    expect(words).not.toContain(t('en-US', 'firstVisitTouchId'));
    await press(t('en-US', 'firstVisitEmailLink'));
    vi.mocked(requestEmailLink).mockResolvedValue({ sent: true });
    await type('input[type="email"]', 'someone@example.test');
    await submit();
    expect(requestEmailLink).toHaveBeenCalledWith('someone@example.test', 'sign_in', 'en-US');
    expect(said()).toBe(t('en-US', 'firstVisitSentSignIn').replace('{email}', 'someone@example.test'));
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
  it('sends a typed save as home does, its links as links', () => {
    expect(writtenSave(' Make room ')).toEqual({ text: 'Make room', kind: 'note', source: 'app' });
    expect(writtenSave('Read https://example.com/essay')).toEqual({ text: 'Read https://example.com/essay', kind: 'mixed', source: 'app',
      attachments: [{ type: 'link', url: 'https://example.com/essay' }] });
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
