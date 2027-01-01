// @vitest-environment jsdom
/**
 * SIGNING OUT OF THE PHONE APP (2026-12-31): the words of whoever leaves go as the session
 * ends, before the server is told and the phone lets go of its notices, and nothing of
 * whoever came next goes with them.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` (the network under the AuthProvider),
 * `lib/platform` (the installed app, which there is none of here), `lib/notices`' sign-out (it
 * waits for the phone) and `lib/shared-pictures`' drop (a store jsdom does not have). The real
 * AuthProvider and the real clearing of drafts run.
 */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/lib/platform', async original => ({ ...await original<typeof import('../src/lib/platform')>(), isMobileBuild: true }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), fetchCurrentViewer: vi.fn(), login: vi.fn(), logout: vi.fn() }));
vi.mock('../src/lib/notices', async original => ({ ...await original<typeof import('../src/lib/notices')>(), unregisterNoticesForSignOut: vi.fn() }));
vi.mock('../src/lib/shared-pictures', async original => ({ ...await original<typeof import('../src/lib/shared-pictures')>(), dropSharedPictures: vi.fn(async () => undefined) }));

import { fetchCurrentViewer, login, logout } from '../src/lib/api';
import { AuthProvider, useAuth, type AuthContextValue } from '../src/lib/auth-context';
import { unregisterNoticesForSignOut } from '../src/lib/notices';
import { readProfileText, writeProfileText } from '../src/lib/profile-storage';
import { dropSharedPictures } from '../src/lib/shared-pictures';

const viewerFor = (id: string) => ({
  account: { id, email: `${id}@example.test`, onboardingCompletedAt: '2026-10-07', isAdmin: false },
  profile: { id: `${id}-profile`, accountId: id, type: 'human' as const, name: id, avatarUrl: null,
    preferredLocale: 'en-US' as const, publicHandle: null, publicProfileEnabled: false, publicTopOfMindEnabled: false },
});
const A = viewerFor('account-a'), B = viewerFor('account-b');
const of = (one: typeof A) => ({ accountId: one.account.id, profileId: one.profile.id });
const never = () => new Promise<never>(() => undefined);
const ends = () => window.dispatchEvent(new Event('waka:session-expired'));

let root: Root, host: HTMLDivElement, auth: AuthContextValue;
function Probe() { auth = useAuth(); return null; }
const signInAsB = async () => {
  vi.mocked(login).mockResolvedValue({ ...B, token: 'synthetic-only' });
  await act(async () => { await auth.login({ email: B.account.email, password: 'synthetic-only-password' }); });
  writeProfileText(of(B), 'draft', 'begun by who came next');
};

beforeEach(async () => {
  vi.clearAllMocks(); localStorage.clear();
  vi.mocked(unregisterNoticesForSignOut).mockResolvedValue(undefined);
  vi.mocked(fetchCurrentViewer).mockResolvedValue(A);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => { root.render(createElement(AuthProvider, null, createElement(Probe))); });
  writeProfileText(of(A), 'draft', 'never sent');
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

it.each([
  ['the server is being told', () => { vi.mocked(logout).mockImplementation(() => { ends(); return never(); }); }],
  ['the phone is letting go of its notices', () => {
    vi.mocked(logout).mockImplementation(async () => { ends(); return 'ended'; });
    vi.mocked(unregisterNoticesForSignOut).mockImplementation(never);
  }],
])('closed while %s, the app keeps none of their words', async (_, waits) => {
  waits();
  await act(async () => { void auth.logout(); });
  expect(readProfileText(of(A), 'draft')).toBeFalsy();
  expect(dropSharedPictures).toHaveBeenCalledOnce();
});

it('somebody who signs in meanwhile keeps their draft and the picture they brought', async () => {
  let letGo = () => {};
  vi.mocked(logout).mockImplementation(async () => { ends(); return 'ended'; });
  vi.mocked(unregisterNoticesForSignOut).mockImplementation(() => new Promise<void>(resolve => { letGo = resolve; }));
  let leaving!: Promise<void>;
  await act(async () => { leaving = auth.logout(); });
  await signInAsB();
  vi.mocked(dropSharedPictures).mockClear();
  await act(async () => { letGo(); await leaving; });
  expect(dropSharedPictures).not.toHaveBeenCalled();
  expect(readProfileText(of(B), 'draft')).toBe('begun by who came next');
  expect(auth.account?.id).toBe(B.account.id);
});

it('a sign-in that overtook the sign-out: what the other left goes, and nothing without a name on it', async () => {
  let told = () => {};
  vi.mocked(logout).mockImplementation(() => new Promise(resolve => { told = () => resolve('ended'); }));
  let leaving!: Promise<void>;
  await act(async () => { leaving = auth.logout(); });
  await signInAsB();
  await act(async () => { told(); await leaving; });
  expect(readProfileText(of(A), 'draft')).toBeFalsy();
  expect(readProfileText(of(B), 'draft')).toBe('begun by who came next');
  expect(dropSharedPictures).not.toHaveBeenCalled();
});

it('a sign-out that failed clears nothing', async () => {
  vi.mocked(logout).mockRejectedValue(new Error('the phone would not write it'));
  await act(async () => { await auth.logout().catch(() => undefined); });
  expect(readProfileText(of(A), 'draft')).toBe('never sent');
  expect(auth.account?.id).toBe(A.account.id);
});

it('the session ended and only the last step failed: the phone lets go of its notices all the same', async () => {
  vi.mocked(logout).mockImplementation(async () => { ends(); throw new Error('the old key would not go'); });
  await act(async () => { await auth.logout(); });
  expect(unregisterNoticesForSignOut).toHaveBeenCalledWith(A.profile.id);
  expect(readProfileText(of(A), 'draft')).toBeFalsy();
  expect(auth.account).toBeNull();
});
