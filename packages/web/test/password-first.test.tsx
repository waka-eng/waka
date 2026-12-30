// @vitest-environment jsdom
/**
 * GOOGLE PRESSED AT AN ADDRESS THAT HAS A PASSWORD: the page that asks once.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, because what is measured is
 * what this page asks and sends (the server's half is on a real database in
 * `auth-password-first.db.test.ts`); `lib/auth-context`, for the refresh the
 * installed app makes; and `leaveFor` in `lib/password-first`, because jsdom
 * cannot leave a page.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const STATE = vi.hoisted(() => ({ left: vi.fn(), refresh: vi.fn(async () => null) }));
vi.mock('../src/lib/auth-context', async original => ({ ...await original<typeof import('../src/lib/auth-context')>(), useAuth: () => ({ refresh: STATE.refresh }) }));
vi.mock('../src/lib/password-first', async original => ({ ...await original<typeof import('../src/lib/password-first')>(), leaveFor: STATE.left }));
import { returnPageAttempt } from '../src/lib/auth-popup';
import { holdInApp } from '../src/lib/password-first';
import PasswordFirst from '../src/pages/PasswordFirst';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root, answers: Array<[number, unknown]>, sent: Array<{ method: string; body: unknown }>;
beforeEach(() => {
  localStorage.clear(); localStorage.setItem('waka.ui.locale', 'ko-KR'); holdInApp(null);
  for (const one of Object.values(STATE)) one.mockClear();
  answers = [[200, { provider: 'google', email: 'jiwon@example.test', inProgram: true }]]; sent = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit = {}) => {
    sent.push({ method: init.method ?? 'GET', body: init.body ? JSON.parse(String(init.body)) : null });
    const [status, body] = answers.shift() ?? [500, {}];
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }));
  host = document.body.appendChild(document.createElement('div')); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });
let at = '';
function Where() { at = useLocation().pathname; return null; }
const settle = () => act(async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); await new Promise(resolve => setTimeout(resolve, 0)); });
async function open() {
  await act(async () => root.render(<MemoryRouter initialEntries={['/login/password']}><Where /><Routes><Route path="/login/password" element={<PasswordFirst />} /><Route path="*" element={null} /></Routes></MemoryRouter>));
  await settle();
}
const field = (name: string) => host.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
const type = (value: string) => act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field('password'), value); field('password').dispatchEvent(new Event('input', { bubbles: true })); });
const press = async (what: string) => { await act(async () => host.querySelector<HTMLElement>(what)!.click()); await settle(); };
const GO = 'button[type="submit"]';

it('says there is an account made with a password, and asks for that and nothing else', async () => {
  await open();
  expect(host.querySelector('h1')!.textContent).toBe('이미 비밀번호로 만든 계정이 있어요.');
  expect([field('email').value, field('email').readOnly, field('email').autocomplete, field('password').autocomplete]).toEqual(['jiwon@example.test', true, 'username', 'current-password']);
  await press(GO);
  expect(sent).toHaveLength(1);
  expect(host.querySelector('[role="alert"]')!.textContent).toBe('비밀번호를 입력해 주세요.');
});
it('goes on to where they were going once it is right, and keeps what was typed when it is not', async () => {
  await open();
  answers.push([401, { code: 'incorrect_password' }], [429, { error: 'Too many sign-in attempts.' }], [200, { next: 'http://localhost:3010/home-screen' }]);
  type('not it'); await press(GO);
  expect(host.querySelector('[role="alert"]')!.textContent).toBe('비밀번호가 맞지 않아요.');
  expect(field('password').value).toBe('not it');
  type('nor this'); await press(GO);
  expect(host.querySelector('[role="alert"]')!.textContent).toContain('몇 분 뒤에');
  type('the one'); expect(host.querySelector('[role="alert"]')).toBeNull(); await press(GO);
  expect(sent.at(-1)).toEqual({ method: 'POST', body: { password: 'the one' } });
  expect(STATE.left.mock.calls).toEqual([['http://localhost:3010/home-screen']]);
});
it('says what happens without it before anything is sent, and the way back keeps what was typed', async () => {
  await open(); type('half a pass');
  await press('[data-act="no-password"]');
  expect(sent, 'the first press already did it').toHaveLength(1);
  const said = host.querySelector('.onb-entry-say')!.textContent!;
  for (const part of ['비공개로 남고', '프로그램에서는 나가게', '코드로 다시', 'Google로']) expect(said).toContain(part);
  await press('[data-act="back"]'); expect(field('password').value).toBe('half a pass');
  await press('[data-act="no-password"]'); answers.push([200, { next: 'http://localhost:3010/' }]);
  await press('[data-act="without"]');
  expect(sent.at(-1)!.body).toEqual({ without: true }); expect(STATE.left).toHaveBeenCalledWith('http://localhost:3010/');
});
it('somebody in no program is not told of leaving one', async () => {
  answers = [[200, { provider: 'google', email: 'jiwon@example.test', inProgram: false }]]; await open();
  await press('[data-act="no-password"]');
  const said = host.querySelector('.onb-entry-say')!.textContent!;
  expect(said).toContain('모두 비공개로 바뀌어요'); expect(said).toContain('Google로');
  expect(said).not.toMatch(/프로그램|코드/);
});
it('begins again when nothing waits here any more, and only says so', async () => {
  answers = [[410, { code: 'begin_again' }]]; await open();
  expect(host.querySelector('form')).toBeNull(); expect(host.textContent).not.toContain('@');
  await press('[data-act="begin-again"]'); expect(at).toBe('/login');
});
it('asks again when it could not ask', async () => {
  answers = [[503, {}], [200, { provider: 'apple', email: 'jiwon@example.test' }]]; await open();
  await press('[data-act="again"]'); expect(field('email').value).toBe('jiwon@example.test');
});
it('goes back to the installed app that opened this browser, by a press where the phone would not', async () => {
  window.history.replaceState(null, '', '/login/password?preferredLocale=en-US'); await open();
  expect(host.querySelector('h1')!.textContent).toBe('You already have an account, made with a password.');
  answers.push([200, { next: 'im.waka.app:/' + '/auth/callback?code=c&state=s' }]); type('the one'); await press(GO);
  expect(STATE.left).toHaveBeenCalledTimes(1);
  expect(host.querySelector<HTMLAnchorElement>('[data-act="to-app"]')!.getAttribute('href')).toBe('im.waka.app:/' + '/auth/callback?code=c&state=s');
});
it("in the installed app, holds what Apple's sheet left and goes on inside the app", async () => {
  holdInApp({ waiting: 'signed-state', email: 'jiwon@example.test', destination: '/week' }); answers = []; await open();
  expect(sent).toHaveLength(0); expect(field('email').value).toBe('jiwon@example.test');
  answers.push([200, { token: 'x', account: { id: 'a' }, profile: { id: 'p', type: 'human', accountId: 'a' } }]);
  type('the one'); await press(GO);
  expect(sent[0]!.body).toEqual({ password: 'the one', waiting: 'signed-state' });
  expect(STATE.refresh).toHaveBeenCalled(); expect(at).toBe('/week');
});
it('is drawn inside a sign-in window too, which is still on its way back', () => {
  sessionStorage.setItem('waka.auth.popup', 'attempt-1');
  expect(returnPageAttempt('/login/password', '')).toBeNull(); expect(returnPageAttempt('/', '')).toBe('attempt-1');
  sessionStorage.removeItem('waka.auth.popup');
});
