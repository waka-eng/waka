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
      guests: { live: 0, withSaves: 0, saves: 0, startedYesterday: 0 },
      daily: [],
    });

    // 4 anywhere in split hides both yesterday and earlier; week=10 shows; active 9/10 hides yesterday;
    // firstDay MUST also be held back when earlier is held back (even if 0, to avoid leaking earlier >= 5)
    expect(
      suppressPeopleCounts({
        newYesterday: 4, newEarlier: 6, firstDaySaved: 5, firstDayGotLine: 4, activeYesterday: 9, activeWeek: 10,
      }),
    ).toEqual({
      totalAccounts: 10,
      newAccounts: { yesterday: null, earlier: null, week: 10 },
      firstDay: { saved: null, gotLine: null },
      active: { yesterday: null, week: 10, month: 10 },
      returningWeek: 0,
      guests: { live: 0, withSaves: 0, saves: 0, startedYesterday: 0 },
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
      guests: { live: 0, withSaves: 0, saves: 0, startedYesterday: 0 },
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
    expect(totalLeak.active).toEqual({ yesterday: null, week: null, month: null });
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

    // Signed-out guests: <5 hides live/startedYesterday; complement suppression on withSaves hides saves too;
    // startedYesterday vs live difference of 1..4 holds back startedYesterday
    expect(
      suppressPeopleCounts({
        newYesterday: 0, newEarlier: 0, firstDaySaved: 0, firstDayGotLine: 0, activeYesterday: 0, activeWeek: 0,
        guests: { live: 4, withSaves: 3, saves: 9, startedYesterday: 2 },
      }).guests,
    ).toEqual({ live: null, withSaves: null, saves: null, startedYesterday: null });
    expect(
      suppressPeopleCounts({
        newYesterday: 0, newEarlier: 0, firstDaySaved: 0, firstDayGotLine: 0, activeYesterday: 0, activeWeek: 0,
        guests: { live: 8, withSaves: 6, saves: 19, startedYesterday: 6 },
      }).guests,
    ).toEqual({ live: 8, withSaves: null, saves: null, startedYesterday: null }); // |6 - 8| = 2 < 5
    expect(
      suppressPeopleCounts({
        newYesterday: 0, newEarlier: 0, firstDaySaved: 0, firstDayGotLine: 0, activeYesterday: 0, activeWeek: 0,
        guests: { live: 10, withSaves: 5, saves: 14, startedYesterday: 12 },
      }).guests,
    ).toEqual({ live: 10, withSaves: 5, saves: 14, startedYesterday: null }); // |12 - 10| = 2 < 5
    expect(
      suppressPeopleCounts({
        newYesterday: 0, newEarlier: 0, firstDaySaved: 0, firstDayGotLine: 0, activeYesterday: 0, activeWeek: 0,
        guests: { live: 10, withSaves: 5, saves: 14, startedYesterday: 5 },
      }).guests,
    ).toEqual({ live: 10, withSaves: 5, saves: 14, startedYesterday: 5 });

    // Sibling leak check: activeWeek 30, returning 15, newWeek 13 -> 30 - 15 - 13 = 2 dormant -> returningWeek held back!
    expect(
      suppressPeopleCounts({
        totalAccounts: 60,
        newYesterday: 6,
        newEarlier: 7,
        firstDaySaved: 0,
        firstDayGotLine: 0,
        activeYesterday: 10,
        activeWeek: 30,
        activeMonth: 45,
        returningWeek: 15,
        newActiveWeek: 13,
        dormantReturnedWeek: 2,
      }).returningWeek,
    ).toBeNull();

    // Active week / active month minus newAccounts.week (20 active, 18 new -> 2 older active -> newAccounts held back!)
    const activeMinusNew = suppressPeopleCounts({
      totalAccounts: 40,
      newYesterday: 9,
      newEarlier: 9,
      firstDaySaved: 5,
      firstDayGotLine: 5,
      activeYesterday: 10,
      activeWeek: 20,
      activeMonth: 25,
      returningWeek: 2,
      newActiveWeek: 18,
      dormantReturnedWeek: 0,
    });
    expect(activeMinusNew.newAccounts).toEqual({ yesterday: null, earlier: null, week: null });
    expect(activeMinusNew.firstDay).toEqual({ saved: null, gotLine: null });
    expect(activeMinusNew.returningWeek).toBeNull();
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
        priorSavers: 10,
        week: 35,
        weekSavers: 10,
        earlierWeekSavers: 5,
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
        priorPeople: 5,
        totalMessages: 94,
      },
      mcp: {
        peopleMonth: 5,
        readsMonth: 60,
      },
      waysToSave: { words: 5, link: 0, photo: 0, voice: 0, file: 0, chat: 0 },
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
    expect(ok.waysToSave).toEqual({ words: 5, link: 0, photo: 0, voice: 0, file: 0, chat: 0 });
    expect(ok.fromSharedLists).toBe(5);
    expect(ok.answers).toEqual({ true: 12, partly: 7, notTrue: 0 });
    expect(ok.weekReadings).toEqual({ given: 5, answered: 5 });
    expect(ok.putRight).toBe(5);

    // Event-remainder & cross-layer sibling leaks:
    // - Saves all-time 53 vs week 50 vs yesterday 47 (remainders of 3) -> total & yesterday held back
    // - Chats all-time 83 vs week 80 (remainder of 3) -> totalMessages held back
    // - Layers Signals 20 vs TopOfMind 18 (gap of 2) -> TopOfMind & Principles held back
    // - One small save type (photo=4) holds back ALL six waysToSave together (zeros included)
    const siblingLeaks = suppressMemoryCounts({
      totalAccounts: 40,
      activeYesterday: 15,
      activeWeek: 25,
      savers: 10,
      countsPerSaver: Array(10).fill(5),
      inspirations: {
        total: 53,
        allTimeSavers: 20,
        priorSavers: 2,
        week: 50,
        weekSavers: 15,
        earlierWeekSavers: 2,
        yesterday: 47,
        yesterdaySavers: 10,
        ownWeek: 40,
        ownWeekSavers: 10,
        fromListsWeek: 10,
        fromListsWeekSavers: 5,
      },
      layers: {
        peopleWithInspirations: 30,
        peopleWithSignals: 20,
        activeSignals: 60,
        peopleWithTopOfMind: 18,
        peopleWithPrinciples: 10,
        heldPrinciples: 12,
      },
      chats: {
        peopleWeek: 10,
        messagesWeek: 80,
        allTimePeople: 10,
        priorPeople: 2,
        totalMessages: 83,
      },
      waysToSave: { words: 10, link: 0, photo: 4, voice: 0, file: 0, chat: 0 },
      fromSharedLists: 5,
      answers: { trueEvents: 0, partlyEvents: 0, notTrueEvents: 0, truePeople: 0, partlyPeople: 0, notTruePeople: 0 },
      weekReadingsGiven: 0,
      weekReadingsAnswered: 0,
      putRight: 0,
    });
    expect(siblingLeaks.inspirations.total).toBeNull();
    expect(siblingLeaks.inspirations.week).toBe(50);
    expect(siblingLeaks.inspirations.yesterday).toBeNull();
    expect(siblingLeaks.chats.messagesWeek).toBe(80);
    expect(siblingLeaks.chats.totalMessages).toBeNull();
    expect(siblingLeaks.layers.peopleWithSignals).toBe(20);
    expect(siblingLeaks.layers.peopleWithTopOfMind).toBeNull();
    expect(siblingLeaks.layers.peopleWithPrinciples).toBeNull();
    expect(siblingLeaks.layers.heldPrinciples).toBeNull();
    expect(siblingLeaks.waysToSave).toEqual({ words: null, link: null, photo: null, voice: null, file: null, chat: null });

    // Layer 1 minus own savers (22 vs 20 -> 2) AND totalAccounts minus weekReadingsGiven (60 vs 58 -> 2)
    const crossGaps = suppressMemoryCounts({
      totalAccounts: 60,
      activeYesterday: 15,
      activeWeek: 30,
      savers: 20,
      countsPerSaver: Array(20).fill(2),
      layers: {
        peopleWithInspirations: 22,
        peopleWithSignals: 15,
        activeSignals: 40,
        peopleWithTopOfMind: 10,
        peopleWithPrinciples: 5,
        heldPrinciples: 6,
      },
      waysToSave: { words: 20, link: 0, photo: 0, voice: 0, file: 0, chat: 0 },
      fromSharedLists: 0,
      answers: { trueEvents: 0, partlyEvents: 0, notTrueEvents: 0, truePeople: 0, partlyPeople: 0, notTruePeople: 0 },
      weekReadingsGiven: 58,
      weekReadingsAnswered: 30,
      putRight: 0,
    });
    expect(crossGaps.layers.peopleWithInspirations).toBe(22);
    expect(crossGaps.savers).toBeNull();
    expect(crossGaps.waysToSave).toEqual({ words: null, link: null, photo: null, voice: null, file: null, chat: null });
    expect(crossGaps.weekReadings).toEqual({ given: null, answered: null });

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
    expect(suppressAfterSavingCounts({ savers: 10, withThought: 5, settled: 5, ownSaveWithin7Days: 5, fromSharedListsWeek: 5 })).toEqual({
      savers: 10,
      withThought: 5,
      settled: 5,
      ownSaveWithin7Days: 5,
    });
    // All-time shared-list savers (12) minus weekly shared-list savers (10) = 2 -> held back!
    expect(suppressAfterSavingCounts({ savers: 12, withThought: 6, settled: 6, ownSaveWithin7Days: 0, fromSharedListsWeek: 10 })).toEqual({
      savers: null,
      withThought: null,
      settled: null,
      ownSaveWithin7Days: null,
    });
  });

  it('brute-force enumeration: no combination of visible numbers narrows a suppressed count into {1..4}', () => {
    // Enumerate the exact 7-account cohort scenario from desktop E2E screenshots:
    // total=7, activeWeek=7, newWeek=7, varying newYesterday (0..7) & firstDaySaved (0..newEarlier).
    const peopleBuckets = new Map<string, Set<number>>();
    for (let newYesterday = 0; newYesterday <= 7; newYesterday += 1) {
      const newEarlier = 7 - newYesterday;
      for (let saved = 0; saved <= newEarlier; saved += 1) {
        const out = suppressPeopleCounts({
          totalAccounts: 7,
          newYesterday,
          newEarlier,
          firstDaySaved: saved,
          firstDayGotLine: 0,
          activeYesterday: 7,
          activeWeek: 7,
          activeMonth: 7,
          returningWeek: 0,
          newActiveWeek: 7,
          dormantReturnedWeek: 0,
        });
        if (out.newAccounts.yesterday === null) {
          const key = JSON.stringify(out);
          const set = peopleBuckets.get(key) ?? new Set<number>();
          set.add(newYesterday);
          peopleBuckets.set(key, set);
        }
      }
    }
    expect(peopleBuckets.size).toBeGreaterThan(0);
    for (const [key, possibleYesterday] of peopleBuckets) {
      const hasOutsideSmall = [...possibleYesterday].some((n) => n === 0 || n >= 5);
      expect(hasOutsideSmall, `output ${key} narrowed newYesterday to ${[...possibleYesterday].join(',')}`).toBe(true);
    }

    // Enumerate memory save-mix / shared-list combinations on activeWeek=7, total=7:
    const memoryBuckets = new Map<string, Set<number>>();
    for (let savers = 0; savers <= 7; savers += 1) {
      for (let fromSharedLists = 0; fromSharedLists <= 7; fromSharedLists += 1) {
        if (savers + fromSharedLists < 7) continue; // assume all 7 saved something (week=7)
        const out = suppressMemoryCounts({
          totalAccounts: 7,
          activeYesterday: 7,
          activeWeek: 7,
          savers,
          countsPerSaver: Array(savers).fill(1),
          inspirations: {
            total: 7,
            allTimeSavers: 7,
            priorSavers: 0,
            week: 7,
            weekSavers: 7,
            earlierWeekSavers: 0,
            yesterday: 7,
            yesterdaySavers: 7,
            ownWeek: savers,
            ownWeekSavers: savers,
            fromListsWeek: 7 - savers,
            fromListsWeekSavers: fromSharedLists,
          },
          waysToSave: { words: savers, link: 0, photo: 0, voice: 0, file: 0, chat: 0 },
          fromSharedLists,
          answers: { trueEvents: 0, partlyEvents: 0, notTrueEvents: 0, truePeople: 0, partlyPeople: 0, notTruePeople: 0 },
          weekReadingsGiven: 0,
          weekReadingsAnswered: 0,
          putRight: 0,
        });
        if (out.fromSharedLists === null) {
          const key = JSON.stringify(out);
          const set = memoryBuckets.get(key) ?? new Set<number>();
          set.add(fromSharedLists);
          memoryBuckets.set(key, set);
        }
      }
    }
    expect(memoryBuckets.size).toBeGreaterThan(0);
    for (const [key, possibleLists] of memoryBuckets) {
      const hasOutsideSmall = [...possibleLists].some((n) => n === 0 || n >= 5);
      expect(hasOutsideSmall, `output ${key} narrowed fromSharedLists to ${[...possibleLists].join(',')}`).toBe(true);
    }

    // Shared gate: whenever memory hides yesterday's saves, daily chart MUST also hide savedInspirations
    const memHidden = suppressMemoryCounts({
      totalAccounts: 25,
      activeYesterday: 12,
      activeWeek: 20,
      savers: 10,
      countsPerSaver: Array(10).fill(2),
      inspirations: {
        total: 40,
        allTimeSavers: 15,
        priorSavers: 5,
        week: 20,
        weekSavers: 10,
        earlierWeekSavers: 5,
        yesterday: 14,
        yesterdaySavers: 10, // activeYesterday (12) - yesterdaySavers (10) = 2 < 5 -> hidden!
        ownWeek: 20,
        ownWeekSavers: 10,
        fromListsWeek: 0,
        fromListsWeekSavers: 0,
      },
      waysToSave: { words: 10, link: 0, photo: 0, voice: 0, file: 0, chat: 0 },
      fromSharedLists: 0,
      answers: { trueEvents: 0, partlyEvents: 0, notTrueEvents: 0, truePeople: 0, partlyPeople: 0, notTruePeople: 0 },
      weekReadingsGiven: 0,
      weekReadingsAnswered: 0,
      putRight: 0,
    });
    const pplHidden = suppressPeopleCounts({
      totalAccounts: 25,
      newYesterday: 0,
      newEarlier: 0,
      firstDaySaved: 0,
      firstDayGotLine: 0,
      activeYesterday: 12,
      activeWeek: 20,
      activeMonth: 20,
      saversWeek: 10,
      earlierWeekSavers: 5,
      yesterdaySavers: 10,
      daily: [
        { day: '2027-01-18', activeUsers: 5, newAccounts: 0, savedInspirations: 6, savers: 5 },
        { day: '2027-01-19', activeUsers: 12, newAccounts: 0, savedInspirations: 14, savers: 10 },
      ],
    });
    expect(memHidden.inspirations.yesterday).toBeNull();
    expect(pplHidden.daily[1]!.savedInspirations).toBeNull();

    // Broadened brute-force sweep: vary totalAccounts, activeWeek, newAccounts, returningWeek, dormantReturnedWeek
    // and assert no pair of displayed numbers ever has a forbidden 1..4 difference.
    for (const totalAccounts of [15, 25, 40]) {
      for (let activeWeek = 0; activeWeek <= totalAccounts; activeWeek += 3) {
        for (let newWeek = 0; newWeek <= activeWeek; newWeek += 2) {
          for (let returningWeek = 0; returningWeek <= activeWeek - newWeek; returningWeek += 2) {
            const dormantReturnedWeek = activeWeek - newWeek - returningWeek;
            const out = suppressPeopleCounts({
              totalAccounts,
              newYesterday: Math.floor(newWeek / 2),
              newEarlier: newWeek - Math.floor(newWeek / 2),
              firstDaySaved: 0,
              firstDayGotLine: 0,
              activeYesterday: activeWeek,
              activeWeek,
              activeMonth: activeWeek,
              returningWeek,
              newActiveWeek: newWeek,
              dormantReturnedWeek,
            });
            const small = (n: number) => n > 0 && n < 5;
            if (out.active.week !== null && out.newAccounts.week !== null) {
              expect(small(out.active.week - out.newAccounts.week)).toBe(false);
            }
            if (out.active.week !== null && out.newAccounts.week !== null && out.returningWeek !== null) {
              expect(small(out.active.week - out.returningWeek - out.newAccounts.week)).toBe(false);
            }
            if (out.totalAccounts !== null && out.active.month !== null) {
              expect(small(out.totalAccounts - out.active.month)).toBe(false);
            }
          }
        }
      }
    }
  });
});
