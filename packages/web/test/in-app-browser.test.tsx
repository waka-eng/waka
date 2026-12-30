// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6)
 * `lib/api`'s `fetchCurrentViewer`, `fetchAppleWays` and `login`, so the door
 * stands signed out with no server and refuses what is typed; `navigator.userAgent`, `navigator.standalone` and
 * `navigator.clipboard`, because which app a page stands in is read from the
 * first two and an address is copied through the third.
 *
 * A student who opens the link inside KakaoTalk, Instagram or Threads met
 * Google's pebble, lit, and pressing it ended on Google's refusal (2026-12-29).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/lib/api', async (original) => {
  const real = await original<typeof import('../src/lib/api')>();
  return { ...real, fetchCurrentViewer: vi.fn(async () => { throw new real.ApiError({ status: 401, message: 'signed out' }); }), fetchAppleWays: vi.fn(async () => null),
    login: vi.fn(async () => { throw new real.ApiError({ status: 401, message: 'no' }); }) };
});
import { AuthProvider } from '../src/lib/auth-context';
import { CreatureStage } from '../src/components/onboarding/CreatureStage';
import { RememberScreen } from '../src/components/onboarding/EntryScreens';
import { inAppBrowser, insideAnApp, wayToARealBrowser } from '../src/lib/in-app-browser';
import { leaveAtTheDoor } from '../src/lib/shares-waiting';
import LoginPage from '../src/pages/Login';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; SM-S921N Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0 Mobile Safari/537.36';
const KAKAO = `${IPHONE} Mobile/15E148 KAKAOTALK 25.5.0`, KAKAO_ANDROID = `${ANDROID} KAKAOTALK 2425050`;
const INSTAGRAM = `${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1 Instagram 385.0.0 (iPhone15,2; iOS 18_5; ko_KR)`;
const THREADS = `${IPHONE} Mobile/15E148 Barcelona 385.0.0 (iPhone15,2; iOS 18_5; ko_KR)`;

let host: HTMLDivElement, root: Root;
const said = new Map<string, PropertyDescriptor | undefined>();
const say = (name: string, value: unknown) => {
  if (!said.has(name)) said.set(name, Object.getOwnPropertyDescriptor(window.navigator, name));
  Object.defineProperty(window.navigator, name, { value, configurable: true });
};
beforeEach(() => { localStorage.setItem('waka.ui.locale', 'ko-KR'); host = document.body.appendChild(document.createElement('div')); root = createRoot(host); });
afterEach(() => {
  act(() => root.unmount()); host.remove(); localStorage.clear();
  for (const [name, was] of said) if (was) Object.defineProperty(window.navigator, name, was); else delete (window.navigator as unknown as Record<string, unknown>)[name];
  said.clear();
});
async function open(path: string, state?: object) {
  await act(async () => root.render(<MemoryRouter initialEntries={[state ? { pathname: path, state } : path]}><AuthProvider><Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/remember" element={<CreatureStage><RememberScreen locale="ko-KR" onBack={() => {}} /></CreatureStage>} />
  </Routes></AuthProvider></MemoryRouter>));
  await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
}
const google = () => [...host.querySelectorAll('button')].some((one) => /Google/.test(one.textContent ?? ''));

it('knows a browser inside an app, and leaves a real one alone', () => {
  expect(inAppBrowser(KAKAO)).toBe('kakao');
  expect(inAppBrowser(KAKAO_ANDROID)).toBe('kakao');
  for (const one of [INSTAGRAM, THREADS, `${ANDROID} Instagram 385.0`, `${ANDROID} Barcelona 385.0`, `${IPHONE} Mobile/15E148 [FBAN/FBIOS;FBAV/500]`, `${IPHONE} Mobile/15E148 NAVER(inapp; search; 2000)`, `${IPHONE} Mobile/15E148`, ANDROID]) expect(inAppBrowser(one), one).toBe('other');
  for (const one of [
    `${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1`, `${IPHONE} CriOS/138.0 Mobile/15E148 Safari/604.1`,
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 15; SAMSUNG SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  ]) expect(inAppBrowser(one), one).toBeNull();
  /* a page put on the home screen has the agent of a web view, and Google works there */
  say('userAgent', `${IPHONE} Mobile/15E148`); say('standalone', true);
  expect(insideAnApp()).toBeNull();
});

