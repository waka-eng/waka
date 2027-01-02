// @vitest-environment jsdom
/** A PRESS THE HOST HAD NO PLACE FOR SAYS WHAT IS TRUE (2026-12-30, `neverHeard` in `lib/api/http.ts`).
 * "Make account" said to check what they typed, which nobody had looked at. Now it says the account is not
 * made; what they typed stays, one press is all, and nothing presses by itself. The same for the sign-up
 * check, signing in, and a yes to an invitation. Our own server's "too many" keeps its own words.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). The network (`fetch`), so that one request can be turned away as the
 * host does it and every request is counted; the canvas character (`components/Companion`), which jsdom
 * cannot draw. The transport, the client, the AuthProvider, the router and the pages are the real ones. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('../src/components/Companion', () => ({ Companion: () => null }));
import { AuthProvider } from '../src/lib/auth-context';
import { t, type SupportedLocale } from '../src/lib/locales';
import JoinCohort from '../src/pages/JoinCohort';
import LoginPage from '../src/pages/Login';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const FULL = () => new Response('{"Reason":"ConcurrentInvocationLimitExceeded","Type":"User","message":"Rate Exceeded."}', { status: 429 });
const OURS = (code: string) => new Response(JSON.stringify({ error: 'Too many tries.', code }), { status: 429 });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const viewer = (locale: string) => ({ account: { id: 'a1', email: 'new@example.test', onboardingCompletedAt: null, isAdmin: false }, profile: { id: 'p1', accountId: 'a1', type: 'human', name: '', preferredLocale: locale } });
let host: HTMLDivElement, root: Root, refuse: Record<string, Array<() => Response>>, asked: string[], inHere: string | null;
const times = (what: string) => asked.filter((one) => one === what).length;
beforeEach(() => {
  refuse = {}; asked = []; inHere = null; localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const path = String(input).replace(/^https?:\/\/[^/]+/, '').replace(/\?.*$/, ''), what = `${init?.method ?? 'GET'} ${path}`;
    asked.push(what);
    const no = refuse[what]?.shift(); if (no) return no();
    if (path === '/api/auth/me') return inHere ? json(viewer(inHere)) : json({ error: 'no' }, 401);
    if (what === 'GET /api/auth/signup-admission') return json({ mode: 'off' });
    if (what === 'POST /api/auth/signup') return json(viewer('ko-KR'), 201);
    if (what.startsWith('GET /api/groups/join/')) return json({ name: '겨울 캠프', notice: { version: 'v1', locale: 'ko-KR', paragraphs: ['저장한 것은 나만 봐요.'] } });
    if (what.startsWith('POST /api/groups/join')) return json({ group: { id: 'c1', name: '겨울 캠프' }, cohort: { id: 'c1', name: '겨울 캠프' }, alreadyMember: false });
    return json({ groups: [], cohorts: [], groupings: [], moments: [], rows: [] });
  }));
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const settle = async () => { for (let i = 0; i < 10; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function open(path: string, locale: SupportedLocale) {
  localStorage.setItem('waka.ui.locale', locale);
  await act(async () => root.render(<MemoryRouter initialEntries={[path]}><AuthProvider><Routes>
    <Route path="/login" element={<LoginPage />} /><Route path="/join/:code" element={<JoinCohort />} /><Route path="/" element={<main>HOME</main>} />
  </Routes></AuthProvider></MemoryRouter>));
  await settle();
  const byEmail = [...host.querySelectorAll('button')].find((b) => b.textContent === t(locale, 'entryUseEmail'));
  if (byEmail && !host.querySelector('input[name=email]')) { await act(async () => byEmail.click()); await settle(); }
}
const field = (name: string) => host.querySelector<HTMLInputElement>(`input[name=${name}],input[data-field=${name}]`)!;
const type = (name: string, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(name), value);
  field(name).dispatchEvent(new Event('input', { bubbles: true }));
});
const submit = () => host.querySelector<HTMLButtonElement>('form button[type=submit]')!;
const press = async (button: HTMLButtonElement) => { await act(async () => button.click()); await settle(); };
const alert = () => host.querySelector('[role=alert]')?.textContent;
const typed = async () => {
  await type('email', 'new@example.test');
  await type('password', 'longenough1');
  const legal = host.querySelector<HTMLInputElement>('input[name="legalAccepted"]');
  if (legal && !legal.checked) { await act(async () => legal.click()); await settle(); }
};

it.each(['ko-KR', 'en-US'] as const)('make account: not made, everything typed is there, and one press makes it (%s)', async (locale) => {
  await open('/login?signup=1', locale); await typed();
  refuse['POST /api/auth/signup'] = [FULL];
  await press(submit());
  expect(alert()).toBe(t(locale, 'signupNotMade')); expect(host.textContent).not.toContain(t(locale, 'signupInputInvalid'));
  expect(field('email').value).toBe('new@example.test'); expect(field('password').value).toBe('longenough1');
  expect(submit().disabled, 'a second check stands before the press').toBe(false);
  expect(times('GET /api/auth/signup-admission'), 'the check they passed was thrown away').toBe(1);
  await act(async () => { await new Promise((r) => setTimeout(r, 2_700)); });
  expect(times('POST /api/auth/signup'), 'it pressed by itself').toBe(1);
  await press(submit());
  expect(times('POST /api/auth/signup')).toBe(2); expect(alert()).toBeUndefined();
}, 15_000);

it('one never answered, then one turned away: whether the account was made is still not known', async () => {
  await open('/login?signup=1', 'ko-KR'); await typed();
  refuse['POST /api/auth/signup'] = [() => new Response('', { status: 502 }), FULL];
  for (let i = 0; i < 2; i += 1) { await press(submit()); expect(alert()).toBe(t('ko-KR', 'signupPressAgain')); }
});

it('our own full hour and our own crowd keep their own words', async () => {
  for (const [code, line] of [['signup_capacity', 'signupCapacity'], ['signup_busy', 'signupBusy']] as const) {
    await open('/login?signup=1', 'ko-KR'); await typed();
    refuse['POST /api/auth/signup'] = [() => OURS(code)];
    await press(submit());
    expect(alert(), code).toBe(t('ko-KR', line));
    act(() => root.unmount()); root = createRoot(host);
  }
});

it.each(['ko-KR', 'en-US'] as const)('the sign-up check: in a moment, not "ran out"; the press asks again and what they typed stays (%s)', async (locale) => {
  refuse['GET /api/auth/signup-admission'] = [FULL];
  await open('/login?signup=1', locale); await typed();
  expect(host.textContent).toContain(t(locale, 'worldWhyServerBusy')); expect(host.textContent).not.toContain(t(locale, 'signupVerificationUnavailable'));
  await act(async () => { await new Promise((r) => setTimeout(r, 2_700)); });
  expect(times('GET /api/auth/signup-admission'), 'it asked by itself').toBe(1); expect(submit().disabled).toBe(true);
  await press([...host.querySelectorAll('button')].find((b) => b.textContent === t(locale, 'signupVerificationRetry'))!);
  expect(submit().disabled).toBe(false); expect(field('email').value).toBe('new@example.test'); expect(field('password').value).toBe('longenough1');
  expect(host.textContent).not.toContain(t(locale, 'worldWhyServerBusy'));
}, 15_000);

it('a check that did run and failed still says so', async () => {
  refuse['GET /api/auth/signup-admission'] = [() => json({ error: 'closed' }, 503)];
  await open('/login?signup=1', 'ko-KR'); expect(host.textContent).toContain(t('ko-KR', 'signupVerificationUnavailable'));
});

it('signing in: not "too many tries" for a first try; our own limit still says it', async () => {
  await open('/login', 'ko-KR'); await typed();
  refuse['POST /api/auth/login'] = [FULL, () => OURS('login_attempts')];
  await press(submit()); expect(alert()).toBe(t('ko-KR', 'loginFailed')); expect(field('password').value).toBe('longenough1');
  await press(submit()); expect(alert()).toBe(t('ko-KR', 'profilePasswordWait'));
});

it.each(['ko-KR', 'en-US'] as const)('a yes to an invitation: it did not go through, the name stays, and one press joins (%s)', async (locale) => {
  inHere = locale; localStorage.setItem('waka.auth.seenHere', '1');
  await open('/join/ABCDEFGH', locale); await type('name', '지원 Jiwon');
  const yes = () => host.querySelector<HTMLButtonElement>('[data-act=join]')!, sent = () => asked.filter((one) => one.startsWith('POST /api/groups/join')).length;
  refuse['POST /api/groups/join'] = [FULL];
  await press(yes());
  expect(alert()).toBe(t(locale, 'cohortJoinFailed')); expect(alert(), 'it does not say, as an account does, that a moment is enough').toMatch(/잠시 뒤 다시 눌러 주세요|Press again in a moment/); expect(field('name').value).toBe('지원 Jiwon'); expect(yes().disabled).toBe(false);
  await act(async () => { await new Promise((r) => setTimeout(r, 2_700)); }); expect(sent(), 'it pressed by itself').toBe(1);
  await press(yes()); expect(sent()).toBe(2); expect(host.querySelector('[data-act=join]')).toBeNull();
}, 15_000);
