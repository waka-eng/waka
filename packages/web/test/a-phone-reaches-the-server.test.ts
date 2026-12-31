// @vitest-environment jsdom
/** WHERE A PHONE'S ADDRESS GOES, FROM THE INSTALLED APP. `notices.test.tsx` replaces the wire;
 * this one keeps it, because an address without the server's own in front of it is no address
 * in the app (and is the page itself on the web).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/platform` (jsdom is no phone, and nobody's key is in
 * it), `VITE_API_URL` (the one server the app may ask) and `fetch` (no server: it says where it
 * was asked). The clients, their addresses and the door every request leaves by run as shipped. */
import { beforeEach, expect, it, vi } from 'vitest';

vi.hoisted(() => { vi.stubEnv('VITE_API_URL', 'https://waka.im'); });
vi.mock('../src/lib/platform', () => ({ isMobileBuild: true, mobileDiagnosticsEnabled: false,
  platformServices: async () => ({ credentials: { get: async () => null, set: async () => undefined, remove: async () => undefined } }) }));
import * as admin from '../src/lib/api/admin-push';
import * as people from '../src/lib/api/people-device';
import * as push from '../src/lib/api/push-devices';

const asked: string[] = [];
beforeEach(() => { asked.length = 0; vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => { asked.push(`${init?.method ?? 'GET'} ${url}`); return Response.json({ available: true, offer: true, chats: [] }); })); });

it('every call about this phone reaches the server', async () => {
  const phone = { installation: crypto.randomUUID(), platform: 'ios' as const, token: 'an-invented-token', night: 780 };
  expect(await push.fetchPushAvailability('ios')).toMatchObject({ available: true, offer: true });
  await push.registerPushDevice({ ...phone, locale: 'ko-KR' }); await push.unregisterPushDevice(phone.installation);
  await people.anybodyToHearFrom(); await people.tellThisPhone(phone); await people.forgetThisPhone(phone.installation);
  expect(asked).toEqual(['GET https://waka.im/api/devices/push?platform=ios', 'PUT https://waka.im/api/devices/push', 'DELETE https://waka.im/api/devices/push', 'GET https://waka.im/api/people', 'PUT https://waka.im/api/people/device', 'DELETE https://waka.im/api/people/device']);
});

it('and every call of the page that sends', async () => {
  const words = { title: 'Invented', body: 'Invented' };
  await admin.fetchAdminPushOverview(); await admin.previewAdminPushAudience({ audience: 'all' }); await admin.sendAdminPush({ requestId: crypto.randomUUID(), audience: 'all', ...words }); await admin.sendAdminSelfTestPush(words);
  expect(asked).toEqual(['GET https://waka.im/api/admin/push', 'POST https://waka.im/api/admin/push/preview', 'POST https://waka.im/api/admin/push/send', 'POST https://waka.im/api/admin/push/test-self']);
});
