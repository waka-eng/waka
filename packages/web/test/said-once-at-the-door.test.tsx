// @vitest-environment jsdom
/**
 * AT THE DOOR WITH NO NETWORK, IT IS SAID ONCE (2026-12-29). The page said it
 * could not connect, and the way in that was pressed said the same under itself.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `fetch` only, which answers nothing or
 * only who is here. The pages, the ways in and the account's own code are real.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { CreatureStage } from '../src/components/onboarding/CreatureStage';
import { SignInScreen } from '../src/components/onboarding/EntryScreens';
import { AuthProvider } from '../src/lib/auth-context';
import { t } from '../src/lib/i18n';
import { writeStoredLocale } from '../src/lib/locales';
import { oweSignOut } from '../src/lib/sign-out-owed';
import LoginPage from '../src/pages/Login';

let host: HTMLDivElement, root: Root, whoIsHere: boolean;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); writeStoredLocale('ko-KR'); whoIsHere = false;
  vi.stubGlobal('fetch', async (path: string) => { if (whoIsHere && path.endsWith('/auth/me')) return new Response('{}', { status: 401 }); throw new TypeError('Failed to fetch'); });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
const settle = async () => { for (let i = 0; i < 8; i += 1) await act(async () => { await new Promise((done) => setTimeout(done, 0)); }); };
const times = () => host.textContent!.split(t('ko-KR', 'loginNetworkError')).length - 1;
const google = () => host.querySelector<HTMLButtonElement>(`button[aria-label="${t('ko-KR', 'loginGoogleContinue')}"]`)!;
const doors = [['the sign-in page', <LoginPage key="p" />], ['the first screens\' sign-in', <CreatureStage key="s"><SignInScreen locale="ko-KR" /></CreatureStage>]] as const;

it.each(doors)('%s: with the server out of reach already said, Google pressed says no second one', async (_name, door) => {
  await act(async () => root.render(<MemoryRouter initialEntries={['/login']}><AuthProvider>{door}</AuthProvider></MemoryRouter>)); await settle();
  expect(times()).toBe(1);
  oweSignOut();
  await act(async () => google().click()); await settle();
  expect(times()).toBe(1);
  expect(google().disabled).toBe(false);
});
it.each(doors)('%s: the network gone since, Google pressed says it, once, however often', async (_name, door) => {
  whoIsHere = true;
  await act(async () => root.render(<MemoryRouter initialEntries={['/login']}><AuthProvider>{door}</AuthProvider></MemoryRouter>)); await settle();
  expect(times()).toBe(0);
  whoIsHere = false; oweSignOut();
  await act(async () => google().click()); await settle(); expect(times()).toBe(1);
  await act(async () => google().click()); await settle(); expect(times()).toBe(1);
});
it('the email form does not repeat what the page says', async () => {
  await act(async () => root.render(<MemoryRouter initialEntries={['/login']}><AuthProvider><LoginPage /></AuthProvider></MemoryRouter>)); await settle();
  if (!host.querySelector('input[name=email]')) { await act(async () => [...host.querySelectorAll('button')].find((one) => one.textContent === t('ko-KR', 'entryUseEmail') || one.getAttribute('aria-expanded') === 'false')!.click()); await settle(); }
  for (const [name, value] of [['email', 'a@example.test'], ['password', 'longenough1']] as const) await act(async () => {
    const field = host.querySelector<HTMLInputElement>(`input[name=${name}]`)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value); field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => host.querySelector<HTMLButtonElement>('form button[type=submit]')!.click()); await settle();
  expect(times()).toBe(1);
});
