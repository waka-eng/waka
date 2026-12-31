// @vitest-environment jsdom
/**
 * BEING TOLD ON THE PHONE (2026-12-29): asked once, from a press, and only when
 * there is somebody to hear from; the phone's address handed to the server; a
 * pressed notice opening its talk.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/platform` (the app's build; the
 * phone's own question, token and presses, since there is no phone), and
 * `lib/api/http`'s `getJson` and `requestVoid`, the wire to `/api/people`, whose
 * shape is the server branch's. The rules, the line and the Settings row are the shipped ones.
 * `helpers/whole-words` only puts the words of both languages in again after a reload.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const PHONE = vi.hoisted(() => ({ permission: 'ask' as 'ask' | 'yes' | 'no', says: 'yes' as 'ask' | 'yes' | 'no', configured: true, ask: vi.fn(), register: vi.fn(), unregister: vi.fn(),
  token: null as ((token: string) => void) | null, press: null as ((data: unknown) => void) | null }));
vi.mock('../src/lib/platform', async original => ({ ...await original<typeof import('../src/lib/platform')>(), isMobileBuild: true,
  platformServices: async () => PHONE.configured ? { notices: { platform: 'ios', permission: async () => PHONE.permission,
    ask: async () => { PHONE.ask(); return PHONE.permission = PHONE.says; },
    register: async (name: string, onToken: (token: string) => void) => { PHONE.register(name); PHONE.token = onToken; }, unregister: async () => { PHONE.unregister(); },
    onPress: async (listener: (data: unknown) => void) => { PHONE.press = listener; return () => { PHONE.press = null; }; } } } : {} }));
vi.mock('../src/lib/api/http', async original => ({ ...await original<typeof import('../src/lib/api/http')>(), getJson: vi.fn(), requestVoid: vi.fn() }));
import type * as Lib from '../src/lib/notices';
import type * as Http from '../src/lib/api/http';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const TALK = '3f2b8c1a-6f0e-4a5d-9c7b-1a2b3c4d5e6f', TOKEN = 'a'.repeat(64);
const WITH_SOMEBODY = { chats: [{ id: TALK, over: false, people: [{ here: true }] }] };
let host: HTMLDivElement, root: Root, lib: typeof Lib, http: typeof Http;
async function open(profileId: string | null = 'p1') {
  vi.resetModules(); await import('./helpers/whole-words'); lib = await import('../src/lib/notices'); http = await import('../src/lib/api/http');
  const { NoticesOffer, NoticesRow } = await import('../src/components/NoticesOffer');
  function Page() { return <><div id="line">{lib.useNoticesOffer() ? <NoticesOffer locale="ko-KR" /> : null}</div><div id="settings"><NoticesRow locale="ko-KR" /></div></>; }
  await act(async () => { root.render(<Page />); });
  await act(async () => { await lib.noticesFor(profileId); });
}
const line = () => host.querySelector('#line')!, row = () => host.querySelector<HTMLElement>('[data-settings-notices]');
const press = (what: string) => act(async () => { host.querySelector<HTMLElement>(what)!.click(); });
const wire = () => vi.mocked(http.requestVoid).mock.calls.map(([path, method, body]) => [path, method, body]);

beforeEach(async () => {
  vi.resetModules(); await import('./helpers/whole-words'); const fresh = await import('../src/lib/api/http'); vi.mocked(fresh.getJson).mockReset().mockResolvedValue(WITH_SOMEBODY); vi.mocked(fresh.requestVoid).mockReset().mockResolvedValue(undefined);
  localStorage.clear(); localStorage.setItem('waka.ui.locale', 'ko-KR'); vi.clearAllMocks();
  Object.assign(PHONE, { permission: 'ask', says: 'yes', configured: true, token: null, press: null });
  host = document.body.appendChild(document.createElement('div')); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });
const people = async (answer: unknown) => { const { getJson } = await import('../src/lib/api/http'); vi.mocked(getJson).mockResolvedValue(answer); };

it('says nothing while there is nobody to hear from, and the phone is never asked by itself', async () => {
  for (const nobody of [{ chats: [] }, { chats: [{ over: true, people: [{ here: false }] }] }, { chats: [{ over: false, people: [] }] }]) {
    vi.resetModules(); await import('./helpers/whole-words'); const wireNow = await import('../src/lib/api/http'); vi.mocked(wireNow.getJson).mockResolvedValue(nobody);
    lib = await import('../src/lib/notices'); await lib.noticesFor('p1');
    const { NoticesOffer } = await import('../src/components/NoticesOffer');
    function Page() { return lib.useNoticesOffer() ? <NoticesOffer locale="ko-KR" /> : null; }
    await act(async () => root.render(<Page />)); expect(host.textContent).toBe('');
  }
  await open(null); expect(line().textContent).toBe('');
  expect(PHONE.ask).not.toHaveBeenCalled(); expect(PHONE.register).not.toHaveBeenCalled();
});

it('says what will be told, asks inside the press, and hands the server this phone', async () => {
  await people(WITH_SOMEBODY); await open();
  expect(line().textContent).toContain('밤에는 조용히'); expect(PHONE.ask).not.toHaveBeenCalled();
  await press('[data-notices="yes"]');
  expect(PHONE.ask).toHaveBeenCalledTimes(1); expect(line().textContent).toBe(''); expect(PHONE.register).toHaveBeenCalledWith('사람들 소식 알림');
  await act(async () => PHONE.token!(TOKEN));
  const [[path, method, body]] = wire() as [[string, string, Record<string, unknown>]];
  expect([path, method, Object.keys(body).sort()]).toEqual(['/api/people/device', 'PUT', ['installation', 'night', 'platform', 'token']]);
  expect(body).toMatchObject({ platform: 'ios', token: TOKEN, night: lib.nightHere() }); expect(body.installation).toMatch(/^[0-9a-f-]{36}$/);
  expect(row()!.dataset.settingsNotices).toBe('on');
  /* the next opening: nothing asked, the same installation told again */
  vi.clearAllMocks(); await open(); expect(line().textContent).toBe(''); expect(PHONE.ask).not.toHaveBeenCalled(); expect(PHONE.register).toHaveBeenCalled();
  await act(async () => PHONE.token!(TOKEN)); expect((wire()[0]![2] as { installation: string }).installation).toBe(body.installation);
});

