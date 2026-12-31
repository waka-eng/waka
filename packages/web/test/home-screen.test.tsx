// @vitest-environment jsdom
/**
 * COMING BACK THE NEXT DAY (2026-12-29): WAKA on the phone's home screen, and
 * the way there from inside KakaoTalk.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/auth-context` (whose page it is,
 * signed in or not); `navigator.userAgent`, `navigator.standalone` and
 * `navigator.clipboard`, because which browser a page stands in is read from
 * the first two and an address is copied through the third; and Chrome's
 * `beforeinstallprompt`, which jsdom never sends. The page, the offer, the
 * sign-in screen and the rules are the shipped ones. `helpers/whole-words` only puts the
 * words of both languages in again after a reload, as the app has them.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const STATE = vi.hoisted(() => ({ signedIn: true, hasPassword: true }));
vi.mock('../src/lib/auth-context', async original => {
  const session = () => STATE.signedIn
    ? { isLoading: false, isAuthenticated: true, account: { id: 'a', email: 'mina+one@example.test', hasPassword: STATE.hasPassword }, profile: { id: 'p', type: 'human', name: 'Mina', preferredLocale: 'ko-KR' } }
    : { isLoading: false, isAuthenticated: false, account: null, profile: null, serverUnreachable: false, login: vi.fn() };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useAuth: session, useOptionalAuth: session };
});
import type * as Lib from '../src/lib/home-screen';
import type * as Watch from '../src/lib/home-screen-watch';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const SAFARI = `${IOS} Version/18.5 Mobile/15E148 Safari/604.1`, CHROME_IOS = `${IOS} CriOS/138.0 Mobile/15E148 Safari/604.1`, KAKAO = `${IOS} Mobile/15E148 KAKAOTALK 25.5.0`, INSTAGRAM = `${IOS} Mobile/15E148 Instagram 385.0.0`;
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)', CHROME = `${ANDROID} Chrome/138.0 Mobile Safari/537.36`, SAMSUNG = `${ANDROID} SamsungBrowser/28.0 Chrome/130.0 Mobile Safari/537.36`;
const DESK = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0 Safari/537.36';

let host: HTMLDivElement, root: Root, lib: typeof Lib & typeof Watch;
const set = new Set<string>();
const say = (name: string, value: unknown) => { set.add(name); Object.defineProperty(window.navigator, name, { value, configurable: true }); };
beforeEach(async () => { vi.resetModules(); await import('./helpers/whole-words'); localStorage.clear(); localStorage.setItem('waka.ui.locale', 'ko-KR'); STATE.signedIn = true; STATE.hasPassword = true; host = document.body.appendChild(document.createElement('div')); root = createRoot(host); lib = { ...await import('../src/lib/home-screen'), ...await import('../src/lib/home-screen-watch') }; lib.watchForHomeScreen(); });
afterEach(() => { act(() => root.unmount()); host.remove(); for (const name of set) delete (window.navigator as unknown as Record<string, unknown>)[name]; set.clear(); });

let at = '';
function Where() { const here = useLocation(); at = here.pathname + here.search + here.hash; return null; }
async function open(path: string) {
  const { default: HomeScreen } = await import('../src/pages/HomeScreen');
  const { default: LoginPage } = await import('../src/pages/Login');
  await act(async () => root.render(<MemoryRouter initialEntries={[path]}><Where /><Routes>
    <Route path="/home-screen" element={<HomeScreen />} /><Route path="/login" element={<LoginPage />} /><Route path="*" element={null} />
  </Routes></MemoryRouter>));
}
const chromeAsks = (outcome = 'accepted') => {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn(async () => undefined), userChoice: Promise.resolve({ outcome }) });
  act(() => { window.dispatchEvent(event); });
  return event;
};

it('knows what this phone can do, and offers nothing where it is there already or cannot be', () => {
  for (const [agent, way, offer] of [[SAFARI, 'by-hand', 'by-hand'], [CHROME_IOS, 'by-hand', 'by-hand'], [KAKAO, 'elsewhere', 'elsewhere'], [INSTAGRAM, 'elsewhere', 'elsewhere'],
    [SAMSUNG, 'by-hand', 'by-hand'], /* Chrome has not said it can: it may be there already */ [CHROME, 'by-hand', null], [DESK, null, null]] as const) {
    say('userAgent', agent);
    expect([lib.homeScreenWay(), lib.homeScreenOffer()], agent).toEqual([way, offer]);
  }
  say('userAgent', SAFARI); say('standalone', true);
  expect(lib.homeScreenWay()).toBeNull();
});

