// @vitest-environment jsdom
/**
 * THE APP OPENED WITH NOBODY TO ASK (2026-12-29). The installed app keeps no
 * hint of who is signed in, only a session in the phone's protected store. In a
 * tunnel it took a signed-in person for a stranger and showed them the door.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api`'s `fetchCurrentViewer`, the one
 * request this is about, and `lib/platform` (the app's build, with a plain map
 * for the phone's protected store). The real session, provider, guard, router and waiting page run.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const kept = vi.hoisted(() => new Map<string, string>());
vi.mock('../src/lib/platform', async original => ({ ...await original<typeof import('../src/lib/platform')>(), isMobileBuild: true,
  platformServices: async () => ({ credentials: { get: async (key: string) => kept.get(key) ?? null,
    set: async (key: string, value: string) => { kept.set(key, value); }, remove: async (key: string) => { kept.delete(key); } } }) }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), fetchCurrentViewer: vi.fn() }));
import { ApiError, fetchCurrentViewer } from '../src/lib/api';
import { nativeSession } from '../src/lib/api/transport';
import { AuthProvider } from '../src/lib/auth-context';
import { RequireAuth } from '../src/components/RequireAuth';
import { t, writeStoredLocale } from '../src/lib/locales';

const viewer = { account: { id: 'a', email: 'a@example.test', onboardingCompletedAt: '2026-10-07', isAdmin: false },
  profile: { id: 'p', accountId: 'a', type: 'human' as const, name: '서우', avatarUrl: null, preferredLocale: 'ko-KR' as const, publicHandle: null, publicProfileEnabled: false, publicTopOfMindEnabled: false } };
let root: Root, host: HTMLDivElement;
const open = () => act(async () => root.render(
  <MemoryRouter initialEntries={['/']}><AuthProvider><Routes>
    <Route path="/" element={<RequireAuth><p>안쪽</p></RequireAuth>} />
    <Route path="/onboarding" element={<p>처음</p>} /><Route path="/login" element={<p>문</p>} />
  </Routes></AuthProvider></MemoryRouter>));
const says = () => (host.textContent ?? '').replace(/\s+/g, '');
const NOT = t('ko-KR', 'notReached').replace(/\s+/g, '');

beforeEach(async () => {
  vi.resetAllMocks(); localStorage.clear(); writeStoredLocale('ko-KR');
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  await nativeSession.clear(); kept.clear();
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

it('somebody signed in on this phone waits, sees nothing of theirs, and is let in when it answers', async () => {
  await nativeSession.adopt('a'.repeat(24), nativeSession.beginChange());
  vi.mocked(fetchCurrentViewer).mockRejectedValue(new ApiError({ status: 0, message: 'x' }));
  await open();
  await vi.waitFor(() => expect(says()).toContain(NOT));
  expect(says()).not.toContain('안쪽');
  vi.mocked(fetchCurrentViewer).mockResolvedValue(viewer);
  await act(async () => { window.dispatchEvent(new Event('online')); });
  await vi.waitFor(() => expect(says()).toBe('안쪽'));
});
it('nobody signed in on it still meets the door', async () => {
  vi.mocked(fetchCurrentViewer).mockRejectedValue(new ApiError({ status: 0, message: 'x' }));
  await open();
  await vi.waitFor(() => expect(says()).toMatch(/처음|문/));
  expect(says()).not.toContain(NOT);
});
