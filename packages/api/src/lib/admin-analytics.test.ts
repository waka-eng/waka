/**
 * Unit tests for Admin Analytics pure helpers: Seoul day boundaries,
 * exhaustive job-kind mapping, spend pacing, needsLook triggers, and exact
 * unfloored aggregate shaping (counts < 5 shown directly to verified admins).
 */
import { describe, expect, it } from 'vitest';

import { backgroundJobTypeValues } from '../db/index.js';
import {
  computeProgramSpend,
  deriveNeedsLook,
  FAILED_JOB_KIND,
  groupFailedJobsByKind,
  seoulDayBounds,
  suppressAfterSavingCounts,
  suppressMemoryCounts,
  suppressPeopleCounts,
} from './admin-analytics.js';

describe('seoulDayBounds', () => {
  it('anchors 7 finished Asia/Seoul calendar days strictly at Seoul midnight', () => {
    const beforeMidnight = seoulDayBounds(new Date('2026-12-29T14:59:59.000Z'));
    expect(beforeMidnight.fromDay).toBe('2026-12-22');
    expect(beforeMidnight.monthFromDay).toBe('2026-12-01');
    expect(beforeMidnight.toDay).toBe('2026-12-28');
    expect(beforeMidnight.days).toEqual([
      '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28',
    ]);
    expect(beforeMidnight.todayStart.toISOString()).toBe('2026-12-28T15:00:00.000Z');
    expect(beforeMidnight.yesterdayStart.toISOString()).toBe('2026-12-27T15:00:00.000Z');
    expect(beforeMidnight.weekStart.toISOString()).toBe('2026-12-21T15:00:00.000Z');
    expect(beforeMidnight.monthStart.toISOString()).toBe('2026-11-30T15:00:00.000Z');

    const atMidnight = seoulDayBounds(new Date('2026-12-29T15:00:00.000Z'));
    expect(atMidnight.fromDay).toBe('2026-12-23');
    expect(atMidnight.monthFromDay).toBe('2026-12-02');
    expect(atMidnight.toDay).toBe('2026-12-29');
    expect(atMidnight.days).toHaveLength(7);
    expect(atMidnight.days[0]).toBe('2026-12-23');
    expect(atMidnight.days[6]).toBe('2026-12-29');
    expect(atMidnight.todayStart.toISOString()).toBe('2026-12-29T15:00:00.000Z');
  });
});

describe('failed job classification, spend pacing, and needsLook', () => {
  it('classifies every background job type exhaustively and sums by kind', () => {
    expect(Object.keys(FAILED_JOB_KIND).sort()).toEqual([...backgroundJobTypeValues].sort());
    expect(
      groupFailedJobsByKind([
        { type: 'draw_save', jobs: 2 },
        { type: 'derive_signals', jobs: 3 },
        { type: 'enrich_attachment', jobs: 1 },
        { type: 'generate_conversation_reply', jobs: 4 },
        { type: 'react_to_save', jobs: 0 },
      ]),
    ).toEqual([
      { kind: 'reading', jobs: 4 },
      { kind: 'replies', jobs: 4 },
      { kind: 'pictures', jobs: 2 },
    ]);
  });

  it('computes exact spend and monthly pace for small (<5) and larger cohorts without early-month false alarms', () => {
    const midMonth = new Date('2027-01-16T12:00:00.000Z'); // 15.5 of 31 days = half
    expect(computeProgramSpend({ students: 2, micros: 12_000_000, ceilingUsd: 35 }, midMonth)).toEqual({
      usd: 12,
      paceUsd: 24,
      ceilingUsd: 35,
    });
    expect(computeProgramSpend({ students: 0, micros: 0, ceilingUsd: 35 }, midMonth)).toEqual({
      usd: 0,
      paceUsd: 0,
      ceilingUsd: 35,
    });

    // Two hours into the month: $0.20 must NOT project above ceiling; $5 runaway DOES
    const twoHoursIn = new Date('2027-01-01T02:00:00.000Z');
    const tinyEarly = computeProgramSpend({ students: 10, micros: 200_000, ceilingUsd: 35 }, twoHoursIn);
    expect(tinyEarly.usd).toBe(0.2);
    expect(tinyEarly.paceUsd).toBeLessThan(35);
    const runawayEarly = computeProgramSpend({ students: 10, micros: 5_000_000, ceilingUsd: 35 }, twoHoursIn);
    expect(runawayEarly.usd).toBe(5);
    expect(runawayEarly.paceUsd).toBeGreaterThan(35);
  });

  it('computes needsLook triggers cleanly', () => {
    const calm = {
      waiting: { overdue: 0, oldestMs: 0, stuck: 0 },
      failed: [],
      signups: { mode: 'limited' as const, busiestHour: 39, limit: 50 },
      spend: [{ groupId: 'g', name: 'P', usd: 12, paceUsd: 35, ceilingUsd: 35 }],
    };
    expect(deriveNeedsLook(calm)).toEqual([]);

    expect(
      deriveNeedsLook({
        waiting: { overdue: 1, oldestMs: 1000, stuck: 0 },
        failed: [{ kind: 'reading', jobs: 1 }],
        signups: { mode: 'limited', busiestHour: 40, limit: 50 },
        spend: [{ groupId: 'g', name: 'P', usd: 20, paceUsd: 35.01, ceilingUsd: 35 }],
      }),
    ).toEqual(['waiting', 'failed', 'signups', 'spend']);

    expect(deriveNeedsLook({ ...calm, signups: { mode: 'closed', busiestHour: 0, limit: null } })).toEqual(['signups']);
  });
});

