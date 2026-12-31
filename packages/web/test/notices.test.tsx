// @vitest-environment jsdom
/**
 * BEING TOLD ON THE PHONE (2026-12-29, hardened 2026-12-31): asked once, from a
 * press, when in a program or when there is somebody to hear from; every request
 * uses `apiPath(...)` (`/api/devices/push`, `/api/people/device`); transient
 * startup errors never downgrade to people-only; sign-out unregisters OS push
 * and rotates installation ID; StrictMode double-mount never drops a cold-start tap.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/platform` (the app's build; the
 * phone's own question, token and presses, since there is no phone), and
 * `lib/api/http`'s `getJson`, `postJson` and `requestVoid`, the wire to `/api/devices/push`,
 * `/api/admin/push` and `/api/people`. The rules, `apiPath`, the line and the Settings row are shipped code.
 * `helpers/whole-words` only puts the words of both languages in again after a reload.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const PHONE = vi.hoisted(() => ({
  permission: 'ask' as 'ask' | 'yes' | 'no',
  says: 'yes' as 'ask' | 'yes' | 'no',
  configured: true,
  ask: vi.fn(),
  register: vi.fn(),
  unregister: vi.fn(),
  token: null as ((token: string) => void) | null,
  press: null as ((data: unknown) => void) | null,
}));
vi.mock('../src/lib/platform', async (original) => ({
  ...(await original<typeof import('../src/lib/platform')>()),
  isMobileBuild: true,
  platformServices: async () =>
    PHONE.configured
      ? {
          notices: {
            platform: 'ios',
            permission: async () => PHONE.permission,
            ask: async () => {
              PHONE.ask();
              return (PHONE.permission = PHONE.says);
            },
            register: async (name: string, onToken: (token: string) => void) => {
              PHONE.register(name);
              PHONE.token = onToken;
            },
            unregister: async () => {
              PHONE.unregister();
            },
            onPress: async (listener: (data: unknown) => void) => {
              PHONE.press = listener;
              return () => {
                PHONE.press = null;
              };
            },
          },
        }
      : {},
}));
vi.mock('../src/lib/api/http', async (original) => ({
  ...(await original<typeof import('../src/lib/api/http')>()),
  getJson: vi.fn(),
  postJson: vi.fn(),
  requestVoid: vi.fn(),
}));
import type * as Lib from '../src/lib/notices';
import type * as Http from '../src/lib/api/http';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const TALK = '3f2b8c1a-6f0e-4a5d-9c7b-1a2b3c4d5e6f';
const GROUP = '11111111-2222-4333-8444-555555555555';
const MOMENT = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const TOKEN = 'a'.repeat(64);
const COHORT_PUSH_READY = { available: true, offer: true, peopleEnabled: false, registeredDevices: 0 };
const WITH_SOMEBODY = { chats: [{ id: TALK, over: false, people: [{ here: true }] }] };

let host: HTMLDivElement;
let root: Root;
let lib: typeof Lib;
let http: typeof Http;

async function open(profileId: string | null = 'p1', getHandler?: (path: string) => Promise<unknown>) {
  vi.resetModules();
  await import('./helpers/whole-words');
  http = await import('../src/lib/api/http');
  if (getHandler) {
    vi.mocked(http.getJson).mockReset().mockImplementation((path) => getHandler(path) as Promise<never>);
  }
  vi.mocked(http.requestVoid).mockReset().mockResolvedValue(undefined);
  lib = await import('../src/lib/notices');
  const { NoticesOffer, NoticesRow } = await import('../src/components/NoticesOffer');
  function Page() {
    return (
      <>
        <div id="line">{lib.useNoticesOffer() ? <NoticesOffer locale="ko-KR" /> : null}</div>
        <div id="settings">
          <NoticesRow locale="ko-KR" />
        </div>
      </>
    );
  }
  await act(async () => {
    root.render(<Page />);
  });
  await act(async () => {
    await lib.noticesFor(profileId);
  });
}

const line = () => host.querySelector('#line')!;
const row = () => host.querySelector<HTMLElement>('[data-settings-notices]');
const press = (what: string) =>
  act(async () => {
    host.querySelector<HTMLElement>(what)!.click();
  });
const wire = () => vi.mocked(http.requestVoid).mock.calls.map(([path, method, body]) => [path, method, body]);

beforeEach(async () => {
  vi.resetModules();
  await import('./helpers/whole-words');
  const fresh = await import('../src/lib/api/http');
  vi.mocked(fresh.getJson).mockReset().mockImplementation(async (path: string) => {
    if (path.endsWith('/api/devices/push')) return COHORT_PUSH_READY as never;
    if (path.endsWith('/api/people')) return WITH_SOMEBODY as never;
    throw new Error(`Unexpected unprefixed path: ${path}`);
  });
  vi.mocked(fresh.requestVoid).mockReset().mockResolvedValue(undefined);
  localStorage.clear();
  localStorage.setItem('waka.ui.locale', 'ko-KR');
  vi.clearAllMocks();
  Object.assign(PHONE, { permission: 'ask', says: 'yes', configured: true, token: null, press: null });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it('says nothing on home while there is no program or people chat, yet keeps Settings available when server supports push', async () => {
  await open('p1', async (path) =>
    path.endsWith('/api/devices/push')
      ? { available: true, offer: false, peopleEnabled: false, registeredDevices: 0 }
      : { chats: [] },
  );
  expect(line().textContent).toBe('');
  expect(row()!.dataset.settingsNotices).toBe('off');
  expect(PHONE.ask).not.toHaveBeenCalled();
  expect(PHONE.register).not.toHaveBeenCalled();

  await open(null);
  expect(line().textContent).toBe('');
  expect(PHONE.ask).not.toHaveBeenCalled();
});

it('says what will be told, asks inside the press, and hands the server this phone via /api/devices/push', async () => {
  await open('p1', async (path) => (path.endsWith('/api/devices/push') ? COHORT_PUSH_READY : WITH_SOMEBODY));
  expect(line().textContent).toContain('밤에는 조용히');
  expect(PHONE.ask).not.toHaveBeenCalled();
  await press('[data-notices="yes"]');
  expect(PHONE.ask).toHaveBeenCalledTimes(1);
  expect(line().textContent).toBe('');
  expect(PHONE.register).toHaveBeenCalledWith('알림');
  await act(async () => PHONE.token!(TOKEN));
  const [[path, method, body]] = wire() as [[string, string, Record<string, unknown>]];
  expect(path).toMatch(/\/api\/devices\/push$/);
  expect([method, Object.keys(body).sort()]).toEqual([
    'PUT',
    ['installation', 'locale', 'night', 'platform', 'token'],
  ]);
  expect(body).toMatchObject({ platform: 'ios', token: TOKEN, night: lib.nightHere(), locale: 'ko-KR' });
  expect(body.installation).toMatch(/^[0-9a-f-]{36}$/);
  expect(row()!.dataset.settingsNotices).toBe('on');

  /* the next opening: nothing asked, the same installation told again */
  vi.clearAllMocks();
  await open('p1', async (path) => (path.endsWith('/api/devices/push') ? COHORT_PUSH_READY : WITH_SOMEBODY));
  expect(line().textContent).toBe('');
  expect(PHONE.ask).not.toHaveBeenCalled();
  expect(PHONE.register).toHaveBeenCalled();
  await act(async () => PHONE.token!(TOKEN));
  expect((wire()[0]![2] as { installation: string }).installation).toBe(body.installation);

  /* changing locale resyncs cleanly on next foreground check */
  vi.clearAllMocks();
  localStorage.setItem('waka.ui.locale', 'en-US');
  await act(async () => {
    await lib.noticesFor('p1');
  });
  expect(PHONE.register).toHaveBeenCalledTimes(1);
  await act(async () => PHONE.token!(TOKEN));
  expect((wire()[0]![2] as { locale: string }).locale).toBe('en-US');
});

