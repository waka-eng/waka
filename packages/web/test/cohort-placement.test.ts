// @vitest-environment jsdom
/**
 * "IN THE COHORT TOO", CHOSEN WHERE THE SAVE IS MADE (2026-12-28;
 * docs/six-laws.md, Law 5 "one bar"). Home's note screen makes the save;
 * the choice sends one more request, the placement, after the save exists.
 * It is kept on the device first, so a dead hall loses nothing: it goes when
 * the network returns. A placement the server refuses (not a member any
 * more, the flag off) is dropped and the save stays private; it is never
 * retried into a cohort the person has left. Nothing is placed that was not
 * asked for. And the press handed from the week's bar to home is taken
 * once, and only while fresh.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: going in and
 * coming out in `lib/api/cohorts` (a list of what was sent, a switch for the
 * network and for a refusal, and a hold on an answer). `navigator`, in one test, for the
 * browser's lock between tabs, which jsdom has not got. The queue, profile storage and the hand-over are the real
 * modules. Words mix Korean and English.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ up: true, refuse: 0, slow: false, placed: [] as Array<[string, string, string | null]>,
  /** every press about where something stands that reached the server, in order, and whose it said it was */ log: [] as string[], refuseOut: 0, holds: [] as Array<Promise<void>> }));
vi.mock('../src/lib/api/cohorts', async (importOriginal) => {
  const { ApiError } = await import('../src/lib/api/http');
  return {
    ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
    takeOutOfCohort: async (id: string, _groupId: string, as?: string) => {
      await net.holds.shift();
      if (!net.up) throw new TypeError('Failed to fetch');
      if (net.refuseOut) throw new ApiError({ status: net.refuseOut, message: '안 돼요 no', ...(net.refuseOut === 409 ? { code: 'another_account' } : {}) });
      net.log.push(`out ${id} ${as}`);
    },
    takePrincipleOutOfCohort: async (_groupId: string, id: string, as?: string) => { if (!net.up) throw new TypeError('Failed to fetch'); net.log.push(`principle out ${id} ${as}`); },
    placeInCohort: async (inspirationId: string, groupId: string, momentId: string | null, _signal?: AbortSignal, as?: string) => {
      await net.holds.shift();
      if (net.slow) await new Promise((done) => setTimeout(done, 5));
      if (!net.up) throw new TypeError('Failed to fetch');
      if (net.refuse) throw new ApiError({ status: net.refuse, message: '이 기수에 없어요 not a member' });
      net.placed.push([inspirationId, groupId, momentId]); net.log.push(`in ${inspirationId} ${as}`);
    },
  };
});

import { clearUnsentDrafts } from '../src/lib/draft-eviction';
import { handToHome, takeHandedToHome } from '../src/lib/bar-handoff';
import { chooseCohortForSave, cohortPlacementsWaiting, flushCohortPlacements, forgetCohortPlacements, insteadOfKept, keepPress, keyOf, placeChosenSave, placeSaveInCohort, pressKept, takeSaveOutOfCohort, watchPresses } from '../src/lib/cohort-placement';

const scope = { accountId: 'account-a', profileId: 'profile-a' };
const other = { accountId: 'account-a', profileId: 'profile-b' };
beforeEach(() => { localStorage.clear(); Object.assign(net, { up: true, refuse: 0, slow: false, placed: [], log: [], refuseOut: 0, holds: [] }); takeHandedToHome(); });
afterEach(() => { vi.restoreAllMocks(); });

it('a save chosen for the cohort is placed under its talk, once', async () => {
  await placeSaveInCohort(scope, 'save-1', 'cohort-1', 'm-1');
  expect(net.placed).toEqual([['save-1', 'cohort-1', 'm-1']]);
  expect(cohortPlacementsWaiting(scope)).toBe(0);
  await flushCohortPlacements(scope);
  expect(net.placed.length).toBe(1);
});

