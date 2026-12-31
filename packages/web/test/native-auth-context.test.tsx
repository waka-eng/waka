// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` is directly beneath the
 * AuthProvider; `lib/platform` enables native-only behavior. OS/network work
 * is replaced, not the real auth state machine, React lifecycle or DOM events.
 * This never mounts Home or any data fixture. */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('../src/lib/platform', () => ({ isMobileBuild: true }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), fetchCurrentViewer: vi.fn(async () => null), login: vi.fn(), logout: vi.fn() }));
import { login, logout } from '../src/lib/api';
import { AuthProvider, signedOutByHand, useAuth, type AuthContextValue } from '../src/lib/auth-context';
const account = { id: 'synthetic-account', email: 'fixture@example.test', onboardingCompletedAt: '2026-10-07', isAdmin: false };
const profile = { id: 'synthetic-profile', accountId: account.id, type: 'human' as const, name: 'Fixture', avatarUrl: null,
  preferredLocale: 'en-US' as const, publicHandle: null, publicProfileEnabled: false, publicTopOfMindEnabled: false };
let root: Root, host: HTMLDivElement, auth: AuthContextValue;
function Reader() { auth = useAuth(); return createElement('p', null, auth.account?.id ?? 'signed out'); }
beforeEach(async () => {
  vi.clearAllMocks(); host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => { root.render(createElement(AuthProvider, null, createElement(Reader))); });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
it('late logout completion cannot wipe a newer native sign-in', async () => {
  let finish!: () => void;
  vi.mocked(logout).mockImplementation(async () => {
    window.dispatchEvent(new Event('waka:session-expired'));
    await new Promise<void>(resolve => { finish = resolve; });
  });
  let pending!: Promise<void>;
  await act(async () => { pending = auth.logout(); });
  expect(signedOutByHand(), 'known before the server has answered').toBe(true);
  vi.mocked(login).mockResolvedValue({ account, profile, token: 'synthetic-only' });
  await act(async () => { await auth.login({ email: account.email, password: 'synthetic-only' }); });
  await act(async () => { finish(); await pending; });
  expect(auth.account?.id).toBe(account.id); expect(signedOutByHand()).toBe(false);
  await act(async () => { window.dispatchEvent(new Event('waka:session-expired')); });
  expect(auth.account).toBeNull(); expect(signedOutByHand(), 'a session that ended by itself').toBe(false);
});
it('a failed durable retirement does not claim a successful sign-out', async () => {
  vi.mocked(login).mockResolvedValue({ account, profile, token: 'synthetic-only' });
  await act(async () => { await auth.login({ email: account.email, password: 'synthetic-only' }); });
  vi.mocked(logout).mockRejectedValue(new Error('secure retirement failed'));
  await act(async () => { await expect(auth.logout()).rejects.toThrow('secure retirement failed'); }); expect(signedOutByHand()).toBe(false);
  expect(auth.account?.id).toBe(account.id);
  /* …and it is told, until they have read it. */
  expect(auth.signOutFailed).toBe(true); await act(async () => auth.signOutHeard()); expect(auth.signOutFailed).toBe(false);
});
it('the next person is not told of a sign-out of the last one that failed', async () => {
  vi.mocked(login).mockResolvedValue({ account, profile, token: 'synthetic-only' });
  await act(async () => { await auth.login({ email: account.email, password: 'synthetic-only' }); });
  vi.mocked(logout).mockRejectedValue(new Error('secure retirement failed'));
  await act(async () => { await auth.logout().catch(() => undefined); }); expect(auth.signOutFailed).toBe(true);
  /* the session ends by itself, and somebody else signs in */
  await act(async () => { window.dispatchEvent(new Event('waka:session-expired')); });
  vi.mocked(login).mockResolvedValue({ account: { ...account, id: 'another-account' }, profile: { ...profile, id: 'another-profile', accountId: 'another-account' }, token: 'synthetic-only' });
  await act(async () => { await auth.login({ email: 'other@example.test', password: 'synthetic-only' }); });
  expect(auth.account?.id).toBe('another-account'); expect(auth.signOutFailed).toBe(false);
});
