// @vitest-environment jsdom
/**
 * A PASSWORD THAT CAN BE READ (2026-12-29): WAKA cannot reset one, so a slip
 * typed unseen at sign-up shut the account for good.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/auth-context`, a visitor nobody has
 * signed in, since the page asks who is here before it draws. The page, both
 * forms and their fields are the shipped ones.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/lib/auth-context', async original => {
  const nobody = () => ({ isLoading: false, isAuthenticated: false, account: null, profile: null, serverUnreachable: false, login: vi.fn(), signup: vi.fn() });
  return { ...await original<typeof import('../src/lib/auth-context')>(), useAuth: nobody, useOptionalAuth: nobody };
});
import LoginPage from '../src/pages/Login';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
beforeEach(() => { localStorage.clear(); localStorage.setItem('waka.ui.locale', 'ko-KR'); host = document.body.appendChild(document.createElement('div')); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

it.each([['/login', 'current-password'], ['/login?signup=1', 'new-password']])('on %s: shown and hidden by one word, and known to a password manager', async (path, kind) => {
  await act(async () => root.render(<MemoryRouter initialEntries={[path]}><LoginPage /></MemoryRouter>));
  await act(async () => (host.querySelector<HTMLButtonElement>('[aria-controls="login-panel"]') ?? [...host.querySelectorAll('button')].find(one => one.textContent === '이메일로 계속하기')!).click());
  const field = () => host.querySelector<HTMLInputElement>('input[name="password"]')!;
  expect([field().autocomplete, host.querySelector<HTMLInputElement>('input[name="email"]')!.autocomplete]).toEqual([kind, 'username']);
  expect(host.querySelector('[data-act="show-password"]'), 'a word with nothing to show').toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), 'hurried1'); field().dispatchEvent(new Event('input', { bubbles: true })); });
  const show = host.querySelector<HTMLButtonElement>('[data-act="show-password"]')!;
  expect([field().type, show.type, show.textContent]).toEqual(['password', 'button', '보기']);
  await act(async () => show.click());
  expect([field().type, field().value, show.textContent]).toEqual(['text', 'hurried1', '가리기']);
  await act(async () => show.click());
  expect(field().type).toBe('password');
});