it('with the network cut it waits on the device, and goes by itself when asked again; nothing is placed that was not chosen', async () => {
  net.up = false;
  await placeSaveInCohort(scope, 'save-1', 'cohort-1', null);
  await placeSaveInCohort(scope, 'save-2', 'cohort-1', 'm-2');
  expect(net.placed).toEqual([]);
  expect(cohortPlacementsWaiting(scope)).toBe(2);
  /* another profile on this device has nothing waiting, and sends nothing */
  expect(cohortPlacementsWaiting(other)).toBe(0);
  net.up = true;
  await flushCohortPlacements(other);
  expect(net.placed).toEqual([]);
  await flushCohortPlacements(scope);
  expect(net.placed).toEqual([['save-1', 'cohort-1', null], ['save-2', 'cohort-1', 'm-2']]);
  expect(cohortPlacementsWaiting(scope)).toBe(0);
});

it('refused by the server (left the cohort, or the flag off): dropped, the save stays private, never retried', async () => {
  for (const status of [403, 404]) {
    net.refuse = status;
    await placeSaveInCohort(scope, `save-${status}`, 'cohort-1', 'm-1');
    expect(cohortPlacementsWaiting(scope)).toBe(0);
  }
  net.refuse = 0;
  await flushCohortPlacements(scope);
  expect(net.placed).toEqual([]);
  /* a server that is only busy is not a refusal: it waits */
  net.refuse = 503;
  await placeSaveInCohort(scope, 'save-busy', 'cohort-1', 'm-1');
  expect(cohortPlacementsWaiting(scope)).toBe(1);
});

it('a session that ran out is not a refusal: the placement waits for the sign-in', async () => {
  net.refuse = 401;
  await placeSaveInCohort(scope, 'save-1', 'cohort-1', null);
  expect(cohortPlacementsWaiting(scope)).toBe(1);
  net.refuse = 0;
  await flushCohortPlacements(scope);
  expect(net.placed).toEqual([['save-1', 'cohort-1', null]]);
});

it('asked for from several places at once, each placement is sent once, and one added meanwhile goes too', async () => {
  net.slow = true;
  await Promise.all([placeSaveInCohort(scope, 'save-1', 'cohort-1', null), flushCohortPlacements(scope), placeSaveInCohort(scope, 'save-2', 'cohort-1', null), flushCohortPlacements(scope)]);
  expect(net.placed.map(([id]) => id)).toEqual(['save-1', 'save-2']);
  expect(cohortPlacementsWaiting(scope)).toBe(0);
});

it('the choice is one save\'s own: a private save landing late never picks up the next one\'s, and it survives until its save exists', async () => {
  const first = { id: 'draft-1', revision: 3 }, second = { id: 'draft-2', revision: 1 };
  chooseCohortForSave(scope, first, null);
  chooseCohortForSave(scope, second, { groupId: 'cohort-1', momentId: 'm-2' });
  await placeChosenSave(scope, first, 'save-private');
  await placeChosenSave(scope, undefined, 'save-older');
  await placeChosenSave(other, second, 'save-of-another');
  expect(net.placed).toEqual([]);
  await placeChosenSave(scope, second, 'save-chosen');
  await placeChosenSave(scope, second, 'save-chosen');
  expect(net.placed).toEqual([['save-chosen', 'cohort-1', 'm-2']]);
  /* pressed again with the choice off, the same draft is private */
  chooseCohortForSave(scope, first, { groupId: 'cohort-1', momentId: null });
  chooseCohortForSave(scope, first, null);
  await placeChosenSave(scope, first, 'save-private');
  expect(net.placed.length).toBe(1);
});

it('leaving drops what was waiting to go in that cohort', async () => {
  net.up = false;
  await placeSaveInCohort(scope, 'save-1', 'cohort-1', null);
  chooseCohortForSave(scope, { id: 'draft-1', revision: 1 }, { groupId: 'cohort-1', momentId: null });
  forgetCohortPlacements(scope, 'cohort-1');
  net.up = true;
  await flushCohortPlacements(scope);
  await placeChosenSave(scope, { id: 'draft-1', revision: 1 }, 'save-2');
  expect(net.placed).toEqual([]);
});

