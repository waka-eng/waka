// @vitest-environment jsdom
/**
 * A STUDENT OPENS THE COHORT LINK (goal `the-week-comes-home`, task C).
 *
 * The link arrives by KakaoTalk. Signed out, the page shows the cohort's name
 * and the notice, and leads with email sign-up, which comes back here; inside
 * KakaoTalk it says how to reach a real browser, where Google works. Signed
 * in, the one press joins with the version of the notice it showed. When the
 * server says cohorts are not available, the page says the link is not open
 * and offers nothing else.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/cohorts` (the two network
 * calls and the count of a "Not now"; their server side is proven in `packages/api/src/routes/cohorts.db.test.ts`)
 * and `lib/auth-context` (signed in or out, the one fact the page reads from
 * it). The page, the router and the message catalogs are the shipped ones.
 * The cohort's name mixes Korean and English.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const AUTH = vi.hoisted(() => ({ isAuthenticated: false, name: '지원 Jiwon' }));
const API = vi.hoisted(() => ({
  preview: vi.fn(),
  join: vi.fn(),
  decline: vi.fn(),
  already: vi.fn(),
  seat: vi.fn(),
}));
vi.mock('../src/lib/auth-context', () => ({ useAuth: () => ({ isAuthenticated: AUTH.isAuthenticated, profile: AUTH.isAuthenticated ? { name: AUTH.name } : null }) }));
vi.mock('../src/lib/api/cohorts', () => ({ getCohortJoinPreview: API.preview, joinCohort: API.join, declineCohort: API.decline, joinedCohortId: API.already, seatBehindLink: API.seat }));

import JoinCohort from '../src/pages/JoinCohort';
import { ApiError } from '../src/lib/api/http';
import { LOCALE_STORAGE_KEY } from '../src/lib/i18n';

const NAME = '창업 캠프 Winter 2027';
const PREVIEW = { name: NAME, notice: { version: '2026-12-29-draft-3', locale: 'ko-KR', paragraphs: ['저장한 것은 기본적으로 나만 봐요. Only you see a save until you choose.'] } };
const KAKAO = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.4.5';

let host: HTMLDivElement;
let root: Root;
let agent: PropertyDescriptor | undefined;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  window.localStorage.setItem(LOCALE_STORAGE_KEY, 'ko-KR');
  AUTH.isAuthenticated = false;
  AUTH.name = '지원 Jiwon';
  API.preview.mockReset().mockResolvedValue(PREVIEW);
  API.join.mockReset().mockResolvedValue({ cohort: { id: 'c1', name: NAME }, alreadyMember: false });
  API.already.mockReset().mockResolvedValue(null);
  API.seat.mockReset().mockResolvedValue(null);
  API.decline.mockReset().mockResolvedValue(undefined);
  agent = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
});
afterEach(() => {
  act(() => root.unmount()); host.remove(); window.localStorage.clear();
  if (agent) Object.defineProperty(window.navigator, 'userAgent', agent); else delete (window.navigator as { userAgent?: string }).userAgent;
});

const userAgent = (value: string) => Object.defineProperty(window.navigator, 'userAgent', { value, configurable: true });
const open = async (code = 'ABCD2345') => {
  await act(async () => root.render(
    <MemoryRouter initialEntries={[`/join/${code}`]}>
      <Routes><Route path="/join/:code" element={<JoinCohort />} /><Route path="/login" element={<p>door</p>} /></Routes>
    </MemoryRouter>,
  ));
};
const act$ = (name: string) => host.querySelector(`[data-act="${name}"]`);

/* REPLACES "signed out inside KakaoTalk: … email sign-up first …" (2026-12-30): an account made
   with email there stays in KakaoTalk's browser, and the lit button made one. */
