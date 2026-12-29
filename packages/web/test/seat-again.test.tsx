// @vitest-environment jsdom
/**
 * HOME LEFT OPEN ALL DAY KNOWS THE SCHEDULE AS IT IS (2026-12-29). It read the
 * talks once per visit: a save made public in the afternoon went under the
 * talk the morning's schedule named. The seat home holds (`useCohortSeat`) is
 * read again on coming back, on reconnecting and when it is old, and an answer
 * that was asked for before they left the cohort brings nothing back.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): HTTP only, in `lib/api/cohorts` (which
 * cohort, and its talks). The hook, the membership cache, what the device
 * keeps and the clock's own talk are real. Timers and `Date` are fake where a
 * clock is what is being asked about. Invented words only.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ cohorts: [{ id: 'cohort-1', name: 'Week', timezone: 'Asia/Seoul' }], moments: [] as Array<Record<string, unknown>>, asked: 0, down: false, hold: null as null | Promise<void> }));
vi.mock('../src/lib/api/cohorts', async (original) => ({ ...await original<typeof import('../src/lib/api/cohorts')>(),
  listMyCohorts: async () => net.cohorts,
  listCohortMoments: async () => { net.asked += 1; const answer = net.moments; if (net.hold) await net.hold; if (net.down) throw new TypeError('Failed to fetch'); return answer; } }));
import { forgetCohortMembership, forgetCohortSeat, seatSeen } from '../src/lib/cohort-membership';
import { SEAT_OLD_MS } from '../src/lib/seat-again';
import { useCohortSeat } from '../src/lib/use-cohort-seat';
import { momentAt } from '../src/lib/week-moment';

const scope = { accountId: 'a', profileId: 'p' };
let held: ReturnType<typeof useCohortSeat>, root: Root;
function Home() { held = useCohortSeat(scope); return null; }
const talk = (id: string, from: string, to: string) => ({ id, title: id, speaker: null, startsAt: `2027-01-24T${from}:00Z`, endsAt: `2027-01-24T${to}:00Z` });
const MORNING = [talk('talk-1', '01:00', '02:00'), talk('talk-2', '02:00', '03:00')], MOVED = [talk('talk-1', '01:00', '02:30'), talk('talk-2', '02:30', '03:30')];
const during = () => momentAt(held.seat!.moments, Date.parse('2027-01-24T02:15:00Z'))?.id;
const settle = async () => { for (let i = 0; i < 6; i += 1) await act(async () => { await vi.advanceTimersByTimeAsync(0); }); };
const shown = (state: 'hidden' | 'visible') => Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
const tell = async (what: 'visibilitychange' | 'online') => { await act(async () => { (what === 'online' ? window : document).dispatchEvent(new Event(what)); }); await settle(); };
beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers(); localStorage.clear(); forgetCohortMembership(); shown('visible');
  Object.assign(net, { moments: MORNING, asked: 0, down: false, hold: null });
  root = createRoot(document.createElement('div')); await act(async () => root.render(<Home />)); await settle();
});
afterEach(async () => { await act(async () => root.unmount()); vi.useRealTimers(); });

it('a talk that ran over is known on coming back, and on the network coming back', async () => {
  expect([net.asked, during()]).toEqual([1, 'talk-2']);
  net.moments = MOVED;
  shown('hidden'); await tell('visibilitychange'); expect(net.asked, 'nobody is looking').toBe(1);
  shown('visible'); await tell('visibilitychange'); expect([net.asked, during()]).toEqual([2, 'talk-1']);
  net.moments = MORNING; await tell('online'); expect(during()).toBe('talk-2');
  expect(seatSeen(scope)?.moments.map((one) => one.endsAt)).toEqual(MORNING.map((one) => one.endsAt));
});
it('one that is old is read again while the page is looked at, and one that says the same draws nothing', async () => {
  const before = held.seat;
  await act(async () => { await vi.advanceTimersByTimeAsync(SEAT_OLD_MS - 60_000); }); expect(net.asked).toBe(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(120_000); }); await settle();
  expect(net.asked).toBe(2); expect(held.seat, 'nothing to draw').toBe(before);
  shown('hidden'); await act(async () => { await vi.advanceTimersByTimeAsync(SEAT_OLD_MS * 3); }); expect(net.asked, 'put away, it asks nothing').toBe(2);
});
it('a read that fails leaves what is known', async () => {
  net.down = true; await tell('visibilitychange'); expect(held.seat?.moments).toHaveLength(2); expect(during()).toBe('talk-2');
});
it('an answer asked for before they left brings the cohort back neither to the page nor to the device', async () => {
  let go = () => {}; net.hold = new Promise((done) => { go = done; });
  await tell('visibilitychange');
  await act(async () => { forgetCohortMembership(); forgetCohortSeat(scope, 'cohort-1'); held.forget(); });
  go(); await settle();
  expect([held.seat, seatSeen(scope)]).toEqual([null, null]);
});
it('somebody in no cohort is asked nothing more', async () => {
  await act(async () => root.unmount()); forgetCohortMembership(); localStorage.clear(); net.cohorts = []; net.asked = 0;
  root = createRoot(document.createElement('div')); await act(async () => root.render(<Home />)); await settle();
  await tell('visibilitychange'); expect([held.seat, net.asked]).toEqual([null, 0]);
  net.cohorts = [{ id: 'cohort-1', name: 'Week', timezone: 'Asia/Seoul' }];
});
