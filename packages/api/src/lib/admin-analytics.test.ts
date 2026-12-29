/**
 * Unit tests for Admin Analytics pure helpers: Seoul day boundaries,
 * exhaustive job-kind mapping, spend pacing, needsLook triggers, and
 * small-group floor / complement suppression at 0, 4, 5, whole-1, and whole
 * (goal `admin-console`, Phase 2).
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
    // 2026-12-29T14:59:59Z === 2026-12-29 23:59:59+09:00 -> still Dec 29 in Seoul, finished days Dec 22..28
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

    // One second later: 2026-12-29T15:00:00Z === 2026-12-30 00:00:00+09:00 -> Dec 30 in Seoul, finished days Dec 23..29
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

  it('holds back spend under 5 students, avoids early-month false alarms, and computes monthly pace at 5+', () => {
    const midMonth = new Date('2027-01-16T12:00:00.000Z'); // 15.5 of 31 days = exactly half
    expect(computeProgramSpend({ students: 4, micros: 12_000_000, ceilingUsd: 35 }, midMonth)).toEqual({
      usd: null,
      paceUsd: null,
      ceilingUsd: 35,
    });
    expect(computeProgramSpend({ students: 5, micros: 12_000_000, ceilingUsd: 35 }, midMonth)).toEqual({
      usd: 12,
      paceUsd: 24,
      ceilingUsd: 35,
    });

    // Two hours into the month: $0.20 must NOT project to $67.20 and false-alarm; $5 runaway DOES alarm
    const twoHoursIn = new Date('2027-01-01T02:00:00.000Z');
    const tinyEarly = computeProgramSpend({ students: 10, micros: 200_000, ceilingUsd: 35 }, twoHoursIn);
    expect(tinyEarly.usd).toBe(0.2);
    expect(tinyEarly.paceUsd).toBeLessThan(35);
    const runawayEarly = computeProgramSpend({ students: 10, micros: 5_000_000, ceilingUsd: 35 }, twoHoursIn);
    expect(runawayEarly.usd).toBe(5);
    expect(runawayEarly.paceUsd).toBeGreaterThan(35);
  });

  it('computes needsLook from suppressed metrics without leaking under-floor counts', () => {
    const calm = {
      waiting: { overdue: 0, oldestMs: 0, stuck: 0 },
      failed: [],
      signups: { mode: 'limited' as const, busiestHour: 39, limit: 50 },
      spend: [{ groupId: 'g', name: 'P', usd: 12, paceUsd: 35, ceilingUsd: 35 }],
    };
    expect(deriveNeedsLook(calm)).toEqual([]);

    // Suppressed busiestHour (null) does not trigger signups
    expect(deriveNeedsLook({ ...calm, signups: { mode: 'limited', busiestHour: null, limit: 5 } })).toEqual([]);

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

describe('small-group suppression boundaries (0, 4, 5, whole-1, whole)', () => {
  it('suppressPeopleCounts enforces allOrNone on newAccounts split, daily partition differencing, and complement suppression', () => {
    // 0 everywhere shows 0
    expect(
      suppressPeopleCounts({
        newYesterday: 0, newEarlier: 0, firstDaySaved: 0, firstDayGotLine: 0, activeYesterday: 0, activeWeek: 0,
      }),
    ).toEqual({
      totalAccounts: 0,
      newAccounts: { yesterday: 0, earlier: 0, week: 0 },
      firstDay: { saved: 0, gotLine: 0 },
      active: { yesterday: 0, week: 0, month: 0 },
      returningWeek: 0,
      daily: [],
    });

    // 4 anywhere in split hides both yesterday and earlier; week=10 shows; active 9/10 hides yesterday
    expect(
      suppressPeopleCounts({
        newYesterday: 4, newEarlier: 6, firstDaySaved: 5, firstDayGotLine: 4, activeYesterday: 9, activeWeek: 10,
      }),
    ).toEqual({
      totalAccounts: 10,
      newAccounts: { yesterday: null, earlier: null, week: 10 },
      firstDay: { saved: null, gotLine: null }, // 6 - 5 = 1 < 5
      active: { yesterday: null, week: 10, month: 10 }, // 10 - 9 = 1 < 5
      returningWeek: 0,
      daily: [],
    });

    // 5 of 5 and 5 of 10 show cleanly
    expect(
      suppressPeopleCounts({
        newYesterday: 5, newEarlier: 5, firstDaySaved: 5, firstDayGotLine: 5, activeYesterday: 5, activeWeek: 10,
      }),
    ).toEqual({
      totalAccounts: 10,
      newAccounts: { yesterday: 5, earlier: 5, week: 10 },
      firstDay: { saved: 5, gotLine: 5 },
      active: { yesterday: 5, week: 10, month: 10 },
      returningWeek: 0,
      daily: [],
    });

    // Cross-whole check: yesterday=1, earlier=5, week=6, saved=5 -> week - saved = 1 -> saved held back!
    expect(
      suppressPeopleCounts({
        newYesterday: 1, newEarlier: 5, firstDaySaved: 5, firstDayGotLine: 5, activeYesterday: 5, activeWeek: 5,
      }).firstDay,
    ).toEqual({ saved: null, gotLine: null });

    // totalAccounts complement check: 14 total, 10 new this week -> 14 - 10 = 4 -> cascades to hide week, split, AND daily.newAccounts!
    const totalLeak = suppressPeopleCounts({
      totalAccounts: 14,
      newYesterday: 5,
      newEarlier: 5,
      firstDaySaved: 5,
      firstDayGotLine: 5,
      activeYesterday: 5,
      activeWeek: 10,
      activeMonth: 10,
      returningWeek: 5,
      saversWeek: 10,
      daily: [
        { day: '2027-01-18', activeUsers: 5, newAccounts: 5, savedInspirations: 12, savers: 5 },
        { day: '2027-01-19', activeUsers: 5, newAccounts: 5, savedInspirations: 14, savers: 5 },
      ],
    });
    expect(totalLeak.totalAccounts).toBe(14);
    expect(totalLeak.newAccounts).toEqual({ yesterday: null, earlier: null, week: null });
    expect(totalLeak.active).toEqual({ yesterday: 5, week: null, month: null });
    expect(totalLeak.daily.every((d) => d.newAccounts === null)).toBe(true);

    // Daily partition differencing: 1 lone day with 2 signups or 2 savers hides ALL daily newAccounts / savedInspirations
    const dailyPartitionLeak = suppressPeopleCounts({
      totalAccounts: 25,
      newYesterday: 5,
      newEarlier: 7,
      firstDaySaved: 0,
      firstDayGotLine: 0,
      activeYesterday: 5,
      activeWeek: 15,
      activeMonth: 20,
      returningWeek: 5,
      saversWeek: 10,
      daily: [
        { day: '2027-01-17', activeUsers: 5, newAccounts: 5, savedInspirations: 10, savers: 5 },
        { day: '2027-01-18', activeUsers: 2, newAccounts: 2, savedInspirations: 3, savers: 2 },
        { day: '2027-01-19', activeUsers: 5, newAccounts: 5, savedInspirations: 11, savers: 5 },
      ],
    });
    expect(dailyPartitionLeak.daily.map((d) => d.activeUsers)).toEqual([5, null, 5]);
    expect(dailyPartitionLeak.daily.map((d) => d.newAccounts)).toEqual([null, null, null]);
    expect(dailyPartitionLeak.daily.map((d) => d.savedInspirations)).toEqual([null, null, null]);
    expect(dailyPartitionLeak.active).toEqual({ yesterday: 5, week: 15, month: 20 });
    expect(dailyPartitionLeak.returningWeek).toBe(5);
  });

  it('suppressMemoryCounts hides median, inspirations volume/split, layer artifacts, chats, and MCP when people counts fail floor or complement', () => {
    // 4 savers out of 10 active -> savers null, median null
    const under = suppressMemoryCounts({
      totalAccounts: 20,
      activeYesterday: 10,
      activeWeek: 10,
      savers: 4,
      countsPerSaver: [2, 4, 6, 8],
      inspirations: {
        total: 100,
        allTimeSavers: 17, // 20 - 17 = 3 -> held back
        week: 20,
        weekSavers: 4, // < 5 -> held back, also hides ownWeek/fromListsWeek & yesterday
        yesterday: 9,
        yesterdaySavers: 5,
        ownWeek: 12,
        ownWeekSavers: 5,
        fromListsWeek: 8,
        fromListsWeekSavers: 5,
      },
      layers: {
        peopleWithInspirations: 15,
        peopleWithSignals: 4, // < 5 -> activeSignals ALSO held back
        activeSignals: 19,
        peopleWithTopOfMind: 12, // 15 - 12 = 3 -> held back
        peopleWithPrinciples: 3, // < 5 -> heldPrinciples ALSO held back
        heldPrinciples: 7,
      },
      chats: {
        peopleWeek: 4, // < 5 -> messagesWeek held back
        messagesWeek: 30,
        allTimePeople: 18, // 20 - 18 = 2 -> totalMessages held back
        totalMessages: 200,
      },
      mcp: {
        peopleMonth: 2, // < 5 -> readsMonth held back
        readsMonth: 45,
      },
      waysToSave: { words: 4, link: 0, photo: 0, voice: 0, file: 0, chat: 0 },
      fromSharedLists: 9, // 10 - 9 = 1 -> held back
      answers: { trueEvents: 20, partlyEvents: 10, notTrueEvents: 8, truePeople: 6, partlyPeople: 5, notTruePeople: 1 },
      weekReadingsGiven: 6,
      weekReadingsAnswered: 5, // 6 - 5 = 1 -> held back
      putRight: 4,
    });
    expect(under.savers).toBeNull();
    expect(under.medianPerSaver).toBeNull();
    expect(under.inspirations).toEqual({ total: null, week: null, yesterday: null, ownWeek: null, fromListsWeek: null });
    expect(under.layers).toEqual({
      peopleWithInspirations: 15,
      peopleWithSignals: null,
      activeSignals: null,
      peopleWithTopOfMind: null,
      peopleWithPrinciples: null,
      heldPrinciples: null,
    });
    expect(under.chats).toEqual({ peopleWeek: null, messagesWeek: null, totalMessages: null });
    expect(under.mcp).toEqual({ peopleMonth: null, readsMonth: null });
    expect(under.waysToSave.words).toBeNull();
    expect(under.fromSharedLists).toBeNull();
    // 1 person gave 8 not_true verdicts -> all three answers held back!
    expect(under.answers).toEqual({ true: null, partly: null, notTrue: null });
    expect(under.weekReadings).toEqual({ given: 6, answered: null });
    expect(under.putRight).toBeNull();

    // Clean 5+ counts with >= 5 remainders show all core memory metrics
    const ok = suppressMemoryCounts({
      totalAccounts: 20,
      activeYesterday: 10,
      activeWeek: 10,
      savers: 5,
      countsPerSaver: [1, 3, 5, 7, 9],
      inspirations: {
        total: 120,
        allTimeSavers: 15,
        week: 35,
        weekSavers: 10,
        yesterday: 14,
        yesterdaySavers: 5,
        ownWeek: 25,
        ownWeekSavers: 10,
        fromListsWeek: 10,
        fromListsWeekSavers: 5,
      },
      layers: {
        peopleWithInspirations: 15,
        peopleWithSignals: 10,
        activeSignals: 42,
        peopleWithTopOfMind: 10,
        peopleWithPrinciples: 5,
        heldPrinciples: 11,
      },
      chats: {
        peopleWeek: 5,
        messagesWeek: 28,
        allTimePeople: 10,
        totalMessages: 94,
      },
      mcp: {
        peopleMonth: 5,
        readsMonth: 60,
      },
      waysToSave: { words: 5, link: 0, photo: 4, voice: 0, file: 0, chat: 0 },
      fromSharedLists: 5,
      answers: { trueEvents: 12, partlyEvents: 7, notTrueEvents: 0, truePeople: 5, partlyPeople: 5, notTruePeople: 0 },
      weekReadingsGiven: 5,
      weekReadingsAnswered: 5,
      putRight: 5,
    });
    expect(ok.savers).toBe(5);
    expect(ok.medianPerSaver).toBe(5);
    expect(ok.inspirations).toEqual({ total: 120, week: 35, yesterday: 14, ownWeek: 25, fromListsWeek: 10 });
    expect(ok.layers).toEqual({
      peopleWithInspirations: 15,
      peopleWithSignals: 10,
      activeSignals: 42,
      peopleWithTopOfMind: 10,
      peopleWithPrinciples: 5,
      heldPrinciples: 11,
    });
    expect(ok.chats).toEqual({ peopleWeek: 5, messagesWeek: 28, totalMessages: 94 });
    expect(ok.mcp).toEqual({ peopleMonth: 5, readsMonth: 60 });
    expect(ok.waysToSave).toEqual({ words: 5, link: 0, photo: null, voice: 0, file: 0, chat: 0 });
    expect(ok.fromSharedLists).toBe(5);
    expect(ok.answers).toEqual({ true: 12, partly: 7, notTrue: 0 });
    expect(ok.weekReadings).toEqual({ given: 5, answered: 5 });
    expect(ok.putRight).toBe(5);

    // Complement suppression against activeWeek: 12 active with 10 savers hides savers AND words: 10; 11/12 putRight is hidden
    const remainderLeak = suppressMemoryCounts({
      activeWeek: 12,
      savers: 10,
      countsPerSaver: Array(10).fill(2),
      waysToSave: { words: 10, link: 0, photo: 0, voice: 0, file: 0, chat: 0 },
      fromSharedLists: 0,
      answers: { trueEvents: 0, partlyEvents: 0, notTrueEvents: 0, truePeople: 0, partlyPeople: 0, notTruePeople: 0 },
      weekReadingsGiven: 0,
      weekReadingsAnswered: 0,
      putRight: 11,
    });
    expect(remainderLeak.savers).toBeNull();
    expect(remainderLeak.waysToSave.words).toBeNull();
    expect(remainderLeak.putRight).toBeNull();
  });

  it('suppressAfterSavingCounts suppresses nested ownSaveWithin7Days against both settled and savers', () => {
    expect(suppressAfterSavingCounts({ savers: 6, withThought: 5, settled: 5, ownSaveWithin7Days: 5 })).toEqual({
      savers: 6,
      withThought: null,
      settled: null,
      ownSaveWithin7Days: null, // 6 - 5 = 1 < 5
    });
    expect(suppressAfterSavingCounts({ savers: 10, withThought: 5, settled: 5, ownSaveWithin7Days: 5 })).toEqual({
      savers: 10,
      withThought: 5,
      settled: 5,
      ownSaveWithin7Days: 5,
    });
  });
});