it('mirrors device registration to /api/people/device when peopleEnabled is true', async () => {
  await open('p1', async (path) =>
    path.endsWith('/api/devices/push')
      ? { available: true, offer: true, peopleEnabled: true, registeredDevices: 0 }
      : WITH_SOMEBODY,
  );
  await press('[data-notices="yes"]');
  await act(async () => PHONE.token!(TOKEN));
  expect(wire().map(([p, m]) => [String(p).replace(/^https?:\/\/[^/]+/, ''), m])).toEqual([
    ['/api/devices/push', 'PUT'],
    ['/api/people/device', 'PUT'],
  ]);
});

it('does not downgrade to /api/people/device on transient network errors', async () => {
  localStorage.setItem('waka:notices:p1', 'yes');
  PHONE.permission = 'yes';
  let call = 0;
  await open('p1', async (path) => {
    call += 1;
    if (call === 1) throw new http.ApiError({ status: 0, message: 'offline' });
    if (path.endsWith('/api/devices/push')) return COHORT_PUSH_READY;
    throw new Error(`Should not fall back to ${path}`);
  });
  // Transient error skipped registration instead of hitting /api/people/device.
  expect(PHONE.register).not.toHaveBeenCalled();
  // Next foreground recovers cleanly and registers on /api/devices/push.
  await act(async () => {
    await lib.noticesFor('p1');
  });
  expect(PHONE.register).toHaveBeenCalledTimes(1);
  await act(async () => PHONE.token!(TOKEN));
  expect(String(wire()[0]![0])).toMatch(/\/api\/devices\/push$/);
});

