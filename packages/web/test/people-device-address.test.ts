// @vitest-environment jsdom
/** WHERE A PHONE'S ADDRESS GOES, FROM THE INSTALLED APP. `notices.test.tsx` replaces the wire;
 * this one keeps it: a call without the server's own address in front is no call in the app.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/platform` (jsdom is no phone, and nobody's key is in
 * it), `VITE_API_URL` (the one server the app may ask) and `fetch` (no server: it says where it
 * was asked). The client, its addresses and the door every request leaves by run as shipped. */
import { expect, it, vi } from 'vitest';

vi.hoisted(() => { vi.stubEnv('VITE_API_URL', 'https://waka.im'); });
vi.mock('../src/lib/platform', () => ({ isMobileBuild: true, mobileDiagnosticsEnabled: false,
  platformServices: async () => ({ credentials: { get: async () => null, set: async () => undefined, remove: async () => undefined } }) }));
import { anybodyToHearFrom, forgetThisPhone, tellThisPhone } from '../src/lib/api/people-device';

it('every call about this phone reaches the server', async () => {
  const asked: string[] = [], installation = crypto.randomUUID();
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => { asked.push(`${init?.method ?? 'GET'} ${url}`); return Response.json({ chats: [{ over: false, people: [{ here: true }] }] }); }));
  expect(await anybodyToHearFrom()).toBe(true); await tellThisPhone({ installation, platform: 'ios', token: 'an-invented-token', night: 780 }); await forgetThisPhone(installation);
  expect(asked).toEqual(['GET https://waka.im/api/people', 'PUT https://waka.im/api/people/device', 'DELETE https://waka.im/api/people/device']);
});
