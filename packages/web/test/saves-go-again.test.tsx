// @vitest-environment jsdom
/**
 * WHAT WAITS IS TRIED AT ONCE WHEN SOMETHING CHANGES, AND GOES WHEN THE
 * SERVER IS WELL (2026-12-28).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` (`createInspiration` and
 * `fetchInspirationSaveRequest`), as a server that is down and then well and
 * keeps one save per request id; `lib/auth-context`, for who is signed in;
 * taking a save out in `lib/api/cohorts`, with the same server;
 * `document.visibilityState`, as a phone put away. Timers are fake so minutes
 * can pass. The real sender and the real outbox run.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), createInspiration: vi.fn(), fetchInspirationSaveRequest: vi.fn(), fetchInspiration: vi.fn() }));
vi.mock('../src/lib/auth-context', () => ({ useAuth: () => ({ account: { id: 'account-a' }, profile: { id: 'profile-a' } }) }));
const sent: string[] = [];
vi.mock('../src/lib/api/cohorts', async original => ({ ...await original<typeof import('../src/lib/api/cohorts')>(), takeOutOfCohort: async (id: string) => { if (!well) throw new TypeError('Failed to fetch'); sent.push(id); } }));
import { ApiError, createInspiration, fetchInspirationSaveRequest, type ApiInspiration } from '../src/lib/api';
import { WeekOutboxFlush } from '../src/components/WeekOutboxFlush';
import { takeSaveOutOfCohort } from '../src/lib/cohort-placement';
import { enqueueWeekSaves, weekOutboxWaiting } from '../src/lib/week-outbox';

const scope = { accountId: 'account-a', profileId: 'profile-a' };
let root: Root, well: boolean, shown: DocumentVisibilityState;
const kept = new Set<string>();
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); localStorage.clear(); kept.clear(); well = false; shown = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => shown);
  vi.mocked(fetchInspirationSaveRequest).mockReset().mockImplementation(async () => { throw well ? new ApiError({ status: 404, code: 'save_not_found', message: 'none' }) : new ApiError({ status: 503, message: 'down' }); });
  vi.mocked(createInspiration).mockReset().mockImplementation(async (input, owner) => {
    if (!well) throw new ApiError({ status: 503, message: 'down' });
    kept.add(owner!.requestId!); return { id: owner!.requestId!, text: input.text } as ApiInspiration;
  });
  root = createRoot(document.createElement('div'));
});
afterEach(async () => { await act(async () => root.unmount()); vi.restoreAllMocks(); vi.useRealTimers(); });
const tries = () => vi.mocked(createInspiration).mock.calls.length + vi.mocked(fetchInspirationSaveRequest).mock.calls.length;
const pass = async (ms: number) => { for (let left = ms; left >= 0; left -= 1_000) await act(async () => { await vi.advanceTimersByTimeAsync(Math.min(left, 1_000)); }); };
const start = async () => { await act(async () => { await enqueueWeekSaves(scope, [{ text: '서버가 아플 때 쓴 말', media: [] }], null); }); await act(async () => root.render(<WeekOutboxFlush />)); await pass(0); };

it('the server recovers and the save goes with nobody pressing, once', async () => {
  await start();
  expect(tries()).toBe(1);
  await pass(60_000);
  expect(tries(), 'it stopped trying').toBeGreaterThan(2);
  expect(weekOutboxWaiting(scope)).toBe(1);
  well = true; await pass(300_000);
  expect(weekOutboxWaiting(scope)).toBe(0);
  expect(kept.size).toBe(1);
});

it.each(['online', 'visibilitychange'] as const)('after the pauses have grown, %s tries at once and starts them short again', async (event) => {
  await start(); await pass(600_000);
  const before = tries();
  await pass(3_000);
  expect(tries(), 'the pause was not a long one').toBe(before);
  await act(async () => { (event === 'online' ? window : document).dispatchEvent(new Event(event)); }); await pass(0);
  expect(tries(), 'it waited out the long pause').toBe(before + 1);
  await pass(4_000);
  expect(tries(), 'the pauses did not start short again').toBe(before + 2);
  well = true;
  await act(async () => { (event === 'online' ? window : document).dispatchEvent(new Event(event)); }); await pass(0);
  expect(weekOutboxWaiting(scope)).toBe(0);
  expect(kept.size).toBe(1);
});

it('nothing is tried while the page is put away', async () => {
  await start(); shown = 'hidden';
  const before = tries(); await pass(600_000);
  expect(tries()).toBe(before);
  shown = 'visible'; well = true;
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await pass(0);
  expect(weekOutboxWaiting(scope)).toBe(0);
});

it('a save made private on any page goes on the clock, though the browser never said the network was gone', async () => {
  sent.length = 0;
  await act(async () => root.render(<WeekOutboxFlush />)); await pass(0);
  await act(async () => { await takeSaveOutOfCohort(scope, 'save-1', 'cohort-1'); });
  await pass(5_000); expect(sent).toEqual([]);
  well = true; await pass(30_000);
  expect(sent).toEqual(['save-1']);
});