it('unregisters OS push and rotates installation ID on sign-out', async () => {
  await open('p1', async (path) => (path.endsWith('/api/devices/push') ? COHORT_PUSH_READY : WITH_SOMEBODY));
  await press('[data-notices="yes"]');
  await act(async () => PHONE.token!(TOKEN));
  const beforeId = localStorage.getItem('waka:installation');
  expect(beforeId).toMatch(/^[0-9a-f-]{36}$/);
  expect(localStorage.getItem('waka:notices:p1')).toBe('yes');

  await act(async () => {
    await lib.unregisterNoticesForSignOut('p1');
  });
  expect(PHONE.unregister).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem('waka:installation')).toBeNull();
  expect(localStorage.getItem('waka:notices:p1')).toBeNull();
});

it('every push and people-device client prefixes its path with /api via apiPath()', async () => {
  const adminPushApi = await import('../src/lib/api/admin-push');
  const peopleDeviceApi = await import('../src/lib/api/people-device');
  const pushDevicesApi = await import('../src/lib/api/push-devices');

  vi.mocked(http.getJson).mockResolvedValue({ available: true, offer: true, peopleEnabled: false, registeredDevices: 0, chats: [] });
  vi.mocked(http.postJson).mockResolvedValue({});
  vi.mocked(http.requestVoid).mockResolvedValue(undefined);

  await pushDevicesApi.fetchPushAvailability();
  await pushDevicesApi.registerPushDevice({
    installation: '00000000-0000-4000-8000-000000000001',
    platform: 'ios',
    token: TOKEN,
    night: 780,
    locale: 'ko-KR',
  });
  await pushDevicesApi.unregisterPushDevice('00000000-0000-4000-8000-000000000001');
  await peopleDeviceApi.anybodyToHearFrom();
  await peopleDeviceApi.tellThisPhone({
    installation: '00000000-0000-4000-8000-000000000001',
    platform: 'ios',
    token: TOKEN,
    night: 780,
  });
  await peopleDeviceApi.forgetThisPhone('00000000-0000-4000-8000-000000000001');
  await adminPushApi.fetchAdminPushOverview();
  await adminPushApi.previewAdminPushAudience({ audience: 'all' });
  await adminPushApi.sendAdminPush({
    requestId: '00000000-0000-4000-8000-000000000002',
    audience: 'all',
    title: 'Hello',
    body: 'Body',
  });
  await adminPushApi.sendAdminSelfTestPush({ title: 'Test', body: 'Test body' });

  const allUrls = [
    ...vi.mocked(http.getJson).mock.calls.map((c) => String(c[0])),
    ...vi.mocked(http.postJson).mock.calls.map((c) => String(c[0])),
    ...vi.mocked(http.requestVoid).mock.calls.map((c) => String(c[0])),
  ];
  expect(allUrls.length).toBe(10);
  for (const url of allUrls) {
    expect(url, `missing /api prefix on ${url}`).toMatch(/(?:^|\/)api\/(?:devices\/push|people(?:\/device)?|admin\/push(?:\/(?:preview|send|test-self))?)$/);
  }
});

it('any no is the last, on either sheet, and Settings keeps the way', async () => {
  await open('p1', async (path) => (path.endsWith('/api/devices/push') ? COHORT_PUSH_READY : WITH_SOMEBODY));
  await press('[data-notices="no"]');
  expect(line().textContent).toBe('');
  expect(PHONE.ask).not.toHaveBeenCalled();
  await open('p1', async (path) => (path.endsWith('/api/devices/push') ? COHORT_PUSH_READY : WITH_SOMEBODY));
  expect(line().textContent, 'asked again').toBe('');
  expect(row()!.dataset.settingsNotices).toBe('off');
  await press('[data-settings-notices]');
  expect(row()!.dataset.settingsNotices).toBe('on');
  await press('[data-settings-notices]');
  expect(PHONE.unregister).toHaveBeenCalled();
  expect(String(wire().at(-1)![0])).toMatch(/\/api\/devices\/push$/);
  expect(wire().at(-1)![1]).toBe('DELETE');
  expect(row()!.dataset.settingsNotices).toBe('off');
  await act(async () => PHONE.token!(TOKEN));
  expect(wire().at(-1)![1], 'a late token turned it on again').toBe('DELETE');
  localStorage.clear();
  PHONE.permission = 'ask';
  PHONE.says = 'no';
  await open('p1', async (path) => (path.endsWith('/api/devices/push') ? COHORT_PUSH_READY : WITH_SOMEBODY));
  await press('[data-notices="yes"]');
  expect(PHONE.register).toHaveBeenCalledTimes(1);
  expect(row()!.dataset.settingsNotices).toBe('phone');
  expect(row()!.tagName).toBe('DIV');
});