it('signed out inside KakaoTalk: the invitation alone, the browser as the act with this very link, and email the quiet way', async () => {
  userAgent(KAKAO);
  await open();
  expect(API.preview).toHaveBeenCalledWith('ABCD2345', 'ko-KR', expect.anything());
  expect(host.querySelector('h1')?.textContent).toBe(NAME);
  expect(host.querySelector('h1')?.getAttribute('lang')).toBe('ko');
  /* the notice is read where the yes is asked, and no yes can be given here */
  expect(host.textContent).not.toContain('Only you see a save until you choose.');
  const signUp = act$('sign-up') as HTMLAnchorElement;
  expect(signUp.textContent).toBe('이메일로 계속하기');
  expect(signUp.className).toBe('onb-quiet');
  expect(signUp.getAttribute('href')).toBe(`/login?signup=1&returnTo=${encodeURIComponent('/join/ABCD2345')}`);
  const order = [...host.querySelectorAll('[data-act]')].map((node) => node.getAttribute('data-act'));
  expect(order).toEqual(['open-elsewhere', 'sign-up']);
  expect([...host.querySelectorAll('.onb-peb--lit')].map((node) => node.getAttribute('data-act'))).toEqual(['open-elsewhere']);
  expect(host.querySelector('[data-in-app]')?.textContent).toContain('브라우저에서 열면 Google 계정으로 바로 들어올 수 있어요.');
  expect(host.querySelector('[data-act="open-elsewhere"]')?.getAttribute('href')).toMatch(/^kakaotalk:\/\/web\/openExternal\?url=http.*%2Fjoin%2FABCD2345$/);
  expect(act$('join')).toBeNull();
});

it('outside KakaoTalk there is no browser hint', async () => {
  userAgent('Mozilla/5.0 (iPhone) Safari/604.1');
  await open();
  /* the page it opens leads with Google there, so it does not say email */
  expect(act$('sign-up')?.textContent).toBe('계정 만들기');
  expect(host.querySelector('[data-in-app]')).toBeNull();
});

it('signed in: one press joins with the version of the notice it showed', async () => {
  AUTH.isAuthenticated = true;
  await open();
  /* the whole notice, open, on the screen that asks for the yes */
  expect(host.textContent).toContain('Only you see a save until you choose.');
  /* a yes stands beside a way not to give it */
  expect(act$('not-now')?.getAttribute('href')).toBe('/');
  await act(async () => (act$('join') as HTMLButtonElement).click());
  expect(API.join).toHaveBeenCalledWith('ABCD2345', '2026-12-29-draft-3', 'ko-KR', undefined);
  expect(host.querySelector('[data-field="name"]')).toBeNull();
  expect(host.textContent).toContain('참여했어요');
  expect(act$('continue')?.getAttribute('href')).toBe('/');
});

it('signed in with no name: the name classmates will see comes first, and the press waits for it', async () => {
  AUTH.isAuthenticated = true;
  AUTH.name = '';
  await open();
  const join = act$('join') as HTMLButtonElement;
  expect(join.disabled).toBe(true);
  const field = host.querySelector<HTMLInputElement>('[data-field="name"]')!;
  expect(field.closest('label')?.textContent).toContain('같은 프로그램 사람들에게 보일 이름');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, ' 하린 Harin ');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(join.disabled).toBe(false);
  await act(async () => join.click());
  expect(API.join).toHaveBeenCalledWith('ABCD2345', '2026-12-29-draft-3', 'ko-KR', '하린 Harin');
});

it('the notice is shown word for word: a part named by its first words loses none of them', async () => {
  AUTH.isAuthenticated = true;
  const paragraphs = ['읽어 주세요.', '누가 무엇을 보나요: 저장한 것은 나만 봐요.', 'What is kept: words, links.'];
  API.preview.mockResolvedValue({ name: NAME, notice: { version: 'v', locale: 'ko-KR', paragraphs } });
  await open();
  expect([...host.querySelectorAll('article p')].map((p) => p.textContent)).toEqual(paragraphs);
});

it('a notice that changed under them asks them to read it again', async () => {
  AUTH.isAuthenticated = true;
  API.join.mockRejectedValue(new ApiError({ status: 409, message: 'stale' }));
  await open();
  await act(async () => (act$('join') as HTMLButtonElement).click());
  expect(host.querySelector('[role="alert"]')?.textContent).toBe('안내가 바뀌었어요. 다시 읽어 주세요.');
});

it('with cohorts not available, the link is not open and nothing can be pressed', async () => {
  API.preview.mockRejectedValue(new ApiError({ status: 404, message: 'Cohorts are not available' }));
  await open();
  expect(host.textContent).toContain('지금은 쓸 수 없는 링크예요.');
  expect(host.querySelector('[data-act]')).toBeNull();
});