describe('exact unfloored admin analytics shaping', () => {
  it('suppressPeopleCounts returns exact counts including 1..4 for verified admins', () => {
    expect(
      suppressPeopleCounts({
        totalAccounts: 3,
        newYesterday: 1,
        newEarlier: 2,
        firstDaySaved: 2,
        firstDayGotLine: 1,
        activeYesterday: 2,
        activeWeek: 3,
        activeMonth: 3,
        returningWeek: 1,
        guests: { live: 4, withSaves: 2, saves: 7, startedYesterday: 1 },
        daily: [
          { day: '2027-01-18', activeUsers: 2, newAccounts: 2, savedInspirations: 4, savers: 2 },
          { day: '2027-01-19', activeUsers: 1, newAccounts: 1, savedInspirations: 3, savers: 1 },
        ],
      }),
    ).toEqual({
      totalAccounts: 3,
      newAccounts: { yesterday: 1, earlier: 2, week: 3 },
      firstDay: { saved: 2, gotLine: 1 },
      active: { yesterday: 2, week: 3, month: 3 },
      returningWeek: 1,
      guests: { live: 4, withSaves: 2, saves: 7, startedYesterday: 1 },
      daily: [
        { day: '2027-01-18', activeUsers: 2, newAccounts: 2, savedInspirations: 4 },
        { day: '2027-01-19', activeUsers: 1, newAccounts: 1, savedInspirations: 3 },
      ],
    });
  });

  it('suppressMemoryCounts returns exact counts for 1..4 and null median only when there are 0 savers', () => {
    const empty = suppressMemoryCounts({
      totalAccounts: 0,
      activeWeek: 0,
      savers: 0,
      countsPerSaver: [],
      waysToSave: { words: 0, link: 0, photo: 0, voice: 0, file: 0, chat: 0 },
      fromSharedLists: 0,
      answers: { trueEvents: 0, partlyEvents: 0, notTrueEvents: 0, truePeople: 0, partlyPeople: 0, notTruePeople: 0 },
      weekReadingsGiven: 0,
      weekReadingsAnswered: 0,
      putRight: 0,
    });
    expect(empty.medianPerSaver).toBeNull();
    expect(empty.savers).toBe(0);

    const small = suppressMemoryCounts({
      totalAccounts: 4,
      activeYesterday: 2,
      activeWeek: 3,
      savers: 2,
      countsPerSaver: [1, 4],
      inspirations: {
        total: 9, allTimeSavers: 3, week: 5, weekSavers: 2, yesterday: 2, yesterdaySavers: 1,
        ownWeek: 4, ownWeekSavers: 2, fromListsWeek: 1, fromListsWeekSavers: 1,
      },
      layers: {
        peopleWithInspirations: 3, peopleWithSignals: 2, activeSignals: 5,
        peopleWithTopOfMind: 1, peopleWithPrinciples: 1, heldPrinciples: 2,
      },
      chats: { peopleWeek: 2, messagesWeek: 7, allTimePeople: 3, totalMessages: 12 },
      mcp: { peopleMonth: 1, readsMonth: 6 },
      waysToSave: { words: 2, link: 1, photo: 0, voice: 1, file: 0, chat: 1 },
      fromSharedLists: 1,
      answers: { trueEvents: 3, partlyEvents: 1, notTrueEvents: 1, truePeople: 2, partlyPeople: 1, notTruePeople: 1 },
      weekReadingsGiven: 3,
      weekReadingsAnswered: 2,
      putRight: 1,
    });
    expect(small).toEqual({
      inspirations: { total: 9, week: 5, yesterday: 2, ownWeek: 4, fromListsWeek: 1 },
      layers: {
        peopleWithInspirations: 3, peopleWithSignals: 2, activeSignals: 5,
        peopleWithTopOfMind: 1, peopleWithPrinciples: 1, heldPrinciples: 2,
      },
      chats: { peopleWeek: 2, messagesWeek: 7, totalMessages: 12 },
      mcp: { peopleMonth: 1, readsMonth: 6 },
      savers: 2,
      medianPerSaver: 2.5,
      waysToSave: { words: 2, link: 1, photo: 0, voice: 1, file: 0, chat: 1 },
      fromSharedLists: 1,
      answers: { true: 3, partly: 1, notTrue: 1 },
      weekReadings: { given: 3, answered: 2 },
      putRight: 1,
    });
  });

  it('suppressAfterSavingCounts returns exact shared-list follow-on counts', () => {
    expect(
      suppressAfterSavingCounts({ savers: 3, withThought: 2, settled: 2, ownSaveWithin7Days: 1, fromSharedListsWeek: 2 }),
    ).toEqual({ savers: 3, withThought: 2, settled: 2, ownSaveWithin7Days: 1 });
  });
});