it('the next person on this phone is asked for themselves, though the phone allows it', async () => {
  await open('p1', async (path) => (path.endsWith('/api/devices/push') ? COHORT_PUSH_READY : WITH_SOMEBODY));
  await press('[data-notices="yes"]');
  vi.clearAllMocks();
  await act(async () => {
    await lib.noticesFor(null);
    await lib.noticesFor('p2');
  });
  expect(PHONE.register).not.toHaveBeenCalled();
  expect(line().textContent).toContain('알림 받기');
  await act(async () => PHONE.token!(TOKEN));
  expect(wire(), "one person's phone was handed over as another's").toEqual([]);
});

it('a build or a server that cannot tell anybody asks nobody', async () => {
  PHONE.configured = false;
  await open('p1', async (path) => (path.endsWith('/api/devices/push') ? COHORT_PUSH_READY : WITH_SOMEBODY));
  expect(host.textContent).toBe('');
  expect(http.getJson).not.toHaveBeenCalled();

  PHONE.configured = true;
  vi.resetModules();
  await import('./helpers/whole-words');
  lib = await import('../src/lib/notices');
  const again = await import('../src/lib/api/http');
  vi.mocked(again.getJson)
    .mockReset()
    .mockRejectedValue(new again.ApiError({ status: 404, message: 'x' }));
  await lib.noticesFor('p1');
  await lib.noticesFor('p1');
  expect(again.getJson, 'asked a server with no push endpoints again').toHaveBeenCalledTimes(2);
});

it('a pressed notice opens its talk or verified internal path, survives StrictMode double-mount, and rejects external URLs', async () => {
  await open('p1', async (path) => (path.endsWith('/api/devices/push') ? COHORT_PUSH_READY : WITH_SOMEBODY));
  const went: string[] = [];
  // Simulate StrictMode: mount 1 registers, mount 2 replaces activeGo before mount 1 cleanup runs.
  const end1Promise = lib.listenForNotices(() => {
    went.push('stale-mount-1');
  });
  const end2Promise = lib.listenForNotices((path) => went.push(path));
  const [end1, end2] = await Promise.all([end1Promise, end2Promise]);
  end1(); // Stale unmount must NOT drop mount 2's listener!

  for (const data of [
    { chatId: TALK },
    { path: `/together/c/${GROUP}` },
    { path: `/together/c/${GROUP}/t/${MOMENT}` },
    { path: '/lists/waiting' },
    { path: '/?open=saves' },
    { path: 'https://elsewhere.example' },
    { path: '//elsewhere.example' },
    { path: '/admin/push' },
    { chatId: '//elsewhere.example' },
    { chatId: TALK, url: 'https://elsewhere.example' },
    null,
    { chatId: 7 },
  ]) {
    PHONE.press!(data);
  }
  expect(went).toEqual([
    `/?open=talk&talk=${TALK}`,
    `/together/c/${GROUP}`,
    `/together/c/${GROUP}/t/${MOMENT}`,
    '/lists/waiting',
    '/?open=saves',
    '/',
    '/',
    '/',
    '/',
    `/?open=talk&talk=${TALK}`,
    '/',
    '/',
  ]);
  end2();
  expect(PHONE.press).toBeNull();
});

it('tells the server 22:00 where they are as a minute of the UTC day, and no more', async () => {
  await open('p1', async (path) => (path.endsWith('/api/devices/push') ? COHORT_PUSH_READY : WITH_SOMEBODY));
  const at = (minutes: number) => lib.nightHere({ getTimezoneOffset: () => minutes } as Date);
  expect([at(-540), at(0), at(480), at(-330), at(-840)]).toEqual([780, 1320, 360, 990, 480]);
});
