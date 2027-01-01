// @vitest-environment jsdom
/**
 * BEING TOLD ON THE PHONE (2026-12-29, extended 2026-12-31): asked once, from a
 * press, when in a program or when there is somebody to hear from; the phone's
 * address handed to `/api/devices/push` (and mirrored to `/api/people/device`
 * when people are enabled); Settings stays available on push-ready builds; a
 * pressed notice opens its talk or verified internal path and refuses anything else.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/platform` (the app's build; the
 * phone's own question, token and presses, since there is no phone), and
 * `lib/api/http`'s `getJson`, `postJson` and `requestVoid`, the wire to `/api/devices/push`
 * and `/api/people`. The rules, the line and the Settings row are the shipped ones.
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
              await PHONE.unregister();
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
const PUSH = '/api/devices/push?platform=ios';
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
    if (path === PUSH) return COHORT_PUSH_READY as never;
    return WITH_SOMEBODY as never;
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
    path === PUSH ? { available: true, offer: false, peopleEnabled: false, registeredDevices: 0 } : { chats: [] },
  );
  expect(line().textContent).toBe('');
  expect(row()!.dataset.settingsNotices).toBe('off');
  expect(PHONE.ask).not.toHaveBeenCalled();
  expect(PHONE.register).not.toHaveBeenCalled();

  await open(null);
  expect(line().textContent).toBe('');
  expect(PHONE.ask).not.toHaveBeenCalled();
});

it('says what will be told, asks inside the press, and hands the server this phone via /devices/push', async () => {
  await open('p1', async (path) => (path === PUSH ? COHORT_PUSH_READY : WITH_SOMEBODY));
  expect(line().textContent).toContain('밤에는 조용히');
  expect(PHONE.ask).not.toHaveBeenCalled();
  await press('[data-notices="yes"]');
  expect(PHONE.ask).toHaveBeenCalledTimes(1);
  expect(line().textContent).toBe('');
  expect(PHONE.register).toHaveBeenCalledWith('알림');
  await act(async () => PHONE.token!(TOKEN));
  const [[path, method, body]] = wire() as [[string, string, Record<string, unknown>]];
  expect([path, method, Object.keys(body).sort()]).toEqual([
    '/api/devices/push',
    'PUT',
    ['installation', 'locale', 'night', 'platform', 'token'],
  ]);
  expect(body).toMatchObject({ platform: 'ios', token: TOKEN, night: lib.nightHere(), locale: 'ko-KR' });
  expect(body.installation).toMatch(/^[0-9a-f-]{36}$/);
  expect(row()!.dataset.settingsNotices).toBe('on');

  /* the next opening: nothing asked, the same installation told again */
  vi.clearAllMocks();
  await open('p1', async (path) => (path === PUSH ? COHORT_PUSH_READY : WITH_SOMEBODY));
  expect(line().textContent).toBe('');
  expect(PHONE.ask).not.toHaveBeenCalled();
  expect(PHONE.register).toHaveBeenCalled();
  await act(async () => PHONE.token!(TOKEN));
  expect((wire()[0]![2] as { installation: string }).installation).toBe(body.installation);

  /* another language: the server learns it at the next look, and once */
  vi.clearAllMocks();
  localStorage.setItem('waka.ui.locale', 'en-US');
  await act(async () => lib.noticesFor('p1'));
  expect(PHONE.register).toHaveBeenCalledTimes(1);
  await act(async () => PHONE.token!(TOKEN));
  expect((wire()[0]![2] as { locale: string }).locale).toBe('en-US');
  await act(async () => lib.noticesFor('p1'));
  expect(PHONE.register).toHaveBeenCalledTimes(1);
});

it('mirrors device registration to /people/device when peopleEnabled is true', async () => {
  await open('p1', async (path) =>
    path === PUSH ? { available: true, offer: true, peopleEnabled: true, registeredDevices: 0 } : WITH_SOMEBODY,
  );
  await press('[data-notices="yes"]');
  await act(async () => PHONE.token!(TOKEN));
  expect(wire().map(([p, m]) => [p, m])).toEqual([
    ['/api/devices/push', 'PUT'],
    ['/api/people/device', 'PUT'],
  ]);
});

