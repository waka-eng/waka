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
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: `placeInCohort` in
 * `lib/api/cohorts` (a list of what was sent, a switch for the network and
 * for a refusal). The queue, profile storage and the hand-over are the real
 * modules. Words mix Korean and English.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ up: true, refuse: 0, slow: false, placed: [] as Array<[string, string, string | null]> }));
vi.mock('../src/lib/api/cohorts', async (importOriginal) => {
  const { ApiError } = await import('../src/lib/api/http');
  return {
    ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
    placeInCohort: async (inspirationId: string, groupId: string, momentId: string | null) => {
      if (net.slow) await new Promise((done) => setTimeout(done, 5));
      if (!net.up) throw new TypeError('Failed to fetch');
      if (net.refuse) throw new ApiError({ status: net.refuse, message: '이 기수에 없어요 not a member' });
      net.placed.push([inspirationId, groupId, momentId]);
    },
  };
});

import { handToHome, takeHandedToHome } from '../src/lib/bar-handoff';
import { chooseCohortForSave, cohortPlacementsWaiting, flushCohortPlacements, forgetCohortPlacements, placeChosenSave, placeSaveInCohort } from '../src/lib/cohort-placement';

const scope = { accountId: 'account-a', profileId: 'profile-a' };
const other = { accountId: 'account-a', profileId: 'profile-b' };
beforeEach(() => { localStorage.clear(); Object.assign(net, { up: true, refuse: 0, slow: false, placed: [] }); takeHandedToHome(); });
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