it('"Not now" leaves at once and tells the cohort only that it was pressed; a count that does not go through stops nobody', async () => {
  AUTH.isAuthenticated = true;
  API.decline.mockRejectedValue(new ApiError({ status: 0, message: 'offline' }));
  await open();
  expect(API.decline).not.toHaveBeenCalled();
  await act(async () => (act$('not-now') as HTMLAnchorElement).click());
  /* the code, and nothing about the person */
  expect(API.decline.mock.calls).toEqual([['ABCD2345']]);
  expect(API.join).not.toHaveBeenCalled();
  /* they are away from the notice: no yes can be given here any more */
  expect(act$('join')).toBeNull();
});

/* REHEARSED (2026-12-28): the link stays in the chat they got it in, and a
   second press on it read the notice to them again, with a "Later" that was
   counted as a no from someone who was in. */
it('opened again by someone already in: it says so and goes to WAKA; no notice, no yes and no Later', async () => {
  AUTH.isAuthenticated = true;
  API.already.mockResolvedValue('c1');
  await open();
  expect(API.already).toHaveBeenCalledWith('ABCD2345', expect.anything());
  expect(host.textContent).toContain('이미 참여했어요');
  expect(host.textContent).toContain(NAME);
  expect(host.textContent).not.toContain('Only you see a save until you choose.');
  expect([...host.querySelectorAll('[data-act]')].map((node) => node.getAttribute('data-act'))).toEqual(['continue']);
  expect(act$('continue')?.getAttribute('href')).toBe('/');
  expect(API.join).not.toHaveBeenCalled();
  expect(API.decline).not.toHaveBeenCalled();
});

it('someone who is not in, or signed out, is never told they are', async () => {
  await open();
  expect(API.already).not.toHaveBeenCalled();
  act(() => root.unmount()); root = createRoot(host);
  AUTH.isAuthenticated = true;
  await open();
  expect(act$('join')).not.toBeNull();
  expect(host.textContent).not.toContain('이미 참여했어요');
});

it('a link that could not be asked about is not a closed link: it says so and opens by itself (2026-12-29)', async () => {
  for (const reason of [new TypeError('Failed to fetch'), new ApiError({ status: 429, message: 'slow down' }), new ApiError({ status: 502, message: 'bad gateway' })]) {
    API.preview.mockReset().mockRejectedValue(reason);
    await open();
    expect(host.textContent).toContain('링크는 그대로예요. 연결되면 알아서 열게요.');
    expect(host.textContent).not.toContain('쓸 수 없는 링크');
    expect(act$('again')).not.toBeNull();
    API.preview.mockReset().mockResolvedValue(PREVIEW);
    await act(async () => { window.dispatchEvent(new Event('online')); });
    expect(host.textContent).toContain(NAME); expect(act$('sign-up')).not.toBeNull();
    act(() => root.unmount()); root = createRoot(host);
  }
  API.preview.mockReset().mockRejectedValue(new ApiError({ status: 404, message: 'not available' }));
  await open(); expect(host.textContent).toContain('지금은 쓸 수 없는 링크예요.');
});

/* At 390x664 the notice was cut exactly between two parts (January 10 walked, 2026-12-30): nothing showed that how
   to leave was further down, over a button that says it was read. */
it('fades two lines of a notice that goes on, and never dims its last one', () => {
  const css = readFileSync(resolve(import.meta.dirname, '../src/styles/onboarding.css'), 'utf8');
  const words = css.match(/\.onb \.onb-read-words \{([^}]*)\}/)![1]!;
  expect(words).toContain('#000 calc(100% - 2 * var(--sp-28)), transparent');
  expect(words).toContain('padding: 0 0 calc(2 * var(--sp-28))');
});

it('a link an organizer closed: closed to a stranger, and not to somebody already in (2026-12-30)', async () => {
  API.preview.mockRejectedValue(new ApiError({ status: 404, message: 'not found' }));
  await open(); expect(host.textContent).toContain('지금은 쓸 수 없는 링크예요.');
  expect(API.seat).not.toHaveBeenCalled();
  const again = async () => { act(() => root.unmount()); root = createRoot(host); await open(); };
  AUTH.isAuthenticated = true;
  await again(); expect(host.textContent).toContain('지금은 쓸 수 없는 링크예요.');
  API.seat.mockResolvedValue({ id: 'c1', consented: true, preview: PREVIEW });
  await again(); expect(host.textContent).toContain(NAME); expect(act$('join')).toBeNull();
  API.seat.mockResolvedValue({ id: 'c1', consented: false, preview: PREVIEW });
  await again(); expect(host.textContent).toContain('Only you see a save until you choose.'); expect(act$('join')).not.toBeNull();
});