it('keeps Chrome from asking on arrival, asks once inside the press, and any answer is the last', async () => {
  say('userAgent', CHROME);
  const event = chromeAsks('dismissed');
  expect(event.defaultPrevented, 'the browser asked by itself').toBe(true); expect(event.prompt).not.toHaveBeenCalled();
  expect(lib.homeScreenOffer()).toBe('ask');
  expect(await lib.askThePhone()).toBe(false); expect(event.prompt).toHaveBeenCalledTimes(1);
  chromeAsks(); expect(lib.homeScreenOffer(), 'a no was asked again').toBeNull();
  vi.resetModules(); await import('./helpers/whole-words'); const later = await import('../src/lib/home-screen'); expect(later.homeScreenOffer(), 'and after a reload').toBeNull();
  say('userAgent', SAFARI); expect(later.homeScreenWay(), 'Settings lost the way').toBe('by-hand');
});

it('says how in the browser it stands in, and that the first opening may ask to sign in', async () => {
  for (const [agent, where] of [[SAFARI, '⋯ 안에'], [CHROME_IOS, '주소창 오른쪽']] as const) {
    say('userAgent', agent); await open('/home-screen');
    const steps = [...host.querySelectorAll('.onb-steps > li')].map(one => one.textContent);
    expect(steps).toHaveLength(3); expect(steps[0]).toContain(where); expect(steps[1]).toContain('홈 화면에 추가');
    expect(host.textContent).toContain('더 로그인할 수도 있어요');
    act(() => root.unmount()); root = createRoot(host);
  }
  say('userAgent', DESK); await open('/home-screen'); expect(at).toBe('/');
});

/* 2026-12-29: every Android browser was read the names of three, and one of them is only Samsung's. */
it('names on Android only what that browser calls it', async () => {
  for (const [agent, samsungs] of [[CHROME, false], [SAMSUNG, true]] as const) {
    say('userAgent', agent); await open('/home-screen');
    const last = [...host.querySelectorAll('.onb-steps > li')].at(-1)!.textContent!;
    expect(last).toContain('홈 화면에 추가'); expect(last.includes('현재 페이지 추가')).toBe(samsungs);
    act(() => root.unmount()); root = createRoot(host);
  }
});

it('inside KakaoTalk it opens itself outside, with their address after the # and nowhere else; a copied one has none', async () => {
  say('userAgent', KAKAO); await open('/home-screen');
  const out = new URL(host.querySelector<HTMLAnchorElement>('[data-act="open-elsewhere"]')!.href);
  const url = new URL(out.searchParams.get('url')!);
  expect(url.pathname + url.search).toBe('/home-screen?by=email'); expect(new URLSearchParams(url.hash.slice(1)).get('email')).toBe('mina+one@example.test');
  act(() => root.unmount()); root = createRoot(host);
  const writeText = vi.fn(async (_words: string) => undefined);
  say('userAgent', INSTAGRAM); say('clipboard', { writeText }); await open('/home-screen');
  await act(async () => host.querySelector<HTMLButtonElement>('[data-act="copy-address"]')!.click());
  expect(writeText.mock.calls[0]![0]).toMatch(/\/home-screen\?by=email$/);
});

it('says nothing of a password for an account that has none', async () => {
  STATE.hasPassword = false; say('userAgent', KAKAO); await open('/home-screen');
  const url = new URL(new URL(host.querySelector<HTMLAnchorElement>('[data-act="open-elsewhere"]')!.href).searchParams.get('url')!);
  expect(url.pathname + url.search + url.hash).toBe('/home-screen');
});

it('and there only the password is asked, in fields a password manager knows', async () => {
  say('userAgent', SAFARI); STATE.signedIn = false;
  await open('/home-screen?by=email#email=mina%2Bone%40example.test');
  expect(at, 'the address was left in the bar').toBe('/login');
  const field = (name: string) => host.querySelector<HTMLInputElement>(`.onb-unfold:not([hidden]) input[name="${name}"]`)!;
  expect(field('email').value).toBe('mina+one@example.test'); expect(field('email').autocomplete).toBe('username');
  expect(field('password').autocomplete).toBe('current-password');
  expect(host.textContent, 'the one thing this page knows was not said').toContain('쓰던 이메일과 비밀번호로 로그인하면 돼요.');
  /* from a copied address: nothing but that email is the way in */
  act(() => root.unmount()); root = createRoot(host); await open('/home-screen?by=email');
  expect(field('email').value).toBe('');
});