it('does not downgrade to /api/people/device on transient network errors', async () => {
  localStorage.setItem('waka:notices-program:p1', 'yes');
  PHONE.permission = 'yes';
  let call = 0;
  await open('p1', async (path) => {
    call += 1;
    if (call === 1) throw new http.ApiError({ status: 0, message: 'offline' });
    if (path === PUSH) return COHORT_PUSH_READY;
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
  await open('p1', async (path) => (path === PUSH ? COHORT_PUSH_READY : WITH_SOMEBODY));
  await press('[data-notices="yes"]');
  await act(async () => PHONE.token!(TOKEN));
  const beforeId = localStorage.getItem('waka:installation');
  expect(beforeId).toMatch(/^[0-9a-f-]{36}$/);
  expect(localStorage.getItem('waka:notices-program:p1')).toBe('yes');

  await act(async () => {
    await lib.unregisterNoticesForSignOut('p1');
  });
  expect(PHONE.unregister).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem('waka:installation')).toBeNull();
  expect(localStorage.getItem('waka:notices-program:p1')).toBeNull();
});

it.each(['waka:notices-program:p1', 'waka:notices:p1'])('signing out keeps a no (%s), and only a deleted account takes it', async (key) => {
  localStorage.setItem(key, 'no');
  await open('p1', async (path) => (path === PUSH ? COHORT_PUSH_READY : WITH_SOMEBODY));
  await act(async () => { await lib.unregisterNoticesForSignOut('p1'); });
  expect(localStorage.getItem(key)).toBe('no');
  expect(localStorage.getItem('waka:installation')).toBeNull();
  /* Signed in again: nothing is asked. */
  await act(async () => { await lib.noticesFor('p1'); });
  expect(host.querySelector('[data-notices="yes"]')).toBeNull();
  await act(async () => { await lib.unregisterNoticesForSignOut('p1', true); });
  expect(localStorage.getItem(key)).toBeNull();
});

it('somebody who signs in while the phone is still letting go keeps their own state, and is handed over again', async () => {
  localStorage.setItem('waka:notices-program:p1', 'yes');
  localStorage.setItem('waka:notices-program:p2', 'yes');
  PHONE.permission = 'yes';
  await open('p1', async (path) => (path === PUSH ? COHORT_PUSH_READY : WITH_SOMEBODY));
  let done = () => {};
  PHONE.unregister.mockReturnValueOnce(new Promise<void>((resolve) => { done = resolve; }));
  const leaving = lib.unregisterNoticesForSignOut('p1');
  await act(async () => { await lib.noticesFor('p2'); });
  await act(async () => PHONE.token!(TOKEN));
  const theirs = localStorage.getItem('waka:installation');
  expect(theirs).toMatch(/^[0-9a-f-]{36}$/);
  const before = PHONE.register.mock.calls.length;
  await act(async () => { done(); await leaving; });
  await act(async () => undefined);
  expect(localStorage.getItem('waka:installation')).toBe(theirs);
  expect(localStorage.getItem('waka:notices-program:p2')).toBe('yes');
  expect(row()?.textContent).toBeTruthy();
  /* The phone was let go under them, so its address is asked for again. */
  expect(PHONE.register.mock.calls.length).toBe(before + 1);
  await act(async () => PHONE.token!('b'.repeat(64)));
  expect(wire().at(-1)![2]).toMatchObject({ token: 'b'.repeat(64), installation: theirs });
});

it("people's place missed alone is told again at the next look, and not once it was reached", async () => {
  localStorage.setItem('waka:notices-program:p1', 'yes');
  PHONE.permission = 'yes';
  await open('p1', async (path) => (path === PUSH ? { ...COHORT_PUSH_READY, peopleEnabled: true } : WITH_SOMEBODY));
  let down = true;
  vi.mocked(http.requestVoid).mockImplementation(async (path) => {
    if (down && String(path).includes('/people/device')) throw new http.ApiError({ status: 503, message: 'down' });
  });
  await act(async () => PHONE.token!(TOKEN));
  down = false;
  await act(async () => { await lib.noticesFor('p1'); });
  expect(PHONE.register).toHaveBeenCalledTimes(2);
  await act(async () => PHONE.token!(TOKEN));
  expect(wire().filter(([path]) => String(path).includes('/people/device'))).toHaveLength(2);
  await act(async () => { await lib.noticesFor('p1'); });
  expect(PHONE.register).toHaveBeenCalledTimes(2);
});

it('every push and people-device client prefixes its path with /api via apiPath()', async () => {
  const adminPushApi = await import('../src/lib/api/admin-push');
  const peopleDeviceApi = await import('../src/lib/api/people-device');
  const pushDevicesApi = await import('../src/lib/api/push-devices');

  vi.mocked(http.getJson).mockResolvedValue({ available: true, offer: true, peopleEnabled: false, registeredDevices: 0, chats: [] });
  vi.mocked(http.postJson).mockResolvedValue({});
  vi.mocked(http.requestVoid).mockResolvedValue(undefined);

  await pushDevicesApi.fetchPushAvailability('ios');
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
    expect(url, `missing /api prefix on ${url}`).toMatch(/(?:^|\/)api\/(?:devices\/push|people(?:\/device)?|admin\/push(?:\/(?:preview|send|test-self))?)(?:\?platform=ios)?$/);
  }
});

