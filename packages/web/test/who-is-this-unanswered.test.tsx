// @vitest-environment jsdom
/**
 * SOMEBODY KNOWN HERE, AND NOBODY TO ASK (2026-12-29).
 *
 * With the server in trouble for a moment, a person who was signed in met the
 * first screen a stranger meets; with no network, the sign-in door. Neither
 * came back when the server did, and a second load took them for a stranger
 * for good, because the hint on the device had been dropped.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api`'s `fetchCurrentViewer`, the one
 * request this is about, and `lib/platform` (the web build). Timers are fake.
 * The real provider, guard, router and waiting page run.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/lib/platform', async original => ({ ...await original<typeof import('../src/lib/platform')>(), isMobileBuild: false }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), fetchCurrentViewer: vi.fn() }));
import { ApiError, fetchCurrentViewer } from '../src/lib/api';
import { AuthProvider } from '../src/lib/auth-context';
import { RequireAuth } from '../src/components/RequireAuth';
import { t, writeStoredLocale } from '../src/lib/locales';

const viewer = { account: { id: 'a', email: 'a@example.test', onboardingCompletedAt: '2026-10-07', isAdmin: false },
  profile: { id: 'p', accountId: 'a', type: 'human' as const, name: '서우', avatarUrl: null, preferredLocale: 'ko-KR' as const, publicHandle: null, publicProfileEnabled: false, publicTopOfMindEnabled: false } };
const HINT = 'waka.auth.viewer';
let root: Root, host: HTMLDivElement;
const open = () => act(async () => root.render(
  <MemoryRouter initialEntries={['/']}><AuthProvider><Routes>
    <Route path="/" element={<RequireAuth><p>안쪽</p></RequireAuth>} />
    <Route path="/onboarding" element={<p>처음</p>} /><Route path="/login" element={<p>문</p>} />
  </Routes></AuthProvider></MemoryRouter>));
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const says = () => host.textContent ?? '';
const NOT = t('ko-KR', 'notReached').replace(/\s+/g, '');
const notReached = () => says().replace(/\s+/g, '').includes(NOT);

beforeEach(() => {
  vi.resetAllMocks(); vi.useFakeTimers(); localStorage.clear(); writeStoredLocale('ko-KR');
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.setItem(HINT, JSON.stringify(viewer));
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });

it.each([0, 500, 502, 429])('answered %s: they are not a stranger, nothing of theirs is drawn, and it opens by itself', async status => {
  vi.mocked(fetchCurrentViewer).mockRejectedValue(new ApiError({ status, message: 'x' }));
  await open(); await wait(0);
  expect(notReached()).toBe(true);
  expect(says()).not.toContain('안쪽');
  expect(localStorage.getItem(HINT), 'the next load would take them for a stranger').not.toBeNull();
  vi.mocked(fetchCurrentViewer).mockResolvedValue(viewer);
  await wait(4_000);
  expect(says()).toBe('안쪽');
});
it('the network returning opens it at once', async () => {
  vi.mocked(fetchCurrentViewer).mockRejectedValue(new ApiError({ status: 0, message: 'x' }));
  await open(); await wait(0);
  vi.mocked(fetchCurrentViewer).mockResolvedValue(viewer);
  await act(async () => { window.dispatchEvent(new Event('online')); });
  expect(says()).toBe('안쪽');
});
it('no answer at all: the lights end, and an answer that comes late is still taken', async () => {
  let late!: (v: typeof viewer) => void;
  vi.mocked(fetchCurrentViewer).mockReturnValueOnce(new Promise(resolve => { late = resolve; })).mockReturnValue(new Promise(() => undefined));
  await open(); await wait(19_000);
  expect(notReached()).toBe(false);
  await wait(1_000);
  expect(notReached()).toBe(true);
  await act(async () => late(viewer));
  expect(says()).toBe('안쪽');
});
it('told at last that they are signed out, the door opens', async () => {
  vi.mocked(fetchCurrentViewer).mockRejectedValue(new ApiError({ status: 500, message: 'x' }));
  await open(); await wait(0);
  vi.mocked(fetchCurrentViewer).mockResolvedValue(null);
  await wait(4_000);
  expect(says()).toMatch(/처음|문/);
  expect(localStorage.getItem(HINT)).toBeNull();
});
it('a stranger still meets the first screen, whatever the server says', async () => {
  localStorage.clear(); writeStoredLocale('ko-KR');
  vi.mocked(fetchCurrentViewer).mockRejectedValue(new ApiError({ status: 500, message: 'x' }));
  await open(); await wait(0);
  expect(says()).toBe('처음');
});
