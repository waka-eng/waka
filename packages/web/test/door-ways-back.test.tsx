// @vitest-environment jsdom
/** THE DOOR'S OWN WAYS BACK IN: a passkey and a mailed link work on today's
 * door whatever the first visit's flags say.
 *
 * WHAT THIS MOCKS, AND WHY: `lib/api` (the HTTP seam: no server, no
 * WebAuthn ceremony), `lib/auth-context` (the session seam) and
 * `@simplewebauthn/browser` (jsdom has no WebAuthn; the browser's support
 * check is answered yes). The real `DoorWaysBack` renders. */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@simplewebauthn/browser', () => ({ browserSupportsWebAuthn: () => true, startAuthentication: vi.fn(), startRegistration: vi.fn() }));
vi.mock('../src/lib/api', async (original) => ({
  ...await original<typeof import('../src/lib/api')>(),
  fetchFirstVisitConfiguration: vi.fn(), completeEmailLink: vi.fn(), signInWithPasskey: vi.fn(),
}));
const auth = vi.hoisted(() => ({ adoptViewer: vi.fn() }));
vi.mock('../src/lib/auth-context', () => ({ useAuth: () => auth }));

import { ApiError, completeEmailLink, fetchFirstVisitConfiguration, signInWithPasskey, type ApiViewer } from '../src/lib/api';
import { DoorWaysBack } from '../src/components/DoorWaysBack';
import { t } from '../src/lib/locales';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const viewer: ApiViewer = {
  account: { id: 'a1', email: 'p@example.test', onboardingCompletedAt: '2026-11-29T00:00:00Z', isAdmin: false, guest: false },
  profile: { id: 'p1', accountId: 'a1', type: 'human', name: '', avatarUrl: null, preferredLocale: 'en-US', publicHandle: null, publicProfileEnabled: false, publicTopOfMindEnabled: false },
};
let root: Root, host: HTMLDivElement, at = '';
function Where() { const location = useLocation(); at = `${location.pathname}${location.search}`; return null; }
async function open(path: string) {
  await act(async () => root.render(createElement(MemoryRouter, { initialEntries: [path] }, createElement(Where), createElement(Routes, null,
    createElement(Route, { path: '/login', element: createElement(DoorWaysBack, { locale: 'en-US' }) }),
    createElement(Route, { path: '/', element: createElement('p', null, 'home') })))));
  await act(async () => {});
}
const press = async (label: string) => {
  const button = [...host.querySelectorAll('button')].find((one) => one.textContent === label);
  if (!button) throw new Error(`no button "${label}" in: ${host.textContent}`);
  await act(async () => button.click());
};
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); vi.clearAllMocks(); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

it('offers a passkey on the door when the flag is off, and signs in with it', async () => {
  vi.mocked(fetchFirstVisitConfiguration).mockResolvedValue({ enabled: false, passkeys: true });
  vi.mocked(signInWithPasskey).mockResolvedValue(viewer);
  await open('/login');
  await press(t('en-US', 'firstVisitPasskey'));
  expect(auth.adoptViewer).toHaveBeenCalledWith(viewer);
  expect(at).toBe('/');
});

it('offers no passkey where the stage has none', async () => {
  vi.mocked(fetchFirstVisitConfiguration).mockResolvedValue({ enabled: false, passkeys: false });
  await open('/login');
  expect(host.querySelector('button')).toBeNull();
});

it('opens a mailed link on the door, out of the address first, and asks before signing in from another browser', async () => {
  vi.mocked(fetchFirstVisitConfiguration).mockResolvedValue({ enabled: false, passkeys: false });
  vi.mocked(completeEmailLink).mockRejectedValueOnce(new ApiError({ status: 409, message: 'x', code: 'link_confirm', confirmEmail: 'p•••@example.test' }))
    .mockResolvedValueOnce(viewer);
  await open('/login?link=SYNTHETICtokenSYNTHETICtokenSYNTHETICtoken12');
  expect(at).toBe('/login');
  expect(host.textContent).toContain(t('en-US', 'firstVisitConfirmLink').replace('{email}', 'p•••@example.test'));
  expect(auth.adoptViewer).not.toHaveBeenCalled();
  await press(t('en-US', 'loginTab'));
  expect(completeEmailLink).toHaveBeenLastCalledWith('SYNTHETICtokenSYNTHETICtokenSYNTHETICtoken12', true);
  expect(at).toBe('/');
});