it('the press handed from the week\'s bar to home is taken once, and an old one is nobody\'s', () => {
  expect(takeHandedToHome()).toBeNull();
  handToHome({ kind: 'say' });
  expect(takeHandedToHome()).toEqual({ kind: 'say' });
  expect(takeHandedToHome()).toBeNull();
  const now = Date.now();
  handToHome({ kind: 'write' });
  vi.spyOn(Date, 'now').mockReturnValue(now + 60_000);
  expect(takeHandedToHome()).toBeNull();
});

/* "MAKE IT PRIVATE" SAID IT WOULD SEND ITSELF, AND WAS HELD BY THE PAGE ALONE
   (2026-12-29): leaving the page lost it, and the save stayed public. */
const about = (id: string) => keyOf({ what: 'save', groupId: 'cohort-1', id });
it('made private with the network cut: kept on the device, and sent after a reload under the one who pressed it', async () => {
  net.up = false;
  await takeSaveOutOfCohort(scope, 'save-1', 'cohort-1'); await takeSaveOutOfCohort(scope, 'save-2', 'cohort-1');
  expect(cohortPlacementsWaiting(scope)).toBe(2);
  expect(pressKept(scope, about('save-1'))).toMatchObject({ in: false, tried: true });
  net.up = true; vi.resetModules();
  const reloaded = await import('../src/lib/cohort-placement');
  /* somebody else on this device has nothing of it, and sends nothing of it */
  await reloaded.flushCohortPlacements({ accountId: 'account-b', profileId: 'profile-b' });
  expect(net.log).toEqual([]);
  await reloaded.flushCohortPlacements(scope);
  expect(net.log).toEqual(['out save-1 profile-a', 'out save-2 profile-a']);
  expect(reloaded.cohortPlacementsWaiting(scope)).toBe(0);
});

it('the newest press on a save is the one that goes: out then in, and in then out', async () => {
  net.up = false;
  await takeSaveOutOfCohort(scope, 'save-1', 'cohort-1'); await placeSaveInCohort(scope, 'save-1', 'cohort-1', 'm-1');
  await placeSaveInCohort(scope, 'save-2', 'cohort-1', 'm-1'); await takeSaveOutOfCohort(scope, 'save-2', 'cohort-1');
  net.up = true;
  await flushCohortPlacements(scope);
  expect(net.log.sort()).toEqual(['in save-1 profile-a', 'out save-2 profile-a']);
});

it('pressed again while the first is on its way: the second waits for its answer, however late, and lands last', async () => {
  for (const [first, second, ends] of [[placeSaveInCohort, takeSaveOutOfCohort, 'out'], [takeSaveOutOfCohort, placeSaveInCohort, 'in']] as const) {
    for (const lost of [false, true]) {
      net.log = []; net.up = !lost;
      let answer!: () => void; net.holds = [new Promise<void>((done) => { answer = done; })];
      const one = first(scope, 'save-1', 'cohort-1', null), two = second(scope, 'save-1', 'cohort-1', null);
      await Promise.resolve(); expect(net.log).toEqual([]);
      if (lost) setTimeout(() => { net.up = true; }, 0);
      answer(); await Promise.all([one, two]); await new Promise((done) => setTimeout(done, 2)); await flushCohortPlacements(scope);
      expect(net.log.at(-1)).toBe(`${ends} save-1 profile-a`);
      expect(cohortPlacementsWaiting(scope)).toBe(0);
    }
  }
});