it('a phone that only the people of a talk were given is given again to the program', async () => {
  await open('p1', async (path) => (path === PUSH ? { ...COHORT_PUSH_READY, peopleEnabled: true } : WITH_SOMEBODY));
  await press('[data-notices="yes"]');
  vi.mocked(http.requestVoid).mockRejectedValueOnce(new TypeError('no way through'));
  await act(async () => PHONE.token!(TOKEN));
  await act(async () => lib.noticesFor('p1'));
  expect(PHONE.register).toHaveBeenCalledTimes(2);
});

it('any no is the last, on either sheet, and Settings keeps the way', async () => {
  await open('p1', async (path) => (path === PUSH ? COHORT_PUSH_READY : WITH_SOMEBODY));
  await press('[data-notices="no"]');
  expect(line().textContent).toBe('');
  expect(PHONE.ask).not.toHaveBeenCalled();
  await open('p1', async (path) => (path === PUSH ? COHORT_PUSH_READY : WITH_SOMEBODY));
  expect(line().textContent, 'asked again').toBe('');
  expect(row()!.dataset.settingsNotices).toBe('off');
  await press('[data-settings-notices]');
  expect(row()!.dataset.settingsNotices).toBe('on');
  await press('[data-settings-notices]');
  expect(PHONE.unregister).toHaveBeenCalled();
  /* both places, whichever this opening had heard of */
  expect(wire().slice(-2).map(([where, how]) => [where, how])).toEqual([['/api/devices/push', 'DELETE'], ['/api/people/device', 'DELETE']]);
  expect(row()!.dataset.settingsNotices).toBe('off');
  await act(async () => PHONE.token!(TOKEN));
  expect(wire().at(-1)![1], 'a late token turned it on again').toBe('DELETE');
  localStorage.clear();
  PHONE.permission = 'ask';
  PHONE.says = 'no';
  await open('p1', async (path) => (path === PUSH ? COHORT_PUSH_READY : WITH_SOMEBODY));
  await press('[data-notices="yes"]');
  expect(PHONE.register).toHaveBeenCalledTimes(1);
  expect(row()!.dataset.settingsNotices).toBe('phone');
  expect(row()!.tagName).toBe('DIV');
});

it('off is forgotten by the server, or owed until it is; the phone\'s own switch counts the same', async () => {
  await open();
  await press('[data-notices="yes"]');
  await act(async () => PHONE.token!(TOKEN));
  const asked = () => wire().filter(([where, how]) => where === '/api/devices/push' && how === 'DELETE').length;
  const look = () => act(async () => lib.noticesFor('p1'));
  vi.mocked(http.requestVoid).mockRejectedValueOnce(new TypeError('no way through'));
  await press('[data-settings-notices]');
  expect(asked()).toBe(1);
  await look();
  expect(asked(), 'what was not reached was not asked again').toBe(2);
  await look();
  expect(asked(), 'asked for ever').toBe(2);
  /* a server without people has no address there */
  await press('[data-settings-notices]');
  await act(async () => PHONE.token!(TOKEN));
  vi.mocked(http.requestVoid).mockImplementation(async (where) => {
    if (where === '/api/people/device') throw new http.ApiError({ status: 404, message: 'Not found' });
  });
  /* turned off in the phone itself, seen when they are back */
  PHONE.permission = 'no';
  await look();
  expect(asked()).toBe(3);
  expect(localStorage.getItem('waka:notices-owed')).toBeNull();
});

