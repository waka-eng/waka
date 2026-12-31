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
  openedCounts,
  seoulDayBounds,
  suppressAfterSavingCounts,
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
  it('gives no number for days before openings were written down, never 0', () => {
    const raw = { yesterday: 2, week: 3, month: 0 };
    expect(openedCounts(raw, '2027-01-19', '2027-01-19')).toEqual(raw);
    expect(openedCounts(raw, '2027-01-20', '2027-01-19')).toEqual({ yesterday: null, week: null, month: null });
    expect(openedCounts(raw, null, '2027-01-19').week).toBeNull();
  });

  it('suppressAfterSavingCounts returns exact shared-list follow-on counts', () => {
    expect(
      suppressAfterSavingCounts({ savers: 3, withThought: 2, settled: 2, ownSaveWithin7Days: 1 }),
    ).toEqual({ savers: 3, withThought: 2, settled: 2, ownSaveWithin7Days: 1 });
  });
});