it('refused, a "make it private" is not dropped in silence and not sent for ever: it stands to be pressed again', async () => {
  net.refuseOut = 403;
  await takeSaveOutOfCohort(scope, 'save-1', 'cohort-1');
  expect([cohortPlacementsWaiting(scope), pressKept(scope, about('save-1'))?.refused]).toEqual([0, true]);
  net.refuseOut = 0;
  await flushCohortPlacements(scope); expect(net.log).toEqual([]);
  await takeSaveOutOfCohort(scope, 'save-1', 'cohort-1');
  expect([net.log, pressKept(scope, about('save-1'))]).toEqual([['out save-1 profile-a'], null]);
});

it('signing out leaves it, another person\'s session does not answer for it, and it goes when they are back', async () => {
  net.up = false; await takeSaveOutOfCohort(scope, 'save-1', 'cohort-1');
  await clearUnsentDrafts(scope);
  expect(cohortPlacementsWaiting(scope)).toBe(1);
  net.up = true; net.refuseOut = 409; await flushCohortPlacements(scope);
  expect(cohortPlacementsWaiting(scope)).toBe(1);
  net.refuseOut = 0; await flushCohortPlacements(scope);
  expect(net.log).toEqual(['out save-1 profile-a']);
});

it('on a device too full to keep it, it is sent at once or says it was not: never promised', async () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  await takeSaveOutOfCohort(scope, 'save-1', 'cohort-1');
  expect(net.log).toEqual(['out save-1 profile-a']);
  net.up = false;
  await expect(takeSaveOutOfCohort(scope, 'save-2', 'cohort-1')).rejects.toThrow('Failed to fetch');
});

it('what an older build left waiting still goes, and a principle put back in drops the "take it out" that waited', async () => {
  localStorage.setItem('waka.profile:account-a:profile-a:cohortPlacements', JSON.stringify([{ inspirationId: 'save-old', groupId: 'cohort-1', momentId: null }]));
  net.up = false;
  await keepPress(scope, { what: 'principle', groupId: 'cohort-1', id: 'principle-1' });
  await keepPress(scope, { what: 'principle', groupId: 'cohort-1', id: 'principle-2' });
  expect(cohortPlacementsWaiting(scope)).toBe(3);
  net.up = true;
  await insteadOfKept(scope, keyOf({ what: 'principle', groupId: 'cohort-1', id: 'principle-1' }), async () => undefined);
  await flushCohortPlacements(scope);
  expect(net.log.sort()).toEqual(['in save-old profile-a', 'principle out principle-2 profile-a']);
});

it('two tabs take turns on one save: the browser\'s lock is held for that save alone, until its answer', async () => {
  const held: string[] = [];
  vi.stubGlobal('navigator', { ...navigator, locks: { request: async (name: string, work: () => Promise<unknown>) => { held.push(`+${name}`); const end = await work(); held.push(`-${name}`); return end; } } });
  try { await takeSaveOutOfCohort(scope, 'save-1', 'cohort-1'); } finally { vi.unstubAllGlobals(); }
  const name = 'waka-press:account-a:profile-a:save:cohort-1:save-1';
  expect([held, net.log]).toEqual([[`+${name}`, `-${name}`], ['out save-1 profile-a']]);
});

/* Walked in two real tabs (2026-12-29): made private in one, the other went on saying it was public. */
it('what became of a press in one tab is told in the other, and only there once', async () => {
  const heard: string[] = [], stop = watchPresses((news) => heard.push(`${news.now} ${keyOf(news.press)}`));
  const otherTab = new BroadcastChannel('waka-presses'), there: string[] = []; otherTab.onmessage = (event) => { there.push((event.data as { now: string }).now); };
  await takeSaveOutOfCohort(scope, 'save-1', 'cohort-1');
  await vi.waitFor(() => expect(there).toEqual(['kept', 'landed']));
  expect(heard).toEqual(['kept save:cohort-1:save-1', 'landed save:cohort-1:save-1']);
  otherTab.postMessage({ scope, press: { what: 'save', id: 'save-2', in: false, groupId: 'cohort-1' }, now: 'landed' });
  await vi.waitFor(() => expect(heard.at(-1)).toBe('landed save:cohort-1:save-2'));
  stop(); otherTab.close();
});