it('the next person on this phone is asked for themselves, though the phone allows it', async () => {
  await open('p1', async (path) => (path === PUSH ? COHORT_PUSH_READY : WITH_SOMEBODY));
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
  await open('p1', async (path) => (path === PUSH ? COHORT_PUSH_READY : WITH_SOMEBODY));
  expect(host.textContent).toBe('');
  expect(http.getJson).not.toHaveBeenCalled();

  /* not there; there and without this phone's key; people alone, whose sentence is another */
  PHONE.configured = true;
  for (const says of [
    () => Promise.reject(new http.ApiError({ status: 404, message: 'x' })),
    () => Promise.resolve({ ...COHORT_PUSH_READY, available: false }),
    () => Promise.reject(new TypeError('no way through')),
  ]) {
    await open('p1', async (path) => (path === PUSH ? says() : WITH_SOMEBODY));
    expect(host.textContent).toBe('');
    await act(async () => lib.takeNotices());
    expect(PHONE.ask, 'the phone asked, and nothing could be sent').not.toHaveBeenCalled();
    expect(localStorage.length, 'an answer nobody gave').toBe(1);
  }
});

it('an old yes was to news from people: the new question is asked, and nothing is handed over before', async () => {
  localStorage.setItem('waka:notices:p1', 'yes');
  PHONE.permission = 'yes';
  await open();
  expect(line().textContent).toContain('프로그램 일정');
  expect(PHONE.register).not.toHaveBeenCalled();
  /* The program's place had this phone from that yes: it goes before anything is asked, and what people send stays. */
  expect(wire().map(([where, how]) => [where, how])).toEqual([['/api/devices/push', 'DELETE']]);
  await press('[data-notices="no"]');
  expect(wire().slice(1).map(([where, how]) => [where, how]), 'a no ends the old one too').toEqual([['/api/devices/push', 'DELETE'], ['/api/people/device', 'DELETE']]);
  await open();
  expect(line().textContent).toBe('');

  localStorage.clear();
  localStorage.setItem('waka:notices:p1', 'yes');
  await open();
  await press('[data-notices="yes"]');
  await act(async () => PHONE.token!(TOKEN));
  expect(wire().map(([where, how]) => [where, how])).toEqual([['/api/devices/push', 'DELETE'], ['/api/devices/push', 'PUT']]);

  /* an old no is still a no */
  localStorage.clear();
  localStorage.setItem('waka:notices:p2', 'no');
  await open('p2');
  expect(line().textContent).toBe('');
  expect(row()!.dataset.settingsNotices).toBe('off');
});

it('somewhere else on earth, the server learns the new night', async () => {
  const zone = vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-540);
  await open();
  await press('[data-notices="yes"]');
  await act(async () => PHONE.token!(TOKEN));
  const look = () => act(async () => lib.noticesFor('p1'));
  await look();
  expect(PHONE.register).toHaveBeenCalledTimes(1);
  zone.mockReturnValue(480);
  await look();
  expect(PHONE.register, 'the night of the place they left').toHaveBeenCalledTimes(2);
  await act(async () => PHONE.token!(TOKEN));
  expect(wire().map(([, , body]) => (body as { night: number }).night)).toEqual([780, 360]);
  zone.mockRestore();
});

it('a pressed notice opens its talk or verified internal path, survives StrictMode double-mount, and rejects external URLs', async () => {
  await open('p1', async (path) => (path === PUSH ? COHORT_PUSH_READY : WITH_SOMEBODY));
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

it('the press that opened the app waits until somebody listens', async () => {
  await open();
  const end = await lib.listenForNotices(() => undefined); const pressed = PHONE.press!; end();
  pressed({ path: '/week' });
  const went: string[] = []; await lib.listenForNotices((path) => went.push(path));
  expect(went).toEqual(['/week']);
});

it('tells the server 22:00 where they are as a minute of the UTC day, and no more', async () => {
  await open('p1', async (path) => (path === PUSH ? COHORT_PUSH_READY : WITH_SOMEBODY));
  const at = (minutes: number) => lib.nightHere({ getTimezoneOffset: () => minutes } as Date);
  expect([at(-540), at(0), at(480), at(-330), at(-840)]).toEqual([780, 1320, 360, 990, 480]);
});