it('opens the same page in the phone\'s own browser wherever an app lets it', () => {
  const page = 'https://waka.example/join/ABCD2345?a=1';
  expect(wayToARealBrowser(page, 'kakao', KAKAO)).toBe(`kakaotalk://web/openExternal?url=${encodeURIComponent(page)}`);
  /* KakaoTalk's own address, the same on both kinds of phone */
  expect(wayToARealBrowser(page, 'kakao', KAKAO_ANDROID)).toBe(wayToARealBrowser(page, 'kakao', KAKAO));
  for (const [inside, agent] of [['other', ANDROID]] as const) {
    expect(wayToARealBrowser(page, inside, agent)).toMatch(/^intent:\/\/waka\.example\/join\/ABCD2345\?a=1#Intent;scheme=https;/);
    expect(wayToARealBrowser(`${page}#t`, inside, agent), "what is after the # goes along").toMatch(/\?a=1#t#Intent;scheme=https;/);
    /* the browser they chose, never one named here */
    expect(wayToARealBrowser(page, inside, agent)).not.toContain('package=');
  }
  expect(wayToARealBrowser(page, 'other', INSTAGRAM)).toBeNull();
  expect(wayToARealBrowser(page, null, IPHONE)).toBeNull();
});

/* REPLACES "at the door: no press that Google refuses, the email fields open, the way out said"
   for KakaoTalk (2026-12-30): there email was the lit press, and nearly everybody arrives there. */
it('in KakaoTalk the browser is the lit press at every door, and email the quiet words under it', async () => {
  for (const agent of [KAKAO, KAKAO_ANDROID]) for (const path of ['/login', '/login?signup=1&returnTo=%2Fjoin%2FABCD2345']) {
    say('userAgent', agent);
    await open(path);
    expect(google(), agent).toBe(false);
    expect([...host.querySelectorAll('.onb-peb--lit')].filter(one => !one.closest('[hidden]')).map(one => one.textContent)).toEqual(['브라우저에서 열기']);
    expect(host.querySelector('[data-in-app]')?.textContent).toContain('브라우저에서 열면 Google 계정으로 바로 들어올 수 있어요.');
    expect(host.querySelector('.onb-unfold:not([hidden])')).toBeNull();
    await act(async () => host.querySelector<HTMLAnchorElement>('[data-act="open-elsewhere"]')!.click());
    expect(host.querySelector('[data-in-app] [role="status"]')?.textContent, 'nothing tells a page that it opened').toContain('이메일로 계속해 주세요');
    await act(async () => [...host.querySelectorAll('button')].find(one => one.textContent === '이메일로 계속하기')!.click());
    expect(host.querySelector('.onb-unfold:not([hidden]) input[type="email"]')).not.toBeNull();
    expect(host.querySelector('[data-in-app]'), 'two acts beside the fields').toBeNull();
    act(() => root.unmount()); root = createRoot(host);
  }
});

it('where no app is known to open a browser: the email fields open, the way out said', async () => {
  for (const agent of [`${ANDROID} Instagram 385.0`, INSTAGRAM, THREADS]) {
    say('userAgent', agent);
    await open('/login');
    expect(google(), agent).toBe(false);
    expect(host.querySelector('.onb-unfold:not([hidden]) input[type="email"]'), agent).not.toBeNull();
    expect(host.querySelector('[data-in-app]')?.textContent).toContain('브라우저에서 열면 Google 계정으로 바로 들어올 수 있어요.');
    act(() => root.unmount()); root = createRoot(host);
  }
});

it('on an iPhone where no app opens another, the address is copied in the press itself', async () => {
  const writeText = vi.fn(async () => undefined);
  say('userAgent', INSTAGRAM); say('clipboard', { writeText });
  await open('/login');
  const copy = host.querySelector<HTMLButtonElement>('[data-act="copy-address"]')!;
  copy.click();
  expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/^http.*\/login\?/));
  await act(async () => {});
  expect(host.querySelector('[data-in-app] [role="status"]')?.textContent).toContain('Safari');
  /* and when it cannot be copied, it is there to be taken by hand */
  writeText.mockRejectedValueOnce(new Error('no'));
  await act(async () => copy.click());
  expect(host.querySelector('.onb-address')?.textContent).toMatch(/\/login\?/);
});