it('any no is the last, on either sheet, and Settings keeps the way', async () => {
  await people(WITH_SOMEBODY); await open(); await press('[data-notices="no"]');
  expect(line().textContent).toBe(''); expect(PHONE.ask).not.toHaveBeenCalled();
  await open(); expect(line().textContent, 'asked again').toBe('');
  expect(row()!.dataset.settingsNotices).toBe('off'); await press('[data-settings-notices]'); expect(row()!.dataset.settingsNotices).toBe('on');
  await press('[data-settings-notices]'); expect(PHONE.unregister).toHaveBeenCalled(); expect(wire().at(-1)).toMatchObject(['/api/people/device', 'DELETE', {}]); expect(row()!.dataset.settingsNotices).toBe('off');
  await act(async () => PHONE.token!(TOKEN)); expect(wire().at(-1)![1], 'a late token turned it on again').toBe('DELETE');
  localStorage.clear(); PHONE.permission = 'ask'; PHONE.says = 'no'; await open(); await press('[data-notices="yes"]');
  expect(PHONE.register).toHaveBeenCalledTimes(1); expect(row()!.dataset.settingsNotices).toBe('phone'); expect(row()!.tagName).toBe('DIV');
});

it('the next person on this phone is asked for themselves, though the phone allows it', async () => {
  await people(WITH_SOMEBODY); await open('p1'); await press('[data-notices="yes"]');
  vi.clearAllMocks(); await act(async () => { await lib.noticesFor(null); await lib.noticesFor('p2'); });
  expect(PHONE.register).not.toHaveBeenCalled(); expect(line().textContent).toContain('알림 받기');
  await act(async () => PHONE.token!(TOKEN)); expect(wire(), "one person's phone was handed over as another's").toEqual([]);
});

it('a build or a server that cannot tell anybody asks nobody', async () => {
  await people(WITH_SOMEBODY); PHONE.configured = false; await open(); expect(host.textContent).toBe(''); expect(http.getJson).not.toHaveBeenCalled();
  PHONE.configured = true; const { ApiError } = await import('../src/lib/api/http'); await open();
  vi.resetModules(); await import('./helpers/whole-words'); lib = await import('../src/lib/notices'); const again = await import('../src/lib/api/http'); void ApiError;
  vi.mocked(again.getJson).mockReset().mockRejectedValue(new again.ApiError({ status: 404, message: 'x' }));
  await lib.noticesFor('p1'); await lib.noticesFor('p1'); expect(again.getJson, 'asked a server with no people again').toHaveBeenCalledTimes(1);
});

it('a pressed notice opens its talk, and nothing it carries can lead anywhere else', async () => {
  await open(); const went: string[] = []; const end = await lib.listenForNotices(path => went.push(path));
  for (const data of [{ chatId: TALK }, { chatId: '//elsewhere.example' }, { chatId: TALK, url: 'https://elsewhere.example' }, null, { chatId: 7 }]) PHONE.press!(data);
  expect(went).toEqual([`/?open=talk&talk=${TALK}`, '/', `/?open=talk&talk=${TALK}`, '/', '/']);
  const { readViewLocation } = await import('../src/lib/view-location'); expect(readViewLocation('/', `?open=talk&talk=${TALK}`), 'the address is refused').toMatchObject({ wallId: null });
  end(); expect(PHONE.press).toBeNull();
});

it('tells the server 22:00 where they are as a minute of the UTC day, and no more', async () => {
  await open(); const at = (minutes: number) => lib.nightHere({ getTimezoneOffset: () => minutes } as Date);
  expect([at(-540), at(0), at(480), at(-330), at(-840)]).toEqual([780, 1320, 360, 990, 480]);
});
