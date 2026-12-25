// @vitest-environment jsdom
/**
 * SAVE FROM ANY APP (goal `the-week-comes-home`, plan G2): the install page.
 * Makes a key that can only send, shows it once, points at the Shortcut, and
 * can disconnect. Until the Shortcut exists nothing leads here.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch` (the server's side is proven in
 * `share-door.db.test.ts`), `lib/auth-context` (who is signed in) and
 * `lib/share-shortcut` (its link is empty until someone builds the Shortcut).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const LINK = vi.hoisted(() => ({ url: '' }));
vi.mock('../src/lib/share-shortcut', () => ({ get SHARE_SHORTCUT_URL() { return LINK.url; } }));
vi.mock('../src/lib/auth-context', () => { const profile = { id: 'p1', type: 'human', name: '지원', preferredLocale: 'ko-KR' }; return { useAuth: () => ({ profile, account: { id: 'a1' } }) }; });
import { forgetCohortMembership } from '../src/lib/cohort-membership';
import ShareSetup from '../src/pages/ShareSetup';

let host: HTMLDivElement, root: Root, calls: Array<[string, string, unknown]>, keys: object[], cohorts: object[];
const row = { id: 'k1', profileId: 'p1', prefix: 'waka_share_1', label: 'iPhone', access: 'share', createdAt: '2027-01-10T00:00:00Z', lastUsedAt: null, revokedAt: null };
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  calls = []; keys = [{ ...row, id: 'mcp', access: 'read_capture' }]; cohorts = [{ id: 'c1', name: '서울' }]; LINK.url = 'https://www.icloud.com/shortcuts/test';
  forgetCohortMembership();
  vi.stubGlobal('fetch', vi.fn(async (path: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'; calls.push([method, String(path), init.body ? JSON.parse(String(init.body)) : undefined]);
    if (String(path).includes('/groups')) return Response.json({ groups: cohorts, cohorts });
    if (method === 'POST') { keys.push(row); return Response.json({ key: { ...row, secret: 'waka_share_secret' } }, { status: 201 }); }
    if (method === 'DELETE') { keys = keys.filter((key) => (key as { id: string }).id !== 'k1'); return Response.json({ revoked: true }); }
    return Response.json({ keys });
  }));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
const open = async () => {
  await act(async () => root.render(<MemoryRouter initialEntries={['/share-setup']}><Routes>
    <Route path="/share-setup" element={<ShareSetup />} /><Route path="/week" element={<p>the week</p>} /><Route path="/" element={<p>home</p>} /></Routes></MemoryRouter>));
  await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
};
const press = (name: string) => act(async () => { host.querySelector<HTMLElement>(`[data-act="${name}"]`)!.click(); });

it('makes a key that only sends, shows it, and disconnects that key alone', async () => {
  await open();
  expect(host.querySelector('h1')!.textContent).toBe('다른 앱에서 저장하기');
  expect(host.querySelector('[data-act="disconnect"]')).toBeNull();
  /* one step at a time: no Shortcut to add before there is a key to paste */
  expect(host.querySelector('[data-act="get-shortcut"]')).toBeNull();
  await press('make-key');
  expect(calls.find(([method]) => method === 'POST')).toEqual(['POST', '/api/keeper-keys', { label: 'iPhone', access: 'share' }]);
  expect(host.textContent).toContain('waka_share_secret');
  expect(host.querySelector<HTMLAnchorElement>('[data-act="get-shortcut"]')!.href).toBe('https://www.icloud.com/shortcuts/test');
  /* coming back later: the key is live, never shown again, and can be ended */
  await act(async () => root.unmount()); root = createRoot(host);
  await open();
  expect(host.textContent).not.toContain('waka_share_secret');
  expect(host.querySelector('[data-act="make-key"]')).toBeNull();
  await press('disconnect');
  expect(calls.filter(([method]) => method === 'DELETE').map(([, path]) => path)).toEqual(['/api/keeper-keys/k1']);
  expect(host.querySelector('[data-act="make-key"]')).not.toBeNull();
});
it('is not there until the Shortcut is, nor for anyone outside a cohort', async () => {
  LINK.url = ''; await open();
  expect(host.textContent).toBe('the week'); expect(calls).toHaveLength(0);
});
it('sends someone in no cohort home', async () => {
  cohorts = []; await open();
  expect(host.textContent).toBe('home');
});