/* REPLACES "before the first answers are kept, nothing leads out of the page that holds
   them" (2026-12-29): nothing is answered before an account, so nothing is held. */
it('where an account is made, the browser is the act and email the other way, and where they were going goes along', async () => {
  say('userAgent', KAKAO); await open('/remember', { from: '/join/ABCD2345?a=1' });
  const out = host.querySelector<HTMLAnchorElement>('.onb-peb--lit[data-act="open-elsewhere"]')!;
  expect(out.textContent).toBe('브라우저에서 열기');
  const there = new URL(new URL(out.href).searchParams.get('url')!);
  expect(there.pathname).toBe('/login');
  expect(Object.fromEntries(there.searchParams)).toEqual({ signup: '1', lang: 'ko-KR', returnTo: '/join/ABCD2345?a=1' });
  expect(google()).toBe(false);
  expect(host.querySelector('.onb-unfold:not([hidden])')).toBeNull();
  expect(host.textContent).toContain('브라우저에서 열면 Google 계정으로 바로 들어올 수 있어요.');
  await act(async () => [...host.querySelectorAll('button')].find(one => one.textContent === '이메일로 계속하기')!.click());
  expect(host.querySelector('.onb-unfold:not([hidden]) input[type="email"]')).not.toBeNull();
  expect(host.querySelector('[data-act="open-elsewhere"]'), 'two acts beside the fields').toBeNull();
  act(() => root.unmount()); root = createRoot(host);
  /* where the app opens nothing, email is the way in and the quiet button says what it does */
  say('userAgent', INSTAGRAM); await open('/remember');
  expect(host.querySelector('.onb-quiet[data-act="copy-address"]')?.textContent).toBe('주소 복사하기');
  expect(host.querySelector('.onb-unfold:not([hidden]) input[type="email"]')).not.toBeNull();
});

it('the address left with speaks the language chosen there and is the account page, with Google', async () => {
  await open('/login?signup=1&lang=en-US&returnTo=%2Fjoin%2FABCD2345');
  expect(google()).toBe(true);
  expect(host.textContent).not.toMatch(/[가-힣]/);
});

it('with something shared waiting in this very tab, or an answer held, it still stays', async () => {
  leaveAtTheDoor({ title: '', text: 'words from another page', url: '', via: 'share', at: Date.now() });
  say('userAgent', KAKAO); await open('/remember');
  expect(host.querySelector('[data-act="copy-address"], [data-act="open-elsewhere"]')).toBeNull();
  expect(host.querySelector('.onb-unfold:not([hidden]) input[type="email"]')).not.toBeNull();
  sessionStorage.clear();
  /* the proof that there is nothing else to lose: the held answers are emptied, and nothing adds one */
  const held = readFileSync(resolve(__dirname, '../src/lib/onboarding-answers.ts'), 'utf8');
  expect([...held.matchAll(/\banswers\s*(?:=(?!=)|\.(?:push|unshift|splice)|\[)[^;]*/g)].map(([said]) => said)).toEqual(['answers = []', 'answers = []']);
});

it('in a real browser nothing of this is there', async () => {
  await open('/login');
  expect(google()).toBe(true);
  expect(host.querySelector('[data-in-app]')).toBeNull();
});

it('a password that is wrong points at Google only where Google is', async () => {
  const typed = async (name: string, value: string) => act(async () => {
    const field = host.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value); field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  for (const agent of [KAKAO, `${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1`]) {
    say('userAgent', agent);
    await open('/login');
    if (!host.querySelector('.onb-unfold:not([hidden]) input')) await act(async () => [...host.querySelectorAll('button')].find(one => one.textContent === '이메일로 계속하기')!.click());
    await typed('email', 'someone@example.test'); await typed('password', 'forgotten1');
    await act(async () => { host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await act(async () => { await new Promise(done => setTimeout(done, 20)); });
    const way = host.querySelector('.login-recover')?.textContent ?? '';
    expect(way.includes('브라우저에서 열어'), agent).toBe(!google());
    expect(way, agent).toContain('Google');
    act(() => root.unmount()); root = createRoot(host);
  }
});
