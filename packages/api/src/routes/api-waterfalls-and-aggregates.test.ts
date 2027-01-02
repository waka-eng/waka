import { describe, expect, it, vi } from 'vitest';
import { setImmediate as nextTick } from 'node:timers/promises';

import {
  broadcastItems,
  broadcastLists,
  groupMembers,
  groups,
  adminPushSends,
} from '../db/index.js';
import { listCohortsForAdmin, listExistingUsersForAdmin, readCohortRoster } from '../lib/cohorts.js';
import { countListReach, readListsForProfile, readProgramLinesForProfile } from '../lib/broadcast-lists.js';
import { readAdminPushOverview } from '../lib/push-notifications.js';

const PROFILE_ID = '11111111-1111-4111-8111-111111111111';
const COHORT_ID_A = '22222222-2222-4222-8222-222222222222';
const COHORT_ID_B = '33333333-3333-4333-8333-333333333333';
const LIST_ID_A = '44444444-4444-4444-8444-444444444444';

describe('Cycle 13 API SQL aggregation and waterfall elimination', () => {
  it('listCohortsForAdmin aggregates group_members in SQL via GROUP BY', async () => {
    let memberGrouped = false;
    let memberSelectedKeys: string[] = [];
    const now = new Date('2027-01-01T00:00:00.000Z');
    const fakeDb = {
      select: (shape: Record<string, unknown>) => {
        let table: unknown = null;
        let grouped = false;
        const chain = {
          from: (t: unknown) => {
            table = t;
            return chain;
          },
          where: () => chain,
          groupBy: () => {
            grouped = true;
            return chain;
          },
          orderBy: () => chain,
          then: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) => {
            if (table === groups) {
              return Promise.resolve([
                { id: COHORT_ID_A, name: 'Alpha', timezone: 'Asia/Seoul', joinCode: 'ALPHA1', joinClosedAt: null, createdAt: now },
                { id: COHORT_ID_B, name: 'Empty', timezone: null, joinCode: 'EMPTY1', joinClosedAt: now, createdAt: now },
              ]).then(resolve, reject);
            }
            if (table === groupMembers) {
              memberGrouped = grouped;
              memberSelectedKeys = Object.keys(shape);
              return Promise.resolve([
                { groupId: COHORT_ID_A, people: 12, seated: true, runs: true },
              ]).then(resolve, reject);
            }
            return Promise.resolve([]).then(resolve, reject);
          },
        };
        return chain;
      },
    };

    const result = await listCohortsForAdmin(fakeDb as never, PROFILE_ID);
    expect(memberGrouped).toBe(true);
    expect(memberSelectedKeys).toEqual(['groupId', 'people', 'seated', 'runs']);
    expect(result[0]).toMatchObject({ id: COHORT_ID_A, people: 12, seated: true, runs: true, joinOpen: true });
    expect(result[1]).toMatchObject({ id: COHORT_ID_B, people: 0, seated: false, runs: false, joinOpen: false, timezone: 'Asia/Seoul' });
  });

  it('readProgramLinesForProfile executes a single DB query using seatedIn subquery', async () => {
    const tablesQueried: unknown[] = [];
    const fakeDb = {
      select: () => {
        const chain = {
          from: (t: unknown) => {
            tablesQueried.push(t);
            return chain;
          },
          innerJoin: () => chain,
          leftJoin: () => chain,
          where: () => chain,
          orderBy: () => chain,
          limit: () => Promise.resolve([]),
        };
        return chain;
      },
    };

    const lines = await readProgramLinesForProfile(fakeDb as never, { profileId: PROFILE_ID, cohortsOn: true });
    expect(lines).toEqual([]);
    // Only `broadcastItems` is executed directly; `seatedIn` builds an unawaited subquery.
    expect(tablesQueried).toEqual([broadcastItems, groupMembers]);
    // Verify we awaited only the main query (returned rows synchronously from limit without a prior groupMembers await).
    let selectCalls = 0;
    const awaitedTables: unknown[] = [];
    const trackedDb = {
      select: () => {
        selectCalls += 1;
        let table: unknown = null;
        const chain = {
          from: (t: unknown) => {
            table = t;
            return chain;
          },
          innerJoin: () => chain,
          leftJoin: () => chain,
          where: () => chain,
          orderBy: () => chain,
          limit: () => {
            awaitedTables.push(table);
            return Promise.resolve([]);
          },
          then: (resolve: (v: unknown) => unknown) => {
            awaitedTables.push(table);
            return Promise.resolve([]).then(resolve);
          },
        };
        return chain;
      },
    };
    await readProgramLinesForProfile(trackedDb as never, { profileId: PROFILE_ID, cohortsOn: true });
    expect(awaitedTables).toEqual([broadcastItems]);
    expect(selectCalls).toBe(2);
  });

  it('readListsForProfile aggregates active broadcast_items in SQL via GROUP BY', async () => {
    let itemsGrouped = false;
    let itemsKeys: string[] = [];
    const publishedAt = new Date('2027-01-01T00:00:00.000Z');
    const fakeDb = {
      select: (shape: Record<string, unknown>) => {
        let table: unknown = null;
        let grouped = false;
        const chain = {
          from: (t: unknown) => {
            table = t;
            return chain;
          },
          innerJoin: () => chain,
          leftJoin: () => chain,
          where: () => chain,
          groupBy: () => {
            grouped = true;
            return chain;
          },
          orderBy: () => chain,
          limit: () => {
            if (table === broadcastLists) {
              return Promise.resolve([
                {
                  id: LIST_ID_A,
                  audience: 'cohort',
                  groupId: COHORT_ID_A,
                  groupMomentId: null,
                  createdByProfileId: null,
                  momentTitle: null,
                  title: 'Week 1',
                  intro: null,
                  revision: 1,
                  publishedAt,
                  updatedAt: publishedAt,
                  firstOpenedAt: null,
                  cueDismissedAt: null,
                },
              ]);
            }
            return Promise.resolve([]);
          },
          then: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) => {
            if (table === groupMembers) {
              return Promise.resolve([{ groupId: COHORT_ID_A, groupName: 'Alpha' }]).then(resolve, reject);
            }
            if (table === broadcastItems) {
              itemsGrouped = grouped;
              itemsKeys = Object.keys(shape);
              return Promise.resolve([{ listId: LIST_ID_A, itemCount: 4, preview: 'First quote' }]).then(resolve, reject);
            }
            return Promise.resolve([]).then(resolve, reject);
          },
        };
        return chain;
      },
    };

    const lists = await readListsForProfile(fakeDb as never, { profileId: PROFILE_ID, cohortsOn: true });
    expect(itemsGrouped).toBe(true);
    expect(itemsKeys).toEqual(['listId', 'itemCount', 'preview']);
    expect(lists[0]).toMatchObject({ id: LIST_ID_A, groupName: 'Alpha', itemCount: 4, preview: 'First quote' });
  });

  it('readAdminPushOverview fetches cohortRows concurrently inside the first batch', async () => {
    let totalsResolved = false;
    let cohortQueryStartedBeforeTotalsResolved = false;
    let resolveTotals!: (v: unknown) => void;
    const totalsPromise = new Promise((resolve) => {
      resolveTotals = resolve;
    });

    const fakeDb = {
      execute: () => totalsPromise,
      select: () => {
        let table: unknown = null;
        const chain = {
          from: (t: unknown) => {
            table = t;
            return chain;
          },
          innerJoin: () => chain,
          where: () => {
            if (table === groups && !totalsResolved) cohortQueryStartedBeforeTotalsResolved = true;
            return chain;
          },
          orderBy: () => chain,
          limit: () => {
            if (table === adminPushSends) return Promise.resolve([]);
            return Promise.resolve([]);
          },
          then: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) => {
            if (table === groups) return Promise.resolve([]).then(resolve, reject);
            return Promise.resolve([]).then(resolve, reject);
          },
        };
        return chain;
      },
    };

    const pending = readAdminPushOverview(fakeDb as never, PROFILE_ID, {
      cohortsOn: true,
      sender: { status: () => ({ ios: false, android: false }) } as never,
    });
    await nextTick();
    expect(cohortQueryStartedBeforeTotalsResolved).toBe(true);
    totalsResolved = true;
    resolveTotals([{ totalDevices: 0, iosDevices: 0, androidDevices: 0, reachablePeople: 0 }]);
    const overview = await pending;
    expect(overview.cohorts).toEqual([]);
  });

  it('GET /api/review-sessions/:id/processing runs status and write-scope checks concurrently', async () => {
    vi.resetModules();
    let statusResolved = false;
    let writeScopeStartedBeforeStatusResolved = false;
    let resolveStatus!: (v: unknown) => void;
    const statusPromise = new Promise((resolve) => {
      resolveStatus = resolve;
    });

    vi.doMock('../lib/review-processing.js', () => ({
      loadReviewProcessingStatus: vi.fn(() => statusPromise),
      recoverReviewProcessing: vi.fn(),
    }));
    vi.doMock('./inspirations-tenancy.js', () => ({
      resolveTargetProfile: vi.fn((_db, _session, profileId, mode) => {
        if (mode === 'write' && !statusResolved) writeScopeStartedBeforeStatusResolved = true;
        return Promise.resolve({ ok: true, profileId });
      }),
    }));

    const { createReviewSessionRoutes } = await import('./review-sessions.js');
    const app = createReviewSessionRoutes({
      getDatabase: (() => ({})) as never,
      authMiddleware: (async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
        c.set('session', {
          account: { id: PROFILE_ID },
          profile: { id: PROFILE_ID, type: 'human' },
          keyScoped: false,
        } as never);
        await next();
      }) as never,
    });

    const reqPromise = app.request(`/${LIST_ID_A}/processing`);
    await nextTick();
    await nextTick();
    await nextTick();
    expect(writeScopeStartedBeforeStatusResolved).toBe(true);
    statusResolved = true;
    resolveStatus({ phase: 'ready', canRetry: true });
    const res = await reqPromise;
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ phase: 'ready', canRetry: true });
    vi.doUnmock('../lib/review-processing.js');
    vi.doUnmock('./inspirations-tenancy.js');
  });

  it('readCohortRoster launches people, field, and group queries concurrently via together()', async () => {
    let firstResolved = false;
    let executeCount = 0;
    let selectStartedBeforeResolve = false;
    let resolvePeople!: (v: unknown) => void;
    const peoplePromise = new Promise((resolve) => {
      resolvePeople = resolve;
    });

    const fakeDb = {
      execute: () => {
        executeCount += 1;
        if (executeCount === 1) return peoplePromise;
        return Promise.resolve([{ saves: 3, savers: 2 }]);
      },
      select: () => ({
        from: () => ({
          where: () => {
            if (!firstResolved) selectStartedBeforeResolve = true;
            return Promise.resolve([{ joinCode: 'JOIN12', joinClosedAt: null, name: 'Alpha', timezone: 'Asia/Seoul' }]);
          },
        }),
      }),
    };

    const pending = readCohortRoster(fakeDb as never, COHORT_ID_A);
    await nextTick();
    await nextTick();
    await nextTick();
    expect(executeCount).toBe(2);
    expect(selectStartedBeforeResolve).toBe(true);
    firstResolved = true;
    resolvePeople([]);
    const roster = await pending;
    expect(roster.name).toBe('Alpha');
    expect(roster.counts).toMatchObject({ cohortSaves: 3, studentsWhoPlaced: 2, students: 0 });
  });

  it('listExistingUsersForAdmin runs count and page queries concurrently via together()', async () => {
    let countResolved = false;
    let pageStartedBeforeCountResolved = false;
    let executeCount = 0;
    let resolveCount!: (v: unknown) => void;
    const countPromise = new Promise((resolve) => {
      resolveCount = resolve;
    });

    const fakeDb = {
      execute: () => {
        executeCount += 1;
        if (executeCount === 1) return countPromise;
        if (!countResolved) pageStartedBeforeCountResolved = true;
        return Promise.resolve([]);
      },
    };

    const pending = listExistingUsersForAdmin(fakeDb as never, { filter: 'all', limit: 20 });
    await nextTick();
    await nextTick();
    expect(executeCount).toBe(2);
    expect(pageStartedBeforeCountResolved).toBe(true);
    countResolved = true;
    resolveCount([{ total: 0 }]);
    const page = await pending;
    expect(page).toEqual({ users: [], nextCursor: null, totalMatching: 0 });
  });

  it('countListReach runs member, read, save, and dismissal queries concurrently via together()', async () => {
    let membersResolved = false;
    const startedTables: unknown[] = [];
    let resolveMembers!: (v: unknown) => void;
    const membersPromise = new Promise((resolve) => {
      resolveMembers = resolve;
    });
    const noted: string[] = [];

    const fakeDb = {
      select: () => {
        let table: unknown = null;
        const chain = {
          from: (t: unknown) => {
            table = t;
            return chain;
          },
          innerJoin: () => chain,
          where: () => chain,
          then: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) => {
            if (table === broadcastLists) {
              return Promise.resolve([{ id: LIST_ID_A, groupId: COHORT_ID_A, createdByProfileId: null }]).then(resolve, reject);
            }
            startedTables.push(table);
            if (table === groupMembers) {
              return membersPromise.then(resolve, reject);
            }
            expect(membersResolved).toBe(false);
            return Promise.resolve([]).then(resolve, reject);
          },
        };
        return chain;
      },
    };

    const pending = countListReach(fakeDb as never, [LIST_ID_A], {
      note: (name) => noted.push(name),
    });
    await nextTick();
    await nextTick();
    await nextTick();
    await nextTick();
    await nextTick();
    expect(startedTables).toHaveLength(4);
    expect(noted).toEqual(['listMembers', 'listOpens', 'listSaves', 'listDismissals']);
    membersResolved = true;
    resolveMembers([]);
    const reach = await pending;
    expect(reach.get(LIST_ID_A)?.openedRaw).toBe(0);
  });
});
