/** THE FIRST READS LEAVE WITH THE DOCUMENT (2026-12-29, `lib/api/asked-ahead.ts`).
 * What the document's line of script asked is what the client takes: the same
 * addresses, once each, never after a write, never old, and asked again when
 * it failed. So an opening costs no request more than it did, only sooner.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). The network (`fetch`) and the `window` the
 * document leaves its answers on, so requests can be counted; and `localStorage`,
 * which holds the line that stands first here. The client and the list of
 * addresses in `pages-ahead` are the real ones. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FIRST_READS, STANDS_KEY } from '../pages-ahead';
import { fetchCurrentViewer } from '../src/lib/api/auth';
import { getCohortJoinPreview, listMyCohorts } from '../src/lib/api/cohorts';
import { apiPath, postJson } from '../src/lib/api/http';
import { ASKED_FRESH_MS } from '../src/lib/api/asked-ahead';
import { fetchTopOfMind } from '../src/lib/api/top-of-mind';
import { readHomeAhead } from '../src/lib/home-ahead';

const OWN = 'p-1/é'; // characters the address must carry encoded
const all = (stands = '') => ['/auth/me', ...[...FIRST_READS.home, ...FIRST_READS.week, ...FIRST_READS.join].map((path) => path.replace('{profile}', encodeURIComponent(OWN)).replace('{code}', 'AB12').replace('{locale}', 'ko-KR').replace('{stands}', stands))];
const answer = () => new Response(JSON.stringify({ topOfMind: { id: 'ahead' }, inspirations: [], total: 0, signals: [], groups: [], account: { id: 'a' }, profile: { id: OWN } }), { status: 200 });
const sent = vi.fn(async (_url: string) => answer());
let now = 0;
const leave = (made: () => Promise<Response> = async () => answer(), stands = '') => {
  window.__wakaAsked = { at: now, sent: Object.fromEntries(all(stands).map((path) => [apiPath(path), made()])) };
  for (const one of Object.values(window.__wakaAsked.sent)) one.catch(() => undefined);
};
beforeEach(() => { now = 1_000; vi.stubGlobal('window', { location: { href: 'https://waka.example/' }, dispatchEvent: vi.fn() }); vi.stubGlobal('fetch', sent.mockClear()); vi.spyOn(performance, 'now').mockImplementation(() => now); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('every address the document asks is one its page asks, word for word, and none is asked twice', async () => {
  leave();
  await fetchCurrentViewer(); readHomeAhead(OWN); await listMyCohorts(); await getCohortJoinPreview('AB12', 'ko-KR'); await vi.waitFor(() => expect(Object.keys(window.__wakaAsked!.sent)).toEqual([]));
  expect(sent).not.toHaveBeenCalled();
  await fetchTopOfMind({ profile: OWN }); // the next look is its own
  expect(sent).toHaveBeenCalledTimes(1);
});
it('with a line that stands first here the reading is still asked once', async () => {
  const id = '0b8d8f0e-5f0a-4c55-9d27-2f1f3f1c9a10';
  vi.stubGlobal('localStorage', { getItem: (key: string) => (key === `${STANDS_KEY}${OWN}` ? JSON.stringify({ id, mark: 'm', days: ['2026-12-30'] }) : null) });
  leave(undefined, `&stands=${id}`);
  readHomeAhead(OWN); await vi.waitFor(() => expect(Object.keys(window.__wakaAsked!.sent).filter((url) => url.includes("top-of-mind"))).toEqual([]));
  expect(sent).not.toHaveBeenCalled();
});
it('another profile’s read never takes it', async () => {
  leave();
  await fetchTopOfMind({ profile: 'p-2' }); await fetchTopOfMind();
  expect(sent.mock.calls.map(([url]) => url)).toEqual([apiPath('/top-of-mind?profile=p-2'), apiPath('/top-of-mind')]);
});
it('a write, or a long wait, drops what nobody took', async () => {
  leave(); await postJson(apiPath('/auth/logout'), {}, 'x'); expect(window.__wakaAsked).toBeUndefined();
  sent.mockClear(); await fetchCurrentViewer(); expect(sent).toHaveBeenCalledTimes(1);
  leave(); now += ASKED_FRESH_MS + 1; sent.mockClear(); await fetchTopOfMind({ profile: OWN }); expect(sent).toHaveBeenCalledTimes(1);
});
it('one that failed is asked again, and a caller who left is not answered', async () => {
  leave(() => Promise.reject(new TypeError('Failed to fetch')));
  expect(await fetchTopOfMind({ profile: OWN })).toEqual({ id: 'ahead' }); expect(sent).toHaveBeenCalledTimes(1);
  leave(() => new Promise(() => undefined)); sent.mockClear();
  const away = new AbortController(), read = fetchTopOfMind({ profile: OWN }, away.signal);
  away.abort(); await expect(read).rejects.toMatchObject({ status: 0 }); expect(sent).not.toHaveBeenCalled();
});
it('a 401 it was given is the same question a 401 always is', async () => {
  leave(async () => new Response('{}', { status: 401 }));
  expect(await fetchCurrentViewer()).toBeNull(); expect(window.dispatchEvent).not.toHaveBeenCalled();
  await expect(fetchTopOfMind({ profile: OWN })).rejects.toMatchObject({ status: 401 }); expect(window.dispatchEvent).toHaveBeenCalledTimes(1);
});
