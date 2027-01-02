// @vitest-environment jsdom
/**
 * SAVE FROM ANY APP (goal `the-week-comes-home`, plan G2): the setup page.
 * One press makes a key that can only send, copies it and opens the Shortcut.
 * It is connected once the key has been used, and can be ended from anywhere.
 * Until the Shortcut exists nothing leads here.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch` (the server's side is proven in
 * `share-door.db.test.ts`), `lib/auth-context` (who is signed in),
 * `lib/share-shortcut` (its link is empty until someone builds the Shortcut),
 * `navigator` (its clipboard and its name), `ClipboardItem` and `location`
 * (jsdom has no clipboard, no iPhone and goes nowhere).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const LINK = vi.hoisted(() => ({ url: '' }));
vi.mock('../src/lib/share-shortcut', () => ({ get SHARE_SHORTCUT_URL() { return LINK.url; } }));
vi.mock('../src/lib/auth-context', () => { const profile = { id: 'p1', type: 'human', name: '지원', preferredLocale: 'ko-KR' }; return { useAuth: () => ({ profile, account: { id: 'a1' } }), useOptionalAuth: () => ({ profile, account: { id: 'a1' } }) }; });
import { BringInGroups } from '../src/components/SettingsBringIn';
import ShareSetup from '../src/pages/ShareSetup';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1';
type Key = { id: string; access: string; lastUsedAt: string | null };
let host: HTMLDivElement, root: Root, calls: Array<[string, string, unknown]>, keys: Key[], refuse: number | null, made: number;
let opened: string[], order: string[], copied: string[];
const row = (id: string, more: object = {}) => ({ id, profileId: 'p1', prefix: 'waka_share_1', label: 'iPhone', access: 'share', createdAt: '2027-01-10T00:00:00Z', lastUsedAt: null, revokedAt: null, ...more });
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  calls = []; keys = [row('mcp', { access: 'read_capture' })]; LINK.url = 'https://www.icloud.com/shortcuts/test'; refuse = null; made = 0; opened = []; order = []; copied = [];
  vi.stubGlobal('fetch', vi.fn(async (path: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'; calls.push([method, String(path), init.body ? JSON.parse(String(init.body)) : undefined]);
    if (method === 'POST') {
      await Promise.resolve(); order.push('the key came');
      if (refuse) return Response.json({ error: 'no' }, { status: refuse });
      const key = row(`k${made += 1}`); keys.push(key); return Response.json({ key: { ...key, secret: `waka_share_secret_${made}` } }, { status: 201 });
    }
    if (method === 'DELETE') { keys = keys.filter((key) => !String(path).endsWith(`/${key.id}`)); return Response.json({ revoked: true }); }
    return Response.json({ keys });
  }));
  vi.stubGlobal('ClipboardItem', class { constructor(readonly held: Record<string, Promise<Blob>>) {} });
  vi.stubGlobal('navigator', { userAgent: IPHONE, maxTouchPoints: 5, onLine: true, language: 'ko-KR', clipboard: {
    write: async ([item]: [{ held: Record<string, Promise<Blob>> }]) => { order.push('clipboard held in the press'); const blob = await item.held['text/plain']!; copied.push(await new Promise<string>((done) => { const read = new FileReader(); read.onload = () => done(String(read.result)); read.readAsText(blob); })); },
    writeText: async () => { throw new Error('outside the press'); } } });
  vi.stubGlobal('location', { ...window.location, origin: 'https://waka.test', assign: (url: string) => { opened.push(url); } });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 30)); });
const open = async () => {
  await act(async () => root.render(<MemoryRouter initialEntries={['/share-setup']}><Routes>
    <Route path="/share-setup" element={<ShareSetup />} /><Route path="/" element={<p>home</p>} /></Routes></MemoryRouter>));
  await settle();
};
const again = async () => { await act(async () => root.unmount()); root = createRoot(host); await open(); };
const press = async (name: string) => { await act(async () => { host.querySelector<HTMLElement>(`[data-act="${name}"]`)!.click(); }); await settle(); };
const deleted = () => calls.filter(([method]) => method === 'DELETE').map(([, path]) => path);

/* REPLACES "makes a key that only sends, shows it, and disconnects that key alone" (2026-12-29): one press, not three. */
it('one press makes a key that can only send, copies it from inside the press and opens the Shortcut', async () => {
  await open();
  expect(host.querySelector('#share-title')!.textContent).toBe('다른 앱에서 저장하기');
  expect(host.textContent).toContain('나만 봐요');
  expect(host.querySelector('[data-act="disconnect"]')).toBeNull();
  await press('connect');
  expect(order[0], 'an iPhone copies nothing asked for later').toBe('clipboard held in the press');
  expect(calls.filter(([method]) => method === 'POST')).toEqual([['POST', '/api/keeper-keys', { label: 'iPhone', access: 'share' }]]);
  expect(copied).toEqual(['waka_share_secret_1']);
  expect(opened).toEqual(['https://www.icloud.com/shortcuts/test']);
  /* whoever comes back to the page: what is left, both of it, and the key only on the clipboard */
  expect(host.textContent).toContain('키를 복사했어요'); expect(host.textContent).toContain('항상 허용');
  expect(host.textContent).not.toContain('waka_share_secret');
  expect(host.querySelector<HTMLAnchorElement>('[data-act="get-shortcut"]')!.href).toBe('https://www.icloud.com/shortcuts/test');
});
it('when the phone will not copy, the key is shown to copy and nothing is opened over it', async () => {
  (navigator.clipboard as { write: unknown }).write = async () => { throw new Error('no'); };
  await open(); await press('connect');
  expect(opened).toEqual([]);
  expect(host.textContent).toContain('waka_share_secret_1'); expect(host.textContent).toContain('키를 복사해 주세요');
});
it('a key that never reached the Shortcut is not called connected, and another press ends it first', async () => {
  await open(); await press('connect'); await again();
  expect(host.textContent).not.toContain('이제 아이폰에서'); expect(host.textContent).not.toContain('waka_share_secret');
  await press('connect');
  expect(deleted()).toEqual(['/api/keeper-keys/k1']); expect(copied.at(-1)).toBe('waka_share_secret_2');
});
it('used once, it is connected, and that key alone can be ended, from a computer too', async () => {
  keys.push(row('k9', { lastUsedAt: '2027-01-11T00:00:00Z' }));
  vi.stubGlobal('navigator', { ...navigator, userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 });
  await open();
  expect(host.textContent).toContain('이제 아이폰에서 보낼 수 있어요.'); expect(host.querySelector('[data-act="connect"]')).toBeNull();
  /* signing out does not end it, and somebody handing a phone on has to know (2026-12-30) */
  expect(host.textContent).toContain('로그아웃해도 연결은 남으니, 아이폰을 넘길 때는 끊어 주세요.');
  await press('disconnect');
  expect(host.textContent).not.toContain('로그아웃해도');
  expect(deleted()).toEqual(['/api/keeper-keys/k9']);
  /* a Shortcut is added on the phone it is for */
  expect(host.textContent).toContain('아이폰에서 WAKA를 열고'); expect(host.querySelector('[data-act="connect"]')).toBeNull();
});
it('says why when there are too many keys, and that it did not work when it did not', async () => {
  refuse = 409; await open(); await press('connect');
  expect(host.querySelector('[role="alert"]')!.textContent).toContain('키가 이미 여러 개 있어요'); expect(opened).toEqual([]);
  refuse = 500; await press('connect');
  expect(host.querySelector('[role="alert"]')!.textContent).toBe('잘 안 됐어요. 다시 해 주세요.');
});
/* REPLACES "nor for anyone outside a cohort" and "sends someone in no cohort home" (2026-12-29): it is for everybody with an account. */
it('is not there until the Shortcut is, and then for everybody: nothing asks whether they are in a program', async () => {
  await open();
  expect(calls.every(([, path]) => !path.includes('/groups'))).toBe(true); expect(host.querySelector('[data-act="connect"]')).not.toBeNull();
  LINK.url = ''; calls = []; await again();
  expect(host.textContent).toBe('home'); expect(calls).toHaveLength(0);
});
it('Settings leads to it only while the Shortcut\'s link is in, and not on Android', async () => {
  const went = vi.fn(), idle = { words: '', setWords: () => undefined, save: async () => undefined, saving: false, long: false, several: false, refused: null, failed: false, trouble: [], phase: 'idle' as const };
  const draw = async () => { await act(async () => root.render(<BringInGroups locale="ko-KR" here={idle} bringIn={{ state: 'idle', trouble: [], onPhotos: () => undefined, onFiles: () => undefined, onSingle: async () => undefined, onSeveral: () => undefined, onSaves: () => undefined, onShareButton: went }} />)); return host.querySelector<HTMLElement>('[data-bring="share-button"]'); };
  const way = await draw();
  expect(way!.textContent).toBe('아이폰 공유 버튼으로 저장하기');
  await act(async () => way!.click()); expect(went).toHaveBeenCalledOnce();
  vi.stubGlobal('navigator', { ...navigator, userAgent: 'Mozilla/5.0 (Linux; Android 15)' }); expect(await draw()).toBeNull();
  vi.stubGlobal('navigator', { ...navigator, userAgent: IPHONE }); LINK.url = ''; expect(await draw()).toBeNull();
});
