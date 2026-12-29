// @vitest-environment jsdom
/** A SESSION THAT ENDED BY ITSELF SAYS SO (2026-12-29).
 *
 * Somebody signed in on this device opened WAKA after their session had ended
 * and met the first screen a stranger meets. They get the sign-in page and one
 * plain sentence, until they are in; a stranger, somebody who pressed "Sign
 * out", and a first visit that ran out do not.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` (who the server says
 * this is), `lib/platform` (the web build) and
 * `components/Companion` (a canvas jsdom cannot draw). The real
 * AuthProvider, guard, sign-in page and router run. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/lib/platform', async original => ({ ...await original<typeof import('../src/lib/platform')>(), isMobileBuild: false }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), fetchCurrentViewer: vi.fn(), login: vi.fn(), logout: vi.fn(async () => 'ended') }));
vi.mock('../src/components/Companion', () => ({ Companion: () => null }));
import { fetchCurrentViewer, login } from '../src/lib/api';
import { AuthProvider, useAuth, type AuthContextValue } from '../src/lib/auth-context';
import { RequireAuth } from '../src/components/RequireAuth';
import { t, writeStoredLocale } from '../src/lib/locales';
import LoginPage from '../src/pages/Login';

const viewer = (guest?: true) => ({ account: { id: 'a', email: 'a@example.test', onboardingCompletedAt: '2026-10-07', isAdmin: false, ...(guest ? { guest } : {}) },
  profile: { id: 'p', accountId: 'a', type: 'human' as const, name: '서우', avatarUrl: null, preferredLocale: 'ko-KR' as const, publicHandle: null, publicProfileEnabled: false, publicTopOfMindEnabled: false } });
let root: Root, host: HTMLDivElement, auth: AuthContextValue;
function Probe() { auth = useAuth(); return null; }
/** The page opened anew, as a reload does; what the device keeps stays. */
async function open(says: ReturnType<typeof viewer> | null) {
  await act(async () => root?.unmount()); host?.remove();
  vi.mocked(fetchCurrentViewer).mockReset().mockResolvedValue(says as never);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<MemoryRouter initialEntries={['/']}><AuthProvider><Probe /><Routes>
    <Route path="/" element={<RequireAuth><p>안쪽</p></RequireAuth>} />
    <Route path="/onboarding" element={<p>처음</p>} /><Route path="/login" element={<LoginPage />} />
  </Routes></AuthProvider></MemoryRouter>));
  await act(async () => { await Promise.resolve(); });
}
const flat = (words: string) => words.replace(/\s+/g, '');
const says = () => flat(host.textContent ?? '');
const ENDED = flat(t('ko-KR', 'loginEnded'));
beforeEach(() => {
  localStorage.clear(); writeStoredLocale('ko-KR');
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });

it('opened after it ended: the sign-in page, and it says so; opened again, the same', async () => {
  await open(viewer()); expect(says()).toBe('안쪽');
  await open(null); expect(says()).toContain(ENDED);
  await open(null); expect(says(), 'closed and opened once more').toContain(ENDED);
});
it('signed in again, nothing is said the next time they sign out', async () => {
  await open(viewer()); await open(null);
  vi.mocked(login).mockResolvedValue({ ...viewer(), token: 'synthetic-only' } as never);
  await act(async () => { await auth.login({ email: 'a@example.test', password: 'synthetic-only' }); });
  await act(async () => { await auth.logout(); });
  await open(null); expect(says()).toBe('처음');
});
it('it ends under them: the same sentence', async () => {
  await open(viewer()); vi.mocked(fetchCurrentViewer).mockResolvedValue(null);
  await act(async () => { window.dispatchEvent(new Event('waka:session-check')); });
  await act(async () => { await Promise.resolve(); });
  expect(says()).toContain(ENDED);
});
it('a stranger, and a first visit that ran out, are told nothing', async () => {
  await open(null); expect(says()).toBe('처음');
  await open(viewer(true)); await open(null); expect(says()).not.toContain(ENDED);
});
it('a tab left open is asked for again on the first touch of a new day, once', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  await open(viewer()); vi.mocked(fetchCurrentViewer).mockClear();
  const touch = () => act(async () => { document.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
  await touch(); expect(fetchCurrentViewer).not.toHaveBeenCalled();
  vi.setSystemTime(Date.now() + 86_400_001);
  await touch(); await touch(); expect(fetchCurrentViewer).toHaveBeenCalledTimes(1);
  expect(says()).toBe('안쪽');
});
